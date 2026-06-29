"use strict";

/**
 * Script de datos iniciales.
 * Crea el usuario administrador inicial.
 * Ejecutar con: npm run seed
 *
 * IMPORTANTE: Cambiar la contraseña inmediatamente después del primer login.
 */

require("dotenv").config({ path: require("path").join(__dirname, "../.env") });

const bcrypt = require("bcrypt");
const { Pool } = require("pg");

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: false } : false,
});

const INITIAL_PASSWORD = "Admin1234!";  // Cambiar en el primer login

async function seed() {
  const client = await pool.connect();
  try {
    const rounds = parseInt(process.env.BCRYPT_ROUNDS || "12", 10);
    const hash   = await bcrypt.hash(INITIAL_PASSWORD, rounds);

    // Admin principal
    const result = await client.query(`
      INSERT INTO users (name, email, password_hash, role, must_change_password)
      VALUES ($1, $2, $3, 'admin', true)
      ON CONFLICT (email) DO UPDATE SET
        password_hash        = EXCLUDED.password_hash,
        must_change_password = true,
        updated_at           = NOW()
      RETURNING id, email, role
    `, ["Administrador", "admin@cvtemuco.cl", hash]);

    console.log("✅ Usuario admin creado/actualizado:", result.rows[0]);
    console.log(`\n   Email:      admin@cvtemuco.cl`);
    console.log(`   Contraseña: ${INITIAL_PASSWORD}`);
    console.log(`\n   ⚠️  CAMBIA LA CONTRASEÑA EN EL PRIMER LOGIN\n`);
  } catch (err) {
    console.error("❌ Error en seed:", err.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

seed();
