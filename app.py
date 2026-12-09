"""
Flask Backend for Public Grievance & Civic Issue Reporting System (Shivamogga).
Enforces server-side sessions, Werkzeug password hashing, input validation,
safe image uploads, role-based access control, and SQLite persistence.
"""

from functools import wraps
from io import BytesIO
import math
import os
import re
import threading
import uuid

from flask import (
    Flask,
    g,
    jsonify,
    redirect,
    request,
    send_from_directory,
    session,
)
try:
    from PIL import Image, UnidentifiedImageError
except ImportError:  # pragma: no cover - pure-Python fallback if Pillow is absent
    Image = None
    UnidentifiedImageError = OSError
from werkzeug.exceptions import RequestEntityTooLarge
from werkzeug.security import check_password_hash
from werkzeug.utils import secure_filename

from config import BASE_DIR, Config
from db import (
    CATEGORIES,
    LOCAL_OFFICES,
    STATUSES,
    get_connection,
    hash_password_safe,
    init_db,
    row_to_dict,
    sanitize_user,
    utc_now_iso,
)
from notifications_email import send_email_notification
from seed import seed_database

PHONE_RE = re.compile(r"^[6-9]\d{9}$")
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
PIN_RE = re.compile(r"^\d{6}$")
LOCAL_ORIGIN_RE = re.compile(
    r"^https?://(localhost|127\.0\.0\.1|\[::1\]|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$"
)

PILLOW_FORMAT_TO_EXT = {
    "JPEG": ".jpg",
    "PNG": ".png",
    "WEBP": ".webp",
}


