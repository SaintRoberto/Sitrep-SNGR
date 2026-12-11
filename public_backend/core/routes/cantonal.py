"""Rutas del SITREP cantonal (SP dmeva.`spSitRepCant-*`).

Todas requieren ProvinciaID y CantonID (ID del cantón dentro de la provincia).
No comparte rutas con el SITREP nacional ni el provincial.
"""

from datetime import datetime

from flask import Blueprint, current_app, jsonify, request

from ..services.cantonal_service import (
    CantonalServiceError,
    get_cantones,
    get_parroquias,
    run_rows,
    run_rows_with_detail,
)
from ..utils.auth import require_api_key

sitrep_cantonal_bp = Blueprint(
    "sitrep_cantonal", __name__, url_prefix="/api/public/sitrep-cantonal"
)

CATEGORIAS = "El Niño, Época Lluviosa"
MAX_CANTIDAD = 2147483647


class _BadRequest(Exception):
    pass


def _int_arg(name, required=True):
    raw = (request.args.get(name) or "").strip()
    if not raw:
        if required:
            raise _BadRequest(f"{name} is required")
        return None
    try:
        return int(raw)
    except ValueError as error:
        raise _BadRequest(f"{name} must be an integer") from error


def _territory():
    return _int_arg("ProvinciaID"), _int_arg("CantonID")


def _date_range():
    now = datetime.now()
    desde_raw = (request.args.get("desde") or "").strip()
    hasta_raw = (request.args.get("hasta") or "").strip()
    try:
        desde = datetime.fromisoformat(desde_raw) if desde_raw else datetime(now.year, 1, 1)
        hasta = datetime.fromisoformat(hasta_raw) if hasta_raw else now
    except ValueError as error:
        raise _BadRequest("desde and hasta must use YYYY-MM-DD or ISO datetime format") from error
    if desde.tzinfo is not None or hasta.tzinfo is not None:
        raise _BadRequest("desde and hasta must not include a timezone")
    if desde_raw and len(desde_raw) == 10:
        desde = desde.replace(hour=0, minute=0, second=0, microsecond=0)
    if hasta_raw and len(hasta_raw) == 10:
        hasta = hasta.replace(hour=23, minute=59, second=59, microsecond=999999)
    if desde > hasta:
        raise _BadRequest("desde cannot be greater than hasta")
    return desde, hasta


def _cantidad(default):
    cantidad = _int_arg("cantidad", required=False)
    if cantidad is None:
        return default
    if cantidad < 1:
        raise _BadRequest("cantidad must be greater than zero")
    return cantidad


def _ordered_json(payload):
    return current_app.response_class(
        response=current_app.json.dumps(payload, sort_keys=False),
        status=200,
        mimetype="application/json",
    )


def _handle(builder):
    try:
        return builder()
    except _BadRequest as error:
        return jsonify({"error": str(error)}), 400
    except CantonalServiceError as error:
        return jsonify({"error": "Database query failed", "details": error.details}), 500


def _dated_rows(suffix, extra_params=None):
    """SP con (desde, hasta, [extra...], provincia, canton) -> {total, items}."""
    def build():
        provincia_id, canton_id = _territory()
        desde, hasta = _date_range()
        data = run_rows(suffix, [desde, hasta, *(extra_params or [])], provincia_id, canton_id)
        return jsonify({"total": len(data), "items": data}), 200
    return _handle(build)


def _dated_rows_with_detail(suffix, detail_key):
    def build():
        provincia_id, canton_id = _territory()
        desde, hasta = _date_range()
        data, detail = run_rows_with_detail(suffix, [desde, hasta], provincia_id, canton_id)
        return _ordered_json({"total": len(data), "items": data, detail_key: detail})
    return _handle(build)


# --- Catálogos -------------------------------------------------------------

@sitrep_cantonal_bp.get("/cantones")
@require_api_key
def cantones():
    """Cantones de una provincia (ProvinciaID) para el SITREP cantonal."""
    def build():
        data = get_cantones(_int_arg("ProvinciaID"))
        return jsonify({"total": len(data), "items": data}), 200
    return _handle(build)


