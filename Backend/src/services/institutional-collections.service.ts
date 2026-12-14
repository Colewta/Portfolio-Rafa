import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import type { ReorderItems } from "../schemas/admin-content.schema.js";
import type {
  CreateServiceInput, CreateSocialLinkInput, UpdateServiceInput, UpdateSocialLinkInput,
} from "../schemas/institutional.schema.js";
import { AppError } from "../utils/app-error.js";
import { adminWrite } from "./admin-content-write.js";

const publicSocialFields = { id: true, platform: true, label: true, url: true } satisfies Prisma.SocialLinkSelect;
const publicServiceFields = { id: true, title: true, description: true } satisfies Prisma.ServiceSelect;
const adminFields = { isVisible: true, sortOrder: true, createdAt: true, updatedAt: true } as const;
const socialFields = { ...publicSocialFields, ...adminFields } satisfies Prisma.SocialLinkSelect;
const serviceFields = { ...publicServiceFields, ...adminFields } satisfies Prisma.ServiceSelect;
const ordering = [{ sortOrder: "asc" }, { id: "asc" }] satisfies Prisma.SocialLinkOrderByWithRelationInput[];

const missingSocial = new AppError(404, "SOCIAL_LINK_NOT_FOUND", "Link social não encontrado.");
const missingService = new AppError(404, "SERVICE_NOT_FOUND", "Serviço não encontrado.");

export function listVisibleSocialLinks(prisma: Pick<PrismaClient, "socialLink">) {
  return prisma.socialLink.findMany({
    where: { isVisible: true }, orderBy: ordering, select: publicSocialFields,
  });
}

export function listVisibleServices(prisma: Pick<PrismaClient, "service">) {
  return prisma.service.findMany({
    where: { isVisible: true }, orderBy: ordering, select: publicServiceFields,
  });
}

export function listSocialLinks(prisma: PrismaClient) {
  return prisma.socialLink.findMany({ orderBy: ordering, select: socialFields });
}

export async function getSocialLink(prisma: PrismaClient, id: string) {
  const link = await prisma.socialLink.findUnique({ where: { id }, select: socialFields });
  if (!link) throw missingSocial;
  return link;
}

export function createSocialLink(prisma: PrismaClient, data: CreateSocialLinkInput) {
  return adminWrite(() => prisma.socialLink.create({ data, select: socialFields }));
}

export function updateSocialLink(prisma: PrismaClient, id: string, data: UpdateSocialLinkInput) {
  return adminWrite(() => prisma.socialLink.update({ where: { id }, data, select: socialFields }), { P2025: missingSocial });
}

export async function deleteSocialLink(prisma: PrismaClient, id: string) {
  await adminWrite(() => prisma.socialLink.delete({ where: { id }, select: { id: true } }), { P2025: missingSocial });
}

export async function reorderSocialLinks(prisma: PrismaClient, items: ReorderItems) {
  await adminWrite(() => prisma.$transaction(items.map(({ id, sortOrder }) =>
    prisma.socialLink.update({ where: { id }, data: { sortOrder }, select: { id: true } }),
  )), { P2025: missingSocial });
}

export function listServices(prisma: PrismaClient) {
  return prisma.service.findMany({ orderBy: ordering, select: serviceFields });
}

export async function getService(prisma: PrismaClient, id: string) {
  const service = await prisma.service.findUnique({ where: { id }, select: serviceFields });
  if (!service) throw missingService;
  return service;
}

export function createService(prisma: PrismaClient, data: CreateServiceInput) {
  return adminWrite(() => prisma.service.create({ data, select: serviceFields }));
}

export function updateService(prisma: PrismaClient, id: string, data: UpdateServiceInput) {
  return adminWrite(() => prisma.service.update({ where: { id }, data, select: serviceFields }), { P2025: missingService });
}

export async function deleteService(prisma: PrismaClient, id: string) {
  await adminWrite(() => prisma.service.delete({ where: { id }, select: { id: true } }), { P2025: missingService });
}

export async function reorderServices(prisma: PrismaClient, items: ReorderItems) {
  await adminWrite(() => prisma.$transaction(items.map(({ id, sortOrder }) =>
    prisma.service.update({ where: { id }, data: { sortOrder }, select: { id: true } }),
  )), { P2025: missingService });
}
