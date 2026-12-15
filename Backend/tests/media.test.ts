import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFile, readdir, rm, utimes } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { join } from "node:path";
import { Readable } from "node:stream";
import sharp from "sharp";
import request from "supertest";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { parseEnv } from "../src/config/env.js";
import { createLogger } from "../src/lib/logger.js";
import { LocalMediaStorage, mediaObjectKey } from "../src/lib/media-storage.js";
import { createAdmin } from "../src/services/admin.service.js";
import { maintainMedia } from "../src/services/media-maintenance.service.js";
import { createMediaFixture, sampleImages } from "./fixtures/media.js";
import { createPortfolioFixture } from "./fixtures/portfolio.js";

const origin = "http://localhost:5173";
const gallery = "/api/v1/admin/projects/demo-casa/images";
const draftGallery = "/api/v1/admin/projects/demo-rascunho/images";
const credentials = { email: "media@example.test", password: "frase fictícia de teste de mídia" };
const description = { alt: "Planta fictícia", caption: "Corte da galeria", type: "PLAN" };
const bytes = (value: Buffer) => () => Readable.from(value);
type Attachment = { file: Buffer; name: string; mime: string };

let fixture: Awaited<ReturnType<typeof createPortfolioFixture>>;
let media: Awaited<ReturnType<typeof createMediaFixture>>;
let app: ReturnType<typeof createApp>;
let api: ReturnType<typeof request>;
let cookie: string;
let examples: Awaited<ReturnType<typeof sampleImages>>;

const png = (): Attachment => ({ file: examples.transparent, name: "planta.png", mime: "image/png" });
const jpeg = (): Attachment => ({ file: examples.oriented, name: "foto.jpg", mime: "image/jpeg" });
const webp = (): Attachment => ({ file: examples.webp, name: "render.webp", mime: "image/webp" });

function write(method: "post" | "patch" | "put" | "delete", path: string) {
  return api[method](path).set("Cookie", cookie).set("Origin", origin);
}

function attach(
  files: Attachment[],
  metadata: unknown = files.map(() => description),
  path = gallery,
  client = write("post", path),
) {
  client.field("metadata", JSON.stringify(metadata));
  for (const { file, name, mime } of files) client.attach("files", file, { filename: name, contentType: mime });
  return client;
}

async function upload(path = gallery, files = [png()]) {
  return (await attach(files, undefined, path).expect(201)).body.data;
}

async function objects() {
  const keys = [];
  for await (const key of media.storage.objects()) keys.push(key);
  return keys;
}

async function storedVariant(id: string, kind: "THUMBNAIL" | "MEDIUM" | "LARGE") {
  return fixture.prisma.projectImageVariant.findFirstOrThrow({ where: { imageId: id, kind } });
}

beforeAll(async () => {
  examples = await sampleImages();
});

beforeEach(async () => {
  fixture = await createPortfolioFixture();
  media = await createMediaFixture(fixture.databaseUrl);
  const env = parseEnv({ NODE_ENV: "test", DATABASE_URL: fixture.databaseUrl });
  await createAdmin(fixture.prisma, { name: "Conta fictícia de mídia", ...credentials });
  app = createApp({
    prisma: fixture.prisma,
    auth: env.auth,
    media,
    logger: createLogger("silent"),
    frontendOrigins: [origin],
    checkDatabase: async () => {},
  });
  api = request(app);
  const login = await api.post("/api/v1/auth/login").set("Origin", origin).send(credentials).expect(200);
  const headers: unknown = login.headers["set-cookie"];
  const first: unknown = Array.isArray(headers) ? headers[0] : headers;
  cookie = typeof first === "string" ? first.split(";", 1)[0] ?? "" : "";
  expect(cookie).toMatch(/^portfolio_session=.+$/);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await fixture?.dispose();
  await media?.dispose();
});

