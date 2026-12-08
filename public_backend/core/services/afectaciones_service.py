import pymysql

from ..extensions import get_db_connection


class AfectacionesServiceError(Exception):
    def __init__(self, message, details=None):
        super().__init__(message)
        self.details = details or {}


def _run_query(query, params=None):
    connection = get_db_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute(query, params or [])
            return cursor.fetchall()
    finally:
        connection.close()


def _run_query_sets(query, params=None):
    """Devuelve todos los conjuntos de resultados de un CALL (lista de listas de filas)."""
    connection = get_db_connection()
    try:
        with connection.cursor() as cursor:
            cursor.execute(query, params or [])
            result_sets = []
            while True:
                if cursor.description:
                    result_sets.append(cursor.fetchall())
                if not cursor.nextset():
                    break
            return result_sets
    finally:
        connection.close()


def _run_sitrep_procedure_with_detail(suffix, params, provincia_id=None):
    """SP de asistencia humanitaria: el 1er conjunto son las filas y el 2do trae una
    sola fila con "Detalle Otros" (qué comprende la categoría Otros)."""
    scope = "Prov" if provincia_id is not None else "Nac"
    procedure_params = [*params, *([provincia_id] if provincia_id is not None else [])]
    placeholders = ", ".join(["%s"] * len(procedure_params))
    result_sets = _run_query_sets(
        f"CALL dmeva.`spSitRep{scope}-{suffix}`({placeholders})",
        procedure_params,
    )
    rows = result_sets[0] if result_sets else []
    detail_rows = result_sets[1] if len(result_sets) > 1 else []
    detail = ""
    if detail_rows:
        detail = str(next(iter(detail_rows[0].values()), "") or "").strip()
    return rows, detail


def _filter_by_provincia(rows, provincia_id):
    if provincia_id is None:
        return rows
    return [row for row in rows if str(row.get("ProvinciaID")) == str(provincia_id)]


def _run_sitrep_procedure(suffix, params, provincia_id=None):
    """Usa el SP nacional o su homólogo provincial con ProvinciaID al final."""
    scope = "Prov" if provincia_id is not None else "Nac"
    procedure_params = [*params, *([provincia_id] if provincia_id is not None else [])]
    placeholders = ", ".join(["%s"] * len(procedure_params))
    return _run_query(
        f"CALL dmeva.`spSitRep{scope}-{suffix}`({placeholders})",
        procedure_params,
    )


def test_db_connection():
    try:
        rows = _run_query("SELECT 1 AS ok")
        return rows[0] if rows else {"ok": 1}
    except pymysql.MySQLError as db_error:
        details = {"mysql_error": str(db_error)}
        raise AfectacionesServiceError("Database connection failed", details=details) from db_error
    except Exception as error:
        details = {"error": str(error)}
        raise AfectacionesServiceError("Unexpected service error", details=details) from error


def get_eventos_por_lluvias(desde, hasta, provincia_id=None):
    try:
        rows = _run_sitrep_procedure("Lluvias-Afec", [desde, hasta], provincia_id)
        return sorted(rows, key=lambda row: row.get("NumeroEventos") or 0, reverse=True)
    except pymysql.MySQLError as db_error:
        details = {
            "mysql_error": str(db_error),
            "desde": desde,
            "hasta": hasta,
            "provincia_id": provincia_id,
        }
        raise AfectacionesServiceError("Database query failed", details=details) from db_error


def get_eventos_por_lluvias_provincial(desde, hasta, provincia_id):
    try:
        rows = _run_query(
            "CALL dmeva.`spSitRepProv-Lluvias-Afec`(%s, %s, %s)",
            [desde, hasta, provincia_id],
        )
        return sorted(rows, key=lambda row: row.get("NumeroEventos") or 0, reverse=True)
    except pymysql.MySQLError as db_error:
        details = {
            "mysql_error": str(db_error),
            "desde": desde,
            "hasta": hasta,
            "provincia_id": provincia_id,
        }
        raise AfectacionesServiceError("Database query failed", details=details) from db_error


def get_eventos_no_por_lluvias(provincia_id=None):
    query = "SELECT * FROM dmeva.`RED-M-2026-Sitrep-EventosNoPorLluvias 2026+`"
    params = []
    if provincia_id is not None:
        query += " WHERE ProvinciaID = %s"
        params.append(provincia_id)

    try:
        return _run_query(query, params)
    except pymysql.MySQLError as db_error:
        details = {"mysql_error": str(db_error), "provincia_id": provincia_id}
        raise AfectacionesServiceError("Database query failed", details=details) from db_error


def get_eventos_por_incendios(provincia_id=None):
    query = "SELECT * FROM dmeva.`RED-M-2026-Sitrep-EventosPorIncendiosForestales 2026+`"
    params = []
    if provincia_id is not None:
        query += " WHERE ProvinciaID = %s"
        params.append(provincia_id)

    try:
        return _run_query(query, params)
    except pymysql.MySQLError as db_error:
        details = {"mysql_error": str(db_error), "provincia_id": provincia_id}
        raise AfectacionesServiceError("Database query failed", details=details) from db_error


