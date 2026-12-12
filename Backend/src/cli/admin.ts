import "dotenv/config";
import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { parseEnv } from "../config/env.js";
import { createLogger } from "../lib/logger.js";
import { createPrismaClient } from "../lib/prisma.js";
import { createAdmin, resetAdminPassword } from "../services/admin.service.js";
import { AppError } from "../utils/app-error.js";

async function run() {
  const [command, ...extraArgs] = process.argv.slice(2);
  if ((command !== "create" && command !== "reset-password") || extraArgs.length > 0) {
    throw new AppError(400, "INVALID_COMMAND", "Use admin:create ou admin:reset-password sem argumentos.");
  }
  if (!stdin.isTTY || !stdout.isTTY) {
    throw new AppError(400, "TERMINAL_REQUIRED", "Use um terminal interativo para informar as credenciais.");
  }

  const config = parseEnv(process.env);
  const logger = createLogger(config.logLevel);
  const prisma = createPrismaClient(config.databaseUrl);
  const abort = new AbortController();
  let muted = false;
  const output = new Writable({
    write(chunk, encoding, callback) {
      if (muted) callback();
      else stdout.write(chunk, encoding, callback);
    },
  });
  const terminal = createInterface({ input: stdin, output, terminal: true, historySize: 0 });
  terminal.on("SIGINT", () => abort.abort());
  terminal.on("close", () => abort.abort());
  const prompt = (label: string) => terminal.question(label, { signal: abort.signal });

  async function promptPassword(label: string) {
    stdout.write(label);
    muted = true;
    try {
      return await prompt("");
    } finally {
      muted = false;
      stdout.write("\n");
    }
  }

  try {
    const name = command === "create" ? await prompt("Nome: ") : undefined;
    const email = await prompt("E-mail: ");
    const password = await promptPassword("Senha: ");
    const confirmation = await promptPassword("Confirme a senha: ");
    if (password !== confirmation) {
      throw new AppError(400, "PASSWORD_MISMATCH", "A confirmação da senha é diferente.");
    }

    if (command === "create") {
      const admin = await createAdmin(prisma, { name, email, password });
      logger.info({ event: "admin.created", adminId: admin.id }, "Conta administrativa criada");
      console.info("Conta administrativa criada.");
    } else {
      const result = await resetAdminPassword(prisma, { email, password });
      logger.info({ event: "admin.password.reset", ...result }, "Senha redefinida e sessões revogadas");
      console.info("Senha redefinida e sessões revogadas.");
    }
  } finally {
    terminal.close();
    await prisma.$disconnect();
  }
}

try {
  await run();
} catch (error) {
  if (error instanceof AppError) console.error(error.message);
  else if (error instanceof Error && error.name === "AbortError") console.error("Operação cancelada.");
  else console.error("Falha na operação administrativa. Confira as configurações e as migrations do banco.");
  process.exitCode = 1;
}
