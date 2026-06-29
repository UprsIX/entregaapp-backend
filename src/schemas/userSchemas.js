"use strict";

const { z } = require("zod");

const VALID_ROLES  = ["repartidor", "supervisor", "admin", "gerencia"];
const VALID_RUTAS  = ["3726","3729","3730","3731","3732","3733","3734","3735","3767","3768"];

const createUserSchema = z.object({
  name:         z.string().min(2, "Nombre requerido.").max(100).trim(),
  email:        z.string().email("Email inválido.").toLowerCase().trim(),
  password: z
    .string()
    .min(8, "Mínimo 8 caracteres.")
    .regex(/[A-Z]/, "Debe incluir una mayúscula.")
    .regex(/[0-9]/, "Debe incluir un número.")
    .regex(/[^A-Za-z0-9]/, "Debe incluir un símbolo."),
  role:         z.enum(VALID_ROLES),
  ruta:         z.enum(VALID_RUTAS).optional().nullable(),
  centro_venta: z.string().max(50).default("CV Temuco"),
}).refine(d => {
  // Los repartidores deben tener una ruta asignada
  if (d.role === "repartidor" && !d.ruta) return false;
  return true;
}, { message: "Los repartidores deben tener una ruta asignada.", path: ["ruta"] });

const updateUserSchema = z.object({
  name:         z.string().min(2).max(100).trim().optional(),
  email:        z.string().email().toLowerCase().trim().optional(),
  role:         z.enum(VALID_ROLES).optional(),
  ruta:         z.enum(VALID_RUTAS).optional().nullable(),
  centro_venta: z.string().max(50).optional(),
  is_active:    z.boolean().optional(),
});

const adminSetPasswordSchema = z.object({
  newPassword: z
    .string()
    .min(8, "Mínimo 8 caracteres.")
    .regex(/[A-Z]/, "Debe incluir una mayúscula.")
    .regex(/[0-9]/, "Debe incluir un número.")
    .regex(/[^A-Za-z0-9]/, "Debe incluir un símbolo."),
  mustChange: z.boolean().default(true),
});

const userIdSchema = z.object({
  id: z.string().uuid("ID de usuario inválido."),
});

module.exports = { createUserSchema, updateUserSchema, adminSetPasswordSchema, userIdSchema };
