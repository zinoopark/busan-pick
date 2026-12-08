// 가입 뒤 화면들의 틀: 시연 띠, 시연 조작(S21), 아래 탭. 로그인과 본인확인을 마친 사람만.
import { CircleAlert } from "lucide-react";
import { isRouteErrorResponse, Link, Outlet, redirect, useMatches, useNavigation } from "react-router";

import { requireViewer } from "~/.server/viewer";
import { BottomTabs } from "~/components/bottom-tabs";
import { CTAButton } from "~/components/buttons";
import { DemoProvider } from "~/components/demo";
import { DemoBanner } from "~/components/demo-banner";
import { PhoneFrame } from "~/components/phone-frame";
import { useT } from "~/lib/i18n";
import { aiModeFromRequest } from "~/lib/i18n/mode.server";
import { cn } from "~/lib/utils";

import type { Route } from "./+types/_app";

export async function loader({ request }: Route.LoaderArgs) {
  const { viewer, service } = await requireViewer(request);
  // AI 모드면 모든 기능을 대화 화면(/ai)에서 쓴다
  const aiMode = aiModeFromRequest(request);
  if (aiMode && new URL(request.url).pathname !== "/ai") throw redirect("/ai");
  const demo = await service.getDemoState(viewer.id);
  return { viewer, demo, aiMode };
}

export default function AppLayout({ loaderData }: Route.ComponentProps) {
  return (
    <PhoneFrame>
      <DemoProvider state={loaderData.demo}>
        <DemoBanner />
        <NavProgress />
        <main className="flex flex-1 flex-col">
          <Screen />
        </main>
        {!loaderData.aiMode && <BottomTabs />}
      </DemoProvider>
    </PhoneFrame>
  );
}

/** 화면이 실패해도 띠와 아래 탭은 남기고, 다시 시도와 지갑으로 가는 길을 둔다 */
export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const { t } = useT();
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  const detail =
    import.meta.env.DEV && error instanceof Error
      ? error.message
      : t("잠시 뒤 다시 시도해 주세요. 시연 단계는 그대로예요.");
  return (
    <PhoneFrame>
      <DemoBanner />
      <main className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-16 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-surface text-muted-foreground">
          <CircleAlert aria-hidden className="size-6" />
        </span>
        <h1 className="text-[20px] font-bold">{notFound ? t("찾는 화면이 없어요") : t("화면을 불러오지 못했어요")}</h1>
        <p className="text-[14px] text-muted-foreground">{detail}</p>
        <div className="mt-3 grid w-full grid-cols-2 gap-2">
          <CTAButton size="md" tone="neutral" onClick={() => window.location.reload()}>
            {t("다시 시도")}
          </CTAButton>
          <CTAButton asChild size="md">
            <Link to="/wallet">{t("지갑으로")}</Link>
          </CTAButton>
        </div>
      </main>
      <BottomTabs />
    </PhoneFrame>
  );
}

/**
 * 화면이 바뀌면 새 화면이 살짝 떠오르며 나타난다(app.css animate-screen-in).
 * 화면은 이 틀 바로 아래 경로 하나다. 그 안의 하위 경로(예: 마켓 화면 위의 매수·매도 시트)나 주소의 ?뒤가 바뀔 때는 다시 움직이지 않는다.
 */
function Screen() {
  const matches = useMatches();
  const at = matches.findIndex((m) => m.id === "routes/_app");
  const screen = matches[at + 1]?.pathname ?? "";
  return (
    <div key={screen} className="flex flex-1 flex-col animate-screen-in">
      <Outlet />
    </div>
  );
}

/** 화면을 불러오는 동안 띠 아래의 얇은 보라 줄 */
function NavProgress() {
  const navigation = useNavigation();
  const active = navigation.state !== "idle";
  return (
    <div aria-hidden className="pointer-events-none sticky top-(--banner-h) z-50 h-0">
      <div
        className={cn(
          "h-0.5 bg-brand transition-[width,opacity] ease-out",
          active ? "w-4/5 opacity-100 duration-[2000ms]" : "w-full opacity-0 duration-300",
        )}
      />
    </div>
  );
}
