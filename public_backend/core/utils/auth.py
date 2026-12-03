from functools import wraps
from datetime import datetime, timedelta, timezone

import jwt
from flask import current_app, jsonify, request


def require_api_key(view_func):
    @wraps(view_func)
    def wrapper(*args, **kwargs):
        api_key = request.headers.get("X-API-Key") or request.args.get("api_key")
        api_key = (api_key or "").strip()

        if not api_key:
            return jsonify({"error": "Missing api_key"}), 401

        valid_keys = current_app.config.get("PUBLIC_API_KEYS", [])
        if api_key not in valid_keys:
            return jsonify({"error": "Invalid api_key"}), 403

        return view_func(*args, **kwargs)

    return wrapper


def decode_token(token: str):
    secret = current_app.config.get("JWT_SECRET", "")
    algorithm = current_app.config.get("JWT_ALGORITHM", "HS256")

    if not secret:
        return None

    try:
        return jwt.decode(token, secret, algorithms=[algorithm])
    except jwt.PyJWTError:
        return None


def create_token(user):
    secret = current_app.config.get("JWT_SECRET", "")
    algorithm = current_app.config.get("JWT_ALGORITHM", "HS256")
    if not secret or not user:
        return None
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user["id"]),
        "rol": user["rol"],
        "nombre_usuario": user["nombre_usuario"],
        "token_version": int(user.get("token_version", 0)),
        "iat": now,
        "exp": now + timedelta(hours=int(current_app.config.get("JWT_EXPIRES_HOURS", 8))),
    }
    return jwt.encode(payload, secret, algorithm=algorithm)