def create_app(test_config=None):
    app = Flask(__name__, static_folder=None)
    app.config.from_object(Config)
    if test_config:
        app.config.update(test_config)

    init_lock = threading.Lock()
    runtime_state = {"ready": False}

    def ensure_runtime_ready():
        if runtime_state["ready"]:
            return
        with init_lock:
            if runtime_state["ready"]:
                return
            try:
                os.makedirs(app.config["UPLOAD_FOLDER"], exist_ok=True)
            except OSError:
                app.config["UPLOAD_FOLDER"] = "/tmp/uploads"
                os.makedirs(app.config["UPLOAD_FOLDER"], exist_ok=True)

            try:
                init_db(app.config["DATABASE_PATH"], app.config.get("VILLAGES_CSV_GZ"))
            except OSError:
                app.config["DATABASE_PATH"] = "/tmp/civic_grievance.db"
                init_db(app.config["DATABASE_PATH"], app.config.get("VILLAGES_CSV_GZ"))

            if not app.config.get("TESTING"):
                seed_database(
                    db_path=app.config["DATABASE_PATH"],
                    reset=False,
                    villages_csv_gz=app.config.get("VILLAGES_CSV_GZ"),
                )
            runtime_state["ready"] = True

    if app.config.get("TESTING"):
        ensure_runtime_ready()

    def get_db():
        ensure_runtime_ready()
        if "db" not in g:
            g.db = get_connection(app.config["DATABASE_PATH"])
        return g.db

    @app.teardown_appcontext
    def close_db(_exc=None):
        conn = g.pop("db", None)
        if conn is not None:
            conn.close()

    @app.before_request
    def handle_cors_preflight():
        if request.method == "OPTIONS":
            origin = request.headers.get("Origin", "")
            if LOCAL_ORIGIN_RE.match(origin):
                return ("", 204)
        ensure_runtime_ready()

    @app.after_request
    def add_cors_headers(response):
        origin = request.headers.get("Origin", "")
        if LOCAL_ORIGIN_RE.match(origin):
            req_headers = request.headers.get(
                "Access-Control-Request-Headers", "Content-Type"
            )
            response.headers["Access-Control-Allow-Origin"] = origin
            response.headers["Access-Control-Allow-Credentials"] = "true"
            response.headers["Access-Control-Allow-Headers"] = req_headers
            response.headers["Access-Control-Allow-Methods"] = (
                "GET, POST, PATCH, PUT, DELETE, OPTIONS"
            )
            response.headers["Access-Control-Max-Age"] = "600"
            response.headers.add("Vary", "Origin")
        return response

    def current_user():
        uid = session.get("user_id")
        if not uid:
            return None
        row = get_db().execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
        return sanitize_user(row)

    def api_role_required(*roles):
        def decorator(fn):
            @wraps(fn)
            def wrapper(*args, **kwargs):
                user = current_user()
                if not user:
                    return jsonify({"ok": False, "error": "Authentication required."}), 401
                if roles and user["role"] not in roles:
                    return jsonify(
                        {"ok": False, "error": "Forbidden: insufficient role permissions."}
                    ), 403
                g.user = user
                return fn(*args, **kwargs)

            return wrapper

        return decorator

    def page_role_required(*roles):
        def decorator(fn):
            @wraps(fn)
            def wrapper(*args, **kwargs):
                user = current_user()
                if not user:
                    login_target = (
                        "/authority-login.html?notice=auth_required"
                        if roles == ("authority",)
                        else "/citizen-login.html?notice=auth_required"
                    )
                    return redirect(login_target)
                if roles and user["role"] not in roles:
                    fallback = (
                        "/authority-dashboard.html?notice=role_restricted"
                        if user["role"] == "authority"
                        else "/citizen-dashboard.html?notice=role_restricted"
                    )
                    return redirect(fallback)
                g.user = user
                return fn(*args, **kwargs)

            return wrapper

        return decorator

    @app.errorhandler(RequestEntityTooLarge)
    def handle_file_too_large(_err):
        return (
            jsonify(
                {
                    "ok": False,
                    "error": "Uploaded image exceeds the maximum allowed size of 5 MB.",
                }
            ),
            413,
        )

    @app.errorhandler(404)
    def handle_not_found(err):
        if request.path.startswith("/api/"):
            return jsonify({"ok": False, "error": "API endpoint not found."}), 404
        return err

    @app.route("/favicon.ico")
    def serve_favicon():
        return "", 204

    def _serialize_complaint(row, include_updates=False):
        data = row_to_dict(row)
        if data is None:
            return None
        img = data.get("image_filename") or ""
        data["image_url"] = f"/uploads/{img}" if img else ""
        if include_updates:
            updates = get_db().execute(
                """
                SELECT id, complaint_id, updated_by, old_status, new_status, note, created_at
                FROM complaint_updates
                WHERE complaint_id = ?
                ORDER BY id ASC
                """,
                (data["id"],),
            ).fetchall()
            data["updates"] = [row_to_dict(u) for u in updates]
        return data

    def _save_validated_image(file_storage):
        if not file_storage or not file_storage.filename:
            return ""
        safe_original = secure_filename(file_storage.filename)
        _, ext = os.path.splitext(safe_original.lower())
        if ext not in app.config["ALLOWED_IMAGE_EXTENSIONS"]:
            raise ValueError("Unsupported file type. Upload a JPG, PNG, or WebP image.")

        raw_bytes = file_storage.read()
        if not raw_bytes:
            raise ValueError("Uploaded image file is empty.")
        if len(raw_bytes) > app.config["MAX_CONTENT_LENGTH"]:
            raise ValueError("Image size must be 5 MB or less.")

        if Image is not None:
            try:
                with Image.open(BytesIO(raw_bytes)) as img:
                    img_format = (img.format or "").upper()
                    img.verify()
            except (UnidentifiedImageError, OSError):
                raise ValueError("Invalid or corrupted image file.")
        else:
            if raw_bytes.startswith(b"\xff\xd8\xff"):
                img_format = "JPEG"
            elif raw_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
                img_format = "PNG"
            elif raw_bytes[:4] == b"RIFF" and raw_bytes[8:12] == b"WEBP":
                img_format = "WEBP"
            else:
                raise ValueError("Invalid or corrupted image file.")

        canonical_ext = PILLOW_FORMAT_TO_EXT.get(img_format)
        if not canonical_ext:
            raise ValueError("Only valid JPEG, PNG, or WebP images are permitted.")

        unique_name = f"{uuid.uuid4().hex}{canonical_ext}"
        dest_path = os.path.join(app.config["UPLOAD_FOLDER"], unique_name)
        with open(dest_path, "wb") as out_fp:
            out_fp.write(raw_bytes)
        return unique_name

    # =========================================================================
    # Protected & Public Frontend Page Routes
    # =========================================================================
    @app.route("/")
    @app.route("/index.html")
    @app.route("/api/index")
    def serve_index():
        return send_from_directory(BASE_DIR, "index.html")

    @app.route("/citizen-register.html")
    def serve_citizen_register():
        return send_from_directory(BASE_DIR, "citizen-register.html")

    @app.route("/citizen-login.html")
    def serve_citizen_login():
        return send_from_directory(BASE_DIR, "citizen-login.html")

    @app.route("/authority-login.html")
    def serve_authority_login():
        return send_from_directory(BASE_DIR, "authority-login.html")

    @app.route("/citizen-dashboard.html")
    @page_role_required("citizen")
    def serve_citizen_dashboard():
        return send_from_directory(BASE_DIR, "citizen-dashboard.html")

    @app.route("/submit-complaint.html")
    @page_role_required("citizen")
    def serve_submit_complaint():
        return send_from_directory(BASE_DIR, "submit-complaint.html")

    @app.route("/complaint-detail.html")
    @page_role_required("citizen", "authority")
    def serve_complaint_detail():
        return send_from_directory(BASE_DIR, "complaint-detail.html")

    @app.route("/authority-dashboard.html")
    @page_role_required("authority")
    def serve_authority_dashboard():
        return send_from_directory(BASE_DIR, "authority-dashboard.html")

    @app.route("/css/<path:filename>")
    def serve_css(filename):
        return send_from_directory(os.path.join(BASE_DIR, "css"), filename)

    @app.route("/js/<path:filename>")
    def serve_js(filename):
        return send_from_directory(os.path.join(BASE_DIR, "js"), filename)

    @app.route("/assets/<path:filename>")
    def serve_assets(filename):
        return send_from_directory(os.path.join(BASE_DIR, "assets"), filename)

    @app.route("/uploads/<path:filename>")
    @api_role_required("citizen", "authority")
    def serve_uploaded_image(filename):
        clean_name = secure_filename(filename)
        if not clean_name or clean_name != filename:
            return jsonify({"ok": False, "error": "Invalid filename."}), 400

        row = get_db().execute(
            "SELECT user_id FROM complaints WHERE image_filename = ?", (clean_name,)
        ).fetchone()
        if not row:
            return jsonify({"ok": False, "error": "File not found."}), 404

        if g.user["role"] != "authority" and row["user_id"] != g.user["id"]:
            return jsonify({"ok": False, "error": "Forbidden."}), 403

        return send_from_directory(app.config["UPLOAD_FOLDER"], clean_name)

    # =========================================================================
    # Authentication API
    # =========================================================================
    @app.route("/api/auth/me", methods=["GET"])
    def api_auth_me():
        user = current_user()
        if not user:
            return jsonify({"ok": False, "user": None}), 401
        return jsonify({"ok": True, "user": user})

    @app.route("/api/auth/register", methods=["POST"])
    def api_auth_register():
        data = request.get_json(silent=True) or {}
        full_name = str(data.get("full_name", "")).strip()
        phone = str(data.get("phone", "")).strip()
        email = str(data.get("email", "")).strip().lower()
        street_address = str(data.get("street_address", "")).strip()
        city = str(data.get("city", "")).strip()
        pin_code = str(data.get("pin_code", "")).strip()
        password = str(data.get("password", ""))

        if len(full_name) < 3:
            return jsonify({"ok": False, "error": "Full name must be at least 3 characters."}), 400
        if not PHONE_RE.match(phone):
            return jsonify({"ok": False, "error": "Enter a valid 10-digit Indian mobile number."}), 400
        if not EMAIL_RE.match(email):
            return jsonify({"ok": False, "error": "Enter a valid email address."}), 400
        if len(street_address) < 5:
            return jsonify({"ok": False, "error": "Street/area address must be at least 5 characters."}), 400
        if len(city) < 2:
            return jsonify({"ok": False, "error": "City/town is required."}), 400
        if not PIN_RE.match(pin_code):
            return jsonify({"ok": False, "error": "Enter a valid 6-digit PIN code."}), 400
        if len(password) < 6:
            return jsonify({"ok": False, "error": "Password must be at least 6 characters."}), 400

        conn = get_db()
        if conn.execute("SELECT id FROM users WHERE LOWER(email) = ?", (email,)).fetchone():
            return jsonify({"ok": False, "error": "An account with this email already exists."}), 409
        if conn.execute("SELECT id FROM users WHERE phone = ?", (phone,)).fetchone():
            return jsonify({"ok": False, "error": "An account with this phone number already exists."}), 409

        created_at = utc_now_iso()
        cur = conn.execute(
            """
            INSERT INTO users (
                full_name, phone, email, street_address, city, pin_code,
                password_hash, role, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 'citizen', ?)
            """,
            (
                full_name,
                phone,
                email,
                street_address,
                city,
                pin_code,
                hash_password_safe(password),
                created_at,
            ),
        )
        conn.commit()
        user_row = conn.execute("SELECT * FROM users WHERE id = ?", (cur.lastrowid,)).fetchone()
        return jsonify({"ok": True, "user": sanitize_user(user_row)}), 201

    @app.route("/api/auth/login", methods=["POST"])
    def api_auth_login():
        data = request.get_json(silent=True) or {}
        identifier = str(data.get("identifier", "")).strip()
        password = str(data.get("password", ""))
        expected_role = str(data.get("expected_role", "")).strip()

        if not identifier or not password:
            return jsonify({"ok": False, "error": "Email/phone and password are required."}), 400

        conn = get_db()
        user_row = conn.execute(
            "SELECT * FROM users WHERE LOWER(email) = ? OR phone = ?",
            (identifier.lower(), identifier),
        ).fetchone()

        if not user_row or not check_password_hash(user_row["password_hash"], password):
            return jsonify({"ok": False, "error": "Invalid email/phone or password."}), 401

        if expected_role and user_row["role"] != expected_role:
            msg = (
                "Access denied. This portal is restricted to authorised municipal staff only."
                if expected_role == "authority"
                else "Authority accounts must sign in through the Authority Login portal."
            )
            return jsonify({"ok": False, "error": msg}), 403

        session.clear()
        session["user_id"] = user_row["id"]
        session["role"] = user_row["role"]

        return jsonify({"ok": True, "user": sanitize_user(user_row)})

    @app.route("/api/auth/logout", methods=["POST"])
    def api_auth_logout():
        session.clear()
        return jsonify({"ok": True})

    # =========================================================================
    # Complaints API
    # =========================================================================
    @app.route("/api/complaints", methods=["GET"])
    @api_role_required("citizen", "authority")
    def api_list_complaints():
        conn = get_db()
        if g.user["role"] == "authority":
            rows = conn.execute(
                """
                SELECT c.*, u.full_name AS citizen_name, u.phone AS citizen_phone, u.email AS citizen_email
                FROM complaints c
                JOIN users u ON u.id = c.user_id
                ORDER BY c.id DESC
                """
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT c.*, u.full_name AS citizen_name, u.phone AS citizen_phone, u.email AS citizen_email
                FROM complaints c
                JOIN users u ON u.id = c.user_id
                WHERE c.user_id = ?
                ORDER BY c.id DESC
                """,
                (g.user["id"],),
            ).fetchall()

        return jsonify(
            {"ok": True, "complaints": [_serialize_complaint(r) for r in rows]}
        )

    @app.route("/api/complaints", methods=["POST"])
    @api_role_required("citizen")
    def api_create_complaint():
        if request.content_type and "multipart/form-data" in request.content_type:
            form_data = request.form
            photo_file = request.files.get("photo")
        else:
            form_data = request.get_json(silent=True) or {}
            photo_file = None

        category = str(form_data.get("category", "")).strip()
        district = str(form_data.get("district", "")).strip()
        taluk = str(form_data.get("taluk", "")).strip()
        village = str(form_data.get("village", "")).strip()
        gram_panchayat = str(form_data.get("gram_panchayat", "")).strip()
        local_office = (
            str(form_data.get("local_office", "")).strip()
            or gram_panchayat
            or LOCAL_OFFICES[0]
        )
        if gram_panchayat and not form_data.get("local_office"):
            parts = [gram_panchayat]
            if taluk:
                parts.append(f"{taluk} Taluk")
            if district:
                parts.append(f"{district} Dist.")
            local_office = " — ".join(parts)

        title = str(form_data.get("title", "")).strip()
        description = str(form_data.get("description", "")).strip()
        address = str(form_data.get("address", "")).strip()

        raw_lat = form_data.get("latitude")
        raw_lng = form_data.get("longitude")
        latitude = None
        longitude = None

        if raw_lat not in (None, "", "null") and raw_lng not in (None, "", "null"):
            try:
                latitude = float(raw_lat)
                longitude = float(raw_lng)
            except (TypeError, ValueError):
                return jsonify({"ok": False, "error": "Invalid latitude or longitude values."}), 400
            if not (-90 <= latitude <= 90 and -180 <= longitude <= 180):
                return jsonify({"ok": False, "error": "GPS coordinates are out of range."}), 400

        if category not in CATEGORIES:
            return jsonify({"ok": False, "error": "Select a valid issue category."}), 400
        if len(title) < 5 or len(title) > 120:
            return jsonify({"ok": False, "error": "Title must be between 5 and 120 characters."}), 400
        if len(description) < 15 or len(description) > 2000:
            return jsonify({"ok": False, "error": "Description must be between 15 and 2000 characters."}), 400
        if len(address) < 5:
            return jsonify({"ok": False, "error": "Readable street/area address is required."}), 400

        saved_filename = ""
        if photo_file and photo_file.filename:
            try:
                saved_filename = _save_validated_image(photo_file)
            except ValueError as exc:
                return jsonify({"ok": False, "error": str(exc)}), 400

        conn = get_db()
        timestamp = utc_now_iso()
        temp_ref = f"TMP-{uuid.uuid4().hex[:12]}"

        cur = conn.execute(
            """
            INSERT INTO complaints (
                reference_id, user_id, category, title, description, local_office,
                district, taluk, village, gram_panchayat,
                image_filename, address, latitude, longitude, status, assigned_worker,
                created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', '', ?, ?)
            """,
            (
                temp_ref,
                g.user["id"],
                category,
                title,
                description,
                local_office,
                district,
                taluk,
                village,
                gram_panchayat,
                saved_filename,
                address,
                latitude,
                longitude,
                timestamp,
                timestamp,
            ),
        )
        new_id = cur.lastrowid
        reference_id = f"SMG-2026-{new_id:04d}"
        conn.execute(
            "UPDATE complaints SET reference_id = ? WHERE id = ?",
            (reference_id, new_id),
        )

        conn.execute(
            """
            INSERT INTO complaint_updates (
                complaint_id, updated_by, old_status, new_status, note, created_at
            ) VALUES (?, ?, '', 'Pending', ?, ?)
            """,
            (
                new_id,
                f"{g.user['full_name']} (Citizen)",
                f"Complaint submitted and registered with reference ID {reference_id}.",
                timestamp,
            ),
        )
        conn.commit()

        send_email_notification(
            app.config,
            g.user["email"],
            f"[{reference_id}] Civic Complaint Registered",
            (
                f"Hello {g.user['full_name']},\n\n"
                f"Your civic complaint '{title}' ({category}) has been registered with Reference ID {reference_id}.\n"
                f"Status: Pending\nLocation: {address}\n\n"
                f"- CivicPulse Shivamogga"
            ),
        )

        created_row = conn.execute(
            """
            SELECT c.*, u.full_name AS citizen_name, u.phone AS citizen_phone, u.email AS citizen_email
            FROM complaints c
            JOIN users u ON u.id = c.user_id
            WHERE c.id = ?
            """,
            (new_id,),
        ).fetchone()
        return (
            jsonify({"ok": True, "complaint": _serialize_complaint(created_row, include_updates=True)}),
            201,
        )

    @app.route("/api/complaints/<id_or_ref>", methods=["GET"])
    @api_role_required("citizen", "authority")
    def api_get_complaint(id_or_ref):
        conn = get_db()
        if str(id_or_ref).isdigit():
            row = conn.execute(
                """
                SELECT c.*, u.full_name AS citizen_name, u.phone AS citizen_phone, u.email AS citizen_email
                FROM complaints c
                JOIN users u ON u.id = c.user_id
                WHERE c.id = ?
                """,
                (int(id_or_ref),),
            ).fetchone()
        else:
            row = conn.execute(
                """
                SELECT c.*, u.full_name AS citizen_name, u.phone AS citizen_phone, u.email AS citizen_email
                FROM complaints c
                JOIN users u ON u.id = c.user_id
                WHERE c.reference_id = ?
                """,
                (str(id_or_ref).strip(),),
            ).fetchone()

        if not row:
            return jsonify({"ok": False, "error": "Complaint record not found."}), 404

        if g.user["role"] != "authority" and row["user_id"] != g.user["id"]:
            return jsonify(
                {"ok": False, "error": "Forbidden: citizens may view only their own complaints."}
            ), 403

        return jsonify({"ok": True, "complaint": _serialize_complaint(row, include_updates=True)})

    @app.route("/api/complaints/<int:complaint_id>", methods=["PATCH", "PUT"])
    @api_role_required("authority")
    def api_update_complaint(complaint_id):
        data = request.get_json(silent=True) or {}
        new_status = str(data.get("new_status", "")).strip()
        assigned_worker = str(data.get("assigned_worker", "")).strip()
        gram_panchayat = data.get("gram_panchayat")
        note = str(data.get("note", "")).strip()

        if new_status not in STATUSES:
            return jsonify({"ok": False, "error": "Invalid complaint status value."}), 400
        if new_status in ("Assigned", "In Progress") and not assigned_worker:
            return (
                jsonify(
                    {
                        "ok": False,
                        "error": "Assign a worker or team when status is Assigned or In Progress.",
                    }
                ),
                400,
            )

        conn = get_db()
        existing = conn.execute(
            """
            SELECT c.*, u.full_name AS citizen_name, u.email AS citizen_email
            FROM complaints c
            JOIN users u ON u.id = c.user_id
            WHERE c.id = ?
            """,
            (complaint_id,),
        ).fetchone()
        if not existing:
            return jsonify({"ok": False, "error": "Complaint record not found."}), 404

        old_status = existing["status"]
        previous_worker = existing["assigned_worker"]
        next_gp = (
            str(gram_panchayat).strip()
            if gram_panchayat is not None
            else existing["gram_panchayat"]
        )
        next_office = existing["local_office"]
        if next_gp and next_gp != existing["gram_panchayat"]:
            parts = [next_gp]
            if existing["taluk"]:
                parts.append(f"{existing['taluk']} Taluk")
            if existing["district"]:
                parts.append(f"{existing['district']} Dist.")
            next_office = " — ".join(parts)

        timestamp = utc_now_iso()

        conn.execute(
            """
            UPDATE complaints
            SET status = ?, assigned_worker = ?, gram_panchayat = ?, local_office = ?, updated_at = ?
            WHERE id = ?
            """,
            (new_status, assigned_worker, next_gp, next_office, timestamp, complaint_id),
        )

        summary_parts = []
        if next_gp and next_gp != existing["gram_panchayat"]:
            summary_parts.append(f"Gram Panchayat updated to {next_gp}.")
        if assigned_worker and assigned_worker != previous_worker:
            summary_parts.append(f"Assigned to {assigned_worker}.")
        if note:
            summary_parts.append(note)
        elif old_status != new_status:
            summary_parts.append(f"Status updated from {old_status} to {new_status}.")

        history_note = " ".join(summary_parts) or "Record reviewed by authority."

        conn.execute(
            """
            INSERT INTO complaint_updates (
                complaint_id, updated_by, old_status, new_status, note, created_at
            ) VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                complaint_id,
                g.user["full_name"],
                old_status,
                new_status,
                history_note,
                timestamp,
            ),
        )

        notif_msg = (
            f"{existing['reference_id']} is now {new_status}"
            + (f" (Assigned: {assigned_worker})" if assigned_worker else "")
            + (f" — {note}" if note else "")
        )
        conn.execute(
            """
            INSERT INTO notifications (
                user_id, complaint_id, reference_id, message, is_read, created_at
            ) VALUES (?, ?, ?, ?, 0, ?)
            """,
            (
                existing["user_id"],
                complaint_id,
                existing["reference_id"],
                notif_msg,
                timestamp,
            ),
        )
        conn.commit()

        send_email_notification(
            app.config,
            existing["citizen_email"],
            f"[{existing['reference_id']}] Status Updated: {new_status}",
            (
                f"Hello {existing['citizen_name']},\n\n"
                f"Update on your complaint {existing['reference_id']} ({existing['title']}):\n"
                f"Status: {old_status} -> {new_status}\n"
                f"Assigned Worker: {assigned_worker or 'Not assigned'}\n"
                f"Note: {history_note}\n\n"
                f"- CivicPulse Shivamogga"
            ),
        )

        updated_row = conn.execute(
            """
            SELECT c.*, u.full_name AS citizen_name, u.phone AS citizen_phone, u.email AS citizen_email
            FROM complaints c
            JOIN users u ON u.id = c.user_id
            WHERE c.id = ?
            """,
            (complaint_id,),
        ).fetchone()
        return jsonify({"ok": True, "complaint": _serialize_complaint(updated_row, include_updates=True)})

    # =========================================================================
    # In-App Notifications API
    # =========================================================================
    @app.route("/api/notifications", methods=["GET"])
    @api_role_required("citizen", "authority")
    def api_list_notifications():
        rows = get_db().execute(
            """
            SELECT id, user_id, complaint_id, reference_id, message, is_read, created_at
            FROM notifications
            WHERE user_id = ?
            ORDER BY id DESC
            """,
            (g.user["id"],),
        ).fetchall()
        items = []
        for r in rows:
            d = row_to_dict(r)
            d["read"] = bool(d.pop("is_read", 0))
            items.append(d)
        return jsonify({"ok": True, "notifications": items})

    @app.route("/api/notifications/<int:notif_id>/read", methods=["POST"])
    @api_role_required("citizen", "authority")
    def api_mark_notification_read(notif_id):
        conn = get_db()
        conn.execute(
            "UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?",
            (notif_id, g.user["id"]),
        )
        conn.commit()
        return jsonify({"ok": True})

    @app.route("/api/notifications/read-all", methods=["POST"])
    @api_role_required("citizen", "authority")
    def api_mark_all_notifications_read():
        conn = get_db()
        conn.execute(
            "UPDATE notifications SET is_read = 1 WHERE user_id = ?",
            (g.user["id"],),
        )
        conn.commit()
        return jsonify({"ok": True})

    @app.route("/api/health", methods=["GET"])
    def api_health():
        return jsonify({"ok": True, "status": "running"})

    # =========================================================================
    # Karnataka All-Villages & Gram Panchayat Lookup API
    # =========================================================================
    @app.route("/api/villages/districts", methods=["GET"])
    def api_village_districts():
        rows = get_db().execute(
            "SELECT DISTINCT district FROM karnataka_villages WHERE district != '' ORDER BY district ASC"
        ).fetchall()
        return jsonify({"ok": True, "districts": [r["district"] for r in rows]})

    @app.route("/api/villages/search", methods=["GET"])
    def api_search_villages():
        q = str(request.args.get("q", "")).strip().lower()
        district = str(request.args.get("district", "")).strip()
        try:
            limit = min(max(int(request.args.get("limit", "15")), 1), 30)
        except ValueError:
            limit = 15

        if not q and not district:
            return jsonify({"ok": True, "villages": []})

        conn = get_db()
        params = []
        where_clauses = []

        if district:
            where_clauses.append("LOWER(district) = ?")
            params.append(district.lower())

        tokens = [t for t in q.split() if t]
        if tokens:
            first = tokens[0]
            where_clauses.append(
                "(name_lower LIKE ? OR LOWER(taluk) LIKE ? OR LOWER(district) LIKE ?)"
            )
            params.extend([f"%{first}%", f"%{first}%", f"%{first}%"])
            for tok in tokens[1:4]:
                where_clauses.append(
                    "(name_lower LIKE ? OR LOWER(taluk) LIKE ? OR LOWER(district) LIKE ?)"
                )
                params.extend([f"%{tok}%", f"%{tok}%", f"%{tok}%"])

        where_sql = " AND ".join(where_clauses) if where_clauses else "1=1"
        lead = tokens[0] if tokens else q

        sql = f"""
            SELECT id, loc_code, name, taluk, district, latitude, longitude
            FROM karnataka_villages
            WHERE {where_sql}
            ORDER BY
                CASE
                    WHEN name_lower = ? THEN 0
                    WHEN name_lower LIKE ? THEN 1
                    WHEN name_lower LIKE ? THEN 2
                    ELSE 3
                END,
                LENGTH(name) ASC,
                name ASC
            LIMIT ?
        """
        query_params = params + [lead, f"{lead}%", f"%{lead}%", limit]
        rows = conn.execute(sql, query_params).fetchall()

        villages = []
        for r in rows:
            item = row_to_dict(r)
            item["suggested_gp"] = f"{item['name']} Gram Panchayat"
            villages.append(item)

        return jsonify({"ok": True, "villages": villages})

    @app.route("/api/villages/nearest", methods=["GET"])
    def api_nearest_village():
        try:
            lat = float(request.args.get("lat", ""))
            lng = float(request.args.get("lng", ""))
        except (TypeError, ValueError):
            return jsonify({"ok": False, "error": "Valid lat and lng query params required."}), 400

        cos_lat_sq = math.cos(math.radians(lat)) ** 2
        row = get_db().execute(
            """
            SELECT id, loc_code, name, taluk, district, latitude, longitude,
                   ((latitude - ?) * (latitude - ?) + (longitude - ?) * (longitude - ?) * ?) AS dist_sq
            FROM karnataka_villages
            ORDER BY dist_sq ASC
            LIMIT 1
            """,
            (lat, lat, lng, lng, cos_lat_sq),
        ).fetchone()

        if not row:
            return jsonify({"ok": True, "village": None})

        item = row_to_dict(row)
        dist_km = round(math.sqrt(max(item.pop("dist_sq", 0.0), 0.0)) * 111.32, 2)
        item["distance_km"] = dist_km
        item["suggested_gp"] = f"{item['name']} Gram Panchayat"
        return jsonify({"ok": True, "village": item})

    return app


app = create_app()

if __name__ == "__main__":
    host = os.environ.get("FLASK_HOST", "0.0.0.0")
    port = int(os.environ.get("PORT", "5000"))
    debug = os.environ.get("FLASK_DEBUG", "false").lower() in {"1", "true", "yes"}
    app.run(host=host, port=port, debug=debug)
