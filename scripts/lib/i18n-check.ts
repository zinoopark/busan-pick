// 번역 빠짐 찾기(scripts/i18n-check.ts와 tests/unit/i18n.spec.ts가 같이 쓴다).
// 1) 코드: t("…")·tNow("…")에 넣은 한국어 원문이 사전에 있는가(삼항 t(a ? "x" : "y")의 두 글도)
// 2) 사전: 세 언어가 다 있고, 번역에 한글이 남지 않았고, {변수}가 원문과 같은가
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import type { Dict } from "../../app/lib/i18n/core";

const HANGUL = /[ㄱ-ㆎ가-힣]/;
const LANG = ["en", "ja", "zh-TW"] as const;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return f === "dict" || f === "ui" ? [] : files(p);
    return /\.(ts|tsx)$/.test(f) && !/\.d\.ts$/.test(f) ? [p] : [];
  });
}

/** t( 다음 첫 인자의 글(괄호 짝을 맞춰 자른다) */
function firstArg(src: string, from: number): string {
  let depth = 0;
  let i = from;
  let quote: string | null = null;
  for (; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") quote = c;
    else if (c === "(" || c === "[" || c === "{") depth++;
    else if (c === ")" || c === "]" || c === "}") {
      if (depth === 0) break;
      depth--;
    } else if (c === "," && depth === 0) break;
  }
  return src.slice(from, i);
}

export type CodeKey = { key: string; at: string };

export function codeKeys(root: string): CodeKey[] {
  const out: CodeKey[] = [];
  for (const f of files(join(root, "app"))) {
    const src = readFileSync(f, "utf8");
    const re = /\b(?:t|tNow)\(/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(src))) {
      // 주석 속 예시는 건너뛴다
      const lineStart = src.lastIndexOf("\n", m.index) + 1;
      const head = src.slice(lineStart, m.index).trim();
      if (head.startsWith("//") || head.startsWith("*") || head.startsWith("/*")) continue;
      const arg = firstArg(src, m.index + m[0].length);
      for (const s of arg.matchAll(/"((?:[^"\\]|\\.)*)"|`([^`$]*)`/g)) {
        const key = (s[1] ?? s[2] ?? "").replace(/\\"/g, '"');
        if (!HANGUL.test(key)) continue;
        const line = src.slice(0, m.index).split("\n").length;
        out.push({ key, at: `${relative(root, f)}:${line}` });
      }
    }
  }
  return out;
}

export type Problem = { kind: "missing" | "dict"; key: string; detail: string };

export function checkCodeAndDict(root: string, dict: Dict): Problem[] {
  const problems: Problem[] = [];
  const seen = new Set<string>();
  for (const { key, at } of codeKeys(root)) {
    if (seen.has(key)) continue;
    seen.add(key);
    if (!(key in dict)) problems.push({ kind: "missing", key, detail: at });
  }
  const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
  for (const [ko, tr] of Object.entries(dict)) {
    if (!Array.isArray(tr) || tr.length !== 3) {
      problems.push({ kind: "dict", key: ko, detail: "세 언어(en, ja, zh-TW)가 아님" });
      continue;
    }
    tr.forEach((s, i) => {
      if (typeof s !== "string" || !s.trim()) problems.push({ kind: "dict", key: ko, detail: `${LANG[i]} 비었음` });
      else if (HANGUL.test(s)) problems.push({ kind: "dict", key: ko, detail: `${LANG[i]}에 한글: ${s}` });
      else if (vars(s) !== vars(ko)) problems.push({ kind: "dict", key: ko, detail: `${LANG[i]}의 {변수}가 원문과 다름: ${s}` });
    });
  }
  return problems;
}
