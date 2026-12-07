from functools import wraps

from flask import Blueprint, current_app, g, jsonify, request
from psycopg2 import IntegrityError
from werkzeug.security import check_password_hash

from ..services.user_service import (
    active_admin_count,
    change_password,
    create_user,
    delete_user,
    find_user_for_login,
    get_user,
    list_users,
    reset_password,
    update_user,
)
from ..utils.auth import create_token


auth_bp = Blueprint("auth", __name__, url_prefix="/api")


def _user_payload(user):
    if not user:
        return None
    return {
        key: user.get(key)
        for key in (
            "id", "nombre", "apellido", "nombre_usuario", "correo", "rol",
            "tipo_usuario", "activo", "debe_cambiar_password", "creado_en", "actualizado_en",
        )
    }


def _json_error(message, status=400):
    return jsonify({"error": message}), status


def _validate_user(data, partial=False):
    required = ("nombre", "apellido", "nombre_usuario", "correo")
    if not partial:
        missing = [field for field in required if not str(data.get(field, "")).strip()]
        if missing:
            return f"Campos obligatorios: {', '.join(missing)}"
    if "correo" in data and ("@" not in str(data["correo"]) or len(str(data["correo"])) > 255):
        return "Correo electrónico inválido"
    if "nombre_usuario" in data and len(str(data["nombre_usuario"]).strip()) < 3:
        return "El nombre de usuario debe tener al menos 3 caracteres"
    if data.get("rol") not in (None, "administrador", "usuario"):
        return "Rol inválido"
    if data.get("tipo_usuario") not in (None, "nacional", "provincial"):
        return "Tipo de usuario inválido"
    password = str(data.get("password", ""))
    if password and len(password) < 8:
        return "La contraseña debe tener al menos 8 caracteres"
    return None


def require_admin(view_func):
    @wraps(view_func)
    def wrapper(*args, **kwargs):
        if getattr(g, "user", {}).get("rol") != "administrador":
            return _json_error("Se requieren permisos de administrador", 403)
        return view_func(*args, **kwargs)
    return wrapper


@auth_bp.post("/auth/login")
def login():
    data = request.get_json(silent=True) or {}
    identifier = str(data.get("usuario", "")).strip()
    password = str(data.get("password", ""))
    if not identifier or not password:
        return _json_error("Ingrese usuario y contraseña")
    user = find_user_for_login(identifier)
    if not user or not check_password_hash(user["password_hash"], password):
        return _json_error("Usuario o contraseña incorrectos", 401)
    if not user["activo"]:
        return _json_error("El usuario se encuentra inactivo", 403)
    token = create_token(user)
    if not token:
        return _json_error("JWT_SECRET no está configurado en el servidor", 500)
    return jsonify({"token": token, "user": _user_payload(user)})


@auth_bp.get("/auth/me")
def me():
    return jsonify({"user": _user_payload(g.user)})


@auth_bp.post("/auth/change-password")
def change_own_password():
    data = request.get_json(silent=True) or {}
    password = str(data.get("password", ""))
    if len(password) < 8:
        return _json_error("La contraseña debe tener al menos 8 caracteres")
    user = change_password(g.user["id"], password)
    token = create_token(user)
    return jsonify({"message": "Contraseña actualizada", "token": token, "user": _user_payload(user)})


@auth_bp.get("/admin/users")
@require_admin
def users_index():
    return jsonify({"items": [_user_payload(user) for user in list_users()]})


@auth_bp.post("/admin/users")
@require_admin
def users_create():
    data = request.get_json(silent=True) or {}
    validation = _validate_user(data)
    if validation:
        return _json_error(validation)
    try:
        user, temporary_password = create_user(data)
    except IntegrityError:
        return _json_error("El usuario o correo ya se encuentra registrado", 409)
    return jsonify({
        "message": "Usuario creado",
        "user": _user_payload(user),
        "temporary_password": temporary_password,
    }), 201


@auth_bp.put("/admin/users/<int:user_id>")
@require_admin
def users_update(user_id):
    data = request.get_json(silent=True) or {}
    validation = _validate_user(data, partial=True)
    if validation:
        return _json_error(validation)
    current = get_user(user_id)
    if not current:
        return _json_error("Usuario no encontrado", 404)
    removes_last_admin = current["rol"] == "administrador" and current["activo"] and (
        data.get("rol", current["rol"]) != "administrador" or data.get("activo", True) is False
    )
    if removes_last_admin and active_admin_count(exclude_user_id=user_id) == 0:
        return _json_error("Debe existir al menos un administrador activo", 409)
    try:
        user = update_user(user_id, data)
    except IntegrityError:
        return _json_error("El usuario o correo ya se encuentra registrado", 409)
    return jsonify({"message": "Usuario actualizado", "user": _user_payload(user)})


@auth_bp.post("/admin/users/<int:user_id>/reset-password")
@require_admin
def users_reset_password(user_id):
    user, temporary_password = reset_password(user_id)
    if not user:
        return _json_error("Usuario no encontrado", 404)
    return jsonify({
        "message": "Contraseña restablecida",
        "user": _user_payload(user),
        "temporary_password": temporary_password,
    })


@auth_bp.delete("/admin/users/<int:user_id>")
@require_admin
def users_delete(user_id):
    if int(g.user["id"]) == user_id:
        return _json_error("No puede eliminar su propio usuario", 409)
    user = get_user(user_id)
    if not user:
        return _json_error("Usuario no encontrado", 404)
    if user["rol"] == "administrador" and user["activo"] and active_admin_count(exclude_user_id=user_id) == 0:
        return _json_error("Debe existir al menos un administrador activo", 409)
    delete_user(user_id)
    return jsonify({"message": "Usuario eliminado"})

