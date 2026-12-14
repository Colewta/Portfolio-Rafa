import { z } from "zod";
import { ProfessionalAvailability } from "../generated/prisma/enums.js";
import { sortOrder } from "./admin-content.schema.js";

const plainText = (maximum: number) => z.string().trim().min(1).max(maximum)
  .refine((value) => !/<[!?/a-z]/i.test(value) && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value));
const optionalText = (maximum: number) => plainText(maximum).nullable().optional();

const contactPhone = z.string().trim().max(32).regex(/^\+?(?:[0-9 .-]|\([0-9]{1,4}\))+$/)
  .refine((value) => {
    const digits = value.replace(/\D/g, "");
    return digits.length >= 8 && digits.length <= 15;
  });

export const updateProfileSchema = z.strictObject({
  displayName: optionalText(120),
  professionalTitle: optionalText(150),
  shortBio: optionalText(500),
  biography: optionalText(16_000),
  location: optionalText(180),
  publicEmail: z.string().trim().max(254).pipe(z.email()).nullable().optional(),
  publicPhone: contactPhone.nullable().optional(),
  whatsapp: contactPhone.nullable().optional(),
  availability: z.enum(ProfessionalAvailability).optional(),
  availabilityMessage: optionalText(300),
}).refine((data) => Object.keys(data).length > 0);

export const updateSiteSchema = z.strictObject({
  siteName: optionalText(120),
  siteDescription: optionalText(1200),
  heroTitle: optionalText(180),
  heroSubtitle: optionalText(500),
  heroEyebrow: optionalText(100),
  aboutTitle: optionalText(150),
  projectsTitle: optionalText(150),
  servicesTitle: optionalText(150),
  contactTitle: optionalText(150),
  contactDescription: optionalText(1200),
  footerText: optionalText(500),
  seoTitle: optionalText(180),
  seoDescription: optionalText(500),
}).refine((data) => Object.keys(data).length > 0);

const httpsLink = z.string().trim().min(1).max(2048).transform((value, context) => {
  const authority = /^https:\/\/([^/?#]+)/i.exec(value)?.[1];
  const url = URL.parse(value);
  if (!authority || authority.includes("@") || /[\u0000-\u0020\u007f\\]/.test(value) ||
    !url || url.protocol !== "https:" || !url.hostname || url.username || url.password) {
    context.addIssue({ code: "custom", message: "Informe uma URL HTTPS válida e sem credenciais." });
    return z.NEVER;
  }
  return url.href;
}).pipe(z.string().max(2048));

const visibilityFields = { isVisible: z.boolean().optional(), sortOrder: sortOrder.optional() };
export const createSocialLinkSchema = z.strictObject({
  platform: z.string().trim().toLowerCase().max(48).regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/),
  label: plainText(100),
  url: httpsLink,
  ...visibilityFields,
});
export const updateSocialLinkSchema = createSocialLinkSchema.partial().refine((data) => Object.keys(data).length > 0);

export const createServiceSchema = z.strictObject({
  title: plainText(140),
  description: optionalText(4000),
  ...visibilityFields,
});
export const updateServiceSchema = createServiceSchema.partial().refine((data) => Object.keys(data).length > 0);

export type UpdateProfileInput = z.output<typeof updateProfileSchema>;
export type UpdateSiteInput = z.output<typeof updateSiteSchema>;
export type CreateSocialLinkInput = z.output<typeof createSocialLinkSchema>;
export type UpdateSocialLinkInput = z.output<typeof updateSocialLinkSchema>;
export type CreateServiceInput = z.output<typeof createServiceSchema>;
export type UpdateServiceInput = z.output<typeof updateServiceSchema>;
