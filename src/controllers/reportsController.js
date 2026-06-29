"use strict";

const db = require("../config/database");

/**
 * GET /api/reports/daily?fecha=YYYY-MM-DD
 * Resumen del día para supervisor/admin: todas las rutas con sus estados.
 */
const daily = async (req, res) => {
  const fecha = req.query.fecha || new Date().toISOString().slice(0, 10);
  const user  = req.user;

  try {
    const cvFilter = ["supervisor", "gerencia"].includes(user.role)
      ? "AND r.centro_venta = $2"
      : "";
    const params   = [fecha];
    if (cvFilter) params.push(user.centro_venta);

    const { rows } = await db.query(
      `SELECT
         r.ruta,
         r.status,
         r.total_venta,
         r.total_entregador,
         r.diferencia,
         r.id,
         u.name AS repartidor_name,
         r.updated_at,
         (SELECT COUNT(*) FROM pagos p WHERE p.rendicion_id = r.id) AS num_pagos
       FROM rendiciones r
       JOIN users u ON u.id = r.user_id
       WHERE r.fecha = $1 ${cvFilter}
         AND r.status != 'rechazada'
       ORDER BY r.ruta ASC`,
      params
    );

    // Rutas sin rendición del día
    const rutasConRendicion = rows.map(r => r.ruta);
    const TODAS_LAS_RUTAS   = ["3726","3729","3730","3731","3732","3733","3734","3735","3767","3768"];
    const rutasPendientes   = TODAS_LAS_RUTAS.filter(r => !rutasConRendicion.includes(r));

    res.json({
      fecha,
      rendiciones:     rows,
      rutas_pendientes: rutasPendientes,
      totales: {
        total_venta:      rows.reduce((s, r) => s + Number(r.total_venta), 0),
        total_entregador: rows.reduce((s, r) => s + Number(r.total_entregador), 0),
        diferencia:       rows.reduce((s, r) => s + Number(r.diferencia), 0),
        aprobadas:        rows.filter(r => r.status === "aprobada").length,
        enviadas:         rows.filter(r => r.status === "enviada").length,
        borradores:       rows.filter(r => r.status === "borrador").length,
      },
    });
  } catch (err) {
    console.error("[Reports/daily]", err.message);
    res.status(500).json({ error: "Error al generar reporte diario.", code: "SERVER_ERROR" });
  }
};

/**
 * GET /api/reports/ruta/:ruta?desde=YYYY-MM-DD&hasta=YYYY-MM-DD
 * Historial de una ruta en un período.
 */
const byRuta = async (req, res) => {
  const { ruta }              = req.params;
  const { desde, hasta, page = 1, limit = 30 } = req.query;
  const user = req.user;

  // Repartidor solo puede ver su propia ruta
  if (user.role === "repartidor" && ruta !== user.ruta) {
    return res.status(403).json({ error: "Solo puedes ver tu propia ruta.", code: "FORBIDDEN" });
  }

  try {
    const conditions = ["r.ruta = $1"];
    const values     = [ruta];
    let   idx        = 2;

    if (desde) { conditions.push(`r.fecha >= $${idx++}`); values.push(desde); }
    if (hasta) { conditions.push(`r.fecha <= $${idx++}`); values.push(hasta); }

    const where  = `WHERE ${conditions.join(" AND ")} AND r.status != 'rechazada'`;
    const offset = (page - 1) * limit;

    const [data, count] = await Promise.all([
      db.query(
        `SELECT r.*, u.name AS repartidor_name
         FROM rendiciones r JOIN users u ON u.id = r.user_id
         ${where}
         ORDER BY r.fecha DESC LIMIT $${idx} OFFSET $${idx + 1}`,
        [...values, limit, offset]
      ),
      db.query(`SELECT COUNT(*), SUM(total_venta) as suma_venta FROM rendiciones r ${where}`, values),
    ]);

    res.json({
      ruta,
      data:          data.rows,
      total:         parseInt(count.rows[0].count, 10),
      suma_venta:    parseInt(count.rows[0].suma_venta || 0, 10),
      page:          parseInt(page, 10),
      limit:         parseInt(limit, 10),
    });
  } catch (err) {
    console.error("[Reports/byRuta]", err.message);
    res.status(500).json({ error: "Error al generar reporte por ruta.", code: "SERVER_ERROR" });
  }
};

