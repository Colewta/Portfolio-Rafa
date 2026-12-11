import cors from "cors";
import express from "express";
import helmet from "helmet";
import type { Logger } from "pino";
import { errorHandler, notFound } from "./middlewares/errors.js";
import { requestLog } from "./middlewares/request-log.js";
import { apiRouter } from "./routes/index.js";
import type { DatabaseCheck } from "./services/health.service.js";

type AppOptions = {
  frontendOrigins: string[];
  logger: Logger;
  checkDatabase: DatabaseCheck;
};

export function createApp({ frontendOrigins, logger, checkDatabase }: AppOptions) {
  const app = express();

  app.disable("x-powered-by");
  app.use(requestLog(logger));
  app.use(helmet());
  app.use(cors({ origin: frontendOrigins }));
  app.use(express.json({ limit: "100kb" }));

  app.use("/api/v1", apiRouter(checkDatabase));
  app.use(notFound);
  app.use(errorHandler);

  return app;
}
