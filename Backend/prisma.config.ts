import "dotenv/config";
import { defineConfig } from "prisma/config";
import { databaseUrlSchema } from "./src/schemas/env.schema.js";

const databaseUrl = databaseUrlSchema.optional().parse(process.env.DATABASE_URL);

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: { url: databaseUrl },
});
