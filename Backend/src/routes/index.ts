import { Router } from "express";
import { healthController } from "../controllers/health.controller.js";
import type { DatabaseCheck } from "../services/health.service.js";

export function apiRouter(checkDatabase: DatabaseCheck) {
  const router = Router();
  router.get("/health", healthController(checkDatabase));
  return router;
}
