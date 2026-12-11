"""Servicio del SITREP cantonal: usa los SP dmeva.`spSitRepCant-*`.

Todos reciben sus parámetros propios seguidos de p_provincia y p_canton
(ID del cantón dentro de la provincia, tabla dmeva.canton). Es independiente
de afectaciones_service (SITREP nacional y provincial).
"""

import pymysql

from ..extensions import get_db_connection


class CantonalServiceError(Exception):
    def __init__(self, message, details=None):
        super().__init__(message)
        self.details = details or {}


def _result_sets(query, params=None):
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


def _call(suffix, params, provincia_id, canton_id):
    procedure_params = [*params, provincia_id, canton_id]
    placeholders = ", ".join(["%s"] * len(procedure_params))
    query = f"CALL dmeva.`spSitRepCant-{suffix}`({placeholders})"
    try:
        return _result_sets(query, procedure_params)
    except pymysql.MySQLError as db_error:
        raise CantonalServiceError(
            "Database query failed",
            details={
                "mysql_error": str(db_error),
                "procedure": f"spSitRepCant-{suffix}",
                "params": [str(value) for value in params],
                "provincia_id": provincia_id,
                "canton_id": canton_id,
            },
        ) from db_error


def run_rows(suffix, params, provincia_id, canton_id):
    """Primer conjunto de resultados del SP."""
    result_sets = _call(suffix, params, provincia_id, canton_id)
    return result_sets[0] if result_sets else []


def run_rows_with_detail(suffix, params, provincia_id, canton_id):
    """SP con 2do conjunto de una fila de detalle (Otros / Bonos)."""
    result_sets = _call(suffix, params, provincia_id, canton_id)
    rows = result_sets[0] if result_sets else []
    detail_rows = result_sets[1] if len(result_sets) > 1 else []
    detail = ""
    if detail_rows:
        detail = str(next(iter(detail_rows[0].values()), "") or "").strip()
    return rows, detail


def _last_segment(name):
    return str(name or "").split("/")[-1].strip()


def get_cantones(provincia_id):
    try:
        rows = _result_sets(
            "SELECT CantonID, Nombre FROM dmeva.vw_sitrep_cantones WHERE ProvinciaID = %s",
            [provincia_id],
        )
    except pymysql.MySQLError as db_error:
        raise CantonalServiceError(
            "Database query failed",
            details={"mysql_error": str(db_error), "provincia_id": provincia_id},
        ) from db_error
    items = [
        {"CantonID": row["CantonID"], "Canton": _last_segment(row["Nombre"])}
        for row in (rows[0] if rows else [])
    ]
    return sorted(items, key=lambda item: item["Canton"])


def get_parroquias(provincia_id, canton_id):
    try:
        rows = _result_sets(
            "SELECT ParroquiaID, Nombre FROM dmeva.vw_sitrep_parroquias"
            " WHERE ProvinciaID = %s AND CantonID = %s",
            [provincia_id, canton_id],
        )
    except pymysql.MySQLError as db_error:
        raise CantonalServiceError(
            "Database query failed",
            details={
                "mysql_error": str(db_error),
                "provincia_id": provincia_id,
                "canton_id": canton_id,
            },
        ) from db_error
    items = [
        {"ParroquiaID": row["ParroquiaID"], "Parroquia": _last_segment(row["Nombre"])}
        for row in (rows[0] if rows else [])
    ]
    return sorted(items, key=lambda item: item["Parroquia"])
