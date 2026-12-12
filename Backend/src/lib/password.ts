import { randomBytes } from "node:crypto";
import { argon2id, hash, verify } from "argon2";

const passwordCost = { type: argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;
const hashFormat = /^\$argon2id\$v=19\$m=(\d{1,6}),t=(\d{1,2}),p=(\d{1,2})\$[A-Za-z0-9+/]{22,86}\$[A-Za-z0-9+/]{43,86}$/;

let dummyHash: Promise<string> | undefined;

export function hashPassword(password: string) {
  return hash(password, passwordCost);
}

function isPasswordHash(value: string): boolean {
  const match = hashFormat.exec(value);
  if (!match) return false;

  const memory = Number(match[1]);
  const time = Number(match[2]);
  const lanes = Number(match[3]);
  return lanes >= 1 && lanes <= 4 && memory >= 8 * lanes && memory <= 262_144 && time >= 1 && time <= 8;
}

export async function verifyPassword(password: string, storedHash?: string): Promise<boolean> {
  const fallback = await (dummyHash ??= hashPassword(randomBytes(32).toString("base64url")));
  const validHash = storedHash !== undefined && isPasswordHash(storedHash);
  const matches = await verify(validHash ? storedHash : fallback, password);
  return validHash && matches;
}
