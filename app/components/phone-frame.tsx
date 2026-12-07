// 폰 폭(최대 430px) 열을 가운데 두고 바깥은 옅은 회색. 넓은 화면에서는 오른쪽에
// "폰으로 열기" QR과 이재모피자 결제 QR을 둔다(PC로 들어온 심사위원이 폰으로 찍게).
import { useRouteLoaderData } from "react-router";

import { cn } from "~/lib/utils";

import { DemoTag } from "./demo";
import { Logo } from "./logo";
import { QrCode } from "./qr";

/** root.tsx의 loader가 돌려주는 값 */
export type RootLoaderData = {
  origin: string;
  payQr: string | null;
  payShopName: string | null;
};

export function PhoneFrame({
  children,
  side = true,
  className,
}: {
  children: React.ReactNode;
  side?: boolean;
  className?: string;
}) {
  const root = useRouteLoaderData("root") as RootLoaderData | undefined;
  return (
    <div className="min-h-dvh bg-canvas">
      <div
        className={cn(
          "relative mx-auto flex min-h-dvh w-full max-w-[430px] flex-col bg-background",
          "[--banner-h:calc(1.75rem+env(safe-area-inset-top))] [--tabs-h:calc(4rem+env(safe-area-inset-bottom))]",
          "min-[431px]:ring-1 min-[431px]:ring-border",
          className,
        )}
      >
        {children}
      </div>
      {side && root && <SidePanel {...root} />}
    </div>
  );
}

function SidePanel({ origin, payQr, payShopName }: RootLoaderData) {
  return (
    <aside className="fixed inset-y-0 left-[calc(50%+215px+40px)] hidden w-[264px] overflow-y-auto py-6 min-[1140px]:block">
      <div className="flex min-h-full flex-col justify-center gap-4">
        <div className="rounded-2xl bg-background p-5">
          <Logo className="text-[18px]" />
          <p className="mt-3 text-[15px] font-bold">폰으로 열기</p>
          <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
            폰 카메라로 찍으면 부산픽이 폰에서 열려요. 시연은 폰 화면에 맞춰 만들었어요.
          </p>
          <QrCode value={`${origin}/`} size={148} label="부산픽 주소" className="mt-4" />
          <p className="mt-2 text-[12px] break-all text-muted-foreground">
            {origin.replace(/^https?:\/\//, "")}
          </p>
        </div>
        {payQr && (
          <div className="rounded-2xl bg-background p-5">
            <div className="flex items-center gap-2">
              <p className="text-[15px] font-bold">{payShopName ?? "가게"} 결제 QR</p>
              <DemoTag />
            </div>
            <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
              앱의 지갑 → QR 결제에서 이 QR을 찍어 보세요. 가게 지갑 주소가 들어 있어요.
            </p>
            <QrCode value={payQr} size={148} label="이재모피자 결제 QR" className="mt-4" />
          </div>
        )}
      </div>
    </aside>
  );
}
