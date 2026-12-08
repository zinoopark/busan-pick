// 아래에서 올라오는 시트(시연 조작 S21, 좋아요 묻기 S08, 매수·매도 S17).
// shadcn Drawer(vaul)를 감싸 폰 폭에 맞추고, 바닥에 붙는 시트와 옅은 가림막으로 바꾼다.
import { Drawer as DrawerPrimitive } from "vaul";

import {
  Drawer,
  DrawerDescription,
  DrawerOverlay,
  DrawerPortal,
  DrawerTitle,
} from "~/components/ui/drawer";
import { useT } from "~/lib/i18n";
import { cn } from "~/lib/utils";

export function BottomSheet({
  open,
  onOpenChange,
  title,
  titleAside,
  description,
  align = "left",
  children,
  className,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  /** 제목 옆(예: "시연용" 꼬리표) */
  titleAside?: React.ReactNode;
  description?: React.ReactNode;
  align?: "left" | "center";
  children: React.ReactNode;
  /** 시트 높이를 고정할 때(예: 매수·매도가 같은 높이). 내용은 위에서부터, 남는 자리는 아래 버튼 위에 둔다 */
  className?: string;
}) {
  const { t } = useT();
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerPortal>
        <DrawerOverlay className="bg-foreground/45 supports-backdrop-filter:backdrop-blur-[2px]" />
        <DrawerPrimitive.Content
          className={cn(
            "fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[88dvh] w-full max-w-[430px] flex-col rounded-t-[28px] bg-background text-foreground outline-none",
            className,
          )}
        >
          <div aria-hidden className="mx-auto mt-3 h-1.5 w-10 shrink-0 rounded-full bg-muted" />
          <div className={cn("px-5 pt-4 pb-3", align === "center" && "text-center")}>
            <div className={cn("flex items-center gap-2", align === "center" && "justify-center")}>
              <DrawerTitle className="text-[19px] leading-snug font-bold tracking-tight">{title}</DrawerTitle>
              {titleAside}
            </div>
            {description ? (
              <DrawerDescription
                className={cn(
                  "mt-1 flex items-center gap-1 text-[14px] text-muted-foreground",
                  align === "center" && "justify-center",
                )}
              >
                {description}
              </DrawerDescription>
            ) : (
              <DrawerDescription className="sr-only">{typeof title === "string" ? title : t("시트")}</DrawerDescription>
            )}
          </div>
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
            {children}
          </div>
        </DrawerPrimitive.Content>
      </DrawerPortal>
    </Drawer>
  );
}