def get_eventos_por_tipo_lluvias(desde, hasta, provincia_id=None):
    try:
        return _run_sitrep_procedure("Lluvias-TipoEvento", [desde, hasta], provincia_id)
    except pymysql.MySQLError as db_error:
        details = {
            "mysql_error": str(db_error),
            "desde": desde,
            "hasta": hasta,
            "provincia_id": provincia_id,
        }
        raise AfectacionesServiceError("Database query failed", details=details) from db_error


def get_eventos_por_tipo_lluvias_provincial(desde, hasta, provincia_id):
    try:
        return _run_query(
            "CALL dmeva.`spSitRepProv-Lluvias-TipoEvento`(%s, %s, %s)",
            [desde, hasta, provincia_id],
        )
    except pymysql.MySQLError as db_error:
        details = {
            "mysql_error": str(db_error),
            "desde": desde,
            "hasta": hasta,
            "provincia_id": provincia_id,
        }
        raise AfectacionesServiceError("Database query failed", details=details) from db_error


def get_asistencia_humanitaria_por_lluvias(desde, hasta, provincia_id=None):
    try:
        return _run_sitrep_procedure_with_detail("Lluvias-AHS", [desde, hasta], provincia_id)
    except pymysql.MySQLError as db_error:
        details = {
            "mysql_error": str(db_error),
            "desde": desde,
            "hasta": hasta,
            "provincia_id": provincia_id,
        }
        raise AfectacionesServiceError("Database query failed", details=details) from db_error


def get_eventos_por_lluvias_lluvias_total_por_dpa(desde, hasta, provincia_id=None):
    try:
        return _run_sitrep_procedure("Lluvias-TotalDPA", [desde, hasta], provincia_id)
    except pymysql.MySQLError as db_error:
        details = {"mysql_error": str(db_error), "desde": desde, "hasta": hasta}
        raise AfectacionesServiceError("Database query failed", details=details) from db_error


def get_alojamientos_temporales_abiertos_por_lluvias(desde, hasta, provincia_id=None):
    try:
        return _run_sitrep_procedure("Lluvias-ATA", [desde, hasta], provincia_id)
    except pymysql.MySQLError as db_error:
        details = {"mysql_error": str(db_error), "desde": desde, "hasta": hasta}
        raise AfectacionesServiceError("Database query failed", details=details) from db_error


def get_alojamientos_temporales_cerrados_por_lluvias(desde, hasta, provincia_id=None):
    try:
        return _run_sitrep_procedure("Lluvias-ATC", [desde, hasta], provincia_id)
    except pymysql.MySQLError as db_error:
        details = {"mysql_error": str(db_error), "desde": desde, "hasta": hasta}
        raise AfectacionesServiceError("Database query failed", details=details) from db_error


def get_alojamientos_temporales_implementados_por_lluvias(desde, hasta, provincia_id=None):
    try:
        return _run_sitrep_procedure("Lluvias-ATI", [desde, hasta, ""], provincia_id)
    except pymysql.MySQLError as db_error:
        details = {"mysql_error": str(db_error), "desde": desde, "hasta": hasta}
        raise AfectacionesServiceError("Database query failed", details=details) from db_error


def get_eventos_por_lluvias_km_vias_por_categoria(desde, hasta, provincia_id=None):
    try:
        return _run_sitrep_procedure("Lluvias-KMViasCtg", [desde, hasta], provincia_id)
    except pymysql.MySQLError as db_error:
        details = {"mysql_error": str(db_error), "desde": desde, "hasta": hasta}
        raise AfectacionesServiceError("Database query failed", details=details) from db_error




def get_asistencia_humanitaria_por_lluvias_SNDGIRD(desde, hasta, provincia_id=None):
    try:
        return _run_sitrep_procedure_with_detail("Lluvias-AHT", [desde, hasta], provincia_id)
    except pymysql.MySQLError as db_error:
        details = {
            "mysql_error": str(db_error),
            "desde": desde,
            "hasta": hasta,
            "provincia_id": provincia_id,
        }
        raise AfectacionesServiceError("Database query failed", details=details) from db_error


def get_bonos_por_lluvias(desde, hasta, provincia_id=None):
    """Bonos del MTDH (spSitRepNac/Prov-Lluvias-Bonos): devuelve (filas, detalle)."""
    try:
        return _run_sitrep_procedure_with_detail("Lluvias-Bonos", [desde, hasta], provincia_id)
    except pymysql.MySQLError as db_error:
        details = {
            "mysql_error": str(db_error),
            "desde": desde,
            "hasta": hasta,
            "provincia_id": provincia_id,
        }
        raise AfectacionesServiceError("Database query failed", details=details) from db_error


