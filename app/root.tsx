import {
  isRouteErrorResponse,
  Link,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useRouteLoaderData,
} from "react-router";

import { apiCtxFromRequest, runWithApiCtx } from "~/.server/api-log";
import { getService } from "~/.server/service";
import { readViewerId } from "~/.server/viewer";
import { logVisit } from "~/.server/visit-log";
import { BusyGuard } from "~/components/busy-guard";
import { DemoBanner } from "~/components/demo-banner";
import { PhoneFrame, type RootLoaderData } from "~/components/phone-frame";
import { Toaster } from "~/components/ui/sonner";
import { I18nProvider, useT, type Locale } from "~/lib/i18n";
import { aiModeFromRequest } from "~/lib/i18n/mode.server";
import { localeFromRequest } from "~/lib/i18n/server";

import type { Route } from "./+types/root";
import "./app.css";

export const links: Route.LinksFunction = () => [
  { rel: "icon", href: "/favicon.ico", sizes: "32x32" },
  { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
  { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
];

/**
 * 요청마다: 이 요청에서 부르는 바깥 API(OpenAI·카카오·솔라나)의 기록에 참가자와 주소를 붙이고(app/.server/api-log.ts),
 * 서버가 만드는 글(검색한 가게 이름 등)이 따를 언어를 알린다. 그리고 방문 기록을 한 줄 남긴다(app/.server/visit-log.ts, 보기: /admin).
 */
export const middleware: Route.MiddlewareFunction[] = [
  async ({ request }, next) => {
    const viewerId = await readViewerId(request).catch(() => null);
    const t0 = performance.now();
    let status: number | null = 500;
    try {
      const res = await runWithApiCtx({ ...apiCtxFromRequest(request, viewerId), locale: localeFromRequest(request) }, next);
      status = res instanceof Response ? res.status : null;
      return res;
    } catch (e) {
      // 던진 redirect·응답도 상태를 남긴다
      if (e instanceof Response) status = e.status;
      throw e;
    } finally {
      logVisit(request, viewerId, status, performance.now() - t0);
    }
  },
];

/** PC 옆 칸의 "폰으로 열기" 주소와 이재모피자 결제 QR(components/phone-frame.tsx) */
export async function loader({ request }: Route.LoaderArgs): Promise<RootLoaderData> {
  const origin = new URL(request.url).origin;
  const locale = localeFromRequest(request);
  const aiMode = aiModeFromRequest(request);
  try {
    const service = await getService();
    const pay = await service.demoPayTarget();
    return { origin, locale, aiMode, payQr: pay.qrPayload, payShopName: pay.shopName };
  } catch {
    return { origin, locale, aiMode, payQr: null, payShopName: null };
  }
}

export function shouldRevalidate() {
  return false;
}

/**
 * 링크를 카카오톡·슬랙·X 등에 붙였을 때 보이는 미리보기(Open Graph·트위터 카드).
 * 화면마다의 meta()는 루트 meta()를 덮어쓰므로 여기 Layout에 직접 둔다(모든 화면에 같은 카드).
 * 미리보기를 긁는 봇은 쿠키가 없어 한국어로 보이므로 문구는 한국어+영어.
 */
const SITE = "https://busanpick.vercel.app";
const SHARE = {
  title: "부산픽 Busan Pick — 좋아한 부산 맛집, 떠난 뒤에도 내 자산으로",
  description:
    "관광객용 스테이블코인 지갑 · 맛집 토큰증권 공모(ITO→STO) · AMM 마켓 · 배당. 솔라나 devnet에서 실제로 돌아가는 부산 블록체인 해커톤 2026 제출작. A stablecoin wallet with restaurant token offerings, an AMM market and dividends on Solana devnet.",
};

function SharePreview({ origin }: { origin?: string }) {
  const base = origin && !origin.includes("localhost") ? origin : SITE;
  const image = `${base}/og.png`;
  return (
    <>
      <meta name="description" content={SHARE.description} />
      <meta property="og:type" content="website" />
      <meta property="og:site_name" content="부산픽 Busan Pick" />
      <meta property="og:url" content={base} />
      <meta property="og:title" content={SHARE.title} />
      <meta property="og:description" content={SHARE.description} />
      <meta property="og:image" content={image} />
      <meta property="og:image:width" content="1200" />
      <meta property="og:image:height" content="630" />
      <meta property="og:image:alt" content="부산픽 Busan Pick — 좋아한 부산 맛집, 떠난 뒤에도 내 자산으로" />
      <meta property="og:locale" content="ko_KR" />
      <meta property="og:locale:alternate" content="en_US" />
      <meta property="og:locale:alternate" content="ja_JP" />
      <meta property="og:locale:alternate" content="zh_TW" />
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={SHARE.title} />
      <meta name="twitter:description" content={SHARE.description} />
      <meta name="twitter:image" content={image} />
    </>
  );
}

export function Layout({ children }: { children: React.ReactNode }) {
  const root = useRouteLoaderData("root") as RootLoaderData | undefined;
  const locale: Locale = root?.locale ?? "ko";
  return (
    <html lang={locale}>
      <head>
        <meta charSet="utf-8" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, viewport-fit=cover"
        />
        <meta name="theme-color" content="#ffffff" />
        <SharePreview origin={root?.origin} />
        <Meta />
        <Links />
      </head>
      <body>
        <I18nProvider locale={locale}>{children}</I18nProvider>
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return (
    <>
      <Outlet />
      <BusyGuard />
      <Toaster theme="light" position="top-center" offset={44} mobileOffset={{ top: 40 }} />
    </>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const { t } = useT();
  let message = "문제가 생겼어요";
  let details = "잠시 뒤 다시 시도해 주세요.";
  let stack: string | undefined;

  if (isRouteErrorResponse(error)) {
    message = error.status === 404 ? "찾는 화면이 없어요" : "문제가 생겼어요";
    details =
      error.status === 404 ? "주소를 다시 확인해 주세요." : error.statusText || details;
  } else if (import.meta.env.DEV && error && error instanceof Error) {
    details = error.message;
    stack = error.stack;
  }

  return (
    <PhoneFrame side={false}>
      <DemoBanner />
      <main className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-16 text-center">
        <h1 className="text-[22px] font-bold">{t(message)}</h1>
        <p className="text-[15px] text-muted-foreground">{t(details)}</p>
        <Link
          to="/"
          className="mt-4 inline-flex h-12 items-center rounded-lg bg-brand px-6 text-[15px] font-semibold text-brand-foreground"
        >
          {t("처음 화면으로")}
        </Link>
        {stack && (
          <pre className="mt-6 w-full overflow-x-auto rounded-xl bg-surface p-4 text-left text-xs">
            <code>{stack}</code>
          </pre>
        )}
      </main>
    </PhoneFrame>
  );
}
