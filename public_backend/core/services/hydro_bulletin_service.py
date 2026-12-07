"""Boletines del INAMHI ingresados manualmente (PostgreSQL de autenticación)."""

from psycopg2.extras import Json

from ..extensions import get_auth_db_connection


_table_ready = False


def initialize_hydro_bulletin_table():
    global _table_ready
    connection = get_auth_db_connection()
    try:
        with connection, connection.cursor() as cursor:
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS boletines_inamhi (
                    id BIGSERIAL PRIMARY KEY,
                    titulo VARCHAR(200) NOT NULL,
                    amenaza VARCHAR(200) NOT NULL DEFAULT '',
                    vigencia TEXT NOT NULL DEFAULT '',
                    datos JSONB NOT NULL,
                    creado_por BIGINT REFERENCES users(id) ON DELETE SET NULL,
                    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
                )
            """)
            cursor.execute("""
                CREATE INDEX IF NOT EXISTS boletines_inamhi_creado_en_idx
                ON boletines_inamhi (creado_en DESC)
            """)
        _table_ready = True
    finally:
        connection.close()


def _ensure_table():
    if not _table_ready:
        initialize_hydro_bulletin_table()


def list_hydro_bulletins(limit=100):
    _ensure_table()
    connection = get_auth_db_connection()
    try:
        with connection, connection.cursor() as cursor:
            cursor.execute("""
                SELECT b.id, b.titulo, b.amenaza, b.vigencia, b.creado_en,
                       u.nombre_usuario AS creado_por
                FROM boletines_inamhi b
                LEFT JOIN users u ON u.id = b.creado_por
                ORDER BY b.creado_en DESC, b.id DESC
                LIMIT %s
            """, (limit,))
            return [dict(row) for row in cursor.fetchall()]
    finally:
        connection.close()


def get_hydro_bulletin(bulletin_id):
    _ensure_table()
    connection = get_auth_db_connection()
    try:
        with connection, connection.cursor() as cursor:
            cursor.execute("""
                SELECT b.id, b.titulo, b.amenaza, b.vigencia, b.datos, b.creado_en,
                       u.nombre_usuario AS creado_por
                FROM boletines_inamhi b
                LEFT JOIN users u ON u.id = b.creado_por
                WHERE b.id = %s
            """, (bulletin_id,))
            row = cursor.fetchone()
            return dict(row) if row else None
    finally:
        connection.close()


def create_hydro_bulletin(datos, user_id):
    _ensure_table()
    connection = get_auth_db_connection()
    try:
        with connection, connection.cursor() as cursor:
            cursor.execute("""
                INSERT INTO boletines_inamhi (titulo, amenaza, vigencia, datos, creado_por)
                VALUES (%s, %s, %s, %s, %s)
                RETURNING id, titulo, amenaza, vigencia, creado_en
            """, (
                str(datos.get("title", "")).strip()[:200],
                str(datos.get("threat", "")).strip()[:200],
                str(datos.get("validity", "")).strip(),
                Json(datos),
                user_id,
            ))
            return dict(cursor.fetchone())
    finally:
        connection.close()


def update_hydro_bulletin(bulletin_id, datos):
    _ensure_table()
    connection = get_auth_db_connection()
    try:
        with connection, connection.cursor() as cursor:
            cursor.execute("""
                UPDATE boletines_inamhi
                SET titulo = %s, amenaza = %s, vigencia = %s, datos = %s
                WHERE id = %s
                RETURNING id, titulo, amenaza, vigencia, creado_en
            """, (
                str(datos.get("title", "")).strip()[:200],
                str(datos.get("threat", "")).strip()[:200],
                str(datos.get("validity", "")).strip(),
                Json(datos),
                bulletin_id,
            ))
            row = cursor.fetchone()
            return dict(row) if row else None
    finally:
        connection.close()


def delete_hydro_bulletin(bulletin_id):
    _ensure_table()
    connection = get_auth_db_connection()
    try:
        with connection, connection.cursor() as cursor:
            cursor.execute("DELETE FROM boletines_inamhi WHERE id = %s", (bulletin_id,))
            return cursor.rowcount > 0
    finally:
        connection.close()
