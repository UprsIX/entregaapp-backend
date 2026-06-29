"use strict";

const jwt  = require("jsonwebtoken");
const { env } = require("../config/env");
const db   = require("../config/database");

/**
 * Middleware de autenticación JWT.
 *
 * Valida el Access Token del header Authorization: Bearer <token>.
 * Adjunta el usuario decodificado a req.user.
 * No consulta la BD en cada request (JWT es stateless por diseño).
 */
const authenticate = async (req, res, next) => {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith("Bearer ")) {
      return res.status(401).json({ error: "Token de acceso requerido.", code: "NO_TOKEN" });
    }

    const token = header.slice(7);

    let decoded;
    try {
      decoded = jwt.verify(token, env.JWT_SECRET);
    } catch (err) {
      if (err.name === "TokenExpiredError") {
        return res.status(401).json({ error: "Sesión expirada. Refresca tu sesión.", code: "TOKEN_EXPIRED" });
      }
      return res.status(401).json({ error: "Token inválido.", code: "INVALID_TOKEN" });
    }

    // Verificar que el usuario sigue activo en la BD
    // Solo en endpoints sensibles — esto añade una consulta pero garantiza que
    // un usuario desactivado no pueda seguir usando tokens válidos.
    const { rows } = await db.query(
      "SELECT id, name, email, role, ruta, centro_venta, is_active FROM users WHERE id = $1",
      [decoded.sub]
    );

    if (!rows.length || !rows[0].is_active) {
      return res.status(401).json({ error: "Usuario no autorizado.", code: "USER_INACTIVE" });
    }

    req.user = rows[0];
    next();
  } catch (err) {
    console.error("[Auth] Error:", err.message);
    res.status(500).json({ error: "Error de autenticación.", code: "AUTH_ERROR" });
  }
};

/**
 * Variante que NO verifica el usuario en BD.
 * Para endpoints de alta frecuencia y baja sensibilidad.
 */
const authenticateLite = (req, res, next) => {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith("Bearer ")) {
      return res.status(401).json({ error: "Token de acceso requerido.", code: "NO_TOKEN" });
    }

    const token = header.slice(7);

    let decoded;
    try {
      decoded = jwt.verify(token, env.JWT_SECRET);
    } catch (err) {
      if (err.name === "TokenExpiredError") {
        return res.status(401).json({ error: "Sesión expirada.", code: "TOKEN_EXPIRED" });
      }
      return res.status(401).json({ error: "Token inválido.", code: "INVALID_TOKEN" });
    }

    req.user = {
      id:           decoded.sub,
      role:         decoded.role,
      ruta:         decoded.ruta,
      centro_venta: decoded.centro_venta,
    };
    next();
  } catch (err) {
    res.status(500).json({ error: "Error de autenticación.", code: "AUTH_ERROR" });
  }
};

module.exports = { authenticate, authenticateLite };
