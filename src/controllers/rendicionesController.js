"use strict";

const db           = require("../config/database");
const { auditLog } = require("../services/auditService");
const { getClient } = require("../config/database");

// Calcula totales desde los campos brutos
const calcTotales = (d) => {
  const totalVenta      = d.suma_doc - d.nc_nulas - d.rech_tot - d.rech_par + d.boletas + d.fac_cred - d.bonif;
  const totalEntregador = d.billetes + d.monedas + d.getnet + d.gastos;
  const diferencia      = totalVenta - totalEntregador;
  return { total_venta: totalVenta, total_entregador: totalEntregador, diferencia };
};

/** GET /api/rendiciones */
const list = async (req, res) => {
  const { fecha_desde, fecha_hasta, ruta, status, page, limit } = req.query;
  const user = req.user;

  try {
    const conditions = [];
    const values     = [];
    let   idx        = 1;

    // Filtro por rol: repartidor solo ve las suyas
    if (user.role === "repartidor") {
      conditions.push(`r.user_id = $${idx++}`);
      values.push(user.id);
    } else if (user.role === "supervisor" || user.role === "gerencia") {
      conditions.push(`r.centro_venta = $${idx++}`);
      values.push(user.centro_venta);
    }
    // admin ve todo

    if (fecha_desde) { conditions.push(`r.fecha >= $${idx++}`); values.push(fecha_desde); }
    if (fecha_hasta) { conditions.push(`r.fecha <= $${idx++}`); values.push(fecha_hasta); }
    if (ruta)        { conditions.push(`r.ruta = $${idx++}`);   values.push(ruta); }
    if (status)      { conditions.push(`r.status = $${idx++}`); values.push(status); }

    const where  = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const offset = (page - 1) * limit;

    const [dataResult, countResult] = await Promise.all([
      db.query(
        `SELECT r.*, u.name AS user_name,
                sup.name AS supervisor_name,
                (SELECT json_agg(p.*) FROM pagos p WHERE p.rendicion_id = r.id) AS pagos
         FROM rendiciones r
         JOIN users u ON u.id = r.user_id
         LEFT JOIN users sup ON sup.id = r.supervisor_id
         ${where}
         ORDER BY r.fecha DESC, r.created_at DESC
         LIMIT $${idx} OFFSET $${idx + 1}`,
        [...values, limit, offset]
      ),
      db.query(
        `SELECT COUNT(*) FROM rendiciones r ${where}`,
        values
      ),
    ]);

    res.json({
      data:  dataResult.rows,
      total: parseInt(countResult.rows[0].count, 10),
      page,
      limit,
    });
  } catch (err) {
    console.error("[Rendiciones/list]", err.message);
    res.status(500).json({ error: "Error al obtener rendiciones.", code: "SERVER_ERROR" });
  }
};

/** GET /api/rendiciones/:id */
const getOne = async (req, res) => {
  const { id } = req.params;
  const user   = req.user;

  try {
    const { rows } = await db.query(
      `SELECT r.*, u.name AS user_name, sup.name AS supervisor_name,
              (SELECT json_agg(p.*) FROM pagos p WHERE p.rendicion_id = r.id) AS pagos
       FROM rendiciones r
       JOIN users u ON u.id = r.user_id
       LEFT JOIN users sup ON sup.id = r.supervisor_id
       WHERE r.id = $1`,
      [id]
    );

    if (!rows.length) {
      return res.status(404).json({ error: "Rendición no encontrada.", code: "NOT_FOUND" });
    }

    const r = rows[0];

    // Control de acceso a nivel de registro
    if (user.role === "repartidor" && r.user_id !== user.id) {
      return res.status(403).json({ error: "Acceso denegado.", code: "FORBIDDEN" });
    }

    res.json({ data: r });
  } catch (err) {
    console.error("[Rendiciones/getOne]", err.message);
    res.status(500).json({ error: "Error al obtener rendición.", code: "SERVER_ERROR" });
  }
};

