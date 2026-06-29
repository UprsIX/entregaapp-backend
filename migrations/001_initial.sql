-- ============================================================
-- EntregaApp — Migración Inicial
-- Versión: 001
-- Descripción: Esquema completo de la base de datos
-- ============================================================

-- Extensión para UUIDs seguros
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ── Tipos enumerados ──────────────────────────────────────────

CREATE TYPE user_role AS ENUM ('repartidor', 'supervisor', 'admin', 'gerencia');
CREATE TYPE rendicion_status AS ENUM ('borrador', 'enviada', 'aprobada', 'rechazada');
CREATE TYPE pago_tipo AS ENUM ('cheque', 'transferencia', 'efectivo');

-- ── Tabla: users ─────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS users (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name                   VARCHAR(100) NOT NULL,
  email                  VARCHAR(150) NOT NULL UNIQUE,
  password_hash          VARCHAR(255) NOT NULL,
  role                   user_role NOT NULL DEFAULT 'repartidor',
  ruta                   VARCHAR(10),          -- Ruta asignada (solo repartidores)
  centro_venta           VARCHAR(50) NOT NULL DEFAULT 'CV Temuco',
  is_active              BOOLEAN NOT NULL DEFAULT true,
  must_change_password   BOOLEAN NOT NULL DEFAULT false,
  last_login             TIMESTAMP WITH TIME ZONE,
  failed_login_attempts  INTEGER NOT NULL DEFAULT 0,
  locked_until           TIMESTAMP WITH TIME ZONE,
  created_at             TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- ── Tabla: refresh_tokens ─────────────────────────────────────

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  VARCHAR(255) NOT NULL UNIQUE,  -- Almacenado como hash SHA-256
  expires_at  TIMESTAMP WITH TIME ZONE NOT NULL,
  user_agent  TEXT,
  ip_address  VARCHAR(45),
  created_at  TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- ── Tabla: rendiciones ───────────────────────────────────────

CREATE TABLE IF NOT EXISTS rendiciones (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          UUID NOT NULL REFERENCES users(id),
  fecha            DATE NOT NULL,
  ruta             VARCHAR(10) NOT NULL,
  centro_venta     VARCHAR(50) NOT NULL DEFAULT 'CV Temuco',

  -- Columna Venta
  suma_doc         BIGINT NOT NULL DEFAULT 0,   -- Suma de documentos
  nc_nulas         BIGINT NOT NULL DEFAULT 0,   -- NC nulas
  rech_tot         BIGINT NOT NULL DEFAULT 0,   -- Rechazos totales
  rech_par         BIGINT NOT NULL DEFAULT 0,   -- Rechazos parciales
  boletas          BIGINT NOT NULL DEFAULT 0,   -- Boletas
  fac_cred         BIGINT NOT NULL DEFAULT 0,   -- Facturas crédito
  bonif            BIGINT NOT NULL DEFAULT 0,   -- Bonificaciones
  total_venta      BIGINT NOT NULL DEFAULT 0,   -- Calculado: suma_doc - nc_nulas - rech_tot - rech_par + boletas + fac_cred - bonif

  -- Columna Entregador
  billetes         BIGINT NOT NULL DEFAULT 0,
  monedas          BIGINT NOT NULL DEFAULT 0,
  getnet           BIGINT NOT NULL DEFAULT 0,
  gastos           BIGINT NOT NULL DEFAULT 0,
  total_entregador BIGINT NOT NULL DEFAULT 0,
  diferencia       BIGINT NOT NULL DEFAULT 0,   -- total_venta - total_entregador

  -- Estado del flujo
  status           rendicion_status NOT NULL DEFAULT 'borrador',
  nota             TEXT,                         -- Nota del repartidor

  -- Supervisión
  supervisor_id    UUID REFERENCES users(id),
  supervisor_nota  TEXT,
  supervisor_at    TIMESTAMP WITH TIME ZONE,

  created_at       TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- Solo puede haber una rendición no-rechazada por ruta por día
CREATE UNIQUE INDEX IF NOT EXISTS idx_rendicion_ruta_fecha_unique
  ON rendiciones(ruta, fecha)
  WHERE status != 'rechazada';

-- ── Tabla: pagos ─────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS pagos (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rendicion_id  UUID NOT NULL REFERENCES rendiciones(id) ON DELETE CASCADE,
  tipo          pago_tipo NOT NULL,
  factura       VARCHAR(50),    -- Número de factura asociada
  monto         BIGINT NOT NULL,
  created_at    TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- ── Tabla: audit_log ─────────────────────────────────────────

CREATE TABLE IF NOT EXISTS audit_log (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID REFERENCES users(id) ON DELETE SET NULL,
  action      VARCHAR(100) NOT NULL,   -- Ej: 'rendicion.submit', 'user.login'
  table_name  VARCHAR(50),
  record_id   UUID,
  old_data    JSONB,                   -- Estado anterior al cambio
  new_data    JSONB,                   -- Estado posterior
  ip_address  VARCHAR(45),
  user_agent  TEXT,
  created_at  TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- ── Índices de rendimiento ────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_rendiciones_user_id   ON rendiciones(user_id);
CREATE INDEX IF NOT EXISTS idx_rendiciones_fecha      ON rendiciones(fecha DESC);
CREATE INDEX IF NOT EXISTS idx_rendiciones_ruta       ON rendiciones(ruta);
CREATE INDEX IF NOT EXISTS idx_rendiciones_status     ON rendiciones(status);
CREATE INDEX IF NOT EXISTS idx_rendiciones_cv_fecha   ON rendiciones(centro_venta, fecha DESC);
CREATE INDEX IF NOT EXISTS idx_pagos_rendicion_id     ON pagos(rendicion_id);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user    ON refresh_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_expiry  ON refresh_tokens(expires_at);
CREATE INDEX IF NOT EXISTS idx_audit_user_id          ON audit_log(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_created_at       ON audit_log(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_table_record     ON audit_log(table_name, record_id);

-- ── Trigger: updated_at automático ───────────────────────────

CREATE OR REPLACE FUNCTION fn_set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_users_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();

CREATE TRIGGER trg_rendiciones_updated_at
  BEFORE UPDATE ON rendiciones
  FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();

-- ── Tabla de migraciones ejecutadas ──────────────────────────

CREATE TABLE IF NOT EXISTS schema_migrations (
  version     VARCHAR(50) PRIMARY KEY,
  applied_at  TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

INSERT INTO schema_migrations(version) VALUES ('001_initial') ON CONFLICT DO NOTHING;
