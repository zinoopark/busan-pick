import { existsSync } from "node:fs";
import { defineConfig } from "drizzle-kit";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

export default defineConfig({
  dialect: "postgresql",
  schema: "./app/.server/real/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    // 마이그레이션은 풀러를 거치지 않는 직접 연결로
    url: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL!,
  },
});
