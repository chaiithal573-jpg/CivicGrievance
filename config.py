"""Application configuration loaded from environment variables."""

import os

BASE_DIR = os.path.abspath(os.path.dirname(__file__))
IS_VERCEL = bool(
    os.environ.get("VERCEL")
    or os.environ.get("VERCEL_ENV")
    or os.environ.get("AWS_LAMBDA_FUNCTION_NAME")
    or not os.access(BASE_DIR, os.W_OK)
)


class Config:
    SECRET_KEY = os.environ.get("FLASK_SECRET_KEY", "dev-shivamogga-civic-secret-key")
    DATABASE_PATH = os.environ.get(
        "DATABASE_PATH",
        "/tmp/civic_grievance.db"
        if IS_VERCEL
        else os.path.join(BASE_DIR, "instance", "civic_grievance.db"),
    )
    VILLAGES_CSV_GZ = os.environ.get(
        "VILLAGES_CSV_GZ", os.path.join(BASE_DIR, "data", "karnataka_villages.csv.gz")
    )
    UPLOAD_FOLDER = os.environ.get(
        "UPLOAD_FOLDER",
        "/tmp/uploads" if IS_VERCEL else os.path.join(BASE_DIR, "uploads"),
    )
    MAX_CONTENT_LENGTH = 5 * 1024 * 1024  # 5 MB max upload size
    ALLOWED_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}

    SESSION_COOKIE_HTTPONLY = True
    SESSION_COOKIE_SAMESITE = "Lax"
    SESSION_COOKIE_SECURE = bool(os.environ.get("VERCEL") or os.environ.get("VERCEL_ENV"))

    # Optional SMTP Email Configuration (never hard-coded)
    SMTP_HOST = os.environ.get("SMTP_HOST", "").strip()
    SMTP_PORT = int(os.environ.get("SMTP_PORT", "587") or 587)
    SMTP_USER = os.environ.get("SMTP_USER", "").strip()
    SMTP_PASSWORD = os.environ.get("SMTP_PASSWORD", "").strip()
    SMTP_FROM = os.environ.get("SMTP_FROM", "").strip() or SMTP_USER
    SMTP_USE_TLS = os.environ.get("SMTP_USE_TLS", "true").lower() in {"1", "true", "yes"}
