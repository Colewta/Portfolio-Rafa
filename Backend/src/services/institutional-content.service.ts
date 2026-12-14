import { ProfessionalAvailability, type Prisma, type PrismaClient } from "../generated/prisma/client.js";
import type { UpdateProfileInput, UpdateSiteInput } from "../schemas/institutional.schema.js";
import { adminWrite } from "./admin-content-write.js";
import { listVisibleServices, listVisibleSocialLinks } from "./institutional-collections.service.js";
import { listFeaturedProjects } from "./projects.service.js";

const singletonId = "portfolio";

const summaryFields = {
  displayName: true,
  professionalTitle: true,
  shortBio: true,
  location: true,
  availability: true,
  availabilityMessage: true,
} satisfies Prisma.ProfessionalProfileSelect;

const contactFields = {
  publicEmail: true,
  publicPhone: true,
  whatsapp: true,
} satisfies Prisma.ProfessionalProfileSelect;

const profileFields = { ...summaryFields, ...contactFields, biography: true } satisfies Prisma.ProfessionalProfileSelect;

const siteFields = {
  siteName: true,
  siteDescription: true,
  heroTitle: true,
  heroSubtitle: true,
  heroEyebrow: true,
  aboutTitle: true,
  projectsTitle: true,
  servicesTitle: true,
  contactTitle: true,
  contactDescription: true,
  footerText: true,
  seoTitle: true,
  seoDescription: true,
} satisfies Prisma.SiteSettingsSelect;

const emptySummary = {
  displayName: null,
  professionalTitle: null,
  shortBio: null,
  location: null,
  availability: ProfessionalAvailability.UNSPECIFIED,
  availabilityMessage: null,
};

const emptyContact = { publicEmail: null, publicPhone: null, whatsapp: null };

const emptyProfile = {
  ...emptySummary, ...emptyContact, biography: null,
} satisfies Prisma.ProfessionalProfileGetPayload<{ select: typeof profileFields }>;

const emptySite = {
  siteName: null,
  siteDescription: null,
  heroTitle: null,
  heroSubtitle: null,
  heroEyebrow: null,
  aboutTitle: null,
  projectsTitle: null,
  servicesTitle: null,
  contactTitle: null,
  contactDescription: null,
  footerText: null,
  seoTitle: null,
  seoDescription: null,
} satisfies Prisma.SiteSettingsGetPayload<{ select: typeof siteFields }>;

export async function initializeInstitutionalContent(prisma: PrismaClient) {
  await prisma.$transaction([
    prisma.professionalProfile.upsert({ where: { id: singletonId }, create: { id: singletonId }, update: {} }),
    prisma.siteSettings.upsert({ where: { id: singletonId }, create: { id: singletonId }, update: {} }),
  ]);
}

export async function getProfessionalProfile(prisma: Pick<PrismaClient, "professionalProfile">) {
  return await prisma.professionalProfile.findUnique({ where: { id: singletonId }, select: profileFields }) ?? emptyProfile;
}

export async function getSiteSettings(prisma: Pick<PrismaClient, "siteSettings">) {
  return await prisma.siteSettings.findUnique({ where: { id: singletonId }, select: siteFields }) ?? emptySite;
}

export function updateProfessionalProfile(prisma: PrismaClient, fields: UpdateProfileInput) {
  return adminWrite(() => prisma.professionalProfile.upsert({
    where: { id: singletonId }, create: { ...fields, id: singletonId }, update: fields, select: profileFields,
  }));
}

export function updateSiteSettings(prisma: PrismaClient, fields: UpdateSiteInput) {
  return adminWrite(() => prisma.siteSettings.upsert({
    where: { id: singletonId }, create: { ...fields, id: singletonId }, update: fields, select: siteFields,
  }));
}

export function getPublicSite(prisma: PrismaClient) {
  return prisma.$transaction(async (transaction) => {
    const [site, socialLinks, services] = await Promise.all([
      getSiteSettings(transaction), listVisibleSocialLinks(transaction), listVisibleServices(transaction),
    ]);
    return { ...site, socialLinks, services };
  });
}

export function getPublicHome(prisma: PrismaClient, limit: number) {
  return prisma.$transaction(async (transaction) => {
    const [record, site, featuredProjects, socialLinks, services] = await Promise.all([
      transaction.professionalProfile.findUnique({
        where: { id: singletonId }, select: { ...summaryFields, ...contactFields },
      }),
      getSiteSettings(transaction),
      listFeaturedProjects(transaction, limit),
      listVisibleSocialLinks(transaction),
      listVisibleServices(transaction),
    ]);
    const { publicEmail, publicPhone, whatsapp, ...profile } = record ?? { ...emptySummary, ...emptyContact };
    return { profile, site, featuredProjects, services, socialLinks, contact: { publicEmail, publicPhone, whatsapp } };
  });
}
