import { pino } from "pino";
import type { Config } from "../config/env.js";

export function createLogger(level: Config["logLevel"]) {
  return pino({ level, base: null });
}
