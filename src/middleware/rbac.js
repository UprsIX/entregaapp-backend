"use strict";

/**
 * Control de Acceso Basado en Roles (RBAC).
 *
 * Jerarquía:
 *   admin > supervisor > gerencia > repartidor
 *
 * Uso:
 *   router.get("/ruta", authenticate, requireRole("supervisor", "admin"), handler)
 *   router.delete("/ruta", authenticate, requireRole("admin"), handler)
 */

const ROLE_HIERARCHY = {
  repartidor: 1,
  gerencia:   2,
  supervisor: 3,
  admin:      4,
};

/**
 * Verifica que el usuario tenga al menos uno de los roles especificados.
 */
const requireRole = (...roles) => (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ error: "No autenticado.", code: "NOT_AUTHENTICATED" });
  }

  const userRole = req.user.role;
  const allowed  = roles.some(r => r === userRole);

  if (!allowed) {
    return res.status(403).json({
      error: `Acceso denegado. Rol requerido: ${roles.join(" o ")}.`,
      code:  "INSUFFICIENT_ROLE",
    });
  }

  next();
};

/**
 * Verifica que el usuario tenga un nivel de rol mínimo.
 * Permite acceso a ese rol y todos los de mayor jerarquía.
 */
const requireMinRole = (minRole) => (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ error: "No autenticado.", code: "NOT_AUTHENTICATED" });
  }

  const userLevel = ROLE_HIERARCHY[req.user.role] || 0;
  const minLevel  = ROLE_HIERARCHY[minRole] || 0;

  if (userLevel < minLevel) {
    return res.status(403).json({
      error: `Acceso denegado. Se requiere rol de ${minRole} o superior.`,
      code:  "INSUFFICIENT_ROLE",
    });
  }

  next();
};

/**
 * Verifica que el usuario solo acceda a sus propios recursos,
 * a menos que sea supervisor o admin.
 *
 * Uso: después de authenticate, para endpoints propios.
 * req.params.userId debe existir o req.body.user_id.
 */
const requireSelfOrSuperior = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ error: "No autenticado.", code: "NOT_AUTHENTICATED" });
  }

  const { role, id } = req.user;

  // Admin y supervisor pueden acceder a cualquier recurso
  if (role === "admin" || role === "supervisor") return next();

  // Los demás solo pueden acceder a sus propios recursos
  const targetId = req.params.userId || req.params.id;
  if (targetId && targetId !== id) {
    return res.status(403).json({
      error: "Solo puedes acceder a tus propios datos.",
      code:  "FORBIDDEN_SELF_ONLY",
    });
  }

  next();
};

module.exports = { requireRole, requireMinRole, requireSelfOrSuperior };
