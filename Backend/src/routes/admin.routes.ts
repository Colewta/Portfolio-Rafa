import { json, Router, type RequestHandler } from "express";
import type { AuthConfig } from "../config/env.js";
import { adminContentControllers } from "../controllers/admin-content.controller.js";
import { adminImagesControllers } from "../controllers/admin-images.controller.js";
import { adminInstitutionalControllers } from "../controllers/admin-institutional.controller.js";
import { serveMedia } from "../controllers/media.controller.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import type { MediaRuntime } from "../lib/media-storage.js";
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

export function adminRouter(prisma: PrismaClient, session: AuthConfig["session"], frontendOrigins: string[], media?: MediaRuntime) {
  const router = Router();
  const origins = new Set(frontendOrigins);
  const trustedOrigin = requireTrustedOrigin(origins);
  const parser = json({ limit: "100kb", inflate: false });
  const jsonWrite = [trustedOrigin, requireJson, parser];
  const emptyWrite = [trustedOrigin, requireJsonWhenPresent, parser, validateBody(emptyBodySchema)];
  const admin = adminContentControllers(prisma);

  router.use(noStore);
  router.use(credentialedCors(origins, ["GET", "POST", "PUT", "PATCH", "DELETE"]));
  router.use(requireAdmin(prisma, session));

  const institutional = adminInstitutionalControllers(prisma);
  router.get("/profile", institutional.profile);
  router.patch("/profile", jsonWrite, institutional.updateProfile);
  router.get("/site", institutional.site);
  router.patch("/site", jsonWrite, institutional.updateSite);

  for (const [path, collection] of [
    ["/social-links", institutional.socials],
    ["/services", institutional.services],
  ] as const) {
    router.get(path, collection.list);
    router.post(path, jsonWrite, collection.create);
    router.patch(path + "/reorder", jsonWrite, collection.reorder);
    router.all(path + "/reorder", notFound);
    router.get(path + "/:id", collection.detail);
    router.patch(path + "/:id", jsonWrite, collection.update);
    router.delete(path + "/:id", emptyWrite, collection.remove);
  }

  if (media) {
    const images = adminImagesControllers(prisma, media);
    const gallery = "/projects/:projectId/images";
    const cover = "/projects/:projectId/cover";
    router.get(gallery, images.list);
    router.post(gallery, trustedOrigin, images.limitUploads, images.upload);
    router.patch(gallery + "/reorder", jsonWrite, images.reorder);
    router.all(gallery + "/reorder", notFound);
    router.get(gallery + "/:imageId", images.detail);
    router.patch(gallery + "/:imageId", jsonWrite, images.update);
    router.delete(gallery + "/:imageId", emptyWrite, images.remove);
    router.put(cover, jsonWrite, images.setCover);
    router.delete(cover, emptyWrite, images.clearCover);
    router.get("/media/:imageId/:variant", serveMedia(prisma, media.storage, true));
  }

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
