"use strict";

/**
 * Middleware de validación con Zod.
 * Valida body, query y params de la request.
 * Responde 400 con lista de errores si la validación falla.
 *
 * Uso:
 *   router.post("/login", validate({ body: loginSchema }), handler)
 */

const validate = (schemas) => (req, res, next) => {
  const errors = [];

  if (schemas.body) {
    const result = schemas.body.safeParse(req.body);
    if (!result.success) {
      errors.push(...result.error.errors.map(e => ({
        field:   e.path.join("."),
        message: e.message,
      })));
    } else {
      req.body = result.data;  // reemplazar con valor parseado/transformado
    }
  }

  if (schemas.query) {
    const result = schemas.query.safeParse(req.query);
    if (!result.success) {
      errors.push(...result.error.errors.map(e => ({
        field:   `query.${e.path.join(".")}`,
        message: e.message,
      })));
    } else {
      req.query = result.data;
    }
  }

  if (schemas.params) {
    const result = schemas.params.safeParse(req.params);
    if (!result.success) {
      errors.push(...result.error.errors.map(e => ({
        field:   `params.${e.path.join(".")}`,
        message: e.message,
      })));
    } else {
      req.params = result.data;
    }
  }

  if (errors.length > 0) {
    return res.status(400).json({
      error:  "Datos de entrada inválidos.",
      code:   "VALIDATION_ERROR",
      fields: errors,
    });
  }

  next();
};

module.exports = { validate };