/**
 * GET /api/reports/comisiones?user_id=&periodo=YYYY-MM
 * Comisiones calculadas por período (21→20).
 */
const comisiones = async (req, res) => {
  const { user_id, periodo } = req.query;
  const user = req.user;

  // Repartidor solo puede ver las suyas
  const targetUserId = user.role === "repartidor" ? user.id : (user_id || null);

  try {
    let whereUser = "";
    const values  = [];
    let   idx     = 1;

    if (targetUserId) {
      whereUser = `AND r.user_id = $${idx++}`;
      values.push(targetUserId);
    }

    // Obtener todas las rendiciones aprobadas con totales
    const { rows } = await db.query(
      `SELECT r.fecha, r.ruta, r.total_venta, r.user_id, u.name AS repartidor_name
       FROM rendiciones r
       JOIN users u ON u.id = r.user_id
       WHERE r.status = 'aprobada' ${whereUser}
       ORDER BY r.fecha ASC`,
      values
    );

    // Calcular período de pago (21→20) y comisión
    const byPeriod = {};
    for (const r of rows) {
      const [y, m, d] = r.fecha.split("-").map(Number);
      let payYear  = y;
      let payMonth = m;
      if (d >= 21) {
        payMonth = m === 12 ? 1 : m + 1;
        payYear  = m === 12 ? y + 1 : y;
      }
      const key = `${payYear}-${String(payMonth).padStart(2, "0")}`;
      const comision = Math.round((Number(r.total_venta) / 1.19) * 0.02);

      if (!byPeriod[key]) byPeriod[key] = { periodo: key, total_venta: 0, comision: 0, dias: [] };
      byPeriod[key].total_venta += Number(r.total_venta);
      byPeriod[key].comision    += comision;
      byPeriod[key].dias.push({ fecha: r.fecha, ruta: r.ruta, total_venta: Number(r.total_venta), comision });
    }

    const result = Object.values(byPeriod)
      .filter(p => !periodo || p.periodo === periodo)
      .sort((a, b) => b.periodo.localeCompare(a.periodo));

    res.json({ data: result });
  } catch (err) {
    console.error("[Reports/comisiones]", err.message);
    res.status(500).json({ error: "Error al calcular comisiones.", code: "SERVER_ERROR" });
  }
};

/**
 * GET /api/reports/dashboard
 * KPIs generales para admin/gerencia.
 */
const dashboard = async (req, res) => {
  const hoy  = new Date().toISOString().slice(0, 10);
  const mes  = hoy.slice(0, 7);

  try {
    const [hoyResult, mesResult, pendientesResult] = await Promise.all([
      db.query(
        `SELECT COUNT(*) as rendiciones, SUM(total_venta) as venta, SUM(diferencia) as diferencia
         FROM rendiciones WHERE fecha = $1 AND status != 'rechazada'`,
        [hoy]
      ),
      db.query(
        `SELECT COUNT(*) as rendiciones, SUM(total_venta) as venta
         FROM rendiciones WHERE fecha::text LIKE $1 AND status = 'aprobada'`,
        [`${mes}%`]
      ),
      db.query(
        `SELECT COUNT(*) as pendientes FROM rendiciones WHERE status = 'enviada'`
      ),
    ]);

    res.json({
      hoy: {
        rendiciones: parseInt(hoyResult.rows[0].rendiciones, 10),
        venta:       parseInt(hoyResult.rows[0].venta || 0, 10),
        diferencia:  parseInt(hoyResult.rows[0].diferencia || 0, 10),
      },
      mes: {
        rendiciones_aprobadas: parseInt(mesResult.rows[0].rendiciones, 10),
        venta_total:           parseInt(mesResult.rows[0].venta || 0, 10),
      },
      pendientes_revision: parseInt(pendientesResult.rows[0].pendientes, 10),
    });
  } catch (err) {
    console.error("[Reports/dashboard]", err.message);
    res.status(500).json({ error: "Error al cargar dashboard.", code: "SERVER_ERROR" });
  }
};

module.exports = { daily, byRuta, comisiones, dashboard };
