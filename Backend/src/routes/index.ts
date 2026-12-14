import { Router } from "express";
import { healthController } from "../controllers/health.controller.js";
import { institutionalControllers } from "../controllers/institutional.controller.js";
import { portfolioControllers } from "../controllers/portfolio.controller.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import type { DatabaseCheck } from "../services/health.service.js";

export function apiRouter(checkDatabase: DatabaseCheck, prisma?: PrismaClient) {
  const router = Router();
  router.get("/health", healthController(checkDatabase));

  if (prisma) {
    const portfolio = portfolioControllers(prisma);
    const institutional = institutionalControllers(prisma);
    router.get("/profile", institutional.profile);
    router.get("/site", institutional.site);
    router.get("/home", institutional.home);
    router.get("/projects", portfolio.projects);
    router.get("/projects/featured", portfolio.featured);
    router.get("/projects/:slug", portfolio.project);
    router.get("/categories", portfolio.categories);
    router.get("/categories/:slug/projects", portfolio.categoryProjects);
  }

  return router;
}
