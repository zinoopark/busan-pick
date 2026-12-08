// S03 지갑 홈: 알림 띠, USDC·KRW 잔액, 받기·환전·QR 결제.
import { ArrowDown, ArrowLeftRight, ChevronRight, ScanLine, Sparkles, type LucideIcon } from "lucide-react";
import { Link, useSearchParams } from "react-router";

import { requireViewer } from "~/.server/viewer";
import { AppBar } from "~/components/app-bar";
import { formatKRW, shortAddress } from "~/components/format";
import { Logo } from "~/components/logo";
import { BigBalance } from "~/components/money";
import { NoticeBand } from "~/components/notice-band";
import { Page } from "~/components/page";
import { useT } from "~/lib/i18n";
import type { WalletSummary } from "~/lib/types";
import { cn } from "~/lib/utils";

import type { Route } from "./+types/_app.wallet._index";

export function meta({}: Route.MetaArgs) {
  return [{ title: "지갑 · 부산픽" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const { viewer, service } = await requireViewer(request);
  const wallet = await service.getWallet(viewer.id);
  return { wallet };
}

export default function WalletHome({ loaderData }: Route.ComponentProps) {
  const { wallet } = loaderData;
  const [params] = useSearchParams();
  const welcome = params.get("welcome") === "1";
  const empty = wallet.usdc === 0 && wallet.krw === 0;
  const { t } = useT();

  return (
    <>
      <AppBar title={<Logo className="text-[22px]" />} large />
      <Page className="gap-5">
        {wallet.notices.length > 0 && (
          <div className="stagger flex flex-col gap-2">
            {wallet.notices.map((n) => (
              <NoticeBand key={n.id} notice={n} />
            ))}
          </div>
        )}

        {welcome && empty && (
          <div className="flex flex-col gap-1 rounded-xl bg-brand-soft p-4">
            <p className="flex items-center gap-1.5 text-[15px] font-bold text-brand-strong">
              <Sparkles aria-hidden className="size-4" />
              {t("지갑을 만들었어요")}
            </p>
            <p className="text-[14px] leading-relaxed text-foreground/80">
              {t("본인확인을 마쳐서 솔라나 지갑을 만들었어요. 비밀키는 앱이 맡아 두니 따로 챙기지 않아도 돼요.")}
            </p>
          </div>
        )}

        <BalanceCard wallet={wallet} />

        <nav aria-label={t("지갑 기능")} className="grid grid-cols-3 gap-3">
          <QuickAction to="/wallet/receive" icon={ArrowDown} label={t("받기")} />
          <QuickAction to="/wallet/exchange" icon={ArrowLeftRight} label={t("환전")} />
          <QuickAction to="/pay" icon={ScanLine} label={t("QR 결제")} primary />
        </nav>

        {empty && (
          <Link
            to="/wallet/receive"
            className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-border px-4 py-3.5 transition-colors active:bg-surface"
          >
            <span>
              <span className="block text-[15px] font-semibold">{t("먼저 USDC를 받아 보세요")}</span>
              <span className="block text-[13px] text-muted-foreground">
                {t("받기에서 시연용 충전을 누르면 500 USDC가 들어와요")}
              </span>
            </span>
            <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
          </Link>
        )}

        <p className="mt-auto pt-4 text-center text-[12px] text-muted-foreground">
          {t("부산픽 지갑은 솔라나 시험망(devnet)에서 돌아요. 실제 돈이 오가지 않아요.")}
        </p>
      </Page>
    </>
  );
}

function BalanceCard({ wallet }: { wallet: WalletSummary }) {
  const { t } = useT();
  return (
    <section aria-label={t("잔액")} className="rounded-xl bg-surface p-5">
      <div className="flex items-center justify-between">
        <span className="text-[14px] font-semibold">{t("내 지갑")}</span>
        <Link
          to="/wallet/receive"
          className="num rounded-md px-1.5 py-0.5 font-mono text-[12px] text-muted-foreground hover:bg-muted"
          title={t("지갑 주소")}
        >
          {shortAddress(wallet.address)}
        </Link>
      </div>
      <div className="mt-4 flex flex-col gap-4">
        <BalanceRow symbol="$" name="USDC">
          <BigBalance value={wallet.usdc} unit="USDC" size="md" animate={{ memoryKey: "wallet-usdc" }} />
          <span className="num text-[13px] text-muted-foreground">≈ {formatKRW(wallet.usdc * wallet.rate)}</span>
        </BalanceRow>
        <div className="h-px bg-border/80" />
        <BalanceRow symbol="₩" name="KRW">
          <BigBalance value={wallet.krw} unit="KRW" size="md" animate={{ memoryKey: "wallet-krw" }} />
        </BalanceRow>
      </div>
    </section>
  );
}

function BalanceRow({ symbol, name, children }: { symbol: string; name: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span
        aria-hidden
        className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-background text-[15px] font-bold"
      >
        {symbol}
      </span>
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-[13px] font-semibold text-muted-foreground">{name}</span>
        {children}
      </div>
    </div>
  );
}

function QuickAction({
  to,
  icon: Icon,
  label,
  primary = false,
}: {
  to: string;
  icon: LucideIcon;
  label: string;
  primary?: boolean;
}) {
  return (
    <Link
      to={to}
      className="group flex flex-col items-center gap-2 rounded-xl py-1 text-[14px] font-semibold"
    >
      <span
        className={cn(
          "flex size-14 items-center justify-center rounded-2xl transition-transform group-active:scale-95",
          primary ? "bg-brand text-brand-foreground" : "bg-surface text-foreground",
        )}
      >
        <Icon aria-hidden className="size-6" />
      </span>
      {label}
    </Link>
  );
}
