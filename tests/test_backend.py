from io import BytesIO
import os
import tempfile
import unittest

from PIL import Image

from app import create_app
from config import Config
from db import get_connection
from seed import seed_database


def make_test_png_bytes():
    buf = BytesIO()
    img = Image.new("RGB", (24, 24), color=(23, 84, 145))
    img.save(buf, format="PNG")
    buf.seek(0)
    return buf.getvalue()


class CivicGrievanceBackendTests(unittest.TestCase):
    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.db_path = os.path.join(self.tmpdir.name, "test_civic.db")
        self.upload_dir = os.path.join(self.tmpdir.name, "uploads")
        seed_database(db_path=self.db_path, reset=True)

        self.app = create_app(
            {
                "TESTING": True,
                "SECRET_KEY": "test-secret-key",
                "DATABASE_PATH": self.db_path,
                "VILLAGES_CSV_GZ": Config.VILLAGES_CSV_GZ,
                "UPLOAD_FOLDER": self.upload_dir,
            }
        )
        self.client = self.app.test_client()

    def tearDown(self):
        self.tmpdir.cleanup()

    def login(self, identifier, password, expected_role):
        return self.client.post(
            "/api/auth/login",
            json={
                "identifier": identifier,
                "password": password,
                "expected_role": expected_role,
            },
        )

    def logout(self):
        return self.client.post("/api/auth/logout")

    def test_protected_pages_and_api_require_authentication(self):
        for page in ("/citizen-dashboard.html", "/submit-complaint.html", "/authority-dashboard.html"):
            resp = self.client.get(page, follow_redirects=False)
            self.assertEqual(resp.status_code, 302)

        api_resp = self.client.get("/api/complaints")
        self.assertEqual(api_resp.status_code, 401)

    def test_registration_validation_and_role_lock(self):
        bad_resp = self.client.post(
            "/api/auth/register",
            json={
                "full_name": "A",
                "phone": "123",
                "email": "bad-email",
                "street_address": "1st",
                "city": "Shivamogga",
                "pin_code": "577",
                "password": "123",
            },
        )
        self.assertEqual(bad_resp.status_code, 400)

        # Attempt to escalate role during registration; server must force 'citizen'
        ok_resp = self.client.post(
            "/api/auth/register",
            json={
                "full_name": "Kavya Hegde",
                "phone": "9845098765",
                "email": "kavya@example.com",
                "street_address": "12, Vidyanagar 3rd Cross",
                "city": "Shivamogga",
                "pin_code": "577203",
                "password": "StrongPassword1",
                "role": "authority",
            },
        )
        self.assertEqual(ok_resp.status_code, 201)
        data = ok_resp.get_json()
        self.assertEqual(data["user"]["role"], "citizen")

        # Verify password is stored hashed, not plaintext
        conn = get_connection(self.db_path)
        row = conn.execute(
            "SELECT password_hash FROM users WHERE email = ?", ("kavya@example.com",)
        ).fetchone()
        conn.close()
        self.assertIsNotNone(row)
        self.assertNotEqual(row["password_hash"], "StrongPassword1")
        self.assertTrue(row["password_hash"].startswith(("scrypt:", "pbkdf2:")))

        # Duplicate email blocked
        dup_resp = self.client.post(
            "/api/auth/register",
            json={
                "full_name": "Kavya Duplicate",
                "phone": "9845098766",
                "email": "kavya@example.com",
                "street_address": "12, Vidyanagar 3rd Cross",
                "city": "Shivamogga",
                "pin_code": "577203",
                "password": "StrongPassword1",
            },
        )
        self.assertEqual(dup_resp.status_code, 409)

    def test_role_separation_across_portals_and_routes(self):
        # Citizen cannot log in at authority portal
        bad_login = self.login("ananya.rao@example.com", "Citizen@123", "authority")
        self.assertEqual(bad_login.status_code, 403)

        # Citizen login succeeds at citizen portal
        cit_login = self.login("ananya.rao@example.com", "Citizen@123", "citizen")
        self.assertEqual(cit_login.status_code, 200)

        # Citizen cannot open authority dashboard HTML or call authority PATCH API
        auth_page = self.client.get("/authority-dashboard.html", follow_redirects=False)
        self.assertEqual(auth_page.status_code, 302)
        self.assertIn("/citizen-dashboard.html", auth_page.headers["Location"])

        patch_resp = self.client.patch(
            "/api/complaints/1",
            json={"assigned_worker": "Hacker", "new_status": "Resolved", "note": "Fake"},
        )
        self.assertEqual(patch_resp.status_code, 403)

        # Citizen sees only own complaints (Ananya has 3 of 4 seeded complaints; complaint 4 belongs to Raghavendra)
        list_resp = self.client.get("/api/complaints")
        self.assertEqual(list_resp.status_code, 200)
        refs = {c["reference_id"] for c in list_resp.get_json()["complaints"]}
        self.assertEqual(refs, {"SMG-2026-0001", "SMG-2026-0002", "SMG-2026-0003"})

        other_resp = self.client.get("/api/complaints/SMG-2026-0004")
        self.assertEqual(other_resp.status_code, 403)

    def test_end_to_end_complaint_submission_upload_assignment_and_notifications(self):
        # 1. Citizen logs in and uploads an invalid file -> rejected
        self.login("ananya.rao@example.com", "Citizen@123", "citizen")
        invalid_upload = self.client.post(
            "/api/complaints",
            data={
                "category": "Drainage/Sewage",
                "local_office": "Shivamogga City Corp — Durgigudi",
                "title": "Blocked stormwater drain",
                "description": "Drain is completely blocked near bus shelter causing waterlogging.",
                "address": "Durgigudi Main Road, Shivamogga",
                "photo": (BytesIO(b"not-a-real-image"), "../../evil.png"),
            },
            content_type="multipart/form-data",
        )
        self.assertEqual(invalid_upload.status_code, 400)

        # 2. Citizen submits valid complaint with PNG evidence and GPS coordinates
        png_bytes = make_test_png_bytes()
        create_resp = self.client.post(
            "/api/complaints",
            data={
                "category": "Drainage/Sewage",
                "local_office": "Shivamogga City Corp — Durgigudi",
                "title": "Blocked stormwater drain near school",
                "description": "Drain is completely blocked near bus shelter causing waterlogging after rain.",
                "address": "Durgigudi Main Road, Shivamogga",
                "latitude": "13.9301",
                "longitude": "75.5689",
                "photo": (BytesIO(png_bytes), "../../dangerous_name.png"),
            },
            content_type="multipart/form-data",
        )
        self.assertEqual(create_resp.status_code, 201)
        created = create_resp.get_json()["complaint"]
        self.assertEqual(created["reference_id"], "SMG-2026-0005")
        self.assertEqual(created["status"], "Pending")
        self.assertTrue(created["image_filename"].endswith(".png"))
        self.assertNotIn("dangerous_name", created["image_filename"])
        self.assertTrue(
            os.path.exists(os.path.join(self.upload_dir, created["image_filename"]))
        )

        # Owner can download uploaded image
        img_resp = self.client.get(created["image_url"])
        self.assertEqual(img_resp.status_code, 200)
        img_resp.close()

        # Different citizen cannot access Ananya's uploaded image
        self.logout()
        self.login("raghav@example.com", "Citizen@123", "citizen")
        forbidden_img = self.client.get(created["image_url"])
        self.assertEqual(forbidden_img.status_code, 403)

        # 3. Authority logs in, inspects, assigns team, and updates status
        self.logout()
        auth_login = self.login("officer@shivamogga.civic", "Authority@123", "authority")
        self.assertEqual(auth_login.status_code, 200)

        all_resp = self.client.get("/api/complaints")
        self.assertEqual(len(all_resp.get_json()["complaints"]), 5)

        upd_resp = self.client.patch(
            f"/api/complaints/{created['id']}",
            json={
                "assigned_worker": "UGD & Drainage Response Team",
                "new_status": "In Progress",
                "note": "Jetting machine dispatched to clear silt.",
            },
        )
        self.assertEqual(upd_resp.status_code, 200)
        updated = upd_resp.get_json()["complaint"]
        self.assertEqual(updated["status"], "In Progress")
        self.assertEqual(updated["assigned_worker"], "UGD & Drainage Response Team")
        self.assertEqual(len(updated["updates"]), 2)

        # 4. Citizen sees updated status, history, and new in-app notification
        self.logout()
        self.login("ananya.rao@example.com", "Citizen@123", "citizen")
        detail_resp = self.client.get(f"/api/complaints/{created['id']}")
        self.assertEqual(detail_resp.status_code, 200)
        self.assertEqual(detail_resp.get_json()["complaint"]["status"], "In Progress")

        notif_resp = self.client.get("/api/notifications")
        notifs = notif_resp.get_json()["notifications"]
        self.assertTrue(any("SMG-2026-0005" in n["message"] and not n["read"] for n in notifs))

        mark_resp = self.client.post("/api/notifications/read-all")
        self.assertEqual(mark_resp.status_code, 200)
        notifs_after = self.client.get("/api/notifications").get_json()["notifications"]
        self.assertTrue(all(n["read"] for n in notifs_after))

        # 5. Logout clears session
        self.logout()
        me_resp = self.client.get("/api/auth/me")
        self.assertEqual(me_resp.status_code, 401)

    def test_local_dev_cors_allows_live_server_and_blocks_external_origins(self):
        preflight = self.client.options(
            "/api/auth/login",
            headers={"Origin": "http://127.0.0.1:5500"},
        )
        self.assertEqual(preflight.status_code, 204)
        self.assertEqual(
            preflight.headers.get("Access-Control-Allow-Origin"),
            "http://127.0.0.1:5500",
        )
        self.assertEqual(
            preflight.headers.get("Access-Control-Allow-Credentials"),
            "true",
        )

        evil_resp = self.client.get(
            "/api/health",
            headers={"Origin": "https://evil.example"},
        )
        self.assertEqual(evil_resp.status_code, 200)
        self.assertIsNone(evil_resp.headers.get("Access-Control-Allow-Origin"))

        lan_preflight = self.client.options(
            "/api/complaints",
            headers={
                "Origin": "http://192.168.1.25:5500",
                "Access-Control-Request-Headers": "Content-Type, X-Requested-With",
            },
        )
        self.assertEqual(lan_preflight.status_code, 204)
        self.assertEqual(
            lan_preflight.headers.get("Access-Control-Allow-Origin"),
            "http://192.168.1.25:5500",
        )
        self.assertIn(
            "X-Requested-With",
            lan_preflight.headers.get("Access-Control-Allow-Headers", ""),
        )

    def test_karnataka_villages_autocomplete_nearest_and_gram_panchayat_assignment(self):
        # 1. Verify districts endpoint returns Karnataka districts
        dist_resp = self.client.get("/api/villages/districts")
        self.assertEqual(dist_resp.status_code, 200)
        districts = dist_resp.get_json()["districts"]
        self.assertGreaterEqual(len(districts), 27)

        # 2. Verify spelling search returns matching Karnataka villages + suggested GP
        search_resp = self.client.get("/api/villages/search?q=Abbalagere")
        self.assertEqual(search_resp.status_code, 200)
        villages = search_resp.get_json()["villages"]
        self.assertTrue(len(villages) >= 1)
        self.assertEqual(villages[0]["name"], "Abbalagere")
        self.assertIn("Gram Panchayat", villages[0]["suggested_gp"])
        self.assertIsInstance(villages[0]["latitude"], float)
        self.assertIsInstance(villages[0]["longitude"], float)

        # 3. Verify nearest village lookup for Shivamogga coordinates
        near_resp = self.client.get("/api/villages/nearest?lat=13.9299&lng=75.5681")
        self.assertEqual(near_resp.status_code, 200)
        nearest = near_resp.get_json()["village"]
        self.assertIsNotNone(nearest)
        self.assertIn("distance_km", nearest)

        # 4. Citizen submits complaint with village + Gram Panchayat; Authority updates GP
        self.login("ananya.rao@example.com", "Citizen@123", "citizen")
        create_resp = self.client.post(
            "/api/complaints",
            json={
                "category": "Road/Pothole",
                "district": villages[0]["district"],
                "taluk": villages[0]["taluk"],
                "village": villages[0]["name"],
                "gram_panchayat": villages[0]["suggested_gp"],
                "title": "Main road culvert damaged near village entrance",
                "description": "Culvert slab cracked near the main bus stand creating danger for school buses.",
                "address": "Near Bus Stand, Abbalagere, Shivamogga",
                "latitude": villages[0]["latitude"],
                "longitude": villages[0]["longitude"],
            },
        )
        self.assertEqual(create_resp.status_code, 201)
        cmp_data = create_resp.get_json()["complaint"]
        self.assertEqual(cmp_data["village"], "Abbalagere")
        self.assertEqual(cmp_data["gram_panchayat"], "Abbalagere Gram Panchayat")

        self.logout()
        self.login("officer@shivamogga.civic", "Authority@123", "authority")
        upd_resp = self.client.patch(
            f"/api/complaints/{cmp_data['id']}",
            json={
                "gram_panchayat": "Abbalagere Gram Panchayat (HQ)",
                "assigned_worker": "Gram Panchayat PDO / Village Secretary",
                "new_status": "Assigned",
                "note": "Forwarded to Abbalagere GP PDO for repair estimate.",
            },
        )
        self.assertEqual(upd_resp.status_code, 200)
        updated = upd_resp.get_json()["complaint"]
        self.assertEqual(updated["gram_panchayat"], "Abbalagere Gram Panchayat (HQ)")
        self.assertEqual(updated["assigned_worker"], "Gram Panchayat PDO / Village Secretary")

    def test_vercel_rewrite_path_middleware_serves_static_pages_and_api(self):
        from api.index import VercelPathMiddleware

        wrapped = self.app
        original_wsgi = wrapped.wsgi_app
        wrapped.wsgi_app = VercelPathMiddleware(original_wsgi)
        try:
            client = wrapped.test_client()

            home = client.get("/api/index?__path=/")
            self.assertEqual(home.status_code, 200)
            self.assertIn(b"CivicPulse Shivamogga", home.data)
            home.close()

            css = client.get("/api/index?__path=/css/styles.css")
            self.assertEqual(css.status_code, 200)
            self.assertIn("text/css", css.content_type)
            css.close()

            js = client.get("/api/index?__path=/js/app.js")
            self.assertEqual(js.status_code, 200)
            self.assertIn("javascript", js.content_type)
            js.close()

            hero = client.get("/api/index?__path=/assets/images/civic-hero.jpg")
            self.assertEqual(hero.status_code, 200)
            self.assertIn("image/jpeg", hero.content_type)
            hero.close()

            for page, marker in (
                ("/citizen-login.html", b"Citizen Sign In"),
                ("/citizen-register.html", b"Create Citizen Account"),
                ("/authority-login.html", b"Authority Console Sign In"),
            ):
                resp = client.get(f"/api/index?__path={page}")
                self.assertEqual(resp.status_code, 200)
                self.assertIn(marker, resp.data)
                resp.close()

            search = client.get("/api/index?__path=/api/villages/search&q=Abbalagere")
            self.assertEqual(search.status_code, 200)
            self.assertEqual(search.get_json()["villages"][0]["name"], "Abbalagere")

            login = client.post(
                "/api/index?__path=/api/auth/login",
                json={
                    "identifier": "ananya.rao@example.com",
                    "password": "Citizen@123",
                    "expected_role": "citizen",
                },
            )
            self.assertEqual(login.status_code, 200)

            dash = client.get("/api/index?__path=/citizen-dashboard.html")
            self.assertEqual(dash.status_code, 200)
            self.assertIn(b"My Complaint History", dash.data)
            dash.close()
        finally:
            wrapped.wsgi_app = original_wsgi


if __name__ == "__main__":
    unittest.main()
