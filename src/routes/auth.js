"use strict";

const router              = require("express").Router();
const ctrl                = require("../controllers/authController");
const { authenticate }    = require("../middleware/auth");
const { validate }        = require("../middleware/validate");
const { authLimiter, refreshLimiter } = require("../middleware/rateLimiter");
const { loginSchema, refreshSchema, changePasswordSchema } = require("../schemas/authSchemas");

// POST /api/auth/login
router.post("/login",
  authLimiter,
  validate({ body: loginSchema }),
  ctrl.login
);

// POST /api/auth/refresh
router.post("/refresh",
  refreshLimiter,
  validate({ body: refreshSchema }),
  ctrl.refresh
);

// POST /api/auth/logout
router.post("/logout",
  authenticate,
  ctrl.logout
);

// GET /api/auth/me
router.get("/me",
  authenticate,
  ctrl.me
);

// PUT /api/auth/change-password
router.put("/change-password",
  authenticate,
  validate({ body: changePasswordSchema }),
  ctrl.changePassword
);

module.exports = router;
