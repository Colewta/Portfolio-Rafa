import type { Request } from "express";
import type { PrismaClient } from "../generated/prisma/client.js";
import type { AdminHandler } from "../middlewares/auth.js";
import { parseInput } from "../middlewares/validate.js";
import {
  adminProjectsQuerySchema,
  createCategorySchema,
  createProjectSchema,
  reorderSchema,
  resourceParamsSchema,
  updateCategorySchema,
  updateProjectSchema,
} from "../schemas/admin-content.schema.js";
import {
  createAdminCategory,
  deleteAdminCategory,
  getAdminCategory,
  listAdminCategories,
  reorderAdminCategories,
  updateAdminCategory,
} from "../services/admin-categories.service.js";
import {
  createAdminProject,
  deleteAdminProject,
  getAdminProject,
  listAdminProjects,
  reorderAdminProjects,
  transitionProject,
  updateAdminProject,
} from "../services/admin-projects.service.js";

function resourceId(params: unknown) {
  return parseInput(resourceParamsSchema, params, "O identificador do recurso é inválido.").id;
}

function logChange(
  request: Pick<Request, "log">,
  adminId: string,
  event: string,
  resource: { resourceId: string } | { itemCount: number },
) {
  request.log.info({ event, adminId, outcome: "success", ...resource }, "Alteração administrativa concluída");
}

export function adminContentControllers(prisma: PrismaClient) {
  const listProjects: AdminHandler = async (request, response) => {
    const query = parseInput(adminProjectsQuerySchema, request.query, "Os filtros da listagem são inválidos.");
    response.json(await listAdminProjects(prisma, query));
  };

  const getProject: AdminHandler = async (request, response) => {
    response.json({ data: await getAdminProject(prisma, resourceId(request.params)) });
  };

  const createProject: AdminHandler = async (request, response) => {
    const input = parseInput(createProjectSchema, request.body, "Os dados do projeto são inválidos.");
    const data = await createAdminProject(prisma, input);
    logChange(request, response.locals.admin.id, "admin.project.create", { resourceId: data.id });
    response.status(201).json({ data });
  };

  const updateProject: AdminHandler = async (request, response) => {
    const id = resourceId(request.params);
    const input = parseInput(updateProjectSchema, request.body, "As alterações do projeto são inválidas.");
    const data = await updateAdminProject(prisma, id, input);
    logChange(request, response.locals.admin.id, "admin.project.update", { resourceId: id });
    response.json({ data });
  };

  const deleteProject: AdminHandler = async (request, response) => {
    const id = resourceId(request.params);
    await deleteAdminProject(prisma, id);
    logChange(request, response.locals.admin.id, "admin.project.delete", { resourceId: id });
    response.status(204).end();
  };

  const changeProjectStatus = (action: Parameters<typeof transitionProject>[2]): AdminHandler => {
    return async (request, response) => {
      const id = resourceId(request.params);
      const data = await transitionProject(prisma, id, action);
      logChange(request, response.locals.admin.id, "admin.project." + action, { resourceId: id });
      response.json({ data });
    };
  };

  const reorderProjects: AdminHandler = async (request, response) => {
    const { items } = parseInput(reorderSchema, request.body, "A ordenação dos projetos é inválida.");
    await reorderAdminProjects(prisma, items);
    logChange(request, response.locals.admin.id, "admin.project.reorder", { itemCount: items.length });
    response.status(204).end();
  };

  const listCategories: AdminHandler = async (_request, response) => {
    response.json({ data: await listAdminCategories(prisma) });
  };

  const getCategory: AdminHandler = async (request, response) => {
    response.json({ data: await getAdminCategory(prisma, resourceId(request.params)) });
  };

  const createCategory: AdminHandler = async (request, response) => {
    const input = parseInput(createCategorySchema, request.body, "Os dados da categoria são inválidos.");
    const data = await createAdminCategory(prisma, input);
    logChange(request, response.locals.admin.id, "admin.category.create", { resourceId: data.id });
    response.status(201).json({ data });
  };

  const updateCategory: AdminHandler = async (request, response) => {
    const id = resourceId(request.params);
    const input = parseInput(updateCategorySchema, request.body, "As alterações da categoria são inválidas.");
    const data = await updateAdminCategory(prisma, id, input);
    logChange(request, response.locals.admin.id, "admin.category.update", { resourceId: id });
    response.json({ data });
  };

  const deleteCategory: AdminHandler = async (request, response) => {
    const id = resourceId(request.params);
    await deleteAdminCategory(prisma, id);
    logChange(request, response.locals.admin.id, "admin.category.delete", { resourceId: id });
    response.status(204).end();
  };

  const reorderCategories: AdminHandler = async (request, response) => {
    const { items } = parseInput(reorderSchema, request.body, "A ordenação das categorias é inválida.");
    await reorderAdminCategories(prisma, items);
    logChange(request, response.locals.admin.id, "admin.category.reorder", { itemCount: items.length });
    response.status(204).end();
  };

  return {
    listProjects, getProject, createProject, updateProject, deleteProject, changeProjectStatus, reorderProjects,
    listCategories, getCategory, createCategory, updateCategory, deleteCategory, reorderCategories,
  };
}
