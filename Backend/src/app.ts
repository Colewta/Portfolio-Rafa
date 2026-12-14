import cors from "cors";
import express from "express";
import helmet from "helmet";
import type { Logger } from "pino";
import type { AuthConfig } from "./config/env.js";
import { serveMedia } from "./controllers/media.controller.js";
import type { PrismaClient } from "./generated/prisma/client.js";
import type { MediaRuntime } from "./lib/media-storage.js";
import { errorHandler, notFound } from "./middlewares/errors.js";
import { requestLog } from "./middlewares/request-log.js";
import { adminRouter } from "./routes/admin.routes.js";
import { authRouter } from "./routes/auth.routes.js";
import { apiRouter } from "./routes/index.js";
import type { DatabaseCheck } from "./services/health.service.js";

type AppOptions = {
  frontendOrigins: string[];
  logger: Logger;
  checkDatabase: DatabaseCheck;
  prisma?: PrismaClient;
  auth?: AuthConfig;
  media?: MediaRuntime;
};

export function createApp({ frontendOrigins, logger, checkDatabase, prisma, auth, media }: AppOptions) {
  const app = express();

  app.disable("x-powered-by");
  app.disable("trust proxy");
  app.use(requestLog(logger));
  app.use(helmet());
  if (prisma && auth) {
    app.use("/api/v1/auth", authRouter(prisma, auth, frontendOrigins));
    app.use("/api/v1/admin", adminRouter(prisma, auth.session, frontendOrigins, media));
  }

  app.use(cors({ origin: frontendOrigins }));
  if (prisma && media) app.get("/api/v1/media/:imageId/:variant", serveMedia(prisma, media.storage, false));
  app.use(express.json({ limit: "100kb" }));

  app.use("/api/v1", apiRouter(checkDatabase, prisma));
  app.use(notFound);
  app.use(errorHandler);

  return app;
}
