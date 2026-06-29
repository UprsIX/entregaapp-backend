"use strict";

const jwt    = require("jsonwebtoken");
const crypto = require("crypto");
const { env } = require("../config/env");
const db     = require("../config/database");

/**
 * Genera un par de tokens (access + refresh) para un usuario.
 */
const generateTokenPair = async (user, req) => {
  // Access token: corto plazo, contiene claims del usuario
  const accessToken = jwt.sign(
    {
      sub:          user.id,
      role:         user.role,
      ruta:         user.ruta,
      centro_venta: user.centro_venta,
    },
    env.JWT_SECRET,
    { expiresIn: env.JWT_ACCESS_EXPIRY }
  );

  // Refresh token: largo plazo, opaco (solo un UUID aleatorio)
  const rawRefresh   = crypto.randomBytes(64).toString("hex");
  const tokenHash    = hashToken(rawRefresh);
  const expiresAt    = new Date(Date.now() + parseExpiry(env.JWT_REFRESH_EXPIRY));

  await db.query(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at, ip_address, user_agent)
     VALUES ($1, $2, $3, $4, $5)`,
    [
      user.id,
      tokenHash,
      expiresAt,
      req?.ip || null,
      req?.get("user-agent") || null,
    ]
  );

  return { accessToken, refreshToken: rawRefresh };
};

/**
 * Rota un refresh token: invalida el anterior y genera uno nuevo.
 * Implementa Refresh Token Rotation para detectar reusos.
 */
const rotateRefreshToken = async (rawToken, req) => {
  const tokenHash = hashToken(rawToken);

  // Buscar el token en la BD
  const { rows } = await db.query(
    `SELECT rt.*, u.id as uid, u.role, u.ruta, u.centro_venta, u.is_active
     FROM refresh_tokens rt
     JOIN users u ON u.id = rt.user_id
     WHERE rt.token_hash = $1`,
    [tokenHash]
  );

  if (!rows.length) {
    throw Object.assign(new Error("Refresh token no encontrado."), { code: "INVALID_REFRESH" });
  }

  const rt = rows[0];

  if (!rt.is_active) {
    // Usuario desactivado — revocar todos sus tokens
    await revokeAllUserTokens(rt.user_id);
    throw Object.assign(new Error("Usuario desactivado."), { code: "USER_INACTIVE" });
  }

  if (new Date(rt.expires_at) < new Date()) {
    await db.query("DELETE FROM refresh_tokens WHERE id = $1", [rt.id]);
    throw Object.assign(new Error("Refresh token expirado."), { code: "REFRESH_EXPIRED" });
  }

  // Eliminar token usado (rotación)
  await db.query("DELETE FROM refresh_tokens WHERE id = $1", [rt.id]);

  // Generar nuevo par
  const user = { id: rt.uid, role: rt.role, ruta: rt.ruta, centro_venta: rt.centro_venta };
  return generateTokenPair(user, req);
};

/** Revoca un refresh token específico (logout). */
const revokeRefreshToken = async (rawToken) => {
  const tokenHash = hashToken(rawToken);
  await db.query("DELETE FROM refresh_tokens WHERE token_hash = $1", [tokenHash]);
};

/** Revoca todos los tokens de un usuario (logout de todos los dispositivos). */
const revokeAllUserTokens = async (userId) => {
  await db.query("DELETE FROM refresh_tokens WHERE user_id = $1", [userId]);
};

/** Limpia tokens expirados (ejecutar periódicamente). */
const cleanExpiredTokens = async () => {
  const { rowCount } = await db.query(
    "DELETE FROM refresh_tokens WHERE expires_at < NOW()"
  );
  return rowCount;
};

// ── Utilidades ────────────────────────────────────────────────

const hashToken = (raw) =>
  crypto.createHash("sha256").update(raw).digest("hex");

const parseExpiry = (expiry) => {
  const match = expiry.match(/^(\d+)([smhd])$/);
  if (!match) return 7 * 24 * 60 * 60 * 1000;
  const [, n, unit] = match;
  const multipliers = { s: 1000, m: 60000, h: 3600000, d: 86400000 };
  return parseInt(n, 10) * multipliers[unit];
};

module.exports = {
  generateTokenPair,
  rotateRefreshToken,
  revokeRefreshToken,
  revokeAllUserTokens,
  cleanExpiredTokens,
};
