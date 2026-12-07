import json

from flask import Blueprint, current_app, g, jsonify, request

from ..services.hydro_bulletin_service import (
    create_hydro_bulletin,
    delete_hydro_bulletin,
    get_hydro_bulletin,
    list_hydro_bulletins,
    update_hydro_bulletin,
)
from .auth import require_admin


hydro_bulletins_bp = Blueprint("hydro_bulletins", __name__, url_prefix="/api/hydro-bulletins")

MAX_BULLETIN_BYTES = 12 * 1024 * 1024
TEXT_FIELDS = ("title", "threat", "validity", "text", "tableTitle", "footnote", "alertColor")


def _serialize(row):
    if not row:
        return None
    result = dict(row)
    if result.get("creado_en") is not None:
        result["creado_en"] = result["creado_en"].isoformat()
    return result


def _validate(datos):
    if not isinstance(datos, dict):
        return "El boletín no tiene un formato válido"
    if not str(datos.get("title", "")).strip():
        return "El título del boletín es obligatorio"
    if any(not isinstance(datos.get(field, ""), str) for field in TEXT_FIELDS):
        return "Los campos de texto del boletín no son válidos"
    map_image = datos.get("mapImage", "")
    if not isinstance(map_image, str) or not map_image.startswith("data:image/png;base64,"):
        return "El mapa del boletín debe ser una imagen PNG"
    if not isinstance(datos.get("zones", []), list) or not isinstance(datos.get("rows", []), list):
        return "Las zonas o el cuadro de precipitación no son válidos"
    if len(json.dumps(datos)) > MAX_BULLETIN_BYTES:
        return "El boletín es demasiado grande (reduce el tamaño del mapa)"
    return None


# Consultar boletines: cualquier usuario autenticado (para elegirlo en el SITREP).
# Crear, editar y eliminar: solo administrador.
@hydro_bulletins_bp.get("")
def bulletins_index():
    try:
        items = list_hydro_bulletins()
    except Exception:
        current_app.logger.exception("No se pudieron listar los boletines del INAMHI")
        return jsonify({"error": "No se pudieron listar los boletines"}), 500
    return jsonify({"items": [_serialize(item) for item in items]})


@hydro_bulletins_bp.get("/<int:bulletin_id>")
def bulletins_show(bulletin_id):
    try:
        item = get_hydro_bulletin(bulletin_id)
    except Exception:
        current_app.logger.exception("No se pudo leer el boletín del INAMHI")
        return jsonify({"error": "No se pudo leer el boletín"}), 500
    if not item:
        return jsonify({"error": "Boletín no encontrado"}), 404
    return jsonify({"item": _serialize(item)})


@hydro_bulletins_bp.post("")
@require_admin
def bulletins_create():
    payload = request.get_json(silent=True) or {}
    datos = payload.get("datos")
    error = _validate(datos)
    if error:
        return jsonify({"error": error}), 400
    try:
        item = create_hydro_bulletin(datos, g.user.get("id"))
    except Exception:
        current_app.logger.exception("No se pudo guardar el boletín del INAMHI")
        return jsonify({"error": "No se pudo guardar el boletín"}), 500
    return jsonify({"message": "Boletín guardado", "item": _serialize(item)}), 201


@hydro_bulletins_bp.put("/<int:bulletin_id>")
@require_admin
def bulletins_update(bulletin_id):
    payload = request.get_json(silent=True) or {}
    datos = payload.get("datos")
    error = _validate(datos)
    if error:
        return jsonify({"error": error}), 400
    try:
        item = update_hydro_bulletin(bulletin_id, datos)
    except Exception:
        current_app.logger.exception("No se pudo actualizar el boletín del INAMHI")
        return jsonify({"error": "No se pudo actualizar el boletín"}), 500
    if not item:
        return jsonify({"error": "Boletín no encontrado"}), 404
    return jsonify({"message": "Boletín actualizado", "item": _serialize(item)})


@hydro_bulletins_bp.delete("/<int:bulletin_id>")
@require_admin
def bulletins_delete(bulletin_id):
    try:
        deleted = delete_hydro_bulletin(bulletin_id)
    except Exception:
        current_app.logger.exception("No se pudo eliminar el boletín del INAMHI")
        return jsonify({"error": "No se pudo eliminar el boletín"}), 500
    if not deleted:
        return jsonify({"error": "Boletín no encontrado"}), 404
    return jsonify({"message": "Boletín eliminado"})
