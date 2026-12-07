import secrets
import string

from werkzeug.security import generate_password_hash

from ..extensions import get_auth_db_connection


USER_FIELDS = """
    id, nombre, apellido, nombre_usuario, correo, rol, tipo_usuario, activo,
    debe_cambiar_password, token_version, creado_en, actualizado_en
"""


def _temporary_password(length=14):
    alphabet = string.ascii_letters + string.digits + "!@#$%"
    while True:
        password = "".join(secrets.choice(alphabet) for _ in range(length))
        if (any(char.islower() for char in password)
                and any(char.isupper() for char in password)
                and any(char.isdigit() for char in password)):
            return password


def initialize_auth_database(config=None):
    with get_auth_db_connection() as connection:
        with connection.cursor() as cursor:
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS users (
                    id BIGSERIAL PRIMARY KEY,
                    nombre VARCHAR(100) NOT NULL,
                    apellido VARCHAR(100) NOT NULL,
                    nombre_usuario VARCHAR(80) NOT NULL,
                    password_hash TEXT NOT NULL,
                    correo VARCHAR(255) NOT NULL,
                    rol VARCHAR(20) NOT NULL DEFAULT 'usuario'
                        CHECK (rol IN ('administrador', 'usuario')),
                    tipo_usuario VARCHAR(20) NOT NULL DEFAULT 'nacional'
                        CHECK (tipo_usuario IN ('nacional', 'provincial')),
                    activo BOOLEAN NOT NULL DEFAULT TRUE,
                    debe_cambiar_password BOOLEAN NOT NULL DEFAULT FALSE,
                    token_version INTEGER NOT NULL DEFAULT 0,
                    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
                )
            """)
            # Bases creadas antes del campo: los usuarios existentes quedan como nacionales.
            cursor.execute("""
                ALTER TABLE users ADD COLUMN IF NOT EXISTS tipo_usuario VARCHAR(20) NOT NULL DEFAULT 'nacional'
                    CHECK (tipo_usuario IN ('nacional', 'provincial'))
            """)
            cursor.execute("""
                CREATE UNIQUE INDEX IF NOT EXISTS users_nombre_usuario_lower_uq
                ON users (LOWER(nombre_usuario))
            """)
            cursor.execute("""
                CREATE UNIQUE INDEX IF NOT EXISTS users_correo_lower_uq
                ON users (LOWER(correo))
            """)

            if config:
                username = str(config.get("AUTH_BOOTSTRAP_ADMIN_USERNAME", "")).strip()
                password = str(config.get("AUTH_BOOTSTRAP_ADMIN_PASSWORD", ""))
                email = str(config.get("AUTH_BOOTSTRAP_ADMIN_EMAIL", "")).strip().lower()
                if username and password and email:
                    cursor.execute("SELECT COUNT(*) AS total FROM users")
                    if int(cursor.fetchone()["total"]) == 0:
                        cursor.execute("""
                            INSERT INTO users (
                                nombre, apellido, nombre_usuario, password_hash,
                                correo, rol, activo, debe_cambiar_password
                            ) VALUES (%s, %s, %s, %s, %s, 'administrador', TRUE, FALSE)
                        """, (
                            str(config.get("AUTH_BOOTSTRAP_ADMIN_NAME", "Administrador")).strip(),
                            str(config.get("AUTH_BOOTSTRAP_ADMIN_LAST_NAME", "Sistema")).strip(),
                            username,
                            generate_password_hash(password),
                            email,
                        ))


def list_users():
    with get_auth_db_connection() as connection:
        with connection.cursor() as cursor:
            cursor.execute(f"SELECT {USER_FIELDS} FROM users ORDER BY nombre, apellido, id")
            return [dict(row) for row in cursor.fetchall()]


def find_user_for_login(identifier):
    with get_auth_db_connection() as connection:
        with connection.cursor() as cursor:
            cursor.execute(f"""
                SELECT {USER_FIELDS}, password_hash
                FROM users
                WHERE LOWER(nombre_usuario) = LOWER(%s) OR LOWER(correo) = LOWER(%s)
                LIMIT 1
            """, (identifier, identifier))
            row = cursor.fetchone()
            return dict(row) if row else None


def get_user(user_id):
    with get_auth_db_connection() as connection:
        with connection.cursor() as cursor:
            cursor.execute(f"SELECT {USER_FIELDS} FROM users WHERE id = %s", (user_id,))
            row = cursor.fetchone()
            return dict(row) if row else None


def get_user_auth_state(user_id):
    if not user_id:
        return None
    with get_auth_db_connection() as connection:
        with connection.cursor() as cursor:
            cursor.execute("""
                SELECT id, nombre, apellido, nombre_usuario, correo, rol, tipo_usuario, activo,
                       debe_cambiar_password, token_version
                FROM users WHERE id = %s
            """, (user_id,))
            return cursor.fetchone()


def create_user(data):
    supplied_password = str(data.get("password", ""))
    password = supplied_password or _temporary_password()
    with get_auth_db_connection() as connection:
        with connection.cursor() as cursor:
            cursor.execute(f"""
                INSERT INTO users (
                    nombre, apellido, nombre_usuario, password_hash, correo,
                    rol, tipo_usuario, activo, debe_cambiar_password
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, TRUE)
                RETURNING {USER_FIELDS}
            """, (
                data["nombre"], data["apellido"], data["nombre_usuario"],
                generate_password_hash(password), data["correo"].lower(),
                data.get("rol", "usuario"), data.get("tipo_usuario", "nacional"),
                bool(data.get("activo", True)),
            ))
            return dict(cursor.fetchone()), password


def update_user(user_id, data):
    allowed = {
        "nombre": "nombre", "apellido": "apellido",
        "nombre_usuario": "nombre_usuario", "correo": "correo",
        "rol": "rol", "tipo_usuario": "tipo_usuario", "activo": "activo",
    }
    assignments = []
    values = []
    for field, column in allowed.items():
        if field not in data:
            continue
        value = data[field]
        if field == "correo":
            value = str(value).lower()
        assignments.append(f"{column} = %s")
        values.append(value)
    if not assignments:
        return get_user(user_id)
    assignments.append("actualizado_en = NOW()")
    values.append(user_id)
    with get_auth_db_connection() as connection:
        with connection.cursor() as cursor:
            cursor.execute(f"""
                UPDATE users SET {', '.join(assignments)} WHERE id = %s
                RETURNING {USER_FIELDS}
            """, values)
            row = cursor.fetchone()
            return dict(row) if row else None


def reset_password(user_id):
    password = _temporary_password()
    with get_auth_db_connection() as connection:
        with connection.cursor() as cursor:
            cursor.execute(f"""
                UPDATE users
                SET password_hash = %s, debe_cambiar_password = TRUE,
                    token_version = token_version + 1, actualizado_en = NOW()
                WHERE id = %s
                RETURNING {USER_FIELDS}
            """, (generate_password_hash(password), user_id))
            row = cursor.fetchone()
            return (dict(row), password) if row else (None, None)


def change_password(user_id, password):
    with get_auth_db_connection() as connection:
        with connection.cursor() as cursor:
            cursor.execute(f"""
                UPDATE users
                SET password_hash = %s, debe_cambiar_password = FALSE,
                    token_version = token_version + 1, actualizado_en = NOW()
                WHERE id = %s
                RETURNING {USER_FIELDS}
            """, (generate_password_hash(password), user_id))
            row = cursor.fetchone()
            return dict(row) if row else None


def delete_user(user_id):
    with get_auth_db_connection() as connection:
        with connection.cursor() as cursor:
            cursor.execute("DELETE FROM users WHERE id = %s RETURNING id", (user_id,))
            return cursor.fetchone() is not None


def active_admin_count(exclude_user_id=None):
    query = "SELECT COUNT(*) AS total FROM users WHERE rol = 'administrador' AND activo = TRUE"
    values = []
    if exclude_user_id is not None:
        query += " AND id <> %s"
        values.append(exclude_user_id)
    with get_auth_db_connection() as connection:
        with connection.cursor() as cursor:
            cursor.execute(query, values)
            return int(cursor.fetchone()["total"])

