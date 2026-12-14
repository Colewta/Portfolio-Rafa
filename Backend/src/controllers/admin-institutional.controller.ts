import type { Logger } from "pino";
import type { PrismaClient } from "../generated/prisma/client.js";
import type { AdminHandler } from "../middlewares/auth.js";
import { parseInput } from "../middlewares/validate.js";
import { reorderSchema, resourceParamsSchema } from "../schemas/admin-content.schema.js";
import {
  createServiceSchema, createSocialLinkSchema, updateProfileSchema, updateServiceSchema, updateSiteSchema, updateSocialLinkSchema,
} from "../schemas/institutional.schema.js";
import {
  createService, createSocialLink, deleteService, deleteSocialLink, getService, getSocialLink, listServices, listSocialLinks,
  reorderServices, reorderSocialLinks, updateService, updateSocialLink,
} from "../services/institutional-collections.service.js";
import {
  getProfessionalProfile, getSiteSettings, updateProfessionalProfile, updateSiteSettings,
} from "../services/institutional-content.service.js";

function resourceId(params: unknown) {
  return parseInput(resourceParamsSchema, params, "O identificador do recurso é inválido.").id;
}

function logChange(logger: Logger, adminId: string, event: string, details: { resourceId?: string; itemCount?: number } = {}) {
  logger.info({ event, adminId, outcome: "success", ...details }, "Conteúdo institucional atualizado");
}

export function adminInstitutionalControllers(prisma: PrismaClient) {
  const profile: AdminHandler = async (_request, response) => {
    response.json({ data: await getProfessionalProfile(prisma) });
  };

  const updateProfile: AdminHandler = async (request, response) => {
    const input = parseInput(updateProfileSchema, request.body, "Os dados do perfil profissional são inválidos.");
    const data = await updateProfessionalProfile(prisma, input);
    logChange(request.log, response.locals.admin.id, "admin.profile.update");
    response.json({ data });
  };

  const site: AdminHandler = async (_request, response) => {
    response.json({ data: await getSiteSettings(prisma) });
  };

  const updateSite: AdminHandler = async (request, response) => {
    const input = parseInput(updateSiteSchema, request.body, "Os dados institucionais são inválidos.");
    const data = await updateSiteSettings(prisma, input);
    logChange(request.log, response.locals.admin.id, "admin.site.update");
    response.json({ data });
  };

  const socials = {
    list: async (_request, response) => {
      response.json({ data: await listSocialLinks(prisma) });
    },
    detail: async (request, response) => {
      response.json({ data: await getSocialLink(prisma, resourceId(request.params)) });
    },
    create: async (request, response) => {
      const input = parseInput(createSocialLinkSchema, request.body, "Os dados do link social são inválidos.");
      const data = await createSocialLink(prisma, input);
      logChange(request.log, response.locals.admin.id, "admin.social_link.create", { resourceId: data.id });
      response.status(201).json({ data });
    },
    update: async (request, response) => {
      const id = resourceId(request.params);
      const input = parseInput(updateSocialLinkSchema, request.body, "As alterações do link social são inválidas.");
      const data = await updateSocialLink(prisma, id, input);
      logChange(request.log, response.locals.admin.id, "admin.social_link.update", { resourceId: id });
      response.json({ data });
    },
    remove: async (request, response) => {
      const id = resourceId(request.params);
      await deleteSocialLink(prisma, id);
      logChange(request.log, response.locals.admin.id, "admin.social_link.delete", { resourceId: id });
      response.status(204).end();
    },
    reorder: async (request, response) => {
      const { items } = parseInput(reorderSchema, request.body, "A ordenação dos links sociais é inválida.");
      await reorderSocialLinks(prisma, items);
      logChange(request.log, response.locals.admin.id, "admin.social_link.reorder", { itemCount: items.length });
      response.status(204).end();
    },
  } satisfies Record<string, AdminHandler>;

  const services = {
    list: async (_request, response) => {
      response.json({ data: await listServices(prisma) });
    },
    detail: async (request, response) => {
      response.json({ data: await getService(prisma, resourceId(request.params)) });
    },
    create: async (request, response) => {
      const input = parseInput(createServiceSchema, request.body, "Os dados do serviço são inválidos.");
      const data = await createService(prisma, input);
      logChange(request.log, response.locals.admin.id, "admin.service.create", { resourceId: data.id });
      response.status(201).json({ data });
    },
    update: async (request, response) => {
      const id = resourceId(request.params);
      const input = parseInput(updateServiceSchema, request.body, "As alterações do serviço são inválidas.");
      const data = await updateService(prisma, id, input);
      logChange(request.log, response.locals.admin.id, "admin.service.update", { resourceId: id });
      response.json({ data });
    },
    remove: async (request, response) => {
      const id = resourceId(request.params);
      await deleteService(prisma, id);
      logChange(request.log, response.locals.admin.id, "admin.service.delete", { resourceId: id });
      response.status(204).end();
    },
    reorder: async (request, response) => {
      const { items } = parseInput(reorderSchema, request.body, "A ordenação dos serviços é inválida.");
      await reorderServices(prisma, items);
      logChange(request.log, response.locals.admin.id, "admin.service.reorder", { itemCount: items.length });
      response.status(204).end();
    },
  } satisfies Record<string, AdminHandler>;

  return { profile, updateProfile, site, updateSite, socials, services };
}
