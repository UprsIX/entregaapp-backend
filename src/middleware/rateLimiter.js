"use strict";

const rateLimit = require("express-rate-limit");

/**
 * Limitador para endpoints de autenticación.
 * Máximo 5 intentos por IP cada 15 minutos.
 * Protege contra ataques de fuerza bruta en login.
 */
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,   // 15 minutos
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "Demasiados intentos. Intenta de nuevo en 15 minutos.",
    code:  "RATE_LIMIT_AUTH",
  },
  skipSuccessfulRequests: true,  // No contar logins exitosos
});

/**
 * Limitador general para la API.
 * Máximo 100 requests por IP por minuto.
 * Protege contra scraping y abuso.
 */
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,   // 1 minuto
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "Demasiadas solicitudes. Intenta de nuevo en un momento.",
    code:  "RATE_LIMIT_API",
  },
});

/**
 * Limitador para refresh de tokens.
 * Máximo 10 refrescos por IP cada 15 minutos.
 */
const refreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "Demasiados refrescos de sesión. Vuelve a iniciar sesión.",
    code:  "RATE_LIMIT_REFRESH",
  },
});

module.exports = { authLimiter, apiLimiter, refreshLimiter };
