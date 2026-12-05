"""
SQLite database layer for Public Grievance & Civic Issue Reporting System.
Kept cleanly isolated and parameterized so it can be migrated to MySQL later.
"""

from datetime import datetime, timezone
import csv
import gzip
import os
import sqlite3
from werkzeug.security import generate_password_hash

CATEGORIES = [
    "Road/Pothole",
    "Streetlight",
    "Drainage/Sewage",
    "Garbage/Waste",
    "Water Supply/Leakage",
    "Other Civic Issue",
]

STATUSES = ["Pending", "Assigned", "In Progress", "Resolved"]

LOCAL_OFFICES = [
    "Shivamogga City Corp — Gopalagowda Extension",
    "Shivamogga City Corp — Vinoba Nagar",
    "Shivamogga City Corp — Vidyanagar",
    "Shivamogga City Corp — Durgigudi",
    "Shivamogga City Corp — Gandhi Bazaar",
    "Shivamogga City Corp — Sagar Road",
    "Other / General Shivamogga Zone",
]

MUNICIPAL_TEAMS = [
    "Gram Panchayat PDO / Village Secretary",
    "Roads & Civil Maintenance Squad A",
    "Electrical & Streetlight Unit",
    "UGD & Drainage Response Team",
    "Solid Waste Management Crew",
    "Water Supply & Pipeline Engineers",
    "Taluk / Ward Engineering Inspector",
]

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    phone TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL UNIQUE,
    street_address TEXT NOT NULL,
    city TEXT NOT NULL,
    pin_code TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('citizen', 'authority')),
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS complaints (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reference_id TEXT NOT NULL UNIQUE,
    user_id INTEGER NOT NULL,
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    local_office TEXT NOT NULL,
    district TEXT NOT NULL DEFAULT '',
    taluk TEXT NOT NULL DEFAULT '',
    village TEXT NOT NULL DEFAULT '',
    gram_panchayat TEXT NOT NULL DEFAULT '',
    image_filename TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL,
    latitude REAL,
    longitude REAL,
    status TEXT NOT NULL DEFAULT 'Pending'
        CHECK (status IN ('Pending', 'Assigned', 'In Progress', 'Resolved')),
    assigned_worker TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS complaint_updates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    complaint_id INTEGER NOT NULL,
    updated_by TEXT NOT NULL,
    old_status TEXT NOT NULL DEFAULT '',
    new_status TEXT NOT NULL,
    note TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (complaint_id) REFERENCES complaints (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    complaint_id INTEGER NOT NULL,
    reference_id TEXT NOT NULL,
    message TEXT NOT NULL,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    FOREIGN KEY (complaint_id) REFERENCES complaints (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS karnataka_villages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    loc_code TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL,
    name_lower TEXT NOT NULL,
    taluk TEXT NOT NULL,
    district TEXT NOT NULL,
    latitude REAL NOT NULL,
    longitude REAL NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_villages_name_lower ON karnataka_villages (name_lower);
CREATE INDEX IF NOT EXISTS idx_villages_district ON karnataka_villages (district);
"""


def utc_now_iso():
    """Return current UTC timestamp in ISO-8601 format."""
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def get_connection(db_path):
    """Open a SQLite connection with foreign keys enabled and dict-like rows."""
    parent = os.path.dirname(os.path.abspath(db_path))
    if parent:
        os.makedirs(parent, exist_ok=True)
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def _ensure_complaint_columns(conn):
    """Non-destructive migration for existing SQLite databases."""
    existing = {
        row["name"] for row in conn.execute("PRAGMA table_info(complaints)").fetchall()
    }
    for col in ("district", "taluk", "village", "gram_panchayat"):
        if col not in existing:
            conn.execute(
                f"ALTER TABLE complaints ADD COLUMN {col} TEXT NOT NULL DEFAULT '';"
            )


def ensure_villages_loaded(conn, csv_gz_path):
    """Load Karnataka villages into SQLite once from data/karnataka_villages.csv.gz."""
    if not csv_gz_path or not os.path.exists(csv_gz_path):
        return 0
    cnt = conn.execute("SELECT COUNT(*) AS cnt FROM karnataka_villages").fetchone()["cnt"]
    if cnt > 0:
        return cnt

    batch = []
    with gzip.open(csv_gz_path, "rt", encoding="utf-8", newline="") as gz:
        reader = csv.DictReader(gz)
        for row in reader:
            name = (row.get("name") or "").strip()
            if not name:
                continue
            try:
                lat = float(row["latitude"])
                lng = float(row["longitude"])
            except (KeyError, ValueError, TypeError):
                continue
            batch.append(
                (
                    (row.get("loc_code") or "").strip(),
                    name,
                    name.lower(),
                    (row.get("taluk") or "").strip(),
                    (row.get("district") or "").strip(),
                    lat,
                    lng,
                )
            )

    if batch:
        conn.executemany(
            """
            INSERT INTO karnataka_villages (
                loc_code, name, name_lower, taluk, district, latitude, longitude
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            batch,
        )
        conn.commit()
    return len(batch)


def init_db(db_path, villages_csv_gz=None):
    """Create all tables, migrate missing columns, and populate Karnataka villages."""
    conn = get_connection(db_path)
    try:
        conn.executescript(SCHEMA_SQL)
        _ensure_complaint_columns(conn)
        conn.commit()
        if villages_csv_gz:
            ensure_villages_loaded(conn, villages_csv_gz)
    finally:
        conn.close()


def row_to_dict(row):
    """Convert sqlite3.Row to a plain dictionary."""
    return dict(row) if row is not None else None


def sanitize_user(user_row):
    """Return user dictionary without password_hash."""
    if not user_row:
        return None
    data = dict(user_row)
    data.pop("password_hash", None)
    return data


def hash_password_safe(password):
    """Hash passwords using pbkdf2:sha256 for portable, low-memory serverless compatibility."""
    return generate_password_hash(password, method="pbkdf2:sha256")
