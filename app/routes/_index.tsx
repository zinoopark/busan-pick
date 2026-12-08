// S01 시작: 흉내 로그인(누르면 바로 가입). docs/DECISIONS.md "계정, 지갑, 회차"
import { Coins, Heart, Wallet, type LucideIcon } from "lucide-react";
import { data, Form, redirect, useActionData, useNavigation } from "react-router";

import { checkLimit } from "~/.server/limits";
import { getService } from "~/.server/service";
import { readViewerId, serializeViewerId } from "~/.server/viewer";
import { DemoBanner } from "~/components/demo-banner";
import { GoogleButton } from "~/components/google-button";
import { AppIcon, Logo } from "~/components/logo";
import { PhoneFrame } from "~/components/phone-frame";
import { useT } from "~/lib/i18n";

import type { Route } from "./+types/_index";

export function meta({}: Route.MetaArgs) {
  return [
    // 설명·미리보기 카드(Open Graph)는 root.tsx의 SharePreview가 모든 화면에 붙인다
    { title: "부산픽 Busan Pick" },
  ];
}

export async function loader({ request }: Route.LoaderArgs) {
  const viewerId = await readViewerId(request);
  if (viewerId) {
    const service = await getService();
    const viewer = await service.getViewer(viewerId);
    if (viewer) throw redirect(viewer.verified ? "/wallet" : "/verify");
  }
  return null;
}

export async function action({ request }: Route.ActionArgs) {
  const limit = await checkLimit(request, "signup");
  if (!limit.ok) return data({ error: limit.error }, { status: 429 });
  const service = await getService();
  const viewer = await service.createViewer();
  return redirect("/verify", {
    headers: { "Set-Cookie": await serializeViewerId(viewer.id) },
  });
}

const FEATURES: { icon: LucideIcon; text: string }[] = [
  { icon: Wallet, text: "USDC를 KRW로 바꿔 가게에서 QR로 결제해요" },
  { icon: Heart, text: "좋아요를 먼저 누른 가게에 우선 청약해요" },
  { icon: Coins, text: "떠난 뒤에도 가게 토큰으로 배당을 받아요" },
];

export default function Start() {
  const navigation = useNavigation();
  const busy = navigation.state !== "idle";
  const actionData = useActionData<typeof action>();
  const { t } = useT();
  return (
    <PhoneFrame>
      <DemoBanner />
      <main className="flex flex-1 flex-col px-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        <div className="flex flex-1 flex-col justify-center gap-9 py-10">
          <AppIcon className="size-16 text-[1.75rem]" />
          <div>
            <Logo className="text-[40px] leading-none" />
            <p className="mt-2 text-[15px] font-medium text-muted-foreground">Busan Pick</p>
            <p className="mt-5 text-[24px] leading-snug font-bold tracking-tight">
              {t("부산에서 쓰는 여행 지갑,")}
              <br />
              {t("좋아한 맛집에 투자까지")}
            </p>
          </div>
          <ul className="flex flex-col gap-3.5">
            {FEATURES.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3 text-[15px] font-medium">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand">
                  <Icon aria-hidden className="size-[18px]" />
                </span>
                {t(text)}
              </li>
            ))}
          </ul>
        </div>
        <Form method="post" className="flex flex-col gap-3">
          <GoogleButton loading={busy} />
          {actionData?.error && (
            <p role="alert" className="text-center text-[13px] text-destructive">
              {t(actionData.error)}
            </p>
          )}
          <p className="text-center text-[12px] text-muted-foreground">
            {t("시연용 로그인: 실제 구글 계정에 연결되지 않습니다")}
          </p>
        </Form>
      </main>
    </PhoneFrame>
  );
}
