"use strict";

const { z } = require("zod");

const VALID_RUTAS = ["3726","3729","3730","3731","3732","3733","3734","3735","3767","3768"];

const pagoSchema = z.object({
  tipo:    z.enum(["cheque", "transferencia", "efectivo"]),
  factura: z.string().max(50).optional().nullable(),
  monto:   z.number().int("Monto debe ser entero.").positive("Monto debe ser positivo."),
});

const createRendicionSchema = z.object({
  fecha:    z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida (YYYY-MM-DD)."),
  ruta:     z.enum(VALID_RUTAS),
  // Venta
  suma_doc: z.number().int().min(0).default(0),
  nc_nulas: z.number().int().min(0).default(0),
  rech_tot: z.number().int().min(0).default(0),
  rech_par: z.number().int().min(0).default(0),
  boletas:  z.number().int().min(0).default(0),
  fac_cred: z.number().int().min(0).default(0),
  bonif:    z.number().int().min(0).default(0),
  // Entregador
  billetes: z.number().int().min(0).default(0),
  monedas:  z.number().int().min(0).default(0),
  getnet:   z.number().int().min(0).default(0),
  gastos:   z.number().int().min(0).default(0),
  // Pagos (cheques/transferencias)
  pagos:    z.array(pagoSchema).default([]),
  nota:     z.string().max(500).optional().nullable(),
});

const updateRendicionSchema = createRendicionSchema.partial().omit({ fecha: true, ruta: true });

const rendicionIdSchema = z.object({
  id: z.string().uuid("ID de rendición inválido."),
});

const supervisorActionSchema = z.object({
  nota: z.string().max(500).optional(),
});

const rendicionQuerySchema = z.object({
  fecha_desde: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  fecha_hasta: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  ruta:        z.enum(VALID_RUTAS).optional(),
  status:      z.enum(["borrador","enviada","aprobada","rechazada"]).optional(),
  page:        z.coerce.number().int().min(1).default(1),
  limit:       z.coerce.number().int().min(1).max(100).default(30),
});

module.exports = {
  createRendicionSchema,
  updateRendicionSchema,
  rendicionIdSchema,
  supervisorActionSchema,
  rendicionQuerySchema,
};
