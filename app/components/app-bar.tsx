// 앱 제목 줄: 뒤로, 제목, 오른쪽 자리, 그리고 가입 뒤 화면이면 점선 "시연" 버튼.
import { ChevronLeft } from "lucide-react";
import { Link, useNavigate } from "react-router";

import { useT } from "~/lib/i18n";
import { cn } from "~/lib/utils";

import { DemoButton } from "./demo";
import { AiModeButton } from "./lang-mode";

export function AppBar({
  title,
  back,
  large = false,
  right,
  sticky = true,
  className,
}: {
  title?: React.ReactNode;
  /** 뒤로 갈 곳. true면 브라우저 뒤로 */
  back?: string | true;
  /** 탭의 첫 화면처럼 큰 제목 */
  large?: boolean;
  right?: React.ReactNode;
  sticky?: boolean;
  className?: string;
}) {
  return (
    <header
      className={cn(
        "z-30 flex h-14 shrink-0 items-center gap-1 bg-background px-2",
        sticky && "sticky top-(--banner-h)",
        className,
      )}
    >
      {back ? <BackButton to={back === true ? undefined : back} /> : <span className="w-3 shrink-0" />}
      <h1
        className={cn(
          "min-w-0 flex-1 truncate tracking-tight",
          large ? "text-[22px] font-bold" : "text-[17px] font-semibold",
        )}
      >
        {title}
      </h1>
      {right}
      <AiModeButton className="mr-1" />
      <DemoButton className="mr-1" />
    </header>
  );
}

function BackButton({ to }: { to?: string }) {
  const navigate = useNavigate();
  const { t } = useT();
  const cls =
    "flex size-10 shrink-0 items-center justify-center rounded-full text-foreground transition-colors hover:bg-surface active:bg-muted";
  if (to) {
    return (
      <Link to={to} aria-label={t("뒤로")} className={cls}>
        <ChevronLeft className="size-6" />
      </Link>
    );
  }
  return (
    <button type="button" aria-label={t("뒤로")} className={cls} onClick={() => navigate(-1)}>
      <ChevronLeft className="size-6" />
    </button>
  );
}
