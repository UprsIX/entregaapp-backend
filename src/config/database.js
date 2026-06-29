"use strict";

const { Pool } = require("pg");
const { env } = require("./env");

/**
 * Pool de conexiones PostgreSQL.
 * Usa SSL en producción (Railway/Render lo requieren).
 */
const pool = new Pool({
  connectionString: env.DATABASE_URL,
  ssl: env.IS_PRODUCTION ? { rejectUnauthorized: false } : false,
  max: 20,                    // máximo de conexiones simultáneas
  idleTimeoutMillis: 30000,   // cerrar conexión inactiva tras 30s
  connectionTimeoutMillis: 5000,
});

pool.on("error", (err) => {
  console.error("Error inesperado en cliente idle de PostgreSQL:", err.message);
});

/**
 * Ejecuta una query parametrizada.
 * SIEMPRE usar $1, $2… para evitar SQL injection.
 */
const query = async (text, params) => {
  const start = Date.now();
  try {
    const res = await pool.query(text, params);
    const ms = Date.now() - start;
    if (ms > 1000) {
      console.warn(`[DB] Query lenta (${ms}ms):`, text.substring(0, 120));
    }
    return res;
  } catch (err) {
    console.error("[DB] Error en query:", err.message, "\nSQL:", text.substring(0, 120));
    throw err;
  }
};

/** Obtiene un cliente del pool para transacciones manuales. */
const getClient = () => pool.connect();

/** Prueba la conexión al iniciar. */
const testConnection = async () => {
  const client = await pool.connect();
  await client.query("SELECT 1");
  client.release();
  console.log("✅ PostgreSQL conectado");
};

module.exports = { query, getClient, pool, testConnection };
