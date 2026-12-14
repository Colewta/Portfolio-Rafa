import "dotenv/config";
import { parseEnv } from "../config/env.js";
import { LocalMediaStorage } from "../lib/media-storage.js";
import { createPrismaClient } from "../lib/prisma.js";
import { maintainMedia } from "../services/media-maintenance.service.js";

async function run() {
  const args = process.argv.slice(2);
  if (args.length > 1 || args.some((arg) => arg !== "--apply" && arg !== "--dry-run")) {
    console.error("Use npm run media:maintenance ou npm run media:maintenance -- --apply.");
    process.exitCode = 1;
    return;
  }

  const config = parseEnv(process.env);
  const storage = new LocalMediaStorage(config.media.storagePath);
  const prisma = createPrismaClient(config.databaseUrl);
  try {
    const report = await maintainMedia(prisma, storage, { apply: args.includes("--apply"), ttlMs: config.media.tempTtlMs });
    console.log(JSON.stringify(report, null, 2));
    if (report.failures.length) process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

try {
  await run();
} catch {
  console.error("Não foi possível concluir a manutenção. Confira o banco e o armazenamento configurados.");
  process.exitCode = 1;
}
