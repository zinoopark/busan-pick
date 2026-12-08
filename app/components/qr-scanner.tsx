// S06 카메라 QR 스캔. qr-scanner(웹 워커로 해독)를 브라우저에서만 불러온다.
// 카메라는 https 주소(또는 localhost)에서만 켜진다. 못 쓰면 이유를 보이고, 화면의 시연용 버튼을 쓰게 한다.
import { CameraOff, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useT } from "~/lib/i18n";
import { cn } from "~/lib/utils";

type Status =
  | { kind: "starting" }
  | { kind: "scanning" }
  | { kind: "unavailable"; reason: string };

const DENIED = "카메라 권한이 꺼져 있어요. 브라우저 설정에서 카메라를 허용해 주세요.";

async function reasonOf(error: unknown): Promise<string> {
  // qr-scanner는 권한 거부도 "Camera not found."로 바꿔 던지므로 권한 상태를 따로 본다
  try {
    const status = await navigator.permissions.query({ name: "camera" as PermissionName });
    if (status.state === "denied") return DENIED;
  } catch {
    // permissions API가 없는 브라우저
  }
  const text = String((error as { name?: string })?.name ?? error);
  if (/NotAllowed|Permission/i.test(text)) return DENIED;
  if (/NotFound|no camera|Camera not found/i.test(text))
    return "카메라를 찾지 못했거나 권한이 없어요. 카메라 권한을 허용했는지 확인해 주세요.";
  if (/NotReadable|TrackStart/i.test(text)) return "다른 앱이 카메라를 쓰고 있어요.";
  return "카메라를 켜지 못했어요.";
}

export function QrCameraScanner({
  onResult,
  className,
}: {
  /** 읽은 QR 글자. 같은 글자는 3초 안에 한 번만 넘긴다. */
  onResult: (text: string) => void;
  className?: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<Status>({ kind: "starting" });
  const [attempt, setAttempt] = useState(0);
  const onResultRef = useRef(onResult);
  const { t } = useT();
  onResultRef.current = onResult;

  useEffect(() => {
    let cancelled = false;
    let scanner: { start(): Promise<void>; destroy(): void } | null = null;
    let last = { text: "", at: 0 };
    setStatus({ kind: "starting" });

    (async () => {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setStatus({ kind: "unavailable", reason: "카메라는 https 주소에서만 켜져요." });
        return;
      }
      try {
        const { default: QrScanner } = await import("qr-scanner");
        if (cancelled || !videoRef.current) return;
        const instance = new QrScanner(
          videoRef.current,
          (result) => {
            const now = Date.now();
            if (result.data === last.text && now - last.at < 3000) return;
            last = { text: result.data, at: now };
            onResultRef.current(result.data);
          },
          {
            returnDetailedScanResult: true,
            preferredCamera: "environment",
            maxScansPerSecond: 8,
            highlightScanRegion: false,
            highlightCodeOutline: false,
          },
        );
        scanner = instance;
        await instance.start();
        if (!cancelled) setStatus({ kind: "scanning" });
      } catch (error) {
        const reason = await reasonOf(error);
        if (!cancelled) setStatus({ kind: "unavailable", reason });
      }
    })();

    return () => {
      cancelled = true;
      scanner?.destroy();
    };
  }, [attempt]);

  return (
    <div
      className={cn(
        "relative flex flex-col items-center justify-center overflow-hidden bg-foreground text-background",
        className,
      )}
    >
      <video
        ref={videoRef}
        muted
        playsInline
        className={cn(
          "absolute inset-0 size-full object-cover transition-opacity",
          status.kind === "scanning" ? "opacity-100" : "opacity-0",
        )}
      />
      {status.kind === "unavailable" ? (
        <div className="relative flex max-w-[280px] flex-col items-center gap-3 px-6 text-center">
          <CameraOff aria-hidden className="size-9 opacity-70" />
          <p className="text-[15px] font-semibold">{t("카메라를 쓸 수 없어요")}</p>
          <p className="text-[13px] leading-relaxed opacity-75">{t(status.reason)}</p>
          <button
            type="button"
            onClick={() => setAttempt((n) => n + 1)}
            className="mt-1 inline-flex h-9 items-center gap-1.5 rounded-full bg-background/15 px-4 text-[13px] font-semibold transition-colors hover:bg-background/25"
          >
            <RotateCcw aria-hidden className="size-3.5" />
            {t("다시 시도")}
          </button>
        </div>
      ) : (
        <div className="relative flex flex-col items-center gap-5">
          <div className="relative size-[200px]">
            {/* 네 귀퉁이 틀 */}
            <span className="absolute top-0 left-0 size-9 rounded-tl-2xl border-t-4 border-l-4 border-background" />
            <span className="absolute top-0 right-0 size-9 rounded-tr-2xl border-t-4 border-r-4 border-background" />
            <span className="absolute bottom-0 left-0 size-9 rounded-bl-2xl border-b-4 border-l-4 border-background" />
            <span className="absolute right-0 bottom-0 size-9 rounded-br-2xl border-r-4 border-b-4 border-background" />
            {status.kind === "scanning" && (
              <span className="absolute inset-x-4 top-1/2 h-0.5 animate-pulse rounded-full bg-brand" />
            )}
          </div>
          <p className="rounded-full bg-foreground/60 px-3 py-1 text-[14px] font-medium">
            {status.kind === "starting" ? t("카메라를 켜는 중이에요") : t("가게의 결제 QR을 비춰 주세요")}
          </p>
        </div>
      )}
    </div>
  );
}
