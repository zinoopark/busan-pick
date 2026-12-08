// S06 QR 찍기: 진짜 카메라 스캔과 "시연용 QR로 결제"(폰 하나로 들어온 심사위원용). 둘 다 S07로 같은 길을 간다.
import { useNavigate } from "react-router";
import { toast } from "sonner";

import { requireViewer } from "~/.server/viewer";
import { AppBar } from "~/components/app-bar";
import { DemoActionButton } from "~/components/demo";
import { Page } from "~/components/page";
import { QrCameraScanner } from "~/components/qr-scanner";
import { tNow, useT } from "~/lib/i18n";

import type { Route } from "./+types/_app.pay._index";

export function meta({}: Route.MetaArgs) {
  return [{ title: "QR 결제 · 부산픽" }];
}

export async function loader({ request }: Route.LoaderArgs) {
  const { service } = await requireViewer(request);
  const target = await service.demoPayTarget();
  return { demoQr: target.qrPayload, demoShopName: target.shopName };
}

const payAmountHref = (qr: string) => `/pay/amount?qr=${encodeURIComponent(qr)}`;

export default function PayScan({ loaderData }: Route.ComponentProps) {
  const navigate = useNavigate();
  const { t } = useT();

  const onScan = (text: string) => {
    if (!text.trim().startsWith("solana:")) {
      toast.error(tNow("결제 QR이 아니에요. 가게의 부산픽 결제 QR을 비춰 주세요."));
      return;
    }
    navigate(payAmountHref(text.trim()));
  };

  return (
    <>
      <AppBar title={t("QR 결제")} back="/wallet" />
      <QrCameraScanner onResult={onScan} className="h-[min(52dvh,420px)] min-h-[300px]" />
      <Page className="gap-3 pt-5">
        <DemoActionButton onClick={() => navigate(payAmountHref(loaderData.demoQr))}>
          {t("시연용 QR로 결제")}
        </DemoActionButton>
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          {t("폰이 하나뿐이면 이 버튼을 눌러 보세요. {shop}의 결제 QR을 찍은 것과 똑같이 진행돼요.", {
            shop: t(loaderData.demoShopName),
          })}
        </p>
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          {t("가게의 결제 QR에는 가게 지갑 주소가 들어 있어요(솔라나 페이 형식). 금액은 직접 넣어요.")}
        </p>
      </Page>
    </>
  );
}
