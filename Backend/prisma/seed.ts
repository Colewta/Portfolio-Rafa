import "dotenv/config";
import { createPrismaClient } from "../src/lib/prisma.js";
import { databaseUrlSchema } from "../src/schemas/env.schema.js";
import { initializeInstitutionalContent } from "../src/services/institutional-content.service.js";

const prisma = createPrismaClient(databaseUrlSchema.parse(process.env.DATABASE_URL));

const categories = [
  { name: "Arquitetura", slug: "arquitetura", sortOrder: 1 },
  { name: "Interiores", slug: "interiores", sortOrder: 2 },
  { name: "Urbanismo", slug: "urbanismo", sortOrder: 3 },
];

try {
  await prisma.$transaction(categories.map((category) =>
    prisma.category.upsert({
      where: { slug: category.slug },
      create: category,
      update: {},
    }),
  ));
  await initializeInstitutionalContent(prisma);
  console.info("Categorias iniciais e conteúdo institucional conferidos.");
} finally {
  await prisma.$disconnect();
}
