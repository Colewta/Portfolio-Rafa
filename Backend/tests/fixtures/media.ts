import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import sharp from "sharp";
import { parseEnv } from "../../src/config/env.js";
import { LocalMediaStorage } from "../../src/lib/media-storage.js";

export async function createMediaFixture(databaseUrl: string) {
  const parent = await realpath(tmpdir());
  const path = await mkdtemp(join(parent, "portfolioarq-media-"));
  const config = parseEnv({ NODE_ENV: "test", DATABASE_URL: databaseUrl, STORAGE_LOCAL_PATH: path }).media;
  const storage = new LocalMediaStorage(path);
  return {
    path,
    config,
    storage,
    async dispose() {
      const target = await realpath(path);
      if (dirname(target) !== parent || !basename(target).startsWith("portfolioarq-media-")) {
        throw new Error("Diretório de mídia de teste fora da pasta temporária.");
      }
      await rm(target, { recursive: true, force: true });
    },
  };
}

export async function sampleImages() {
  const transparent = await sharp({ create: {
    width: 1600, height: 800, channels: 4, background: { r: 31, g: 95, b: 175, alpha: 0.3 },
  } }).png().toBuffer();
  const oriented = await sharp({ create: {
    width: 80, height: 40, channels: 3, background: "#cdab80",
  } }).withMetadata({ orientation: 6 }).jpeg().toBuffer();
  const webp = await sharp({ create: {
    width: 68, height: 36, channels: 3, background: "#493649",
  } }).webp().toBuffer();
  return { transparent, oriented, webp };
}
