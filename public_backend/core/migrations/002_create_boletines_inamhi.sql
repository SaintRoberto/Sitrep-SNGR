CREATE TABLE IF NOT EXISTS boletines_inamhi (
    id BIGSERIAL PRIMARY KEY,
    titulo VARCHAR(200) NOT NULL,
    amenaza VARCHAR(200) NOT NULL DEFAULT '',
    vigencia TEXT NOT NULL DEFAULT '',
    datos JSONB NOT NULL,
    creado_por BIGINT REFERENCES users(id) ON DELETE SET NULL,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS boletines_inamhi_creado_en_idx
    ON boletines_inamhi (creado_en DESC);