@sitrep_cantonal_bp.get("/parroquias")
@require_api_key
def parroquias():
    """Parroquias de un cantón (ProvinciaID, CantonID) para el SITREP cantonal."""
    def build():
        provincia_id, canton_id = _territory()
        data = get_parroquias(provincia_id, canton_id)
        return jsonify({"total": len(data), "items": data}), 200
    return _handle(build)


# --- SP spSitRepCant-Lluvias-* ----------------------------------------------

@sitrep_cantonal_bp.get("/eventos-por-lluvias")
@require_api_key
def eventos_por_lluvias():
    """spSitRepCant-Lluvias-Afec: afectaciones por parroquia."""
    def build():
        provincia_id, canton_id = _territory()
        desde, hasta = _date_range()
        data = run_rows("Lluvias-Afec", [desde, hasta], provincia_id, canton_id)
        data = sorted(data, key=lambda row: row.get("NumeroEventos") or 0, reverse=True)
        return jsonify({"total": len(data), "items": data}), 200
    return _handle(build)


@sitrep_cantonal_bp.get("/eventos-por-tipo-lluvias")
@require_api_key
def eventos_por_tipo_lluvias():
    """spSitRepCant-Lluvias-TipoEvento."""
    return _dated_rows("Lluvias-TipoEvento")


@sitrep_cantonal_bp.get("/total-por-dpa")
@require_api_key
def total_por_dpa():
    """spSitRepCant-Lluvias-TotalDPA."""
    return _dated_rows("Lluvias-TotalDPA")


@sitrep_cantonal_bp.get("/cards")
@require_api_key
def cards():
    """spSitRepCant-Lluvias-Cards."""
    return _dated_rows("Lluvias-Cards")


@sitrep_cantonal_bp.get("/asistencia-humanitaria-sngr")
@require_api_key
def asistencia_humanitaria_sngr():
    """spSitRepCant-Lluvias-AHS (+ detalleOtros)."""
    return _dated_rows_with_detail("Lluvias-AHS", "detalleOtros")


@sitrep_cantonal_bp.get("/asistencia-humanitaria-sndgird")
@require_api_key
def asistencia_humanitaria_sndgird():
    """spSitRepCant-Lluvias-AHT (+ detalleOtros)."""
    return _dated_rows_with_detail("Lluvias-AHT", "detalleOtros")


@sitrep_cantonal_bp.get("/bonos")
@require_api_key
def bonos():
    """spSitRepCant-Lluvias-Bonos (+ detalleBonos)."""
    return _dated_rows_with_detail("Lluvias-Bonos", "detalleBonos")


@sitrep_cantonal_bp.get("/alojamientos-abiertos")
@require_api_key
def alojamientos_abiertos():
    """spSitRepCant-Lluvias-ATA."""
    return _dated_rows("Lluvias-ATA")


@sitrep_cantonal_bp.get("/alojamientos-cerrados")
@require_api_key
def alojamientos_cerrados():
    """spSitRepCant-Lluvias-ATC."""
    return _dated_rows("Lluvias-ATC")


@sitrep_cantonal_bp.get("/alojamientos-implementados")
@require_api_key
def alojamientos_implementados():
    """spSitRepCant-Lluvias-ATI."""
    return _dated_rows("Lluvias-ATI", [""])


@sitrep_cantonal_bp.get("/personas-fallecidas")
@require_api_key
def personas_fallecidas():
    """spSitRepCant-Lluvias-Fallecidos."""
    return _dated_rows("Lluvias-Fallecidos")


@sitrep_cantonal_bp.get("/km-vias-por-categoria")
@require_api_key
def km_vias_por_categoria():
    """spSitRepCant-Lluvias-KMViasCtg."""
    return _dated_rows("Lluvias-KMViasCtg")


@sitrep_cantonal_bp.get("/total-por-mes")
@require_api_key
def total_por_mes():
    """spSitRepCant-Lluvias-Meses."""
    return _dated_rows("Lluvias-Meses")


def _cuerpos_hidricos(estado):
    def build():
        provincia_id, canton_id = _territory()
        data = run_rows("Lluvias-Cuerpos-Hidricos", [estado], provincia_id, canton_id)
        return jsonify({"total": len(data), "items": data}), 200
    return _handle(build)


@sitrep_cantonal_bp.get("/cuerpos-hidricos-desbordados")
@require_api_key
def cuerpos_hidricos_desbordados():
    """spSitRepCant-Lluvias-Cuerpos-Hidricos (Desbordado)."""
    return _cuerpos_hidricos("Desbordado")


