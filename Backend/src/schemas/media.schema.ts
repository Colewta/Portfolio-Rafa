import { z } from "zod";
import { ProjectImageType } from "../generated/prisma/enums.js";
import { resourceId, sortOrder } from "./admin-content.schema.js";

export const projectImagesParams = z.strictObject({ projectId: resourceId });
export const projectImageParams = projectImagesParams.extend({ imageId: resourceId });
export const coverSchema = z.strictObject({ imageId: resourceId });
export const variantNameSchema = z.enum(["thumbnail", "medium", "large"]);
export const mediaParams = z.strictObject({ imageId: resourceId, variant: variantNameSchema });
export const adminMediaParams = mediaParams.extend({ variant: variantNameSchema.or(z.literal("original")) });

const imageMetadataSchema = z.strictObject({
  alt: z.string().trim().min(1).max(300),
  caption: z.string().trim().min(1).max(500).nullable().optional(),
  type: z.enum(ProjectImageType),
});

export const multipartFieldsSchema = z.strictObject({ metadata: z.string() });
export const batchMetadataSchema = z.array(imageMetadataSchema).min(1).max(8);
export const updateImageSchema = imageMetadataSchema.extend({ sortOrder }).partial()
  .refine((data) => Object.keys(data).length > 0);

export type ImageMetadataInput = z.output<typeof imageMetadataSchema>;
export type UpdateImageInput = z.output<typeof updateImageSchema>;
export type VariantName = z.output<typeof variantNameSchema>;
