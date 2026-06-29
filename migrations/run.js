"use strict";

/**
 * Script de migraciones.
 * Ejecutar con: npm run migrate
 * Lee todos los archivos .sql en esta carpeta y los aplica en orden.
 */

require("dotenv").config({ path: require("path").join(__dirname, "../.env") });

const fs   = require("fs");
const path = require("path");
const { Pool } = require("pg");

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: false } : false,
});

async function runMigrations() {
  const client = await pool.connect();
  try {
    // Asegurar tabla de control de migraciones
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version    VARCHAR(50) PRIMARY KEY,
        applied_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
      )
    `);

    // Leer archivos .sql ordenados
    const files = fs.readdirSync(__dirname)
      .filter(f => f.endsWith(".sql"))
      .sort();

    for (const file of files) {
      const version = file.replace(".sql", "");
      const { rowCount } = await client.query(
        "SELECT 1 FROM schema_migrations WHERE version = $1",
        [version]
      );
      if (rowCount > 0) {
        console.log(`   ⏭  ${file} — ya aplicada`);
        continue;
      }

      console.log(`   ▶  Aplicando ${file}…`);
      const sql = fs.readFileSync(path.join(__dirname, file), "utf8");
      await client.query(sql);
      await client.query(
        "INSERT INTO schema_migrations(version) VALUES ($1) ON CONFLICT DO NOTHING",
        [version]
      );
      console.log(`   ✅ ${file} — OK`);
    }

    console.log("\n✅ Migraciones completadas");
  } catch (err) {
    console.error("❌ Error en migración:", err.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

runMigrations();
