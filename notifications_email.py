"""
Optional SMTP email notifications helper.
Reads credentials strictly from environment variables (Config).
If SMTP is not configured, skips email gracefully without raising errors.
"""

from email.message import EmailMessage
import logging
import smtplib

logger = logging.getLogger(__name__)


def is_email_configured(config):
    return bool(config.get("SMTP_HOST") and config.get("SMTP_FROM"))


def send_email_notification(config, recipient_email, subject, body):
    """Send a plain-text notification email if SMTP environment variables are set."""
    if not is_email_configured(config) or not recipient_email:
        return False

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = config["SMTP_FROM"]
    msg["To"] = recipient_email
    msg.set_content(body)

    try:
        with smtplib.SMTP(config["SMTP_HOST"], config["SMTP_PORT"], timeout=8) as server:
            if config.get("SMTP_USE_TLS", True):
                server.starttls()
            if config.get("SMTP_USER") and config.get("SMTP_PASSWORD"):
                server.login(config["SMTP_USER"], config["SMTP_PASSWORD"])
            server.send_message(msg)
        return True
    except Exception as exc:
        logger.warning("Email notification skipped due to SMTP error: %s", exc)
        return False
