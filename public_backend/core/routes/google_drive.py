from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode
from urllib.parse import urlparse
import os
import re
import secrets

import jwt
from flask import Blueprint, current_app, g, jsonify, redirect, request
from google_auth_oauthlib.flow import Flow

from .auth import require_admin
from ..services.google_drive_service import (
    DRIVE_SCOPES,
    load_drive_credentials,
    oauth_client_is_configured,
    save_drive_credentials,
    upload_sitrep_pdf,
)


google_drive_bp = Blueprint("google_drive", __name__, url_prefix="/api/google-drive")


def _configure_oauthlib():
    # Google can return previously granted scopes together with the requested
    # Drive scope. OAuthLib treats that as an error unless relaxed explicitly.
    os.environ["OAUTHLIB_RELAX_TOKEN_SCOPE"] = "1"
    redirect_uri = current_app.config["GOOGLE_OAUTH_REDIRECT_URI"]
    hostname = (urlparse(redirect_uri).hostname or "").lower()
    if hostname in {"localhost", "127.0.0.1", "::1"}:
        os.environ["OAUTHLIB_INSECURE_TRANSPORT"] = "1"


def _safe_oauth_error(error):
    message = re.sub(r"(?i)(code|access_token|refresh_token)=([^&\s]+)", r"\1=[oculto]", str(error))
    message = " ".join(message.split())[:240]
    return f"{type(error).__name__}: {message}" if message else type(error).__name__


def _frontend_redirect(status, message=None):
    query = {"google_drive": status}
    if message:
        query["message"] = message
    origin = current_app.config["FRONTEND_ORIGIN"].rstrip("/")
    return redirect(f"{origin}/?{urlencode(query)}")


def _create_state():
    now = datetime.now(timezone.utc)
    payload = {
        "type": "google_drive_oauth",
        "sub": str(g.user["id"]),
        "nonce": secrets.token_urlsafe(24),
        "iat": now,
        "exp": now + timedelta(minutes=10),
    }
    return jwt.encode(
        payload,
        current_app.config["JWT_SECRET"],
        algorithm=current_app.config["JWT_ALGORITHM"],
    )


def _validate_state(state):
    try:
        payload = jwt.decode(
            state,
            current_app.config["JWT_SECRET"],
            algorithms=[current_app.config["JWT_ALGORITHM"]],
        )
    except jwt.PyJWTError:
        return False
    return payload.get("type") == "google_drive_oauth" and bool(payload.get("sub"))


@google_drive_bp.get("/status")
@require_admin
def drive_status():
    configured = oauth_client_is_configured(current_app.config)
    credentials = load_drive_credentials(current_app.config) if configured else None
    folder_id = current_app.config.get("GOOGLE_DRIVE_ROOT_FOLDER_ID", "")
    return jsonify({
        "configured": configured,
        "connected": bool(credentials),
        "folder_id": folder_id,
        "folder_url": f"https://drive.google.com/drive/folders/{folder_id}" if folder_id else None,
    })


@google_drive_bp.post("/oauth/start")
@require_admin
def drive_oauth_start():
    if not current_app.config.get("JWT_SECRET"):
        return jsonify({"error": "JWT_SECRET no está configurado"}), 500
    if not oauth_client_is_configured(current_app.config):
        return jsonify({"error": "La configuración de Google Drive está incompleta"}), 503

    _configure_oauthlib()
    state = _create_state()
    flow = Flow.from_client_secrets_file(
        current_app.config["GOOGLE_OAUTH_CLIENT_FILE"],
        scopes=DRIVE_SCOPES,
        state=state,
        autogenerate_code_verifier=False,
    )
    flow.redirect_uri = current_app.config["GOOGLE_OAUTH_REDIRECT_URI"]
    authorization_url, _ = flow.authorization_url(
        access_type="offline",
        include_granted_scopes="true",
        prompt="consent",
    )
    return jsonify({"authorization_url": authorization_url})


@google_drive_bp.get("/oauth/callback")
def drive_oauth_callback():
    if request.args.get("error"):
        return _frontend_redirect("error", "Google Drive no fue autorizado")

    state = request.args.get("state", "")
    if not state or not _validate_state(state):
        return _frontend_redirect("error", "La autorización expiró o no es válida")
    if not Path(current_app.config["GOOGLE_OAUTH_CLIENT_FILE"]).is_file():
        return _frontend_redirect("error", "No se encontró el cliente OAuth en el servidor")

    try:
        _configure_oauthlib()
        flow = Flow.from_client_secrets_file(
            current_app.config["GOOGLE_OAUTH_CLIENT_FILE"],
            scopes=DRIVE_SCOPES,
            state=state,
            autogenerate_code_verifier=False,
        )
        flow.redirect_uri = current_app.config["GOOGLE_OAUTH_REDIRECT_URI"]
        authorization_response = (
            f"{current_app.config['GOOGLE_OAUTH_REDIRECT_URI']}?"
            f"{request.query_string.decode('utf-8')}"
        )
        flow.fetch_token(authorization_response=authorization_response)
        if not flow.credentials.has_scopes(DRIVE_SCOPES):
            raise RuntimeError("Google no concedió el permiso solicitado para Drive")
        save_drive_credentials(current_app.config, flow.credentials)
    except Exception as error:
        current_app.logger.exception("Google Drive OAuth callback failed")
        return _frontend_redirect("error", _safe_oauth_error(error))

    return _frontend_redirect("connected")


@google_drive_bp.post("/upload-sitrep")
@require_admin
def drive_upload_sitrep():
    uploaded_file = request.files.get("file")
    report_date = str(request.form.get("report_date", "")).strip()
    territory = str(request.form.get("territory", "")).strip()
    filename = str(request.form.get("filename", "")).strip()
    if not uploaded_file or not filename or not report_date or not territory:
        return jsonify({"error": "Archivo, fecha, territorio y nombre son obligatorios"}), 400
    if uploaded_file.mimetype != "application/pdf" or not filename.lower().endswith(".pdf"):
        return jsonify({"error": "Solo se permiten archivos PDF"}), 400
    if len(report_date) != 10 or report_date[4] != "-" or report_date[7] != "-":
        return jsonify({"error": "La fecha debe usar el formato YYYY-MM-DD"}), 400
    safe_territory = territory.replace("/", "-").replace("\\", "-")[:120]
    safe_filename = filename.replace("/", "-").replace("\\", "-")[:180]
    try:
        result = upload_sitrep_pdf(
            current_app.config,
            uploaded_file.read(),
            safe_filename,
            report_date,
            safe_territory,
        )
    except Exception as error:
        current_app.logger.exception("Google Drive PDF upload failed")
        return jsonify({"error": f"No se pudo subir el PDF: {error}"}), 502
    return jsonify({"message": "PDF guardado en Google Drive", "file": result}), 201

