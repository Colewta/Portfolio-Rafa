import { z } from 'zod'

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase()
    .max(254, 'Use um e-mail com até 254 caracteres.')
    .pipe(z.email('Informe um e-mail válido.')),
  password: z.string().min(1, 'Informe sua senha.')
    .max(512, 'Use uma senha com até 256 caracteres.')
    .refine((value) => !/[\uD800-\uDFFF]/u.test(value) && [...value].length <= 256,
      'Informe uma senha válida com até 256 caracteres.'),
})
