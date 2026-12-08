// S04 USDC 받기: 지갑 주소와 그 QR, 복사, 시연용 충전(500 USDC).
import { ArrowLeftRight, CircleCheck, Copy } from "lucide-react";
import { Link, useFetcher } from "react-router";
import { toast } from "sonner";

import { checkLimit } from "~/.server/limits";
import { requireViewer } from "~/.server/viewer";
import { AppBar } from "~/components/app-bar";
import { CTAButton } from "~/components/buttons";
import { DemoActionButton } from "~/components/demo";
import { formatUSDC } from "~/components/format";
import { Page, Reveal } from "~/components/page";
import { QrCode } from "~/components/qr";
import { TxLink, TxPending } from "~/components/tx";
import { tNow, useT } from "~/lib/i18n";
import type { ActionResult } from "~/lib/types";

import type { Route } from "./+types/_app.wallet.receive";

export function meta({}: Route.MetaArgs) {
  return [{ title: "USDC 받기 · 부산픽" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const { viewer, service } = await requireViewer(request);
  const wallet = await service.getWallet(viewer.id);
  return { wallet };
}

export async function action({ request }: Route.ActionArgs) {
  const { viewer, service } = await requireViewer(request);
  const limit = await checkLimit(request, "topup", viewer.id);
  if (!limit.ok) return { ok: false as const, error: limit.error };
  return service.demoTopUp(viewer.id);
}

export default function Receive({ loaderData }: Route.ComponentProps) {
  const { wallet } = loaderData;
  const fetcher = useFetcher<ActionResult>();
  const busy = fetcher.state !== "idle";
  const result = busy ? undefined : fetcher.data;
  const { t } = useT();

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(wallet.address);
      toast.success(tNow("지갑 주소를 복사했어요"));
    } catch {
      toast.error(tNow("복사하지 못했어요. 주소를 길게 눌러 복사해 주세요."));
    }
  };

  return (
    <>
      <AppBar title={t("USDC 받기")} back="/wallet" />
      <Page className="gap-5">
        <p className="pt-2 text-center text-[15px] text-muted-foreground">
          {t("Solana 네트워크의 USDC를 이 주소로 보내 주세요")}
        </p>
        <QrCode value={wallet.address} size={184} label={t("내 지갑 주소 QR")} className="mx-auto" />
        <div className="flex items-center gap-3 rounded-xl bg-surface px-4 py-3">
          <p className="min-w-0 flex-1 font-mono text-[13px] leading-relaxed break-all select-all">
            {wallet.address}
          </p>
          <CTAButton tone="outline" size="sm" onClick={copy} className="shrink-0">
            <Copy aria-hidden className="size-4" />
            {t("복사")}
          </CTAButton>
        </div>
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          {t("자기 지갑이나 해외 거래소에서 이 주소로 보내면 들어와요. 이 프로토타입의 USDC는 시험망의 목업 토큰이에요.")}
        </p>

        <div className="h-px bg-border/80" />

        <fetcher.Form method="post" className="flex flex-col gap-3">
          <DemoActionButton type="submit" loading={busy}>
            {t("시연용 충전 (500 USDC)")}
          </DemoActionButton>
          {busy && (
            <Reveal>
              <TxPending variant="card" />
            </Reveal>
          )}
          {result && result.ok && (
            <Reveal role="status" className="flex flex-col gap-2 rounded-xl bg-brand-soft p-4">
              <p className="flex items-center gap-2 text-[15px] font-bold">
                <CircleCheck aria-hidden className="size-5 text-brand" />
                {t("500 USDC가 들어왔어요")}
              </p>
              <div className="flex items-center justify-between gap-2">
                <span className="num text-[13px] text-muted-foreground">{t("지금 {cur}", { cur: formatUSDC(wallet.usdc) })}</span>
                {result.txs[0] && <TxLink tx={result.txs[0]} />}
              </div>
            </Reveal>
          )}
          {result && !result.ok && (
            <p role="alert" className="text-[13px] font-medium text-destructive">
              {t(result.error)}
            </p>
          )}
        </fetcher.Form>

        {wallet.usdc > 0 && (
          <CTAButton asChild tone="secondary" size="md" className="mt-auto">
            <Link to="/wallet/exchange">
              <ArrowLeftRight aria-hidden className="size-4" />
              {t("KRW로 환전하러 가기")}
            </Link>
          </CTAButton>
        )}
      </Page>
    </>
  );
}