/** POST /api/rendiciones */
const create = async (req, res) => {
  const user = req.user;
  const d    = req.body;

  // Repartidor solo puede crear rendiciones de su propia ruta
  if (user.role === "repartidor" && d.ruta !== user.ruta) {
    return res.status(403).json({
      error: `Solo puedes crear rendiciones para tu ruta (${user.ruta}).`,
      code:  "WRONG_ROUTE",
    });
  }

  const client = await getClient();
  try {
    await client.query("BEGIN");

    const totales = calcTotales(d);

    const { rows } = await client.query(
      `INSERT INTO rendiciones
         (user_id, fecha, ruta, centro_venta,
          suma_doc, nc_nulas, rech_tot, rech_par, boletas, fac_cred, bonif,
          total_venta, billetes, monedas, getnet, gastos, total_entregador, diferencia, nota)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
       RETURNING *`,
      [
        user.id, d.fecha, d.ruta, user.centro_venta,
        d.suma_doc, d.nc_nulas, d.rech_tot, d.rech_par, d.boletas, d.fac_cred, d.bonif,
        totales.total_venta,
        d.billetes, d.monedas, d.getnet, d.gastos,
        totales.total_entregador, totales.diferencia,
        d.nota || null,
      ]
    );

    const rendicionId = rows[0].id;

    // Insertar pagos si vienen en el body
    if (d.pagos && d.pagos.length > 0) {
      for (const pago of d.pagos) {
        await client.query(
          "INSERT INTO pagos (rendicion_id, tipo, factura, monto) VALUES ($1,$2,$3,$4)",
          [rendicionId, pago.tipo, pago.factura || null, pago.monto]
        );
      }
    }

    await client.query("COMMIT");

    await auditLog({
      userId: user.id, action: "rendicion.create", tableName: "rendiciones",
      recordId: rendicionId, newData: { ruta: d.ruta, fecha: d.fecha, ...totales },
      ip: req.ip, userAgent: req.get("user-agent"),
    });

    res.status(201).json({ data: rows[0] });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("[Rendiciones/create]", err.message);
    if (err.code === "23505") {
      return res.status(409).json({
        error: "Ya existe una rendición activa para esta ruta y fecha.",
        code:  "DUPLICATE_RENDICION",
      });
    }
    res.status(500).json({ error: "Error al crear rendición.", code: "SERVER_ERROR" });
  } finally {
    client.release();
  }
};

/** PUT /api/rendiciones/:id */
const update = async (req, res) => {
  const { id } = req.params;
  const user   = req.user;
  const d      = req.body;

  const client = await getClient();
  try {
    await client.query("BEGIN");

    const old = await client.query("SELECT * FROM rendiciones WHERE id = $1", [id]);
    if (!old.rowCount) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Rendición no encontrada.", code: "NOT_FOUND" });
    }

    const r = old.rows[0];

    // Solo el dueño puede editar, y solo en estado borrador
    if (user.role === "repartidor" && r.user_id !== user.id) {
      await client.query("ROLLBACK");
      return res.status(403).json({ error: "Acceso denegado.", code: "FORBIDDEN" });
    }
    if (user.role === "repartidor" && r.status !== "borrador") {
      await client.query("ROLLBACK");
      return res.status(400).json({
        error: "Solo puedes editar rendiciones en borrador.",
        code:  "WRONG_STATUS",
      });
    }

    const totales = calcTotales({ ...r, ...d });

    const { rows } = await client.query(
      `UPDATE rendiciones SET
         suma_doc=$1, nc_nulas=$2, rech_tot=$3, rech_par=$4, boletas=$5, fac_cred=$6, bonif=$7,
         total_venta=$8, billetes=$9, monedas=$10, getnet=$11, gastos=$12,
         total_entregador=$13, diferencia=$14, nota=$15
       WHERE id = $16
       RETURNING *`,
      [
        d.suma_doc ?? r.suma_doc, d.nc_nulas ?? r.nc_nulas, d.rech_tot ?? r.rech_tot,
        d.rech_par ?? r.rech_par, d.boletas ?? r.boletas, d.fac_cred ?? r.fac_cred,
        d.bonif ?? r.bonif, totales.total_venta,
        d.billetes ?? r.billetes, d.monedas ?? r.monedas, d.getnet ?? r.getnet,
        d.gastos ?? r.gastos, totales.total_entregador, totales.diferencia,
        d.nota ?? r.nota, id,
      ]
    );

    // Reemplazar pagos si se envían
    if (d.pagos !== undefined) {
      await client.query("DELETE FROM pagos WHERE rendicion_id = $1", [id]);
      for (const pago of d.pagos) {
        await client.query(
          "INSERT INTO pagos (rendicion_id, tipo, factura, monto) VALUES ($1,$2,$3,$4)",
          [id, pago.tipo, pago.factura || null, pago.monto]
        );
      }
    }

    await client.query("COMMIT");

    await auditLog({
      userId: user.id, action: "rendicion.update", tableName: "rendiciones",
      recordId: id, oldData: r, newData: rows[0],
      ip: req.ip, userAgent: req.get("user-agent"),
    });

    res.json({ data: rows[0] });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("[Rendiciones/update]", err.message);
    res.status(500).json({ error: "Error al actualizar rendición.", code: "SERVER_ERROR" });
  } finally {
    client.release();
  }
};

