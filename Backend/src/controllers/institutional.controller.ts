import type { RequestHandler } from "express";
import type { PrismaClient } from "../generated/prisma/client.js";
import { parseInput } from "../middlewares/validate.js";
import { featuredQuerySchema } from "../schemas/portfolio.schema.js";
import { getProfessionalProfile, getPublicHome, getPublicSite } from "../services/institutional-content.service.js";

export function institutionalControllers(prisma: PrismaClient) {
  const profile: RequestHandler = async (_request, response) => {
    response.setHeader("Cache-Control", "no-cache");
    response.json({ data: await getProfessionalProfile(prisma) });
  };

  const site: RequestHandler = async (_request, response) => {
    response.setHeader("Cache-Control", "no-cache");
    response.json({ data: await getPublicSite(prisma) });
  };

  const home: RequestHandler = async (request, response) => {
    response.setHeader("Cache-Control", "no-cache");
    const { limit } = parseInput(featuredQuerySchema, request.query, "O limite de destaques é inválido.");
    response.json({ data: await getPublicHome(prisma, limit) });
  };

  return { profile, site, home };
}