def get_personas_fallecidas_por_lluvias(desde, hasta, provincia_id=None):
    try:
        return _run_sitrep_procedure("Lluvias-Fallecidos", [desde, hasta], provincia_id)
    except pymysql.MySQLError as db_error:
        details = {
            "mysql_error": str(db_error),
            "desde": desde,
            "hasta": hasta,
            "provincia_id": provincia_id,
        }
        raise AfectacionesServiceError("Database query failed", details=details) from db_error
    
def get_eventos_lluvias_total_por_mes(desde, hasta, provincia_id=None):
    try:
        return _run_sitrep_procedure("Lluvias-Meses", [desde, hasta], provincia_id)
    except pymysql.MySQLError as db_error:
        details = {"mysql_error": str(db_error), "desde": desde, "hasta": hasta}
        raise AfectacionesServiceError("Database query failed", details=details) from db_error


def get_cuerpos_hidricos_por_estado(estado, provincia_id=None):
    try:
        return _run_sitrep_procedure("Lluvias-Cuerpos-Hidricos", [estado], provincia_id)
    except pymysql.MySQLError as db_error:
        details = {"mysql_error": str(db_error), "estado": estado}
        raise AfectacionesServiceError("Database query failed", details=details) from db_error


def get_niveles_alerta_por_lluvias(desde, hasta, provincia_id=None):
    try:
        categorias = "El Niño, Época Lluviosa" if provincia_id is not None else "El Niño"
        return _run_sitrep_procedure("Lluvias-NivelAlerta", [desde, hasta, categorias], provincia_id)
    except pymysql.MySQLError as db_error:
        details = {"mysql_error": str(db_error), "desde": desde, "hasta": hasta}
        raise AfectacionesServiceError("Database query failed", details=details) from db_error


def get_declaratorias_emergencia_por_lluvias(desde, hasta, provincia_id=None):
    try:
        categorias = "El Niño, Época Lluviosa" if provincia_id is not None else "El Niño"
        return _run_sitrep_procedure("Lluvias-Emergencia", [desde, hasta, categorias], provincia_id)
    except pymysql.MySQLError as db_error:
        details = {"mysql_error": str(db_error), "desde": desde, "hasta": hasta}
        raise AfectacionesServiceError("Database query failed", details=details) from db_error


def get_coes_por_lluvias(desde, hasta, nivel, provincia_id=None):
    niveles_permitidos = {"COE-N", "COE-P", "COE-M", "COE Parroquial"}
    if nivel not in niveles_permitidos:
        raise AfectacionesServiceError(
            "Invalid COE level",
            details={"nivel": nivel, "allowed": sorted(niveles_permitidos)},
        )

    try:
        return _run_sitrep_procedure(
            "Lluvias-COE",
            [desde, hasta, nivel, "El Niño, Época Lluviosa"],
            provincia_id,
        )
    except pymysql.MySQLError as db_error:
        details = {
            "mysql_error": str(db_error),
            "desde": desde,
            "hasta": hasta,
            "nivel": nivel,
        }
        raise AfectacionesServiceError("Database query failed", details=details) from db_error


def get_eventos_alto_impacto_por_lluvias(desde, hasta, cantidad=None, provincia_id=None):
    query_limit = cantidad if cantidad is not None else 2147483647
    try:
        return _run_sitrep_procedure("Lluvias-Detalle", [desde, hasta, query_limit], provincia_id)
    except pymysql.MySQLError as db_error:
        details = {
            "mysql_error": str(db_error),
            "desde": desde,
            "hasta": hasta,
            "cantidad": cantidad,
        }
        raise AfectacionesServiceError("Database query failed", details=details) from db_error


def get_eventos_alto_impacto_detalle2_provincial(desde, hasta, cantidad, provincia_id):
    try:
        return _run_sitrep_procedure(
            "Lluvias-Detalle2",
            [desde, hasta, cantidad],
            provincia_id,
        )
    except pymysql.MySQLError as db_error:
        details = {
            "mysql_error": str(db_error),
            "desde": desde,
            "hasta": hasta,
            "cantidad": cantidad,
            "provincia_id": provincia_id,
        }
        raise AfectacionesServiceError("Database query failed", details=details) from db_error


def get_asistencia_humanitaria_evento_provincial(
    desde, hasta, donante, provincia_id
):
    try:
        return _run_sitrep_procedure(
            "Lluvias-AH-Evento",
            [desde, hasta, donante],
            provincia_id,
        )
    except pymysql.MySQLError as db_error:
        details = {
            "mysql_error": str(db_error),
            "desde": desde,
            "hasta": hasta,
            "donante": donante,
            "provincia_id": provincia_id,
        }
        raise AfectacionesServiceError("Database query failed", details=details) from db_error


def get_actividades_evento_por_lluvias(evento_adverso_id, provincia_id=None):
    try:
        return _run_sitrep_procedure("Lluvias-Actividades", [evento_adverso_id], provincia_id)
    except pymysql.MySQLError as db_error:
        details = {
            "mysql_error": str(db_error),
            "evento_adverso_id": evento_adverso_id,
        }
        raise AfectacionesServiceError("Database query failed", details=details) from db_error
