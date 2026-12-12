import type { RequestHandler } from "express";
import type { PrismaClient } from "../generated/prisma/client.js";
import { parseInput } from "../middlewares/validate.js";
import {
  categoryProjectsQuerySchema,
  featuredQuerySchema,
  projectsQuerySchema,
  slugParamsSchema,
} from "../schemas/portfolio.schema.js";
import { listCategories, listCategoryProjects } from "../services/categories.service.js";
import { getProject, listFeaturedProjects, listProjects } from "../services/projects.service.js";

export function portfolioControllers(prisma: PrismaClient) {
  const projects: RequestHandler = async (request, response) => {
    const query = parseInput(projectsQuerySchema, request.query, "Os filtros da listagem são inválidos.");
    response.json(await listProjects(prisma, query));
  };

  const featured: RequestHandler = async (request, response) => {
    const { limit } = parseInput(featuredQuerySchema, request.query, "O limite de destaques é inválido.");
    response.json({ data: await listFeaturedProjects(prisma, limit) });
  };

  const project: RequestHandler = async (request, response) => {
    const { slug } = parseInput(slugParamsSchema, request.params, "O slug do projeto é inválido.");
    response.json({ data: await getProject(prisma, slug) });
  };

  const categories: RequestHandler = async (_request, response) => {
    response.json({ data: await listCategories(prisma) });
  };

  const categoryProjects: RequestHandler = async (request, response) => {
    const { slug } = parseInput(slugParamsSchema, request.params, "O slug da categoria é inválido.");
    const query = parseInput(categoryProjectsQuerySchema, request.query, "Os filtros da listagem são inválidos.");
    response.json(await listCategoryProjects(prisma, slug, query));
  };

  return { projects, featured, project, categories, categoryProjects };
}
