"use strict";

const bcrypt    = require("bcrypt");
const db        = require("../config/database");
const { env }   = require("../config/env");
const { auditLog } = require("../services/auditService");
const tokenService = require("../services/tokenService");

const SAFE_FIELDS = "id, name, email, role, ruta, centro_venta, is_active, must_change_password, last_login, created_at, updated_at";

/** GET /api/users */
const list = async (req, res) => {
  try {
    const { rows } = await db.query(
      `SELECT ${SAFE_FIELDS} FROM users ORDER BY name ASC`
    );
    res.json({ data: rows, total: rows.length });
  } catch (err) {
    console.error("[Users/list]", err.message);
    res.status(500).json({ error: "Error al obtener usuarios.", code: "SERVER_ERROR" });
  }
};

/** GET /api/users/:id */
const getOne = async (req, res) => {
  try {
    const { rows } = await db.query(
      `SELECT ${SAFE_FIELDS} FROM users WHERE id = $1`,
      [req.params.id]
    );
    if (!rows.length) {
      return res.status(404).json({ error: "Usuario no encontrado.", code: "NOT_FOUND" });
    }
    res.json({ data: rows[0] });
  } catch (err) {
    console.error("[Users/getOne]", err.message);
    res.status(500).json({ error: "Error al obtener usuario.", code: "SERVER_ERROR" });
  }
};

/** POST /api/users */
const create = async (req, res) => {
  const { name, email, password, role, ruta, centro_venta } = req.body;
  try {
    // Verificar email duplicado
    const exists = await db.query("SELECT 1 FROM users WHERE email = $1", [email]);
    if (exists.rowCount > 0) {
      return res.status(409).json({ error: "El email ya está registrado.", code: "EMAIL_DUPLICATE" });
    }

    const hash = await bcrypt.hash(password, env.BCRYPT_ROUNDS);
    const { rows } = await db.query(
      `INSERT INTO users (name, email, password_hash, role, ruta, centro_venta, must_change_password)
       VALUES ($1, $2, $3, $4, $5, $6, true)
       RETURNING ${SAFE_FIELDS}`,
      [name, email, hash, role, ruta || null, centro_venta || "CV Temuco"]
    );

    await auditLog({
      userId:    req.user.id,
      action:    "user.create",
      tableName: "users",
      recordId:  rows[0].id,
      newData:   { name, email, role, ruta },
      ip:        req.ip,
      userAgent: req.get("user-agent"),
    });

    res.status(201).json({ data: rows[0] });
  } catch (err) {
    console.error("[Users/create]", err.message);
    res.status(500).json({ error: "Error al crear usuario.", code: "SERVER_ERROR" });
  }
};

/** PUT /api/users/:id */
const update = async (req, res) => {
  const { id } = req.params;
  const fields  = req.body;

  try {
    // Capturar estado anterior para auditoría
    const old = await db.query(`SELECT ${SAFE_FIELDS} FROM users WHERE id = $1`, [id]);
    if (!old.rowCount) {
      return res.status(404).json({ error: "Usuario no encontrado.", code: "NOT_FOUND" });
    }

    // Construir SET dinámico con solo los campos enviados
    const allowed = ["name", "email", "role", "ruta", "centro_venta", "is_active"];
    const updates = [];
    const values  = [];
    let   idx     = 1;

    for (const [key, val] of Object.entries(fields)) {
      if (allowed.includes(key)) {
        updates.push(`${key} = $${idx++}`);
        values.push(val);
      }
    }

    if (!updates.length) {
      return res.status(400).json({ error: "Nada que actualizar.", code: "NO_CHANGES" });
    }

    values.push(id);
    const { rows } = await db.query(
      `UPDATE users SET ${updates.join(", ")} WHERE id = $${idx} RETURNING ${SAFE_FIELDS}`,
      values
    );

    // Si se desactiva el usuario, revocar sus tokens
    if (fields.is_active === false) {
      await tokenService.revokeAllUserTokens(id);
    }

    await auditLog({
      userId:    req.user.id,
      action:    "user.update",
      tableName: "users",
      recordId:  id,
      oldData:   old.rows[0],
      newData:   rows[0],
      ip:        req.ip,
      userAgent: req.get("user-agent"),
    });

    res.json({ data: rows[0] });
  } catch (err) {
    console.error("[Users/update]", err.message);
    if (err.constraint === "users_email_key") {
      return res.status(409).json({ error: "El email ya está en uso.", code: "EMAIL_DUPLICATE" });
    }
    res.status(500).json({ error: "Error al actualizar usuario.", code: "SERVER_ERROR" });
  }
};

/** PUT /api/users/:id/password (admin setea contraseña de otro usuario) */
const setPassword = async (req, res) => {
  const { id } = req.params;
  const { newPassword, mustChange } = req.body;

  try {
    const { rowCount } = await db.query("SELECT 1 FROM users WHERE id = $1", [id]);
    if (!rowCount) {
      return res.status(404).json({ error: "Usuario no encontrado.", code: "NOT_FOUND" });
    }

    const hash = await bcrypt.hash(newPassword, env.BCRYPT_ROUNDS);
    await db.query(
      "UPDATE users SET password_hash = $1, must_change_password = $2 WHERE id = $3",
      [hash, mustChange !== false, id]
    );

    // Revocar sesiones activas del usuario afectado
    await tokenService.revokeAllUserTokens(id);

    await auditLog({
      userId:    req.user.id,
      action:    "user.password_reset",
      tableName: "users",
      recordId:  id,
      ip:        req.ip,
      userAgent: req.get("user-agent"),
    });

    res.json({ message: "Contraseña actualizada correctamente." });
  } catch (err) {
    console.error("[Users/setPassword]", err.message);
    res.status(500).json({ error: "Error al cambiar contraseña.", code: "SERVER_ERROR" });
  }
};

/** DELETE /api/users/:id — soft delete (desactivar) */
const remove = async (req, res) => {
  const { id } = req.params;

  // No permitir que el admin se elimine a sí mismo
  if (id === req.user.id) {
    return res.status(400).json({ error: "No puedes desactivar tu propia cuenta.", code: "SELF_DELETE" });
  }

  try {
    const { rows } = await db.query(
      `UPDATE users SET is_active = false WHERE id = $1 RETURNING ${SAFE_FIELDS}`,
      [id]
    );
    if (!rows.length) {
      return res.status(404).json({ error: "Usuario no encontrado.", code: "NOT_FOUND" });
    }

    await tokenService.revokeAllUserTokens(id);
    await auditLog({
      userId:    req.user.id,
      action:    "user.deactivate",
      tableName: "users",
      recordId:  id,
      ip:        req.ip,
      userAgent: req.get("user-agent"),
    });

    res.json({ message: "Usuario desactivado.", data: rows[0] });
  } catch (err) {
    console.error("[Users/remove]", err.message);
    res.status(500).json({ error: "Error al desactivar usuario.", code: "SERVER_ERROR" });
  }
};

module.exports = { list, getOne, create, update, setPassword, remove };