@sitrep_cantonal_bp.get("/cuerpos-hidricos-tendencia")
@require_api_key
def cuerpos_hidricos_tendencia():
    """spSitRepCant-Lluvias-Cuerpos-Hidricos (Con tendencia a aumentar de nivel)."""
    return _cuerpos_hidricos("Con tendencia a aumentar de nivel")


@sitrep_cantonal_bp.get("/niveles-alerta")
@require_api_key
def niveles_alerta():
    """spSitRepCant-Lluvias-NivelAlerta."""
    return _dated_rows("Lluvias-NivelAlerta", [CATEGORIAS])


@sitrep_cantonal_bp.get("/declaratorias-emergencia")
@require_api_key
def declaratorias_emergencia():
    """spSitRepCant-Lluvias-Emergencia."""
    return _dated_rows("Lluvias-Emergencia", [CATEGORIAS])


@sitrep_cantonal_bp.get("/coes")
@require_api_key
def coes():
    """spSitRepCant-Lluvias-COE (tipo: COE-N, COE-P, COE-M o COE Parroquial)."""
    niveles = {
        "COE-N": "COE-N",
        "COE-P": "COE-P",
        "COE-M": "COE-M",
        "COE PARROQUIAL": "COE Parroquial",
    }
    nivel = niveles.get((request.args.get("tipo") or "").strip().upper())
    if nivel is None:
        return jsonify({"error": "tipo must be one of COE-N, COE-P, COE-M or COE Parroquial"}), 400

    def build():
        provincia_id, canton_id = _territory()
        desde, hasta = _date_range()
        data = run_rows("Lluvias-COE", [desde, hasta, nivel, CATEGORIAS], provincia_id, canton_id)
        return jsonify({"tipo": nivel, "total": len(data), "items": data}), 200
    return _handle(build)


@sitrep_cantonal_bp.get("/eventos-alto-impacto")
@require_api_key
def eventos_alto_impacto():
    """spSitRepCant-Lluvias-Detalle."""
    def build():
        provincia_id, canton_id = _territory()
        desde, hasta = _date_range()
        cantidad = _cantidad(None)
        data = run_rows(
            "Lluvias-Detalle",
            [desde, hasta, cantidad if cantidad is not None else MAX_CANTIDAD],
            provincia_id,
            canton_id,
        )
        return jsonify({"cantidad": cantidad, "total": len(data), "items": data}), 200
    return _handle(build)


@sitrep_cantonal_bp.get("/detalle2")
@require_api_key
def detalle2():
    """spSitRepCant-Lluvias-Detalle2."""
    def build():
        provincia_id, canton_id = _territory()
        desde, hasta = _date_range()
        cantidad = _cantidad(15)
        data = run_rows("Lluvias-Detalle2", [desde, hasta, cantidad], provincia_id, canton_id)
        return jsonify({"cantidad": cantidad, "total": len(data), "items": data}), 200
    return _handle(build)


@sitrep_cantonal_bp.get("/asistencia-evento")
@require_api_key
def asistencia_evento():
    """spSitRepCant-Lluvias-AH-Evento."""
    def build():
        provincia_id, canton_id = _territory()
        desde, hasta = _date_range()
        donante = (request.args.get("donante") or "SNGR").strip()
        if not donante or len(donante) > 10:
            raise _BadRequest("donante is required and must contain at most 10 characters")
        data = run_rows("Lluvias-AH-Evento", [desde, hasta, donante], provincia_id, canton_id)
        return jsonify({"donante": donante, "total": len(data), "items": data}), 200
    return _handle(build)


@sitrep_cantonal_bp.get("/eventos-alto-impacto/<int:evento_adverso_id>/actividades")
@require_api_key
def actividades_evento(evento_adverso_id):
    """spSitRepCant-Lluvias-Actividades."""
    def build():
        if evento_adverso_id < 1:
            raise _BadRequest("evento_adverso_id must be greater than zero")
        provincia_id, canton_id = _territory()
        data = run_rows("Lluvias-Actividades", [evento_adverso_id], provincia_id, canton_id)
        return jsonify({"evento_adverso_id": evento_adverso_id, "total": len(data), "items": data}), 200
    return _handle(build)
