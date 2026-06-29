"use strict";

const db = require("../config/database");

/**
 * Registra una entrada en el audit_log.
 * Esta función nunca lanza excepciones para no interferir con el flujo principal.
 */
const auditLog = async ({
  userId,
  action,
  tableName = null,
  recordId  = null,
  oldData   = null,
  newData   = null,
  ip        = null,
  userAgent = null,
}) => {
  try {
    await db.query(
      `INSERT INTO audit_log
         (user_id, action, table_name, record_id, old_data, new_data, ip_address, user_agent)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        userId   || null,
        action,
        tableName || null,
        recordId  || null,
        oldData   ? JSON.stringify(oldData)  : null,
        newData   ? JSON.stringify(newData)  : null,
        ip        || null,
        userAgent ? userAgent.substring(0, 500) : null,
      ]
    );
  } catch (err) {
    // Log en consola pero no propagar el error
    console.error("[Audit] No se pudo guardar evento:", action, err.message);
  }
};

/**
 * Registra acciones de autenticación.
 */
const auditAuth = (action, userId, ip, userAgent, extra = {}) =>
  auditLog({ userId, action, tableName: "users", recordId: userId, newData: extra, ip, userAgent });

module.exports = { auditLog, auditAuth };
