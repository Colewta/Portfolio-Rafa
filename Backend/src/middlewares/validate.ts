import type { RequestHandler } from "express";
import type { ZodType } from "zod";
import { AppError } from "../utils/app-error.js";

export function validateBody(schema: ZodType): RequestHandler {
  return (request, _response, next) => {
    const result = schema.safeParse(request.body);

    if (!result.success) {
      return next(new AppError(400, "VALIDATION_ERROR", "O corpo da requisição é inválido."));
    }

    request.body = result.data;
    next();
  };
}
