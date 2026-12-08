// 번역 빠짐 점검. pnpm i18n:check
//  - 코드의 t("…")가 사전에 있는지, 사전이 세 언어를 다 갖췄는지(이 둘은 pnpm test:unit에서도 돈다)
//  - DB의 맛집 이름·분류가 사전(app/lib/i18n/dict/places.ts)에 있는지: 없으면 Claude가 옮겨 places.ts에 넣는다.
//    그 사이 화면은 검색할 때 AI가 임시로 옮긴 이름(places.name_i18n)을 쓴다.
import { DICT } from "../app/lib/i18n/dict";
import { checkCodeAndDict } from "./lib/i18n-check";

const problems = checkCodeAndDict(process.cwd(), DICT);
for (const p of problems) console.log(p.kind === "missing" ? `✗ 사전에 없음  "${p.key}"  (${p.detail})` : `✗ 사전 오류  "${p.key}"  ${p.detail}`);
console.log(problems.length ? `\n코드·사전: ${problems.length}건` : "코드·사전: 빠짐 없음");

let dbMissing = 0;
if (process.env.DATABASE_URL) {
  const { getDb, schema } = await import("../app/.server/real/db");
  const rows = await getDb()
    .select({ name: schema.places.name, category: schema.places.category, nameI18n: schema.places.nameI18n })
    .from(schema.places);
  const names = [...new Set(rows.map((r) => r.name))].filter((n) => !(n in DICT));
  const cats = [...new Set(rows.map((r) => r.category))].filter((c) => c && !(c in DICT));
  dbMissing = names.length + cats.length;
  if (dbMissing) {
    console.log(`\nDB 맛집 중 사전에 없는 것 ${dbMissing}개 → app/lib/i18n/dict/places.ts에 넣기(지금은 AI 임시 번역이나 한국어로 보임)`);
    for (const n of names) {
      const r = rows.find((x) => x.name === n);
      console.log(`  이름  ${n}${r?.nameI18n ? `  (임시: ${r.nameI18n.en?.name} / ${r.nameI18n.ja?.name} / ${r.nameI18n["zh-TW"]?.name})` : "  (번역 없음)"}`);
    }
    for (const c of cats) console.log(`  분류  ${c}`);
  } else {
    console.log("DB 맛집: 모두 사전에 있음");
  }
} else {
  console.log("(DATABASE_URL이 없어 DB 맛집은 건너뜀)");
}
process.exit(problems.length || dbMissing ? 1 : 0);
