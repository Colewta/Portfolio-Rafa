import cors from "cors";
import type { RequestHandler } from "express";

export const noStore: RequestHandler = (_request, response, next) => {
  response.setHeader("Cache-Control", "no-store");
  next();
};

export function credentialedCors(origins: ReadonlySet<string>, methods: string[]) {
  return cors({
    origin: (origin, callback) => callback(null, origin !== undefined && origins.has(origin)),
    credentials: true,
    methods,
    allowedHeaders: ["Content-Type"],
  });
}
