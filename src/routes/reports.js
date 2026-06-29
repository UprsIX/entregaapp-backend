"use strict";

const router           = require("express").Router();
const ctrl             = require("../controllers/reportsController");
const { authenticate } = require("../middleware/auth");
const { requireMinRole, requireRole } = require("../middleware/rbac");

// GET /api/reports/daily?fecha=YYYY-MM-DD — supervisor, admin, gerencia
router.get("/daily",
  authenticate,
  requireMinRole("gerencia"),
  ctrl.daily
);

// GET /api/reports/ruta/:ruta — todos los roles (con filtro en controlador)
router.get("/ruta/:ruta",
  authenticate,
  ctrl.byRuta
);

// GET /api/reports/comisiones — todos los roles (repartidor solo ve las suyas)
router.get("/comisiones",
  authenticate,
  ctrl.comisiones
);

// GET /api/reports/dashboard — admin y gerencia
router.get("/dashboard",
  authenticate,
  requireRole("admin", "gerencia"),
  ctrl.dashboard
);

module.exports = router;
