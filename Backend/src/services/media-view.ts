import type { Prisma } from "../generated/prisma/client.js";
import type { VariantName } from "../schemas/media.schema.js";

const variantRank = { THUMBNAIL: 0, MEDIUM: 1, LARGE: 2 } as const;
export const imageFields = {
  id: true,
  url: true,
  alt: true,
  caption: true,
  type: true,
  width: true,
  height: true,
  variants: {
    where: { format: "webp" },
    select: { kind: true, format: true, width: true, height: true, sizeBytes: true },
  },
} satisfies Prisma.ProjectImageSelect;

export const adminImageFields = {
  ...imageFields,
  isCover: true,
  sortOrder: true,
  originalFormat: true,
  originalSizeBytes: true,
  processingProfile: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ProjectImageSelect;

export function mediaUrl(id: string, variant: VariantName | "original", admin = false) {
  return "/api/v1" + (admin ? "/admin" : "") + "/media/" + encodeURIComponent(id) + "/" + variant;
}

type ImageRow = Prisma.ProjectImageGetPayload<{ select: typeof imageFields }>;
type AdminImageRow = Prisma.ProjectImageGetPayload<{ select: typeof adminImageFields }>;

export function publicImage({ id, url, alt, caption, type, width, height, variants }: ImageRow, admin = false) {
  const base = { id, url, alt, caption, type, width, height };
  if (!variants.length) return base;

  const entries = [...variants].sort((a, b) => variantRank[a.kind] - variantRank[b.kind])
    .map(({ kind, ...variant }) => {
      const name = kind.toLowerCase() as VariantName;
      return { kind: name, url: mediaUrl(id, name, admin), ...variant };
    });
  return { ...base, url: admin ? mediaUrl(id, "large", true) : url, variants: entries };
}

export function adminImage(image: AdminImageRow) {
  const { id, isCover, sortOrder, createdAt, updatedAt, originalFormat, originalSizeBytes, processingProfile } = image;
  return {
    ...publicImage(image, true),
    isCover,
    sortOrder,
    createdAt,
    updatedAt,
    ...(originalFormat && {
      original: { url: mediaUrl(id, "original", true), format: originalFormat, sizeBytes: originalSizeBytes },
      processingProfile,
    }),
  };
}
