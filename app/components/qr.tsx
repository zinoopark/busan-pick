// QR 그림(지갑 주소, 결제 QR, 폰으로 열기). SVG라 서버에서도 그려진다.
import { QRCodeSVG } from "qrcode.react";

import { cn } from "~/lib/utils";

export function QrCode({
  value,
  size = 176,
  label,
  className,
}: {
  value: string;
  size?: number;
  label?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "inline-flex rounded-xl bg-background p-3 text-foreground ring-1 ring-border",
        className,
      )}
    >
      <QRCodeSVG
        value={value}
        size={size}
        level="M"
        marginSize={0}
        fgColor="currentColor"
        bgColor="transparent"
        title={label}
      />
    </div>
  );
}
