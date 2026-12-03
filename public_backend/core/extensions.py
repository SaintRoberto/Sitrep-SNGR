import pymysql
from pymysql.cursors import DictCursor
import psycopg2
from psycopg2.extras import RealDictCursor

_db_config = None
_auth_db_config = None


def init_db(config):
    global _db_config
    _db_config = {
        "MYSQL_HOST": config["MYSQL_HOST"],
        "MYSQL_PORT": int(config["MYSQL_PORT"]),
        "MYSQL_USER": config["MYSQL_USER"],
        "MYSQL_PASS": config["MYSQL_PASS"],
        "MYSQL_DB": config["MYSQL_DB"],
    }


def _create_connection():
    if _db_config is None:
        raise RuntimeError("Database is not initialized. Call init_db(config) first.")

    return pymysql.connect(
        host=_db_config["MYSQL_HOST"],
        port=_db_config["MYSQL_PORT"],
        user=_db_config["MYSQL_USER"],
        password=_db_config["MYSQL_PASS"],
        database=_db_config["MYSQL_DB"],
        charset="utf8mb4",
        cursorclass=DictCursor,
        autocommit=True,
        connect_timeout=5,
    )


def get_db_connection():
    # Fresh connection per query/request avoids shared-connection race conditions
    # when multiple endpoints are requested at the same time from the frontend.
    return _create_connection()


def init_auth_db(config):
    global _auth_db_config
    _auth_db_config = {
        "host": config.get("POSTGRES_HOST", "localhost"),
        "port": int(config.get("POSTGRES_PORT", 5432)),
        "dbname": config.get("POSTGRES_DB", "sitrep_auto"),
        "user": config.get("POSTGRES_USER", ""),
        "password": config.get("POSTGRES_PASSWORD", ""),
    }


def get_auth_db_connection():
    if _auth_db_config is None:
        raise RuntimeError("Authentication database is not initialized.")
    if not _auth_db_config["user"]:
        raise RuntimeError("POSTGRES_USER is required for authentication.")
    return psycopg2.connect(
        **_auth_db_config,
        cursor_factory=RealDictCursor,
        connect_timeout=5,
    )
