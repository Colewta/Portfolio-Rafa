import type { ErrorRequestHandler, RequestHandler } from "express";
import type { ApiError } from "../types/http.js";
import { AppError } from "../utils/app-error.js";

const parserErrors = new Map([
  ["entity.parse.failed", new AppError(400, "INVALID_JSON", "Envie um JSON válido.")],
  ["entity.too.large", new AppError(413, "PAYLOAD_TOO_LARGE", "O corpo da requisição excede o limite.")],
  ["encoding.unsupported", new AppError(415, "UNSUPPORTED_ENCODING", "A codificação do corpo não é suportada.")],
  ["charset.unsupported", new AppError(415, "UNSUPPORTED_CHARSET", "O conjunto de caracteres não é suportado.")],
  ["request.size.invalid", new AppError(400, "INVALID_BODY_SIZE", "O tamanho do corpo da requisição é inválido.")],
  ["request.aborted", new AppError(400, "REQUEST_ABORTED", "O envio do corpo foi interrompido.")],
]);

const internalError = new AppError(500, "INTERNAL_ERROR", "Ocorreu um erro interno.");

export const notFound: RequestHandler = (_request, _response, next) => {
  next(new AppError(404, "NOT_FOUND", "Rota não encontrada."));
};

export const errorHandler: ErrorRequestHandler<Record<string, string>, ApiError> = (
  error: unknown,
  request,
  response,
  next,
) => {
  if (response.headersSent) return next(error);

  let appError = internalError;
  if (error instanceof AppError) {
    appError = error;
  } else if (error instanceof URIError && "status" in error && error.status === 400) {
    appError = new AppError(400, "VALIDATION_ERROR", "O parâmetro da rota é inválido.");
  } else if (error instanceof Error && "type" in error && typeof error.type === "string") {
    appError = parserErrors.get(error.type) ?? internalError;
  }

  request.log.setBindings({ errorCode: appError.code });

  response.status(appError.status).json({
    error: {
      code: appError.code,
      message: appError.message,
      requestId: String(request.id),
    },
  });
};
