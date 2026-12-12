import type { RequestHandler } from "express";
import { AppError } from "../utils/app-error.js";

export function requireTrustedOrigin(origins: ReadonlySet<string>): RequestHandler {
  return (request, _response, next) => {
    const origin = request.get("Origin");
    if (!origin || !origins.has(origin)) {
      return next(new AppError(403, "UNTRUSTED_ORIGIN", "Origem da requisição não autorizada."));
    }
    next();
  };
}

export const requireJson: RequestHandler = (request, _response, next) => {
  if (!request.is("application/json")) {
    return next(new AppError(415, "UNSUPPORTED_MEDIA_TYPE", "Envie o corpo como application/json."));
  }
  next();
};