describe("Upload e otimização", () => {
  it("correlaciona imagens com nomes iguais e rejeita duplicações sem remover arquivos confirmados", async () => {
    const first = "c7999ebd-95af-4207-b1c0-769f303ca3d6";
    const second = "0f279eef-8d38-4ae9-82a8-3b6b1909e34e";
    const files = [webp(), webp()];
    const metadata = [{ ...description, clientId: first }, { ...description, clientId: second }];
    const created = await attach(files, metadata).expect(201);
    expect(created.body.data.map(({ id }: { id: string }) => id)).toEqual([first, second]);
    const keys = (await objects()).sort();
    expect((await attach(files, metadata).expect(409)).body.error.code).toBe("IMAGE_UPLOAD_ID_CONFLICT");
    expect((await objects()).sort()).toEqual(keys);
    await attach(files, [metadata[0], metadata[0]]).expect(400);
    await write("patch", gallery + "/" + first).send({ ...description, clientId: second }).expect(400);
  });

  it("grava o PNG original privado e três WebP sem cortar, ampliar ou remover o alfa", async () => {
    const [image] = await upload();
    expect(image).toMatchObject({ type: "PLAN", processingProfile: "TECHNICAL", isCover: false, sortOrder: 3,
      width: 1600, height: 800, original: { format: "png", sizeBytes: examples.transparent.length } });
    expect(image.variants.map(({ kind, width, height }: { kind: string; width: number; height: number }) =>
      [kind, width, height])).toEqual([["thumbnail", 480, 240], ["medium", 1280, 640], ["large", 1600, 800]]);
    expect(JSON.stringify(image)).not.toMatch(/storageKey|staging|planta\.png/i);
    for (const kind of ["THUMBNAIL", "MEDIUM", "LARGE"] as const) {
      const variant = await storedVariant(image.id, kind);
      const encoded = await readFile(join(media.path, variant.storageKey));
      const dimensions = await sharp(encoded).metadata();
      expect(dimensions).toMatchObject({
        format: "webp", width: variant.width, height: variant.height, hasAlpha: true, space: "srgb",
      });
      expect(encoded.length).toBe(variant.sizeBytes);
      expect(dimensions.exif).toBeUndefined();
      expect(dimensions.icc).toBeUndefined();
    }
    const row = await fixture.prisma.projectImage.findUniqueOrThrow({ where: { id: image.id } });
    expect(await readFile(join(media.path, row.originalStorageKey!))).toEqual(examples.transparent);
    expect(await media.storage.stages()).toEqual([]);
    expect(await objects()).toHaveLength(4);
  });

  it("aceita JPEG e WebP no mesmo lote, associando metadados por posição e corrigindo EXIF", async () => {
    const response = await attach([jpeg(), webp()], [
      { alt: "Foto da galeria", type: "PHOTOGRAPH" }, { alt: "Render da galeria", type: "RENDER" },
    ]).expect(201);
    const [photo, render] = response.body.data;
    expect(photo).toMatchObject({ alt: "Foto da galeria", width: 40, height: 80, sortOrder: 3, processingProfile: "VISUAL" });
    expect(photo.variants[0]).toMatchObject({ width: 40, height: 80 });
    expect(render).toMatchObject({ alt: "Render da galeria", width: 68, height: 36, sortOrder: 4 });
    expect(render.variants[2]).toMatchObject({ width: 68, height: 36 });
    const large = await storedVariant(photo.id, "LARGE");
    expect(await sharp(join(media.path, large.storageKey)).metadata()).toMatchObject({ format: "webp", width: 40, height: 80 });
    expect(await objects()).toHaveLength(8);
  });

  it("mantém o nome enviado fora dos caminhos e dos metadados", async () => {
    await attach([{ ...jpeg(), name: "../../fora-uploads.exe" }]).expect(201);
    expect(await readdir(media.path)).toEqual(["projects", "staging"]);
    expect((await objects()).every((key) => !key.includes("fora-uploads") && !key.includes(".."))).toBe(true);
    await expect(media.storage.read("../test.db")).rejects.toThrow("Chave");
  });

  it("rejeita o lote inteiro se o segundo arquivo tiver conteúdo falso", async () => {
    const falseImage: Attachment = { file: Buffer.from("conteudo de teste sem assinatura de imagem"), name: "falso.png", mime: "image/png" };
    const response = await attach([png(), falseImage]).expect(415);
    expect(response.body.error.code).toBe("IMAGE_FORMAT_NOT_ALLOWED");
    expect(await fixture.prisma.projectImage.count()).toBe(3);
    expect(await objects()).toEqual([]);
    expect(await media.storage.stages()).toEqual([]);
  });

  it("rejeita MIME divergente, SVG e arquivos truncados", async () => {
    await attach([{ ...png(), mime: "image/jpeg" }]).expect(415);
    await attach([{ file: Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"), name: "figura.svg", mime: "image/svg+xml" }]).expect(415);
    const broken = await attach([{ ...png(), file: examples.transparent.subarray(0, 200) }]).expect(400);
    expect(broken.body.error.code).toBe("IMAGE_CORRUPT");
    expect(await objects()).toEqual([]);
    expect(await media.storage.stages()).toEqual([]);
  });

  it("rejeita JPEGs concatenados como um único arquivo", async () => {
    const concatenated = Buffer.concat([examples.oriented, examples.oriented]);
    expect((await attach([{ ...jpeg(), file: concatenated }]).expect(400)).body.error.code).toBe("IMAGE_CORRUPT");
    expect(await objects()).toEqual([]);
  });

  it("rejeita WebP animado", async () => {
    const secondFrame = await sharp(examples.webp).negate().webp().toBuffer();
    const animated = await sharp([examples.webp, secondFrame], { join: { animated: true } })
      .webp({ delay: [100, 100] }).toBuffer();
    const response = await attach([{ ...webp(), file: animated }]).expect(415);
    expect(response.body.error.code).toBe("ANIMATED_IMAGE_NOT_ALLOWED");
  });

  it("aplica o limite individual e o agregado durante a recepção", async () => {
    media.config.maxFileBytes = examples.webp.length - 1;
    const individual = await attach([webp()]).expect(413);
    expect(individual.body.error.code).toBe("IMAGE_FILE_TOO_LARGE");

    media.config.maxFileBytes = examples.webp.length + 5;
    media.config.maxTotalBytes = examples.webp.length + 10;
    const aggregate = await attach([webp(), webp()]).expect(413);
    expect(aggregate.body.error.code).toBe("IMAGE_BATCH_TOO_LARGE");
    expect(await media.storage.stages()).toEqual([]);
  });

  it("aplica limites de quantidade, pixels e dimensão", async () => {
    media.config.maxFiles = 1;
    const count = await attach([webp(), webp()]).expect(413);
    expect(count.body.error.code).toBe("IMAGE_FILE_COUNT_LIMIT");

    media.config.maxPixels = 1000;
    expect((await attach([webp()]).expect(413)).body.error.code).toBe("IMAGE_PIXEL_LIMIT");
    media.config.maxPixels = 100_000;
    media.config.maxDimension = 50;
    expect((await attach([webp()]).expect(413)).body.error.code).toBe("IMAGE_PIXEL_LIMIT");
  });

  it("valida metadados e estrutura multipart", async () => {
    await attach([webp()], []).expect(400);
    await attach([webp(), webp()], [description]).expect(400);
    await attach([webp()], [{ ...description, isCover: true }]).expect(400);
    await write("post", gallery).type("multipart/form-data").send("formulário incompleto").expect(400);
    await write("post", gallery).send({ metadata: [description] }).expect(415);
    expect(await media.storage.stages()).toEqual([]);
  });

  it("rejeita envio sem autenticação ou CSRF antes de usar o disco", async () => {
    const startStage = vi.spyOn(media.storage, "startStage");
    await attach([webp()], undefined, gallery, api.post(gallery).set("Origin", origin)).expect(401);
    await attach([webp()], undefined, gallery, api.post(gallery).set("Cookie", cookie)).expect(403);
    await attach([webp()], undefined, gallery,
      api.post(gallery).set("Cookie", cookie).set("Origin", "https://outro.example")).expect(403);
    await attach([webp()], undefined, "/api/v1/admin/projects/ausente/images").expect(404);
    expect(startStage).not.toHaveBeenCalled();
  });

  it("limita processamento concorrente sem reter novos arquivos", async () => {
    media.config.concurrency = 1;
    const start = media.storage.startStage.bind(media.storage);
    let openSlot = () => {};
    let signalStarted = () => {};
    const started = new Promise<void>((resolve) => { signalStarted = resolve; });
    const paused = new Promise<void>((resolve) => { openSlot = resolve; });
    vi.spyOn(media.storage, "startStage").mockImplementationOnce(async (config) => {
      signalStarted();
      await paused;
      return start(config);
    });
    const first = Promise.resolve(attach([webp()]));
    try {
      await started;
      expect((await attach([webp()]).expect(429)).body.error.code).toBe("IMAGE_PROCESSING_BUSY");
    } finally {
      openSlot();
      expect((await first).status).toBe(201);
    }
  });

  it("limpa arquivos de uma conexão interrompida com upload em andamento", async () => {
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    const port = address && typeof address === "object" ? address.port : 0;
    const outgoing = httpRequest({ host: "127.0.0.1", port, method: "POST", path: gallery, headers: {
      Origin: origin, Cookie: cookie, "Content-Type": "multipart/form-data; boundary=teste-local",
    } });
    outgoing.on("error", () => {});
    try {
      outgoing.write("--teste-local\r\nContent-Disposition: form-data; name=\"files\"; filename=\"foto.png\"\r\nContent-Type: image/png\r\n\r\n");
      outgoing.write(examples.transparent.subarray(0, 400));
      await vi.waitFor(async () => {
        const [stage] = await media.storage.stages();
        expect(stage).toBeDefined();
        expect((await readdir(join(media.path, "staging", stage!.id))).some((name) => name.startsWith("upload-"))).toBe(true);
      }, { timeout: 4000 });
      outgoing.destroy();
      await vi.waitFor(async () => { expect(await media.storage.stages()).toEqual([]); });
      expect(await objects()).toEqual([]);
    } finally {
      outgoing.destroy();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

describe("Gerenciamento e visibilidade", () => {
  it("lista e edita metadados sem alterar o perfil persistido e isolando projetos", async () => {
    const [image] = await upload();
    const detail = await api.get(gallery + "/" + image.id).set("Cookie", cookie).expect("Cache-Control", "no-store").expect(200);
    expect(detail.body.data).toEqual(image);
    const list = await api.get(gallery).set("Cookie", cookie).expect(200);
    expect(list.body.data.at(-1)).toEqual(image);
    await api.get(draftGallery + "/" + image.id).set("Cookie", cookie).expect(404);
    await write("patch", draftGallery + "/" + image.id).send({ alt: "Outro projeto" }).expect(404);
    await write("delete", draftGallery + "/" + image.id).expect(404);
    await write("patch", gallery + "/" + image.id).send({}).expect(400);
    await write("patch", gallery + "/" + image.id).send({ isCover: true, url: "/qualquer" }).expect(400);
    const updated = await write("patch", gallery + "/" + image.id).send({ type: "RENDER", caption: null, alt: "Vista" }).expect(200);
    expect(updated.body.data).toMatchObject({ type: "RENDER", caption: null, alt: "Vista", processingProfile: "TECHNICAL" });
    expect(updated.body.data.variants).toEqual(image.variants);
  });

  it("reordena parcialmente e reverte o lote quando uma imagem pertence a outro projeto", async () => {
    const [image] = await upload();
    const [other] = await upload(draftGallery, [webp()]);
    await write("patch", gallery + "/reorder").send({ items: [{ id: image.id, sortOrder: 0 }] }).expect(204);
    await write("patch", gallery + "/reorder").send({ items: [
      { id: image.id, sortOrder: 9 }, { id: other.id, sortOrder: 8 },
    ] }).expect(404);
    await write("patch", gallery + "/reorder").send({ items: [
      { id: image.id, sortOrder: 4 }, { id: image.id, sortOrder: 1 },
    ] }).expect(400);
    const list = await api.get(gallery).set("Cookie", cookie).expect(200);
    expect(list.body.data[0]).toMatchObject({ id: image.id, sortOrder: 0 });
    expect(list.body.data[1].sortOrder).toBe(1);
  });

  it("seleciona, troca e limpa a capa de forma idempotente e preserva a unicidade", async () => {
    const [first, second] = await upload(gallery, [webp(), jpeg()]);
    const endpoint = "/api/v1/admin/projects/demo-casa/cover";
    const seen = await write("put", endpoint).send({ imageId: first.id }).expect(200);
    const again = await write("put", endpoint).send({ imageId: first.id }).expect(200);
    expect(again.body).toEqual(seen.body);
    await write("put", endpoint).send({ imageId: second.id }).expect(200);
    expect((await fixture.prisma.projectImage.findMany({ where: { projectId: "demo-casa", isCover: true },
      select: { id: true } }))).toEqual([{ id: second.id }]);
    await expect(fixture.prisma.projectImage.update({ where: { id: first.id }, data: { isCover: true } }))
      .rejects.toMatchObject({ code: "P2002" });
    const cover = (await api.get("/api/v1/projects/casa-patio").expect(200)).body.data.coverImage;
    expect(cover).toMatchObject({ id: second.id, url: "/api/v1/media/" + second.id + "/large" });
    await write("delete", endpoint).expect(204);
    await write("delete", endpoint).expect(204);
    expect((await api.get("/api/v1/projects/casa-patio").expect(200)).body.data.coverImage).toBeNull();
  });

  it("serve variantes públicas com revalidação e conserva os contratos legados", async () => {
    const [image] = await upload();
    const path = "/api/v1/media/" + image.id + "/medium";
    const file = await api.get(path).expect("Content-Type", "image/webp").expect("X-Content-Type-Options", "nosniff")
      .expect("Cross-Origin-Resource-Policy", "cross-origin").expect("Cache-Control", /must-revalidate/).expect(200);
    const tag = file.headers.etag as string;
    await api.get(path).set("If-None-Match", tag).expect(304);
    const head = await api.head(path).expect(200);
    expect(Number(head.headers["content-length"])).toBe(image.variants[1].sizeBytes);

    const { body } = await api.get("/api/v1/projects/casa-patio").expect(200);
    const managed = body.data.images.find(({ id }: { id: string }) => id === image.id);
    const legacy = body.data.images.find(({ id }: { id: string }) => id === "img-02-render");
    expect(legacy).toMatchObject({ url: "/demonstracao/casa-render.webp" });
    expect(legacy).not.toHaveProperty("variants");
    expect(managed).toMatchObject({ url: "/api/v1/media/" + image.id + "/large", variants: expect.any(Array) });
    expect(JSON.stringify(managed)).not.toMatch(/original|storageKey|admin\/media/);
    await api.get("/api/v1/media/" + image.id + "/original").expect(404);
    await api.get("/api/v1/media/x%2F..%2Foutro/large").expect(404);
    await api.get("/api/v1/media/img-02-render/large").expect(404);

    await write("post", "/api/v1/admin/projects/demo-casa/unpublish").expect(200);
    await api.get(path).set("If-None-Match", tag).expect(404);
    await write("post", "/api/v1/admin/projects/demo-casa/publish").expect(200);
    await write("post", "/api/v1/admin/projects/demo-casa/archive").expect(200);
    await api.get(path).set("If-None-Match", tag).expect(404);
  });

  it("serve originais e variantes de rascunhos apenas com sessão válida", async () => {
    const [image] = await upload(draftGallery, [jpeg()]);
    await api.get("/api/v1/media/" + image.id + "/thumbnail").expect(404);
    await api.get(image.original.url).expect(401);
    const original = await api.get(image.original.url).set("Cookie", cookie)
      .expect("Content-Type", "image/jpeg").expect("Cache-Control", "no-store")
      .expect("Content-Disposition", /attachment/).expect(200);
    expect(Number(original.headers["content-length"])).toBe(examples.oriented.length);
    expect(original.body).toEqual(examples.oriented);
    await api.get(image.variants[0].url).set("Origin", origin).set("Cookie", cookie)
      .expect("Access-Control-Allow-Credentials", "true").expect("Cache-Control", "no-store").expect(200);
  });

  it("preserva a proteção contra exclusão do projeto e remove o acesso à capa excluída", async () => {
    const [image] = await upload(draftGallery, [webp()]);
    const path = "/api/v1/admin/projects/demo-rascunho";
    await write("delete", path).expect(409);
    await write("put", path + "/cover").send({ imageId: image.id }).expect(200);
    await write("post", path + "/publish").expect(200);
    const publicFile = "/api/v1/media/" + image.id + "/large";
    await api.get(publicFile).expect(200);
    await write("delete", draftGallery + "/" + image.id).expect(204);
    await api.get(publicFile).expect(404);
    expect((await api.get("/api/v1/projects/casa-rascunho").expect(200)).body.data.coverImage).toBeNull();
    expect(await fixture.prisma.projectImageVariant.count({ where: { imageId: image.id } })).toBe(0);
    expect(await objects()).toEqual([]);
  });
});

describe("Consistência e manutenção", () => {
  it("limpa temporários quando o processamento falha", async () => {
    const instance = sharp();
    const prototype = Object.getPrototypeOf(instance) as typeof instance;
    vi.spyOn(prototype, "toFile").mockRejectedValueOnce(new Error("falha simulada"));
    expect((await attach([png()]).expect(500)).body.error.code).toBe("IMAGE_PROCESSING_ERROR");
    expect(await media.storage.stages()).toEqual([]);
    expect(await objects()).toEqual([]);
  });

  it("compensa gravações quando o armazenamento falha", async () => {
    const store = media.storage.write.bind(media.storage);
    vi.spyOn(media.storage, "write").mockImplementationOnce(store).mockRejectedValueOnce(new Error("falha simulada"));
    expect((await attach([webp()]).expect(500)).body.error.code).toBe("MEDIA_STORAGE_ERROR");
    expect(await media.storage.stages()).toEqual([]);
    expect(await objects()).toEqual([]);
    expect(await fixture.prisma.projectImageVariant.count()).toBe(0);
  });

  it("reverte a transação e os arquivos se o segundo registro falhar no SQLite", async () => {
    await fixture.prisma.$executeRaw`
      CREATE TRIGGER RejectMediaTest BEFORE INSERT ON ProjectImage
      WHEN NEW.alt = 'Falha no segundo'
      BEGIN SELECT RAISE(ABORT, 'falha simulada'); END;
    `;
    await attach([webp(), jpeg()], [description, { ...description, alt: "Falha no segundo" }]).expect(500);
    expect(await fixture.prisma.projectImage.count()).toBe(3);
    expect(await fixture.prisma.projectImageVariant.count()).toBe(0);
    expect(await objects()).toEqual([]);
    expect(await media.storage.stages()).toEqual([]);
  });

  it("revoga mídia mesmo com falha física e recupera a fila de forma idempotente", async () => {
    const [image] = await upload(gallery, [webp()]);
    vi.spyOn(media.storage, "delete").mockRejectedValueOnce(new Error("falha simulada"));
    await write("delete", gallery + "/" + image.id).expect(204);
    await api.get("/api/v1/media/" + image.id + "/thumbnail").expect(404);
    expect(await fixture.prisma.mediaDeletion.count()).toBe(1);
    expect(await objects()).toHaveLength(1);
    const options = { ttlMs: media.config.tempTtlMs, now: Date.now() + media.config.tempTtlMs + 5_000 };
    const dry = await maintainMedia(fixture.prisma, media.storage, options);
    expect(dry).toMatchObject({ dryRun: true, removed: [], pending: [expect.any(String)] });
    expect(await fixture.prisma.mediaDeletion.count()).toBe(1);
    const recovered = await maintainMedia(fixture.prisma, media.storage, { ...options, apply: true });
    expect(recovered.removed).toEqual(dry.pending);
    expect(await fixture.prisma.mediaDeletion.count()).toBe(0);
    expect(await maintainMedia(fixture.prisma, media.storage, { ...options, apply: true }))
      .toMatchObject({ pending: [], removed: [], failures: [] });
  });

  it("identifica faltantes, órfãos e temporários abandonados preservando arquivos recentes e uploads ativos", async () => {
    const [image] = await upload(gallery, [webp()]);
    const missing = (await storedVariant(image.id, "MEDIUM")).storageKey;
    await media.storage.delete(missing);
    const stale = await media.storage.startStage(media.config);
    await rm(join(stale.path, "owner"));
    const active = await media.storage.startStage(media.config);
    const orphan = mediaObjectKey("demo-casa", stale.id, randomUUID(), "large.webp");
    const activeKey = mediaObjectKey("demo-casa", active.id, randomUUID(), "large.webp");
    const recent = mediaObjectKey("demo-casa", randomUUID(), randomUUID(), "large.webp");
    for (const key of [orphan, activeKey, recent]) await media.storage.write(key, bytes(examples.webp));
    const past = new Date(Date.now() - media.config.tempTtlMs - 5000);
    for (const key of [orphan, activeKey]) await utimes(join(media.path, key), past, past);
    for (const stage of [stale, active]) await utimes(stage.path, past, past);

    const dry = await maintainMedia(fixture.prisma, media.storage, { ttlMs: media.config.tempTtlMs });
    expect(dry.missing).toEqual([missing]);
    expect(dry.orphaned.sort()).toEqual([orphan, activeKey, recent].sort());
    expect(dry.abandonedStages).toEqual([stale.id]);
    expect(dry.removed).toEqual([]);

    const result = await maintainMedia(fixture.prisma, media.storage, { ttlMs: media.config.tempTtlMs, apply: true });
    expect(result.removed.sort()).toEqual([orphan, "staging/" + stale.id].sort());
    expect(await media.storage.stat(activeKey)).toBeDefined();
    expect(await media.storage.stat(recent)).toBeDefined();
    expect(await media.storage.stages()).toEqual([expect.objectContaining({ id: active.id })]);
  });

  it("rejeita configurar armazenamento dentro dos arquivos do frontend", () => {
    expect(() => new LocalMediaStorage("../Frontend/public/storage")).toThrow("diretório privado");
  });
});
