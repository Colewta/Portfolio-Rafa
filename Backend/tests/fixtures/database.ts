import { mkdtemp, readdir, readFile, rm, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createPrismaClient } from "../../src/lib/prisma.js";

export async function createTestDatabase() {
  const directory = await mkdtemp(join(tmpdir(), "portfolioarq-"));
  const file = join(directory, "test.db");
  const databaseUrl = "file:" + file.split(sep).join("/");
  const prisma = createPrismaClient(databaseUrl);

  async function dispose() {
    await prisma.$disconnect();
    for (const suffix of ["", "-journal", "-wal", "-shm"]) {
      await rm(file + suffix, { force: true });
    }
    await rmdir(directory);
  }

  try {
    const migrations = new URL("../../prisma/migrations/", import.meta.url);
    const entries = await readdir(migrations, { withFileTypes: true });
    const folders = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
    const sqlite = new DatabaseSync(file);
    try {
      for (const folder of folders) {
        const migration = await readFile(new URL(folder + "/migration.sql", migrations), "utf8");
        sqlite.exec(migration);
      }
    } finally {
      sqlite.close();
    }
    return { prisma, databaseUrl, dispose };
  } catch (error) {
    await dispose();
    throw error;
  }
}
