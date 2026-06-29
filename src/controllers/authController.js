"use strict";

const bcrypt       = require("bcrypt");
const db           = require("../config/database");
const { env }      = require("../config/env");
const tokenService = require("../services/tokenService");
const { auditAuth } = require("../services/auditService");

/** POST /api/auth/login */
const login = async (req, res) => {
  const { email, password } = req.body;
  const ip        = req.ip;
  const userAgent = req.get("user-agent");

  try {
    // Obtener usuario
    const { rows } = await db.query(
      `SELECT id, name, email, password_hash, role, ruta, centro_venta,
              is_active, must_change_password, failed_login_attempts, locked_until
       FROM users WHERE email = $1`,
      [email]
    );

    // Respuesta genérica para no revelar si el email existe
    const INVALID = "Credenciales incorrectas.";

    if (!rows.length) {
      await auditAuth("user.login_failed", null, ip, userAgent, { email, reason: "not_found" });
      return res.status(401).json({ error: INVALID, code: "INVALID_CREDENTIALS" });
    }

    const user = rows[0];

    // Verificar bloqueo de cuenta
    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      const mins = Math.ceil((new Date(user.locked_until) - Date.now()) / 60000);
      await auditAuth("user.login_blocked", user.id, ip, userAgent, {});
      return res.status(423).json({
        error: `Cuenta bloqueada. Intenta en ${mins} minutos.`,
        code:  "ACCOUNT_LOCKED",
      });
    }

    if (!user.is_active) {
      await auditAuth("user.login_inactive", user.id, ip, userAgent, {});
      return res.status(401).json({ error: INVALID, code: "INVALID_CREDENTIALS" });
    }

    // Verificar contraseña
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      const attempts = user.failed_login_attempts + 1;
      const lockUntil = attempts >= 5
        ? new Date(Date.now() + 15 * 60 * 1000)
        : null;

      await db.query(
        `UPDATE users SET failed_login_attempts = $1, locked_until = $2 WHERE id = $3`,
        [attempts, lockUntil, user.id]
      );
      await auditAuth("user.login_failed", user.id, ip, userAgent, { attempts });
      return res.status(401).json({ error: INVALID, code: "INVALID_CREDENTIALS" });
    }

    // Login exitoso — resetear contadores
    await db.query(
      `UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login = NOW()
       WHERE id = $1`,
      [user.id]
    );

    const { accessToken, refreshToken } = await tokenService.generateTokenPair(user, req);
    await auditAuth("user.login", user.id, ip, userAgent, {});

    res.json({
      accessToken,
      refreshToken,
      user: {
        id:                 user.id,
        name:               user.name,
        email:              user.email,
        role:               user.role,
        ruta:               user.ruta,
        centro_venta:       user.centro_venta,
        mustChangePassword: user.must_change_password,
      },
    });
  } catch (err) {
    console.error("[Auth/login]", err.message);
    res.status(500).json({ error: "Error del servidor.", code: "SERVER_ERROR" });
  }
};

/** POST /api/auth/refresh */
const refresh = async (req, res) => {
  const { refreshToken } = req.body;
  try {
    const tokens = await tokenService.rotateRefreshToken(refreshToken, req);
    res.json(tokens);
  } catch (err) {
    const codes = { INVALID_REFRESH: 401, REFRESH_EXPIRED: 401, USER_INACTIVE: 401 };
    const status = codes[err.code] || 500;
    res.status(status).json({ error: err.message, code: err.code || "REFRESH_ERROR" });
  }
};

/** POST /api/auth/logout */
const logout = async (req, res) => {
  const { refreshToken } = req.body;
  try {
    if (refreshToken) {
      await tokenService.revokeRefreshToken(refreshToken);
    }
    await auditAuth("user.logout", req.user.id, req.ip, req.get("user-agent"), {});
    res.json({ message: "Sesión cerrada correctamente." });
  } catch (err) {
    console.error("[Auth/logout]", err.message);
    res.status(500).json({ error: "Error al cerrar sesión.", code: "SERVER_ERROR" });
  }
};

/** GET /api/auth/me */
const me = async (req, res) => {
  res.json({ user: req.user });
};

/** PUT /api/auth/change-password */
const changePassword = async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const userId = req.user.id;

  try {
    const { rows } = await db.query(
      "SELECT password_hash FROM users WHERE id = $1",
      [userId]
    );

    const valid = await bcrypt.compare(currentPassword, rows[0].password_hash);
    if (!valid) {
      return res.status(400).json({ error: "Contraseña actual incorrecta.", code: "WRONG_PASSWORD" });
    }

    const hash = await bcrypt.hash(newPassword, env.BCRYPT_ROUNDS);
    await db.query(
      "UPDATE users SET password_hash = $1, must_change_password = false WHERE id = $2",
      [hash, userId]
    );

    // Revocar todas las sesiones (forzar re-login)
    await tokenService.revokeAllUserTokens(userId);
    await auditAuth("user.password_changed", userId, req.ip, req.get("user-agent"), {});

    res.json({ message: "Contraseña actualizada. Por favor vuelve a iniciar sesión." });
  } catch (err) {
    console.error("[Auth/changePassword]", err.message);
    res.status(500).json({ error: "Error al cambiar contraseña.", code: "SERVER_ERROR" });
  }
};

module.exports = { login, refresh, logout, me, changePassword };
