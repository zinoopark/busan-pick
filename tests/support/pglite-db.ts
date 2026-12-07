// Neon 대신 쓰는 메모리 속 Postgres(PGlite). 앱의 drizzle 스키마(app/.server/real/db/schema.ts)를
// drizzle-kit으로 그 자리에서 SQL로 바꿔 적용한다(네트워크·DATABASE_URL 없음).
//
// neon-http와 다른 점(테스트를 읽을 때 알아 둘 것):
//  - PGlite는 연결 하나에서 쿼리를 차례로 돈다. neon-http는 쿼리마다 HTTP 요청이라 동시에 돈다.
//    SQL 한 문장의 원자성(UPDATE ... WHERE ... RETURNING으로 잡는 잠금 등)은 같다.
//  - db.transaction()이 PGlite에서는 되지만 neon-http에서는 "No transactions support" 오류다.
//    앱은 지금 transaction/batch/execute를 쓰지 않는다. 새로 쓰면 테스트만 통과하고 프로덕션에서 깨질 수 있다.
//  - 오류 객체 모양이 다르다(neon: NeonDbError, PGlite: DatabaseError). 메시지와 code(SQLSTATE)는 같은 Postgres 것이다.
//  - Postgres 판이 다를 수 있다(PGlite 0.5.17은 18, Neon은 프로젝트 설정). 스키마가 쓰는 타입은 판과 무관하다.
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";

import type { Db } from "../../app/.server/real/db";
import * as schema from "../../app/.server/real/db/schema";

let ddl: Promise<string[]> | null = null;

/** schema.ts를 CREATE TABLE/INDEX 문으로(빈 스냅숏 → 지금 스키마). 프로세스마다 한 번만 만든다. */
export function schemaStatements(): Promise<string[]> {
  ddl ??= (async () => {
    const { generateDrizzleJson, generateMigration } = await import("drizzle-kit/api");
    const empty = generateDrizzleJson({});
    const current = generateDrizzleJson(schema as unknown as Record<string, unknown>);
    return generateMigration(empty, current);
  })();
  return ddl;
}

export type TestDb = {
  /** 앱의 getDb()와 같은 타입(useDbForTests에 그대로 넣는다). 실제로는 drizzle-orm/pglite 인스턴스다. */
  db: Db;
  client: PGlite;
  /** 표 하나의 행 수(검증용) */
  count(table: string): Promise<number>;
  close(): Promise<void>;
};

export async function createPgliteDb(): Promise<TestDb> {
  const client = new PGlite();
  await client.waitReady;
  for (const stmt of await schemaStatements()) await client.exec(stmt);
  const db = drizzle(client, { schema });
  return {
    // neon-http와 pglite의 drizzle 타입은 쿼리 빌더 API가 같고 드라이버 결과 타입만 다르다
    db: db as unknown as Db,
    client,
    async count(table) {
      const r = await client.query<{ n: number }>(`select count(*)::int as n from "${table.replace(/"/g, "")}"`);
      return r.rows[0]?.n ?? 0;
    },
    close: () => client.close(),
  };
}
