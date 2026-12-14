import { randomUUID } from "node:crypto";
import { constants, type Stats } from "node:fs";
import { lstat, mkdir, open, readdir, readFile, realpath, rm, rmdir, statfs, writeFile } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { MediaConfig } from "../config/env.js";
import { AppError } from "../utils/app-error.js";

const identifier = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const projectFolder = /^p-[a-zA-Z0-9_-]{1,128}$/;
const objectName = /^(?:original\.(?:jpeg|png|webp)|(?:thumbnail|medium|large)\.webp)$/;

export type StoredMedia = { stream: Readable; size: number };
export interface MediaStorage {
  write(key: string, source: () => Readable): Promise<void>;
  read(key: string): Promise<StoredMedia | undefined>;
  stat(key: string): Promise<Stats | undefined>;
  delete(key: string): Promise<void>;
}

export function mediaObjectKey(projectId: string, batchId: string, imageId: string, name: string) {
  const key = ["projects", "p-" + projectId, batchId, imageId, name].join("/");
  parseKey(key);
  return key;
}

function parseKey(key: string) {
  const parts = key.split("/");
  const [root, project, batch, image, name] = parts;
  if (parts.length !== 5 || root !== "projects" || !projectFolder.test(project ?? "") ||
    !identifier.test(batch ?? "") || !identifier.test(image ?? "") || !objectName.test(name ?? "")) {
    throw new Error("Chave de mídia inválida.");
  }
  return parts;
}

function inside(parent: string, child: string): boolean {
  const remainder = relative(parent, child);
  return !isAbsolute(remainder) && remainder !== ".." && !remainder.startsWith(".." + sep);
}

export function fsErrorCode(error: unknown) {
  if (!(error instanceof Error) || !("code" in error)) return undefined;
  const code = error.code;
  return typeof code === "string" && /^E[A-Z0-9]+$/.test(code) ? code : undefined;
}

async function missingIsUndefined<T>(operation: () => Promise<T>): Promise<T | undefined> {
  try {
    return await operation();
  } catch (error) {
    if (fsErrorCode(error) === "ENOENT") return undefined;
    throw error;
  }
}

export class LocalMediaStorage implements MediaStorage {
  private readonly path: string;

  constructor(path: string) {
    this.path = resolve(path);
    this.validateRoot(this.path);
  }

  private validateRoot(root: string) {
    if (inside(root, process.cwd()) || inside(resolve("../Frontend"), root)) {
      throw new AppError(500, "MEDIA_STORAGE_ERROR", "Configure um diretório privado dedicado para a mídia.");
    }
  }

  private async directory(parts: string[], create = false) {
    if (create) await mkdir(this.path, { recursive: true, mode: 0o700 });
    let path = await realpath(this.path);
    this.validateRoot(path);

    for (const part of parts) {
      path = join(path, part);
      if (create) {
        try {
          await mkdir(path, { mode: 0o700 });
        } catch (error) {
          if (fsErrorCode(error) !== "EEXIST") throw error;
        }
      }
      const info = await lstat(path);
      if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("Diretório de mídia inválido.");
    }
    return path;
  }

  private async objectPath(key: string, create = false) {
    const parts = parseKey(key);
    const name = parts.pop() as string;
    return join(await this.directory(parts, create), name);
  }

  async write(key: string, source: () => Readable) {
    const path = await this.objectPath(key, true);
    const handle = await open(path, "wx", 0o600);
    try {
      await pipeline(source(), handle.createWriteStream());
    } catch (error) {
      await handle.close().catch(() => {});
      await rm(path, { force: true }).catch(() => {});
      throw error;
    }
  }

  async read(key: string) {
    return missingIsUndefined(async () => {
      const path = await this.objectPath(key);
      if (!(await lstat(path)).isFile()) throw new Error("Objeto de mídia inválido.");
      const flags = constants.O_RDONLY | (process.platform === "win32" ? 0 : constants.O_NOFOLLOW);
      const handle = await open(path, flags);
      try {
        const info = await handle.stat();
        return { stream: handle.createReadStream(), size: info.size };
      } catch (error) {
        await handle.close();
        throw error;
      }
    });
  }

