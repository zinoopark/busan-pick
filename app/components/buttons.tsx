// 부산픽 버튼: shadcn Button을 감싸 크기와 모서리(12px)를 맞춘다.
import { cva, type VariantProps } from "class-variance-authority";
import { LoaderCircle } from "lucide-react";

import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";

const ctaVariants = cva(
  "rounded-lg font-semibold tracking-tight shadow-none transition-[transform,background-color,opacity] active:not-aria-[haspopup]:translate-y-0 active:scale-[0.985] disabled:opacity-40",
  {
    variants: {
      tone: {
        primary: "bg-brand text-brand-foreground hover:bg-brand-strong",
        secondary: "bg-brand-soft text-brand-strong hover:bg-brand-soft/70",
        neutral: "bg-surface text-foreground hover:bg-muted",
        outline: "border-border bg-background text-foreground hover:bg-surface",
        danger: "bg-destructive/10 text-destructive hover:bg-destructive/15",
      },
      size: {
        lg: "h-14 w-full gap-2 px-5 text-[17px]",
        md: "h-12 w-full gap-2 px-4 text-[15px]",
        sm: "h-9 gap-1.5 rounded-md px-3 text-[14px]",
      },
    },
    defaultVariants: { tone: "primary", size: "lg" },
  },
);

export type CTAButtonProps = Omit<React.ComponentProps<typeof Button>, "size" | "variant"> &
  VariantProps<typeof ctaVariants> & {
    loading?: boolean;
    loadingText?: React.ReactNode;
  };

export function CTAButton({
  tone,
  size,
  loading = false,
  loadingText,
  className,
  children,
  disabled,
  asChild,
  ...props
}: CTAButtonProps) {
  return (
    <Button
      variant={tone === "outline" ? "outline" : "default"}
      className={cn(ctaVariants({ tone, size }), className)}
      disabled={asChild ? undefined : disabled || loading}
      aria-busy={loading || undefined}
      asChild={asChild}
      {...props}
    >
      {asChild ? (
        children
      ) : loading ? (
        <>
          <LoaderCircle aria-hidden className="size-5 animate-spin" />
          {loadingText ?? children}
        </>
      ) : (
        children
      )}
    </Button>
  );
}
