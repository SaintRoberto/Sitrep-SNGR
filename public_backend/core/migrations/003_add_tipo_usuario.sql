-- Tipo de usuario: define qué SITREP puede generar (nacional o provincial).
-- Los usuarios existentes quedan como nacionales.
ALTER TABLE users ADD COLUMN IF NOT EXISTS tipo_usuario VARCHAR(20) NOT NULL DEFAULT 'nacional'
    CHECK (tipo_usuario IN ('nacional', 'provincial'));
