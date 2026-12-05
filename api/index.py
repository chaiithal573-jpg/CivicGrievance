"""Vercel Serverless Function entrypoint for CivicGrievance Flask app."""

import os
import sys
from urllib.parse import parse_qsl, urlencode

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from app import app as _flask_app  # noqa: E402


class VercelPathMiddleware:
    """Restore original PATH_INFO when Vercel rewrites /(.*) -> /api/index?__path=/$1."""

    def __init__(self, wsgi_app):
        self.wsgi_app = wsgi_app

    def __call__(self, environ, start_response):
        qs = environ.get("QUERY_STRING", "")
        if "__path=" in qs:
            pairs = parse_qsl(qs, keep_blank_values=True)
            restored_path = None
            kept_pairs = []
            for key, val in pairs:
                if key == "__path" and restored_path is None:
                    restored_path = val
                else:
                    kept_pairs.append((key, val))

            environ["QUERY_STRING"] = urlencode(kept_pairs, doseq=True)
            if restored_path and environ.get("PATH_INFO", "") in (
                "",
                "/",
                "/api/index",
                "/api/index.py",
            ):
                if not restored_path.startswith("/"):
                    restored_path = "/" + restored_path
                environ["PATH_INFO"] = restored_path

        return self.wsgi_app(environ, start_response)


_flask_app.wsgi_app = VercelPathMiddleware(_flask_app.wsgi_app)
app = _flask_app
