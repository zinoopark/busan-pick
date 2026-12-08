// 화면에서 쓰는 다국어. root.tsx가 쿠키(bp_lang)에서 언어를 읽어 I18nProvider로 내려 준다.
import { createContext, useContext, useMemo } from "react";

import { setFormatLocale } from "~/components/format";

import { createTranslator, LANG_COOKIE, type Locale, type Translator } from "./core";
import { DICT } from "./dict";

export * from "./core";

const translators = new Map<Locale, Translator>();
export function translator(locale: Locale): Translator {
  let tr = translators.get(locale);
  if (!tr) {
    tr = createTranslator(locale, DICT);
    translators.set(locale, tr);
  }
  return tr;
}

const I18nContext = createContext<Translator>(translator("ko"));

export function I18nProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  const value = useMemo(() => translator(locale), [locale]);
  setFormatLocale(locale);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

/** const { t, locale } = useT(); t("지갑") */
export function useT() {
  return useContext(I18nContext);
}

/** 언어를 바꾼다: 쿠키에 적고 다시 불러온다(서버가 그린 글까지 한꺼번에 바뀌게) */
export function switchLocale(locale: Locale) {
  document.cookie = `${LANG_COOKIE}=${locale}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
  window.location.reload();
}

/** 컴포넌트 밖(토스트 등)에서 쓰는 지금 언어의 t */
export function tNow(ko: string, vars?: Record<string, string | number>) {
  const lang =
    typeof document === "undefined"
      ? "ko"
      : (document.documentElement.lang as Locale) || "ko";
  return translator(lang).t(ko, vars);
}
