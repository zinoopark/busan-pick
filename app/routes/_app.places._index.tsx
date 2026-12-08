// S09 맛집: 부산 음식점 검색과 좋아요 많은 순 목록(관광객과 DB증권이 같은 목록을 본다).
import { Search, SearchX, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Form, useNavigation, useSubmit } from "react-router";

import { requireViewer } from "~/.server/viewer";
import { AppBar } from "~/components/app-bar";
import { EmptyState, Page, Section } from "~/components/page";
import { PlaceRow } from "~/components/place-row";
import { useT } from "~/lib/i18n";

import type { Route } from "./+types/_app.places._index";

export function meta({}: Route.MetaArgs) {
  return [{ title: "맛집 · 부산픽" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const { viewer, service } = await requireViewer(request);
  const q = (new URL(request.url).searchParams.get("q") ?? "").trim();
  const places = q ? await service.searchPlaces(viewer.id, q) : await service.rankPlaces(viewer.id);
  return { q, places };
}

export default function Places({ loaderData }: Route.ComponentProps) {
  const { q, places } = loaderData;
  const { t } = useT();
  const submit = useSubmit();
  const navigation = useNavigation();
  const formRef = useRef<HTMLFormElement>(null);
  const [text, setText] = useState(q);
  const searching = navigation.state === "loading" && navigation.location.pathname === "/places";

  useEffect(() => setText(q), [q]);

  // 글자를 넣으면 잠시 뒤 저절로 검색
  useEffect(() => {
    if (text.trim() === q) return;
    const id = window.setTimeout(() => {
      if (formRef.current) submit(formRef.current, { replace: true, preventScrollReset: true });
    }, 350);
    return () => window.clearTimeout(id);
  }, [text, q, submit]);

  return (
    <>
      <AppBar title={t("맛집")} large />
      <Page className="gap-5">
        <Form ref={formRef} method="get" role="search" className="relative">
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground"
          />
          <input
            name="q"
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t("부산 맛집 검색 (예: 이재모피자, 돼지국밥)")}
            aria-label={t("부산 맛집 검색")}
            enterKeyHint="search"
            autoComplete="off"
            className="h-12 w-full rounded-xl bg-surface pr-11 pl-11 text-[16px] outline-none placeholder:text-muted-foreground/70 focus:ring-2 focus:ring-brand/40 [&::-webkit-search-cancel-button]:appearance-none"
          />
          {text && (
            <button
              type="button"
              aria-label={t("검색어 지우기")}
              onClick={() => {
                setText("");
                submit({}, { replace: true, preventScrollReset: true });
              }}
              className="absolute top-1/2 right-3 flex size-7 -translate-y-1/2 items-center justify-center rounded-full bg-muted-foreground/30 text-background"
            >
              <X aria-hidden className="size-4" />
            </button>
          )}
        </Form>

        {q ? (
          <Section
            title={t("‘{q}’ 검색 결과", { q })}
            action={<span className="num text-[13px] text-muted-foreground">{t("{n}곳", { n: places.length })}</span>}
            className={searching ? "opacity-60 transition-opacity" : undefined}
          >
            {places.length === 0 ? (
              <EmptyState
                icon={SearchX}
                title={t("검색 결과가 없어요")}
                description={t("가게 이름이나 메뉴로 다시 찾아보세요.")}
              />
            ) : (
              <ul className="stagger">
                {places.map((p) => (
                  <li key={p.id}>
                    <PlaceRow place={p} />
                  </li>
                ))}
              </ul>
            )}
          </Section>
        ) : (
          <Section
            title={t("좋아요 많은 순")}
            action={<span className="text-[13px] font-medium text-muted-foreground">{t("부산")}</span>}
            className={searching ? "opacity-60 transition-opacity" : undefined}
          >
            <p className="-mt-1 text-[13px] text-muted-foreground">
              {t("관광객과 DB증권이 같은 목록을 봐요. 좋아요가 많이 모인 가게에 DB증권이 ITO를 제안해요.")}
            </p>
            <ol className="stagger">
              {places.map((p, i) => (
                <li key={p.id}>
                  <PlaceRow place={p} rank={i + 1} />
                </li>
              ))}
            </ol>
          </Section>
        )}
      </Page>
    </>
  );
}
