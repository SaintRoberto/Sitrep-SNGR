import os
import io
from pathlib import Path

from google.auth.exceptions import RefreshError
from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from googleapiclient.discovery import build
from googleapiclient.http import MediaIoBaseUpload


DRIVE_SCOPES = ["https://www.googleapis.com/auth/drive"]


def oauth_client_is_configured(config) -> bool:
    env_credentials = all(config.get(key) for key in (
        "GOOGLE_CLIENT_ID",
        "GOOGLE_CLIENT_SECRET",
        "GOOGLE_REFRESH_TOKEN",
    ))
    client_file = Path(config["GOOGLE_OAUTH_CLIENT_FILE"])
    return bool(config.get("GOOGLE_DRIVE_ROOT_FOLDER_ID")) and (
        env_credentials or client_file.is_file()
    )


def load_drive_credentials(config, refresh=True):
    if all(config.get(key) for key in (
        "GOOGLE_CLIENT_ID",
        "GOOGLE_CLIENT_SECRET",
        "GOOGLE_REFRESH_TOKEN",
    )):
        credentials = Credentials(
            token=None,
            refresh_token=config["GOOGLE_REFRESH_TOKEN"],
            token_uri="https://oauth2.googleapis.com/token",
            client_id=config["GOOGLE_CLIENT_ID"],
            client_secret=config["GOOGLE_CLIENT_SECRET"],
            scopes=DRIVE_SCOPES,
        )
        if refresh:
            try:
                credentials.refresh(Request())
            except RefreshError:
                return None
        return credentials

    token_file = Path(config["GOOGLE_OAUTH_TOKEN_FILE"])
    if not token_file.is_file():
        return None

    credentials = Credentials.from_authorized_user_file(str(token_file), DRIVE_SCOPES)
    if refresh and credentials.expired and credentials.refresh_token:
        try:
            credentials.refresh(Request())
        except RefreshError:
            return None
        save_drive_credentials(config, credentials)
    return credentials if credentials.valid else None


def save_drive_credentials(config, credentials) -> None:
    token_file = Path(config["GOOGLE_OAUTH_TOKEN_FILE"])
    token_file.parent.mkdir(parents=True, exist_ok=True)
    temporary_file = token_file.with_suffix(f"{token_file.suffix}.tmp")
    temporary_file.write_text(credentials.to_json(), encoding="utf-8")
    try:
        os.chmod(temporary_file, 0o600)
    except OSError:
        pass
    os.replace(temporary_file, token_file)


def _escape_drive_query(value):
    return str(value).replace("\\", "\\\\").replace("'", "\\'")


def _drive_service(config):
    credentials = load_drive_credentials(config)
    if not credentials:
        raise RuntimeError("Google Drive no está autorizado en el servidor")
    return build("drive", "v3", credentials=credentials, cache_discovery=False)


def _find_child(service, parent_id, name, mime_type=None):
    clauses = [
        f"'{_escape_drive_query(parent_id)}' in parents",
        f"name = '{_escape_drive_query(name)}'",
        "trashed = false",
    ]
    if mime_type:
        clauses.append(f"mimeType = '{_escape_drive_query(mime_type)}'")
    result = service.files().list(
        q=" and ".join(clauses),
        spaces="drive",
        fields="files(id,name,mimeType,webViewLink)",
        pageSize=10,
    ).execute()
    return next(iter(result.get("files", [])), None)


def _ensure_folder(service, parent_id, name):
    folder_mime = "application/vnd.google-apps.folder"
    existing = _find_child(service, parent_id, name, folder_mime)
    if existing:
        return existing
    return service.files().create(
        body={"name": name, "mimeType": folder_mime, "parents": [parent_id]},
        fields="id,name,mimeType,webViewLink",
    ).execute()


def upload_sitrep_pdf(config, content, filename, report_date, territory):
    service = _drive_service(config)
    root_id = config["GOOGLE_DRIVE_ROOT_FOLDER_ID"]
    daily_folder = _ensure_folder(service, root_id, report_date)
    territory_folder = _ensure_folder(service, daily_folder["id"], territory)
    existing = _find_child(service, territory_folder["id"], filename, "application/pdf")
    media = MediaIoBaseUpload(io.BytesIO(content), mimetype="application/pdf", resumable=False)
    if existing:
        uploaded = service.files().update(
            fileId=existing["id"],
            media_body=media,
            fields="id,name,webViewLink",
        ).execute()
    else:
        uploaded = service.files().create(
            body={"name": filename, "parents": [territory_folder["id"]]},
            media_body=media,
            fields="id,name,webViewLink",
        ).execute()
    return {
        **uploaded,
        "daily_folder_id": daily_folder["id"],
        "territory_folder_id": territory_folder["id"],
    }

