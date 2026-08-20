// prisma.config.ts — Prisma 7 configuration file.
// In Prisma 7, the database connection URL moves out of schema.prisma
// and into this file. The schema.prisma datasource block no longer
// carries a `url` property.
//
// See DECISIONS.md entry #1 for why Prisma 7 was accepted despite
// the version pin not being explicit in the brief.

import { config } from "dotenv";
import { resolve } from "path";

// Load .env then .env.local (Next.js convention). Later files override earlier ones.
config({ path: resolve(process.cwd(), ".env"), override: true });
config({ path: resolve(process.cwd(), ".env.local"), override: true });

import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: process.env.DATABASE_URL!,
  },
});
