"use strict";

const { auditLog } = require("../services/auditService");

/**
 * Middleware de auditoría automática.
 * Wrappea res.json para capturar la respuesta y registrar en audit_log.
 *
 * Uso: aplicar a rutas que muten datos.
 *   router.post("/", authenticate, auditMiddleware("rendicion.create"), handler)
 */
const auditMiddleware = (action, options = {}) => (req, res, next) => {
  const originalJson = res.json.bind(res);

  res.json = function (body) {
    // Solo auditar respuestas exitosas (2xx)
    if (res.statusCode >= 200 && res.statusCode < 300) {
      const recordId = body?.data?.id || body?.id || options.getRecordId?.(req, body);
      auditLog({
        userId:    req.user?.id,
        action,
        tableName: options.table,
        recordId,
        oldData:   req.auditOldData || null,
        newData:   options.getNewData?.(body) || null,
        ip:        req.ip,
        userAgent: req.get("user-agent"),
      }).catch(err => console.error("[Audit] Error al guardar log:", err.message));
    }
    return originalJson(body);
  };

  next();
};

module.exports = { auditMiddleware };
