import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";

import * as schema from "./schema";

function createDb() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL이 없습니다(.env.local 또는 Vercel 환경 변수)");
  return drizzle(neon(url), { schema });
}

let db: ReturnType<typeof createDb> | null = null;

/** 빌드 때 환경 변수가 없어도 터지지 않게 처음 쓸 때 만든다. */
export function getDb() {
  if (!db) db = createDb();
  return db;
}

export type Db = ReturnType<typeof createDb>;

/** 테스트가 Neon 대신 다른 DB(PGlite 등)를 끼운다. null이면 DATABASE_URL로 돌아간다. */
export function useDbForTests(next: Db | null) {
  db = next;
}

export { schema };