  async stat(key: string) {
    return missingIsUndefined(async () => {
      const info = await lstat(await this.objectPath(key));
      if (!info.isFile()) throw new Error("Objeto de mídia inválido.");
      return info;
    });
  }

  async delete(key: string) {
    const path = await missingIsUndefined(() => this.objectPath(key));
    if (!path) return;
    await rm(path, { force: true });
    const directory = resolve(path, "..");
    try {
      await rmdir(directory);
    } catch (error) {
      if (!["ENOENT", "ENOTEMPTY", "EEXIST"].includes(String(fsErrorCode(error)))) throw error;
    }
  }

  async startStage(config: MediaConfig) {
    const root = await this.directory(["staging"], true);
    const info = await statfs(root);
    const estimatedBytes = 2 * config.maxTotalBytes + config.maxFiles * 80 * 1024 * 1024;
    if (info.bsize * info.bavail < config.minFreeBytes + estimatedBytes * config.concurrency) {
      throw new AppError(507, "MEDIA_STORAGE_FULL", "Espaço de mídia insuficiente para receber o lote.");
    }

    const id = randomUUID();
    const path = join(root, id);
    await mkdir(path, { mode: 0o700 });
    try {
      await writeFile(join(path, "owner"), String(process.pid), { flag: "wx", mode: 0o600 });
    } catch (error) {
      await rmdir(path).catch(() => {});
      throw error;
    }
    return { id, path };
  }

  async removeStage(id: string) {
    if (!identifier.test(id)) throw new Error("Identificador de upload inválido.");
    await missingIsUndefined(async () => {
      const path = await this.directory(["staging", id]);
      const entries = await readdir(path, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isFile() || (entry.name !== "owner" && !/^(?:upload|variant)-[a-zA-Z0-9_-]+(?:\.webp)?$/.test(entry.name))) {
          throw new Error("Conteúdo temporário inesperado.");
        }
      }
      // Preserve a marca de atividade até que os arquivos temporários tenham sido removidos.
      for (const entry of entries) {
        if (entry.name !== "owner") await rm(join(path, entry.name), { force: true });
      }
      await rm(join(path, "owner"), { force: true });
      await rmdir(path);
    });
  }

  async stages() {
    const root = await missingIsUndefined(() => this.directory(["staging"]));
    if (!root) return [];
    const result: { id: string; modifiedAt: number }[] = [];
    for (const entry of await readdir(root, { withFileTypes: true })) {
      if (!entry.isDirectory() || !identifier.test(entry.name)) continue;
      const info = await missingIsUndefined(() => lstat(join(root, entry.name)));
      if (info?.isDirectory() && !info.isSymbolicLink()) result.push({ id: entry.name, modifiedAt: info.mtimeMs });
    }
    return result;
  }

  async stageActive(id: string): Promise<boolean> {
    if (!identifier.test(id)) return true;
    const owner = await missingIsUndefined(async () => {
      const path = join(await this.directory(["staging", id]), "owner");
      const info = await lstat(path);
      if (!info.isFile() || info.size > 12) return "";
      return readFile(path, "utf8");
    });
    if (owner === undefined) return false;
    if (!/^[1-9]\d{0,9}$/.test(owner)) return true;

    try {
      process.kill(Number(owner), 0);
      return true;
    } catch (error) {
      return fsErrorCode(error) !== "ESRCH";
    }
  }

  async *objects() {
    const base = await missingIsUndefined(() => this.directory(["projects"]));
    if (!base) return;
    const levels = [projectFolder, identifier, identifier];
    async function* walk(parts: string[], path: string): AsyncGenerator<string> {
      const entries = await missingIsUndefined(() => readdir(path, { withFileTypes: true }));
      for (const entry of entries ?? []) {
        const rule = levels[parts.length - 1];
        if (rule && entry.isDirectory() && rule.test(entry.name)) {
          yield* walk([...parts, entry.name], join(path, entry.name));
        } else if (!rule && entry.isFile() && objectName.test(entry.name)) {
          yield [...parts, entry.name].join("/");
        }
      }
    }
    yield* walk(["projects"], base);
  }
}

export type MediaRuntime = { config: MediaConfig; storage: LocalMediaStorage };
