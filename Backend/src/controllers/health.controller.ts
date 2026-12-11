import type { RequestHandler } from "express";
import { checkHealth, type DatabaseCheck } from "../services/health.service.js";
import type { ApiSuccess } from "../types/http.js";

type HealthResponse = ApiSuccess<Awaited<ReturnType<typeof checkHealth>>>;

export function healthController(
  checkDatabase: DatabaseCheck,
): RequestHandler<Record<string, string>, HealthResponse> {
  return async (_request, response) => {
    response.setHeader("Cache-Control", "no-store");
    response.json({ data: await checkHealth(checkDatabase) });
  };
}
