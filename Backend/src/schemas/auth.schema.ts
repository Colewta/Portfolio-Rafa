import { z } from "zod";

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const password = z.string().min(1).max(512)
  .refine((value) => !/[\uD800-\uDFFF]/u.test(value) && [...value].length <= 256);
const newPassword = password.refine((value) => [...value].length >= 15, {
  message: "Use uma senha com 15 a 256 caracteres.",
});

export const loginSchema = z.strictObject({ email, password });
export const resetPasswordSchema = z.strictObject({ email, password: newPassword });
export const createAdminSchema = resetPasswordSchema.extend({
  name: z.string().trim().min(1).max(120),
});

export type LoginInput = z.output<typeof loginSchema>;
