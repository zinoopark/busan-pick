// 다국어(한국어 원문 + 영어·일본어·번체 중국어). 화면 글은 한국어 원문을 그대로 열쇠로 쓴다:
// t("지갑") → 사전에 있으면 고른 언어로, 없으면 한국어 그대로. 원문이 열쇠라 사전이 비어도 화면은 깨지지 않는다.
// 숫자가 섞인 글은 {이름} 자리로 쓴다: t("{n}개 샀어요", { n: 20 }).
// 서버가 만든 글(시연 단계 문구, 오류 문구)도 같은 t를 지난다. 사전에 {자리}가 있는 항목은 틀로도 맞춰 본다.

export const LOCALES = ["ko", "en", "ja", "zh-TW"] as const;
export type Locale = (typeof LOCALES)[number];

export const LOCALE_LABELS: Record<Locale, string> = {
  ko: "한국어",
  en: "English",
  ja: "日本語",
  "zh-TW": "繁體中文",
};

export const LANG_COOKIE = "bp_lang";

export function isLocale(v: unknown): v is Locale {
  return typeof v === "string" && (LOCALES as readonly string[]).includes(v);
}

/** 한국어 원문 → [영어, 일본어, 번체 중국어] */
export type Dict = Record<string, readonly [en: string, ja: string, zhTW: string]>;

export type Vars = Record<string, string | number>;

const COL: Record<Exclude<Locale, "ko">, 0 | 1 | 2> = { en: 0, ja: 1, "zh-TW": 2 };

function fill(s: string, vars?: Vars) {
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}

type Template = { re: RegExp; names: string[]; row: readonly [string, string, string] };

export type Translator = {
  locale: Locale;
  t: (ko: string, vars?: Vars) => string;
};

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function createTranslator(locale: Locale, dict: Dict): Translator {
  const templates: Template[] = [];
  if (locale !== "ko") {
    for (const [ko, row] of Object.entries(dict)) {
      if (!/\{\w+\}/.test(ko)) continue;
      const names: string[] = [];
      const pattern = ko
        .split(/(\{\w+\})/)
        .map((part) => {
          const m = /^\{(\w+)\}$/.exec(part);
          if (m) {
            names.push(m[1]);
            return "(.+?)";
          }
          return escapeRe(part);
        })
        .join("");
      templates.push({ re: new RegExp(`^${pattern}$`, "s"), names, row });
    }
    // 긴 틀부터(더 구체적인 것이 먼저 맞게)
    templates.sort((a, b) => b.re.source.length - a.re.source.length);
  }

  const cache = new Map<string, string>();

  function t(ko: string, vars?: Vars): string {
    if (typeof ko !== "string") return ko;
    if (locale === "ko") return fill(ko, vars);
    const col = COL[locale];
    const row = dict[ko];
    if (row) return fill(row[col] || ko, vars);
    if (!vars) {
      const hit = cache.get(ko);
      if (hit !== undefined) return hit;
      // 서버가 숫자를 채워 보낸 글: 틀로 맞춰 보고, 채워진 값도 다시 번역한다(가게 이름 등)
      for (const tp of templates) {
        const m = tp.re.exec(ko);
        if (!m) continue;
        const got: Vars = {};
        tp.names.forEach((n, i) => {
          const v = m[i + 1];
          got[n] = dict[v] ? dict[v][col] || v : v;
        });
        const out = fill(tp.row[col] || ko, got);
        cache.set(ko, out);
        return out;
      }
      cache.set(ko, ko);
    }
    return fill(ko, vars);
  }

  return { locale, t };
}
