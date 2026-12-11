import { pino } from "pino";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { createLogger } from "../src/lib/logger.js";

const frontendOrigin = "http://localhost:5173";
const logger = createLogger("silent");

describe("GET /api/v1/health", () => {
  it("consulta o banco e retorna a versão quando a API está operacional", async () => {
    const checkDatabase = vi.fn().mockResolvedValue(undefined);
    const app = createApp({ frontendOrigins: [frontendOrigin], logger, checkDatabase });

    const response = await request(app)
      .get("/api/v1/health")
      .set("Origin", frontendOrigin)
      .expect("Access-Control-Allow-Origin", frontendOrigin)
      .expect("Cache-Control", "no-store")
      .expect("X-Content-Type-Options", "nosniff")
      .expect("X-Request-Id", /^[0-9a-f-]{36}$/)
      .expect(200);

    expect(checkDatabase).toHaveBeenCalledOnce();
    expect(response.body).toEqual({ data: { status: "ok", database: "up", version: "v1" } });
  });

  it("responde com 503 e omite detalhes internos quando o banco falha", async () => {
    const checkDatabase = vi.fn().mockRejectedValue(new Error("Erro privado do SQLite"));
    const app = createApp({ frontendOrigins: [frontendOrigin], logger, checkDatabase });

    const response = await request(app).get("/api/v1/health")
      .expect("Cache-Control", "no-store")
      .expect(503);

    expect(response.body).toEqual({
      error: {
        code: "DATABASE_UNAVAILABLE",
        message: "Banco de dados indisponível.",
        requestId: response.headers["x-request-id"],
      },
    });
  });

  it("omite a permissão CORS para uma origem fora da lista", async () => {
    const app = createApp({
      frontendOrigins: [frontendOrigin],
      logger,
      checkDatabase: vi.fn().mockResolvedValue(undefined),
    });

    const response = await request(app).get("/api/v1/health")
      .set("Origin", "https://outro.example")
      .expect(200);

    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
  });
});

describe("Erros da API", () => {
  const app = createApp({
    frontendOrigins: [frontendOrigin],
    logger,
    checkDatabase: vi.fn().mockResolvedValue(undefined),
  });

  it("responde com 404 e associa o erro a um identificador gerado pelo servidor", async () => {
    const response = await request(app).get("/api/v1/inexistente")
      .set("X-Request-Id", "identificador-externo")
      .expect("X-Request-Id", /^[0-9a-f-]{36}$/)
      .expect(404);

    expect(response.body).toEqual({
      error: {
        code: "NOT_FOUND",
        message: "Rota não encontrada.",
        requestId: response.headers["x-request-id"],
      },
    });
  });

  it("responde com 400 quando recebe JSON malformado", async () => {
    const response = await request(app).post("/api/v1/inexistente")
      .type("json")
      .send('{"campo":')
      .expect(400);

    expect(response.body).toEqual({
      error: {
        code: "INVALID_JSON",
        message: "Envie um JSON válido.",
        requestId: response.headers["x-request-id"],
      },
    });
  });

  it("responde com 413 quando o corpo excede o limite", async () => {
    const response = await request(app).post("/api/v1/inexistente")
      .send({ payload: "a".repeat(102_400) })
      .expect(413);

    expect(response.body.error.code).toBe("PAYLOAD_TOO_LARGE");
  });
});

it("registra metadados sem incluir valores enviados na requisição ou causas internas", async () => {
  const logs: string[] = [];
  const capturingLogger = pino({ base: null }, {
    write(line: string) {
      logs.push(line);
    },
  });
  const app = createApp({
    frontendOrigins: [frontendOrigin],
    logger: capturingLogger,
    checkDatabase: vi.fn().mockRejectedValue(new Error("causa-privada")),
  });

  const response = await request(app)
    .get("/api/v1/health?token=segredo-da-query")
    .set("Authorization", "Bearer segredo-do-header")
    .type("json")
    .send({ conteudo: "segredo-do-corpo" })
    .expect(503);

  expect(logs.map((line) => JSON.parse(line))).toContainEqual(expect.objectContaining({
    req: { id: response.headers["x-request-id"], method: "GET" },
    res: { statusCode: 503 },
    responseTime: expect.any(Number),
  }));
  expect(logs.join("")).not.toMatch(/segredo-|causa-privada/);
});
