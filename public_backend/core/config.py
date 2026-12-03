import os
from pathlib import Path


class Config:
    DEBUG = os.getenv("FLASK_DEBUG", "0") == "1"

    # MySQL configuration
    MYSQL_HOST = os.getenv("MYSQL_HOST", "localhost")
    MYSQL_PORT = int(os.getenv("MYSQL_PORT", "3306"))
    MYSQL_DB = os.getenv("MYSQL_DB", "")
    MYSQL_USER = os.getenv("MYSQL_USER", "")
    MYSQL_PASS = os.getenv("MYSQL_PASS", "")

    # MySQL configuration for consolidado endpoints.
    # Falls back to MYSQL_* when specific values are not provided.
    MYSQL_CONSOLIDADO_HOST = os.getenv("MYSQL_CONSOLIDADO_HOST", "")
    MYSQL_CONSOLIDADO_PORT = int(os.getenv("MYSQL_CONSOLIDADO_PORT", "3306"))
    MYSQL_CONSOLIDADO_DB = os.getenv("MYSQL_CONSOLIDADO_DB", "")
    MYSQL_CONSOLIDADO_USER = os.getenv("MYSQL_CONSOLIDADO_USER", "")
    MYSQL_CONSOLIDADO_PASS = os.getenv("MYSQL_CONSOLIDADO_PASS", "")

    PUBLIC_API_KEYS = [
        key.strip()
        for key in os.getenv("PUBLIC_API_KEYS", "").split(",")
        if key.strip()
    ]

    _frontend_origins_env = os.getenv("FRONTEND_ORIGINS", "")
    FRONTEND_ORIGINS = [origin.strip() for origin in _frontend_origins_env.split(",") if origin.strip()]
    FRONTEND_ORIGIN = os.getenv("FRONTEND_ORIGIN", "http://localhost:5173")

    JWT_SECRET = os.getenv("JWT_SECRET", "")
    JWT_ALGORITHM = os.getenv("JWT_ALGORITHM", "HS256")
    JWT_EXPIRES_HOURS = int(os.getenv("JWT_EXPIRES_HOURS", "8"))

    # PostgreSQL database dedicated to authentication and user management.
    POSTGRES_HOST = os.getenv("POSTGRES_HOST", os.getenv("MYSQL_HOST", "localhost"))
    POSTGRES_PORT = int(os.getenv("POSTGRES_PORT", "5432"))
    POSTGRES_DB = os.getenv("POSTGRES_DB", "sitrep_auto")
    POSTGRES_USER = os.getenv("POSTGRES_USER", "")
    POSTGRES_PASSWORD = os.getenv("POSTGRES_PASSWORD", "")
    AUTH_BOOTSTRAP_ADMIN_NAME = os.getenv("AUTH_BOOTSTRAP_ADMIN_NAME", "Administrador")
    AUTH_BOOTSTRAP_ADMIN_LAST_NAME = os.getenv("AUTH_BOOTSTRAP_ADMIN_LAST_NAME", "Sistema")
    AUTH_BOOTSTRAP_ADMIN_USERNAME = os.getenv("AUTH_BOOTSTRAP_ADMIN_USERNAME", "")
    AUTH_BOOTSTRAP_ADMIN_EMAIL = os.getenv("AUTH_BOOTSTRAP_ADMIN_EMAIL", "")
    AUTH_BOOTSTRAP_ADMIN_PASSWORD = os.getenv("AUTH_BOOTSTRAP_ADMIN_PASSWORD", "")

    # Google Drive OAuth. Keep the client and token files outside the repository.
    _google_secret_dir = Path(os.getenv("SITREP_SECRET_DIR", "C:/sitrep-secrets"))
    GOOGLE_OAUTH_CLIENT_FILE = os.getenv(
        "GOOGLE_OAUTH_CLIENT_FILE",
        str(_google_secret_dir / "google-oauth-client.json"),
    )
    GOOGLE_OAUTH_TOKEN_FILE = os.getenv(
        "GOOGLE_OAUTH_TOKEN_FILE",
        str(_google_secret_dir / "google-oauth-token.json"),
    )
    GOOGLE_DRIVE_FOLDER_ID = os.getenv(
        "GOOGLE_DRIVE_FOLDER_ID",
        "1N026WMw1E1osm4zsavlkAckvIzpeWwi7",
    )
    GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID", "")
    GOOGLE_CLIENT_SECRET = os.getenv("GOOGLE_CLIENT_SECRET", "")
    GOOGLE_REFRESH_TOKEN = os.getenv("GOOGLE_REFRESH_TOKEN", "")
    GOOGLE_DRIVE_ROOT_FOLDER_ID = os.getenv(
        "GOOGLE_DRIVE_ROOT_FOLDER_ID",
        GOOGLE_DRIVE_FOLDER_ID,
    )
    GOOGLE_OAUTH_REDIRECT_URI = os.getenv(
        "GOOGLE_OAUTH_REDIRECT_URI",
        "http://localhost:5000/api/google-drive/oauth/callback",
    )
