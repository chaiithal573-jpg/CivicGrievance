"""
Database initializer and seed script for Public Grievance & Civic Issue Reporting System.
Creates the demo authority account securely (not exposed via public registration),
along with sample Shivamogga citizens, complaints, history updates, and notifications.

Usage:
    python seed.py          # Initialize DB and seed only if empty
    python seed.py --reset  # Wipe existing SQLite DB and re-seed fresh demo data
"""

import argparse
from datetime import datetime, timedelta, timezone
import os
from werkzeug.security import generate_password_hash

from config import Config
from db import get_connection, init_db


def iso_offset(minutes=0):
    return (datetime.now(timezone.utc) + timedelta(minutes=minutes)).isoformat(
        timespec="seconds"
    )


def seed_database(db_path=None, reset=False, villages_csv_gz=None):
    target_db = db_path or Config.DATABASE_PATH
    if reset and os.path.exists(target_db):
        os.remove(target_db)

    init_db(target_db, villages_csv_gz if villages_csv_gz is not None else Config.VILLAGES_CSV_GZ)
    conn = get_connection(target_db)

    try:
        existing_users = conn.execute("SELECT COUNT(*) AS cnt FROM users").fetchone()["cnt"]
        if existing_users > 0 and not reset:
            print(f"Database already initialized ({existing_users} user(s) present). Skipping seed.")
            return False

        # 1. Seed Citizens and Authorised Staff (Werkzeug password hashing)
        users_to_insert = [
            (
                "Ananya Rao",
                "9845012345",
                "ananya.rao@example.com",
                "14, 2nd Cross, Gopalagowda Extension",
                "Shivamogga",
                "577205",
                generate_password_hash("Citizen@123"),
                "citizen",
                iso_offset(-4320),
            ),
            (
                "Raghavendra Kulkarni",
                "9900112233",
                "raghav@example.com",
                "28, 100 Feet Road, Vinoba Nagar",
                "Shivamogga",
                "577204",
                generate_password_hash("Citizen@123"),
                "citizen",
                iso_offset(-3600),
            ),
            (
                "Ramesh Gowda (Municipal Nodal Officer)",
                "9448001100",
                "officer@shivamogga.civic",
                "Shivamogga City Corporation, B.H. Road",
                "Shivamogga",
                "577201",
                generate_password_hash("Authority@123"),
                "authority",
                iso_offset(-10080),
            ),
        ]

        conn.executemany(
            """
            INSERT INTO users (
                full_name, phone, email, street_address, city, pin_code,
                password_hash, role, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            users_to_insert,
        )

        cit1_id = conn.execute(
            "SELECT id FROM users WHERE email = ?", ("ananya.rao@example.com",)
        ).fetchone()["id"]
        cit2_id = conn.execute(
            "SELECT id FROM users WHERE email = ?", ("raghav@example.com",)
        ).fetchone()["id"]

        # 2. Seed Shivamogga Complaints (3 with GPS, 1 manual-address fallback)
        complaints_to_insert = [
            (
                "SMG-2026-0001",
                cit1_id,
                "Road/Pothole",
                "Deep pothole near Gopalagowda Main Circle",
                "A wide pothole has formed right after the bus stop turn, causing two-wheelers to swerve into oncoming traffic during evening peak hours.",
                "Shivamogga City Corp — Gopalagowda Extension",
                "",
                "Near Gopalagowda Main Circle, 100ft Road, Shivamogga",
                13.9372,
                75.5528,
                "In Progress",
                "Roads & Civil Maintenance Squad A",
                iso_offset(-2880),
                iso_offset(-640),
            ),
            (
                "SMG-2026-0002",
                cit1_id,
                "Streetlight",
                "Three consecutive LED streetlights non-functional",
                "The stretch between 3rd Cross and the park gate has been completely dark for four nights, creating safety concerns for pedestrians.",
                "Shivamogga City Corp — Gopalagowda Extension",
                "",
                "3rd Cross Park Lane, Gopalagowda Extension, Shivamogga",
                13.9348,
                75.5561,
                "Pending",
                "",
                iso_offset(-420),
                iso_offset(-420),
            ),
            (
                "SMG-2026-0003",
                cit1_id,
                "Garbage/Waste",
                "Overflowing community waste bin at Gandhi Bazaar corner",
                "Waste has not been cleared for two days near the vegetable market entrance and stray animals are scattering refuse on the footpath.",
                "Shivamogga City Corp — Gandhi Bazaar",
                "",
                "Gandhi Bazaar East Entrance, Shivamogga (Manual entry)",
                None,
                None,
                "Resolved",
                "Solid Waste Management Crew",
                iso_offset(-5760),
                iso_offset(-1440),
            ),
            (
                "SMG-2026-0004",
                cit2_id,
                "Water Supply/Leakage",
                "Drinking water main valve leakage on Vinoba Nagar 2nd Stage",
                "Continuous clean water leakage from the junction valve box since morning, flooding the roadside drain.",
                "Shivamogga City Corp — Vinoba Nagar",
                "",
                "Vinoba Nagar 2nd Stage, Near Water Tank, Shivamogga",
                13.9445,
                75.5658,
                "Assigned",
                "Water Supply & Pipeline Engineers",
                iso_offset(-960),
                iso_offset(-300),
            ),
        ]

        conn.executemany(
            """
            INSERT INTO complaints (
                reference_id, user_id, category, title, description, local_office,
                image_filename, address, latitude, longitude, status, assigned_worker,
                created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            complaints_to_insert,
        )

        ref_map = {
            row["reference_id"]: row["id"]
            for row in conn.execute("SELECT id, reference_id FROM complaints").fetchall()
        }

        # 3. Seed Complaint History
        updates_to_insert = [
            (
                ref_map["SMG-2026-0001"],
                "Ananya Rao (Citizen)",
                "",
                "Pending",
                "Complaint submitted by citizen.",
                iso_offset(-2880),
            ),
            (
                ref_map["SMG-2026-0001"],
                "Ramesh Gowda (Municipal Nodal Officer)",
                "Pending",
                "Assigned",
                "Assigned to Roads & Civil Maintenance Squad A for site inspection.",
                iso_offset(-1900),
            ),
            (
                ref_map["SMG-2026-0001"],
                "Ramesh Gowda (Municipal Nodal Officer)",
                "Assigned",
                "In Progress",
                "Barricades placed; cold-mix asphalt patching scheduled for completion within 24 hours.",
                iso_offset(-640),
            ),
            (
                ref_map["SMG-2026-0002"],
                "Ananya Rao (Citizen)",
                "",
                "Pending",
                "Complaint submitted by citizen.",
                iso_offset(-420),
            ),
            (
                ref_map["SMG-2026-0003"],
                "Ananya Rao (Citizen)",
                "",
                "Pending",
                "Complaint submitted by citizen.",
                iso_offset(-5760),
            ),
            (
                ref_map["SMG-2026-0003"],
                "Ramesh Gowda (Municipal Nodal Officer)",
                "Pending",
                "Assigned",
                "Dispatched morning collection tipper and sanitation team.",
                iso_offset(-4200),
            ),
            (
                ref_map["SMG-2026-0003"],
                "Ramesh Gowda (Municipal Nodal Officer)",
                "Assigned",
                "Resolved",
                "Area cleared and sanitized; secondary bin placed.",
                iso_offset(-1440),
            ),
            (
                ref_map["SMG-2026-0004"],
                "Raghavendra Kulkarni (Citizen)",
                "",
                "Pending",
                "Complaint submitted by citizen.",
                iso_offset(-960),
            ),
            (
                ref_map["SMG-2026-0004"],
                "Ramesh Gowda (Municipal Nodal Officer)",
                "Pending",
                "Assigned",
                "Assigned to Water Supply & Pipeline Engineers for gasket replacement.",
                iso_offset(-300),
            ),
        ]

        conn.executemany(
            """
            INSERT INTO complaint_updates (
                complaint_id, updated_by, old_status, new_status, note, created_at
            ) VALUES (?, ?, ?, ?, ?, ?)
            """,
            updates_to_insert,
        )

        # 4. Seed In-App Notifications
        notifications_to_insert = [
            (
                cit1_id,
                ref_map["SMG-2026-0001"],
                "SMG-2026-0001",
                "Your complaint SMG-2026-0001 moved to In Progress: Cold-mix patching scheduled.",
                0,
                iso_offset(-640),
            ),
            (
                cit1_id,
                ref_map["SMG-2026-0003"],
                "SMG-2026-0003",
                "Your complaint SMG-2026-0003 was marked Resolved by Municipal Nodal Officer.",
                1,
                iso_offset(-1440),
            ),
        ]

        conn.executemany(
            """
            INSERT INTO notifications (
                user_id, complaint_id, reference_id, message, is_read, created_at
            ) VALUES (?, ?, ?, ?, ?, ?)
            """,
            notifications_to_insert,
        )

        conn.commit()
        print(f"Database seeded successfully at: {target_db}")
        return True
    finally:
        conn.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Initialize and seed CivicGrievance SQLite database.")
    parser.add_argument("--reset", action="store_true", help="Delete existing DB and re-seed.")
    args = parser.parse_args()
    seed_database(reset=args.reset)