/** POST /api/rendiciones/:id/submit — repartidor envía para revisión */
const submit = async (req, res) => {
  const { id } = req.params;
  const user   = req.user;

  try {
    const { rows } = await db.query("SELECT * FROM rendiciones WHERE id = $1", [id]);
    if (!rows.length) {
      return res.status(404).json({ error: "Rendición no encontrada.", code: "NOT_FOUND" });
    }

    const r = rows[0];
    if (user.role === "repartidor" && r.user_id !== user.id) {
      return res.status(403).json({ error: "Acceso denegado.", code: "FORBIDDEN" });
    }
    if (r.status !== "borrador") {
      return res.status(400).json({ error: "Solo puedes enviar rendiciones en borrador.", code: "WRONG_STATUS" });
    }

    const { rows: updated } = await db.query(
      "UPDATE rendiciones SET status = 'enviada' WHERE id = $1 RETURNING *",
      [id]
    );

    await auditLog({
      userId: user.id, action: "rendicion.submit", tableName: "rendiciones",
      recordId: id, ip: req.ip, userAgent: req.get("user-agent"),
    });

    res.json({ data: updated[0] });
  } catch (err) {
    console.error("[Rendiciones/submit]", err.message);
    res.status(500).json({ error: "Error al enviar rendición.", code: "SERVER_ERROR" });
  }
};

/** POST /api/rendiciones/:id/approve — supervisor aprueba */
const approve = async (req, res) => {
  const { id }   = req.params;
  const { nota } = req.body;
  const user     = req.user;

  try {
    const { rows } = await db.query("SELECT * FROM rendiciones WHERE id = $1", [id]);
    if (!rows.length) return res.status(404).json({ error: "Rendición no encontrada.", code: "NOT_FOUND" });

    if (rows[0].status !== "enviada") {
      return res.status(400).json({ error: "Solo puedes aprobar rendiciones enviadas.", code: "WRONG_STATUS" });
    }

    const { rows: updated } = await db.query(
      `UPDATE rendiciones SET status = 'aprobada', supervisor_id = $1, supervisor_nota = $2, supervisor_at = NOW()
       WHERE id = $3 RETURNING *`,
      [user.id, nota || null, id]
    );

    await auditLog({
      userId: user.id, action: "rendicion.approve", tableName: "rendiciones",
      recordId: id, ip: req.ip, userAgent: req.get("user-agent"),
    });

    res.json({ data: updated[0] });
  } catch (err) {
    console.error("[Rendiciones/approve]", err.message);
    res.status(500).json({ error: "Error al aprobar rendición.", code: "SERVER_ERROR" });
  }
};

/** POST /api/rendiciones/:id/reject — supervisor rechaza */
const reject = async (req, res) => {
  const { id }   = req.params;
  const { nota } = req.body;
  const user     = req.user;

  try {
    const { rows } = await db.query("SELECT * FROM rendiciones WHERE id = $1", [id]);
    if (!rows.length) return res.status(404).json({ error: "Rendición no encontrada.", code: "NOT_FOUND" });

    if (!["enviada", "aprobada"].includes(rows[0].status)) {
      return res.status(400).json({ error: "No se puede rechazar en el estado actual.", code: "WRONG_STATUS" });
    }

    const { rows: updated } = await db.query(
      `UPDATE rendiciones SET status = 'rechazada', supervisor_id = $1, supervisor_nota = $2, supervisor_at = NOW()
       WHERE id = $3 RETURNING *`,
      [user.id, nota || null, id]
    );

    await auditLog({
      userId: user.id, action: "rendicion.reject", tableName: "rendiciones",
      recordId: id, newData: { nota }, ip: req.ip, userAgent: req.get("user-agent"),
    });

    res.json({ data: updated[0] });
  } catch (err) {
    console.error("[Rendiciones/reject]", err.message);
    res.status(500).json({ error: "Error al rechazar rendición.", code: "SERVER_ERROR" });
  }
};

/** DELETE /api/rendiciones/:id — solo admin */
const remove = async (req, res) => {
  const { id } = req.params;
  try {
    const old = await db.query("SELECT * FROM rendiciones WHERE id = $1", [id]);
    if (!old.rowCount) return res.status(404).json({ error: "Rendición no encontrada.", code: "NOT_FOUND" });

    await db.query("DELETE FROM rendiciones WHERE id = $1", [id]);

    await auditLog({
      userId: req.user.id, action: "rendicion.delete", tableName: "rendiciones",
      recordId: id, oldData: old.rows[0], ip: req.ip, userAgent: req.get("user-agent"),
    });

    res.json({ message: "Rendición eliminada." });
  } catch (err) {
    console.error("[Rendiciones/remove]", err.message);
    res.status(500).json({ error: "Error al eliminar rendición.", code: "SERVER_ERROR" });
  }
};

module.exports = { list, getOne, create, update, submit, approve, reject, remove };
