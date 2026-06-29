"use strict";

const { z } = require("zod");

const loginSchema = z.object({
  email:    z.string().email("Email inválido.").toLowerCase().trim(),
  password: z.string().min(1, "Contraseña requerida."),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(1, "Refresh token requerido."),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Contraseña actual requerida."),
  newPassword: z
    .string()
    .min(8, "Mínimo 8 caracteres.")
    .regex(/[A-Z]/, "Debe incluir al menos una mayúscula.")
    .regex(/[0-9]/, "Debe incluir al menos un número.")
    .regex(/[^A-Za-z0-9]/, "Debe incluir al menos un símbolo (!@#$%)."),
}).refine(d => d.currentPassword !== d.newPassword, {
  message: "La nueva contraseña no puede ser igual a la actual.",
  path: ["newPassword"],
});

module.exports = { loginSchema, refreshSchema, changePasswordSchema };
