"""Create the PostgreSQL users table and the optional bootstrap administrator."""

from pathlib import Path
import sys

from dotenv import load_dotenv


BACKEND_DIR = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(BACKEND_DIR))
load_dotenv(BACKEND_DIR / ".env", override=True)

from core.config import Config  # noqa: E402
from core.extensions import init_auth_db  # noqa: E402
from core.services.user_service import initialize_auth_database  # noqa: E402


if __name__ == "__main__":
    config = {key: getattr(Config, key) for key in dir(Config) if key.isupper()}
    init_auth_db(config)
    initialize_auth_database(config)
    print("PostgreSQL authentication schema initialized successfully.")

