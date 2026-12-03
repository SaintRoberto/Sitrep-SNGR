"""Move an authorized Google Drive refresh token into backend .env settings.

The command never prints credential values. For a different Google account,
authorize that account first and point GOOGLE_OAUTH_TOKEN_FILE at its token JSON.
"""

import json
import sys
from pathlib import Path

from dotenv import dotenv_values, set_key


BACKEND_DIR = Path(__file__).resolve().parents[2]
ENV_FILE = BACKEND_DIR / ".env"


def main():
    if not ENV_FILE.is_file():
        raise SystemExit("No se encontró public_backend/.env")

    env = dotenv_values(ENV_FILE)
    token_file = Path(
        env.get("GOOGLE_OAUTH_TOKEN_FILE")
        or "C:/sitrep-secrets/google-oauth-token.json"
    )
    if not token_file.is_file():
        raise SystemExit(f"No se encontró el token autorizado: {token_file}")

    token = json.loads(token_file.read_text(encoding="utf-8"))
    required = {
        "GOOGLE_CLIENT_ID": token.get("client_id"),
        "GOOGLE_CLIENT_SECRET": token.get("client_secret"),
        "GOOGLE_REFRESH_TOKEN": token.get("refresh_token"),
        "GOOGLE_DRIVE_ROOT_FOLDER_ID": (
            env.get("GOOGLE_DRIVE_ROOT_FOLDER_ID")
            or env.get("GOOGLE_DRIVE_FOLDER_ID")
            or "1N026WMw1E1osm4zsavlkAckvIzpeWwi7"
        ),
    }
    missing = [key for key, value in required.items() if not value]
    if missing:
        raise SystemExit(f"El token no contiene: {', '.join(missing)}")

    for key, value in required.items():
        set_key(ENV_FILE, key, str(value), quote_mode="always")

    print("Credenciales permanentes de Google Drive guardadas en public_backend/.env")
    print("No se mostraron secretos en la terminal")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"No se pudo configurar Google Drive: {error}", file=sys.stderr)
        raise
