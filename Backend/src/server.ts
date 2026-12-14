import "dotenv/config";
import { createApp } from "./app.js";
import { parseEnv } from "./config/env.js";
import { createLogger } from "./lib/logger.js";
import { LocalMediaStorage } from "./lib/media-storage.js";
import { createPrismaClient } from "./lib/prisma.js";
import { purgeExpiredSessions } from "./services/session.service.js";

const config = parseEnv(process.env);
const logger = createLogger(config.logLevel);
const prisma = createPrismaClient(config.databaseUrl);

const app = createApp({
  frontendOrigins: config.frontendOrigins,
  logger,
  prisma,
  auth: config.auth,
  media: { config: config.media, storage: new LocalMediaStorage(config.media.storagePath) },
  async checkDatabase() {
    await prisma.category.findFirst({ select: { id: true } });
  },
});

async function cleanupSessions() {
  try {
    const removed = await purgeExpiredSessions(prisma, config.auth.session.idleMs);
    if (removed.count > 0) {
      logger.info({ event: "admin.sessions.expired", removedSessions: removed.count }, "Sessões expiradas removidas");
    }
  } catch {
    logger.warn({ event: "admin.sessions.cleanup_failed" }, "Falha ao remover sessões expiradas");
  }
}

const cleanupTimer = setInterval(() => void cleanupSessions(), 60 * 60_000).unref();

const server = app.listen(config.port, () => {
  logger.info({ port: config.port, environment: config.nodeEnv }, "Servidor HTTP ativo");
  void cleanupSessions();
});

async function disconnectDatabase() {
  try {
    await prisma.$disconnect();
  } catch {
    logger.error("Falha ao encerrar a conexão com o banco");
    process.exitCode = 1;
  }
}

server.on("error", (error: NodeJS.ErrnoException) => {
  clearInterval(cleanupTimer);
  logger.error({ code: error.code, port: config.port }, "Falha no servidor HTTP");
  process.exitCode = 1;
  void disconnectDatabase();
});

let shuttingDown = false;

function shutdown(signal: NodeJS.Signals) {
  if (shuttingDown) return;
  shuttingDown = true;
  clearInterval(cleanupTimer);

  logger.info({ signal }, "Encerrando servidor HTTP");
  const timeout = setTimeout(() => server.closeAllConnections(), 10_000).unref();

  server.close((error) => {
    clearTimeout(timeout);
    if (error) {
      logger.error("Falha ao encerrar o servidor HTTP");
      process.exitCode = 1;
    }
    void disconnectDatabase();
  });
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
