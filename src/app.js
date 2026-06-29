"use strict";

// Cargar variables de entorno PRIMERO
const { env }  = require("./config/env");
const express  = require("express");
const helmet   = require("helmet");
const cors     = require("cors");
const db       = require("./config/database");
const { apiLimiter } = require("./middleware/rateLimiter");
const { cleanExpiredTokens } = require("./services/tokenService");

// ── Rutas ────────────────────────────────────────────────────
const authRoutes       = require("./routes/auth");
const usersRoutes      = require("./routes/users");
const rendicionesRoutes = require("./routes/rendiciones");
const reportsRoutes    = require("./routes/reports");

const app = express();

// ── Seguridad: Helmet (headers HTTP de seguridad) ─────────────
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc:  ["'self'"],
      styleSrc:   ["'self'", "'unsafe-inline'"],
      imgSrc:     ["'self'", "data:"],
      connectSrc: ["'self'", ...env.ALLOWED_ORIGINS],
    },
  },
  hsts: {
    maxAge:            31536000,   // 1 año
    includeSubDomains: true,
    preload:           true,
  },
}));

// ── CORS: solo permitir el origen de GitHub Pages ────────────
app.use(cors({
  origin: (origin, callback) => {
    // Permitir sin origin (Postman, servidores) en desarrollo
    if (!origin && !env.IS_PRODUCTION) return callback(null, true);
    if (!origin || env.ALLOWED_ORIGINS.includes(origin)) {
      return callback(null, true);
    }
    callback(new Error(`Origen no permitido por CORS: ${origin}`));
  },
  methods:          ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders:   ["Content-Type", "Authorization"],
  exposedHeaders:   ["X-RateLimit-Limit", "X-RateLimit-Remaining"],
  credentials:      true,
  maxAge:           86400,  // Cache preflight 24h
}));

// ── Parseo de JSON con límite de tamaño ──────────────────────
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: false, limit: "1mb" }));

// ── Rate limiter global para la API ──────────────────────────
app.use("/api", apiLimiter);

// ── Health check (sin autenticación para Railway) ────────────
app.get("/health", (req, res) => {
  res.json({
    status:  "ok",
    service: "entregaapp-backend",
    version: "1.0.0",
    env:     env.NODE_ENV,
    time:    new Date().toISOString(),
  });
});

// ── Rutas de la API ──────────────────────────────────────────
app.use("/api/auth",        authRoutes);
app.use("/api/users",       usersRoutes);
app.use("/api/rendiciones", rendicionesRoutes);
app.use("/api/reports",     reportsRoutes);

// ── 404 para rutas no encontradas ────────────────────────────
app.use((req, res) => {
  res.status(404).json({ error: "Endpoint no encontrado.", code: "NOT_FOUND" });
});

// ── Manejador global de errores ───────────────────────────────
app.use((err, req, res, _next) => {
  // Error de CORS
  if (err.message && err.message.includes("CORS")) {
    return res.status(403).json({ error: "Origen no permitido.", code: "CORS_ERROR" });
  }
  // Error de JSON malformado
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "JSON inválido.", code: "INVALID_JSON" });
  }
  console.error("[App] Error no manejado:", err.message);
  res.status(500).json({ error: "Error interno del servidor.", code: "SERVER_ERROR" });
});

// ── Inicio del servidor ───────────────────────────────────────
const start = async () => {
  try {
    // Verificar conexión a la BD
    await db.testConnection();

    // Limpiar tokens expirados al arrancar (y luego cada 6 horas)
    await cleanExpiredTokens();
    setInterval(async () => {
      const cleaned = await cleanExpiredTokens();
      if (cleaned > 0) console.log(`[TokenCleanup] ${cleaned} tokens expirados eliminados`);
    }, 6 * 60 * 60 * 1000);

    app.listen(env.PORT, () => {
      console.log(`\n🚀 EntregaApp Backend corriendo en puerto ${env.PORT}`);
      console.log(`   Entorno: ${env.NODE_ENV}`);
      console.log(`   Orígenes permitidos: ${env.ALLOWED_ORIGINS.join(", ")}`);
      console.log(`   Health check: http://localhost:${env.PORT}/health\n`);
    });
  } catch (err) {
    console.error("❌ Error al iniciar el servidor:", err.message);
    process.exit(1);
  }
};

start();

module.exports = app;  // Para testing
