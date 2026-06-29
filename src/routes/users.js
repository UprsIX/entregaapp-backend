"use strict";

const router           = require("express").Router();
const ctrl             = require("../controllers/usersController");
const { authenticate } = require("../middleware/auth");
const { requireRole }  = require("../middleware/rbac");
const { validate }     = require("../middleware/validate");
const { createUserSchema, updateUserSchema, adminSetPasswordSchema, userIdSchema } = require("../schemas/userSchemas");

// Todos los endpoints de usuarios requieren autenticación y rol admin
const isAdmin = [authenticate, requireRole("admin")];

// GET /api/users
router.get("/", ...isAdmin, ctrl.list);

// POST /api/users
router.post("/",
  ...isAdmin,
  validate({ body: createUserSchema }),
  ctrl.create
);

// GET /api/users/:id
router.get("/:id",
  ...isAdmin,
  validate({ params: userIdSchema }),
  ctrl.getOne
);

// PUT /api/users/:id
router.put("/:id",
  ...isAdmin,
  validate({ params: userIdSchema, body: updateUserSchema }),
  ctrl.update
);

// PUT /api/users/:id/password  — admin resetea contraseña de otro usuario
router.put("/:id/password",
  ...isAdmin,
  validate({ params: userIdSchema, body: adminSetPasswordSchema }),
  ctrl.setPassword
);

// DELETE /api/users/:id — soft delete (desactivar)
router.delete("/:id",
  ...isAdmin,
  validate({ params: userIdSchema }),
  ctrl.remove
);

module.exports = router;
