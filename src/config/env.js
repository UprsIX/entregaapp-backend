"use strict";

require("dotenv").config();

/**
 * Valida y exporta las variables de entorno requeridas.
 * La app no arranca si falta alguna variable crítica.
 */

const required = {
  DATABASE_URL: process.env.DATABASE_URL,
  JWT_SECRET: process.env.JWT_SECRET,
  JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET,
};

const missing = Object.entries(required)
  .filter(([, v]) => !v)
  .map(([k]) => k);

if (missing.length > 0) {
  console.error("❌ Variables de entorno faltantes:", missing.join(", "));
  console.error("   Copia .env.example a .env y completa los valores.");
  process.exit(1);
}

if (
  process.env.NODE_ENV === "production" &&
  (process.env.JWT_SECRET.length < 32 || process.env.JWT_REFRESH_SECRET.length < 32)
) {
  console.error("❌ JWT_SECRET y JWT_REFRESH_SECRET deben tener al menos 32 caracteres en producción.");
  process.exit(1);
}

const env = {
  NODE_ENV: process.env.NODE_ENV || "development",
  PORT: parseInt(process.env.PORT || "3000", 10),
  DATABASE_URL: process.env.DATABASE_URL,
  JWT_SECRET: process.env.JWT_SECRET,
  JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET,
  JWT_ACCESS_EXPIRY: process.env.JWT_ACCESS_EXPIRY || "15m",
  JWT_REFRESH_EXPIRY: process.env.JWT_REFRESH_EXPIRY || "7d",
  ALLOWED_ORIGINS: (process.env.ALLOWED_ORIGINS || "https://uprsix.github.io")
    .split(",")
    .map((o) => o.trim()),
  BCRYPT_ROUNDS: parseInt(process.env.BCRYPT_ROUNDS || "12", 10),
  IS_PRODUCTION: process.env.NODE_ENV === "production",
};

module.exports = { env };
