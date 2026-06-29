"use strict";

const router              = require("express").Router();
const ctrl                = require("../controllers/rendicionesController");
const { authenticate }    = require("../middleware/auth");
const { requireRole, requireMinRole } = require("../middleware/rbac");
const { validate }        = require("../middleware/validate");
const {
  createRendicionSchema,
  updateRendicionSchema,
  rendicionIdSchema,
  supervisorActionSchema,
  rendicionQuerySchema,
} = require("../schemas/rendicionSchemas");

// GET /api/rendiciones  (todos los roles autenticados; el filtro por rol está en el controlador)
router.get("/",
  authenticate,
  validate({ query: rendicionQuerySchema }),
  ctrl.list
);

// POST /api/rendiciones
router.post("/",
  authenticate,
  requireMinRole("repartidor"),
  validate({ body: createRendicionSchema }),
  ctrl.create
);

// GET /api/rendiciones/:id
router.get("/:id",
  authenticate,
  validate({ params: rendicionIdSchema }),
  ctrl.getOne
);

// PUT /api/rendiciones/:id
router.put("/:id",
  authenticate,
  requireMinRole("repartidor"),
  validate({ params: rendicionIdSchema, body: updateRendicionSchema }),
  ctrl.update
);

// POST /api/rendiciones/:id/submit — enviar para revisión
router.post("/:id/submit",
  authenticate,
  requireMinRole("repartidor"),
  validate({ params: rendicionIdSchema }),
  ctrl.submit
);

// POST /api/rendiciones/:id/approve — solo supervisor o admin
router.post("/:id/approve",
  authenticate,
  requireRole("supervisor", "admin"),
  validate({ params: rendicionIdSchema, body: supervisorActionSchema }),
  ctrl.approve
);

// POST /api/rendiciones/:id/reject — solo supervisor o admin
router.post("/:id/reject",
  authenticate,
  requireRole("supervisor", "admin"),
  validate({ params: rendicionIdSchema, body: supervisorActionSchema }),
  ctrl.reject
);

// DELETE /api/rendiciones/:id — solo admin
router.delete("/:id",
  authenticate,
  requireRole("admin"),
  validate({ params: rendicionIdSchema }),
  ctrl.remove
);

module.exports = router;
