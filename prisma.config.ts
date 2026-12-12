// Load env files in Next.js precedence order without overriding existing process.env
for (const envFile of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(envFile);
  } catch {
    // Ignore if env file doesn't exist
  }
}

import { defineConfig } from "prisma/config";

const datasourceUrl = process.env.DIRECT_URL || process.env.DATABASE_URL;

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "node prisma/seed.mjs",
  },
  ...(datasourceUrl ? { datasource: { url: datasourceUrl } } : {}),
});
