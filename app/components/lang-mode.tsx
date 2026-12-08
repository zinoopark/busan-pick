// 시연 띠 오른쪽의 언어 버튼과 그 시트: 언어 넷(한국어·English·日本語·繁體中文)과 AI 모드 켜고 끄기.
import { ArrowLeftRight, Bot, Check, Globe } from "lucide-react";
import { useState } from "react";
import { useRouteLoaderData } from "react-router";

import { LOCALE_LABELS, LOCALES, switchLocale, useT } from "~/lib/i18n";
import { cn } from "~/lib/utils";

import { BottomSheet } from "./bottom-sheet";
import { useDemo } from "./demo";
import type { RootLoaderData } from "./phone-frame";

export const MODE_COOKIE = "bp_mode";

/** AI 모드를 켜고 끈다. 쿠키를 적고 맞는 첫 화면으로 다시 불러온다. */
export function setAiMode(on: boolean) {
  document.cookie = on
    ? `${MODE_COOKIE}=ai; path=/; max-age=${60 * 60 * 24 * 30}; samesite=lax`
    : `${MODE_COOKIE}=; path=/; max-age=0; samesite=lax`;
  window.location.assign(on ? "/ai" : "/wallet");
}

export function LangModeButton({ className }: { className?: string }) {
  const { t, locale } = useT();
  const root = useRouteLoaderData("root") as RootLoaderData | undefined;
  const aiMode = root?.aiMode ?? false;
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t("언어와 모드")}
        className={cn(
          "inline-flex h-6 items-center gap-1 rounded-full px-2 text-[11px] font-semibold opacity-90 transition-colors hover:bg-background/15",
          className,
        )}
      >
        <Globe aria-hidden className="size-3.5" />
        {locale === "zh-TW" ? "繁中" : locale.toUpperCase()}
      </button>
      <BottomSheet open={open} onOpenChange={setOpen} title={t("언어와 모드")}>
        <p className="mb-2 text-[13px] font-semibold text-muted-foreground">{t("언어")}</p>
        <ul className="grid grid-cols-2 gap-2">
          {LOCALES.map((l) => (
            <li key={l}>
              <button
                type="button"
                lang={l}
                onClick={() => (l === locale ? setOpen(false) : switchLocale(l))}
                className={cn(
                  "flex h-12 w-full items-center justify-between rounded-lg px-4 text-[15px] font-semibold transition-colors",
                  l === locale ? "bg-brand-soft text-brand" : "bg-surface hover:bg-muted",
                )}
              >
                {LOCALE_LABELS[l]}
                {l === locale && <Check aria-hidden className="size-4" />}
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-6 mb-2 text-[13px] font-semibold text-muted-foreground">{t("AI 모드")}</p>
        <div className="rounded-xl bg-surface p-4">
          <div className="flex items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand">
              <Bot aria-hidden className="size-[18px]" />
            </span>
            <p className="text-[14px] leading-relaxed text-muted-foreground">
              {t("대화로 환전·결제·청약·매매를 해요. 화면은 AI가 A2UI로 그려요.")}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAiMode(!aiMode)}
            className={cn(
              "mt-3 flex h-12 w-full items-center justify-center rounded-lg text-[15px] font-semibold transition-colors",
              aiMode ? "bg-background text-foreground" : "bg-brand text-brand-foreground",
            )}
          >
            {aiMode ? t("AI 모드 끄기") : t("AI 모드 켜기")}
          </button>
        </div>
      </BottomSheet>
    </>
  );
}

/** 제목 줄 오른쪽의 모드 버튼. 기본 모드에서는 [AI]로 켜고, AI 모드에서는 [기본 모드]로 돌아간다. 가입 뒤 화면에만. */
export function AiModeButton({ className }: { className?: string }) {
  const { t } = useT();
  const root = useRouteLoaderData("root") as RootLoaderData | undefined;
  const demo = useDemo();
  if (!demo) return null;
  const aiMode = root?.aiMode ?? false;
  return (
    <button
      type="button"
      onClick={() => setAiMode(!aiMode)}
      aria-label={aiMode ? t("AI 모드 끄기") : t("AI 모드 켜기")}
      className={cn(
        "inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-3 text-[13px] font-bold transition-transform active:scale-95",
        aiMode ? "bg-surface text-foreground" : "bg-brand-soft text-brand-strong",
        className,
      )}
    >
      {aiMode ? <ArrowLeftRight aria-hidden className="size-3.5" /> : <Bot aria-hidden className="size-4" />}
      {aiMode ? t("기본 모드") : "AI"}
    </button>
  );
}
