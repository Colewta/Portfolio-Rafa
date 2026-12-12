import type { RequestHandler } from "express";
import type { ZodType } from "zod";
import { AppError } from "../utils/app-error.js";

export function parseInput<T>(schema: ZodType<T>, input: unknown, message: string): T {
  const result = schema.safeParse(input);

  if (!result.success) {
    throw new AppError(400, "VALIDATION_ERROR", message);
  }

  return result.data;
}

export function validateBody(schema: ZodType): RequestHandler {
  return (request, _response, next) => {
    request.body = parseInput(schema, request.body, "O corpo da requisição é inválido.");
    next();
  };
}
