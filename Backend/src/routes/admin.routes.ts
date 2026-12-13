import { json, Router, type RequestHandler } from "express";
import type { AuthConfig } from "../config/env.js";
import { adminContentControllers } from "../controllers/admin-content.controller.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { requireAdmin } from "../middlewares/auth.js";
import { requireJson, requireTrustedOrigin } from "../middlewares/csrf.js";
import { notFound } from "../middlewares/errors.js";
import { credentialedCors, noStore } from "../middlewares/private-response.js";
import { validateBody } from "../middlewares/validate.js";
import { emptyBodySchema } from "../schemas/admin-content.schema.js";

const requireJsonWhenPresent: RequestHandler = (request, response, next) => {
  const hasZeroLength = request.get("Content-Length") === "0" && request.get("Transfer-Encoding") === undefined;
  if (hasZeroLength || request.is("application/json") === null) return next();
  return requireJson(request, response, next);
};

export function adminRouter(prisma: PrismaClient, session: AuthConfig["session"], frontendOrigins: string[]) {
  const router = Router();
  const origins = new Set(frontendOrigins);
  const trustedOrigin = requireTrustedOrigin(origins);
  const parser = json({ limit: "100kb", inflate: false });
  const jsonWrite = [trustedOrigin, requireJson, parser];
  const emptyWrite = [trustedOrigin, requireJsonWhenPresent, parser, validateBody(emptyBodySchema)];
  const admin = adminContentControllers(prisma);

  router.use(noStore);
  router.use(credentialedCors(origins, ["GET", "POST", "PATCH", "DELETE"]));
  router.use(requireAdmin(prisma, session));

  router.get("/projects", admin.listProjects);
  router.post("/projects", jsonWrite, admin.createProject);
  router.patch("/projects/reorder", jsonWrite, admin.reorderProjects);
  router.all("/projects/reorder", notFound);
  router.get("/projects/:id", admin.getProject);
  router.patch("/projects/:id", jsonWrite, admin.updateProject);
  router.delete("/projects/:id", emptyWrite, admin.deleteProject);
  router.post("/projects/:id/publish", emptyWrite, admin.changeProjectStatus("publish"));
  router.post("/projects/:id/unpublish", emptyWrite, admin.changeProjectStatus("unpublish"));
  router.post("/projects/:id/archive", emptyWrite, admin.changeProjectStatus("archive"));

  router.get("/categories", admin.listCategories);
  router.post("/categories", jsonWrite, admin.createCategory);
  router.patch("/categories/reorder", jsonWrite, admin.reorderCategories);
  router.all("/categories/reorder", notFound);
  router.get("/categories/:id", admin.getCategory);
  router.patch("/categories/:id", jsonWrite, admin.updateCategory);
  router.delete("/categories/:id", emptyWrite, admin.deleteCategory);
  return router;
}
