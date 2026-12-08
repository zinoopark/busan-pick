// AI 모드(A2UI)의 부산픽 카탈로그. A2UI basic catalog와 같은 이름·같은 속성(스키마)을 부산픽 부품으로 다시 그린다.
// 모델 지시문과 서버 검사(app/.server/ai/agent.ts)는 basic catalog 그대로이고, 브라우저에서만 이 구현으로 바꿔 끼운다.
// 색·간격은 app.css 토큰만 쓴다.
import { createComponentImplementation } from "@a2ui/react";
import { Catalog } from "@a2ui/web_core";
import {
  BASIC_FUNCTIONS,
  basicCatalog,
  ButtonApi,
  CardApi,
  CheckBoxApi,
  ChoicePickerApi,
  ColumnApi,
  DateTimeInputApi,
  DividerApi,
  IconApi,
  ImageApi,
  ListApi,
  ModalApi,
  RowApi,
  SliderApi,
  TabsApi,
  TextApi,
  TextFieldApi,
} from "@a2ui/web_core/catalogs/basic/v1";
import {
  Bell,
  Calendar,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleHelp,
  CircleUser,
  CreditCard,
  Download,
  Heart,
  House,
  Info,
  Lock,
  MapPin,
  Menu,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  Share2,
  ShoppingCart,
  Star,
  Trash2,
  X,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";

import { cn } from "~/lib/utils";

type Ref = string | { id: string; basePath?: string };
type Build = (id: string, basePath?: string) => React.ReactNode;

function kids(list: unknown, build: Build) {
  if (!Array.isArray(list)) return null;
  return (list as Ref[]).map((c, i) =>
    typeof c === "string" ? (
      <Slot key={`${c}-${i}`}>{build(c)}</Slot>
    ) : (
      <Slot key={`${c.id}-${c.basePath ?? i}`}>{build(c.id, c.basePath)}</Slot>
    ),
  );
}
const Slot = ({ children }: { children: React.ReactNode }) => <>{children}</>;

const JUSTIFY: Record<string, string> = {
  start: "justify-start",
  center: "justify-center",
  end: "justify-end",
  spaceBetween: "justify-between",
  spaceAround: "justify-around",
  spaceEvenly: "justify-evenly",
  stretch: "justify-stretch",
};
const ALIGN: Record<string, string> = {
  start: "items-start",
  center: "items-center",
  end: "items-end",
  stretch: "items-stretch",
};

/** Row/Column 안에서 weight(flex-grow)를 준 자식 */
function weightStyle(w: unknown): React.CSSProperties | undefined {
  return typeof w === "number" ? { flexGrow: w, flexBasis: 0, minWidth: 0 } : undefined;
}

// ─── 배치 ───────────────────────────────────────────────────

const Column = createComponentImplementation(ColumnApi, ({ props, buildChild }) => (
  <div
    className={cn("flex flex-col gap-3", JUSTIFY[props.justify ?? "start"], ALIGN[props.align ?? "stretch"])}
    style={weightStyle(props.weight)}
  >
    {kids(props.children, buildChild)}
  </div>
));

const Row = createComponentImplementation(RowApi, ({ props, buildChild }) => (
  <div
    className={cn("flex min-w-0 flex-row gap-2", JUSTIFY[props.justify ?? "start"], ALIGN[props.align ?? "center"])}
    style={weightStyle(props.weight)}
  >
    {kids(props.children, buildChild)}
  </div>
));

const List = createComponentImplementation(ListApi, ({ props, buildChild }) => (
  <div
    className={cn(
      "flex gap-2",
      props.direction === "horizontal" ? "flex-row overflow-x-auto pb-1" : "flex-col",
      ALIGN[props.align ?? "stretch"],
    )}
    style={weightStyle(props.weight)}
  >
    {kids(props.children, buildChild)}
  </div>
));

// 카드: 그림자 없이 옅은 회색 면, 모서리 16px(디자인 결정)
const Card = createComponentImplementation(CardApi, ({ props, buildChild }) => (
  <div className="rounded-2xl bg-surface p-4" style={weightStyle(props.weight)}>
    {typeof props.child === "string" ? buildChild(props.child) : null}
  </div>
));

const Divider = createComponentImplementation(DividerApi, ({ props }) =>
  props.axis === "vertical" ? (
    <div aria-hidden className="w-px self-stretch bg-border" />
  ) : (
    <div aria-hidden className="h-px w-full bg-border" />
  ),
);

const Tabs = createComponentImplementation(TabsApi, ({ props, buildChild }) => {
  const tabs = (Array.isArray(props.tabs) ? props.tabs : []) as { title?: unknown; child?: unknown }[];
  const [at, setAt] = useState(0);
  const cur = tabs[at];
  return (
    <div className="flex flex-col gap-3" style={weightStyle(props.weight)}>
      <div role="tablist" className="flex gap-1 rounded-lg bg-surface p-1">
        {tabs.map((tab, i) => (
          <button
            key={i}
            type="button"
            role="tab"
            aria-selected={i === at}
            onClick={() => setAt(i)}
            className={cn(
              "h-9 flex-1 rounded-md text-[14px] font-semibold transition-colors",
              i === at ? "bg-background text-foreground" : "text-muted-foreground",
            )}
          >
            {String(tab.title ?? "")}
          </button>
        ))}
      </div>
      {cur && typeof cur.child === "string" ? buildChild(cur.child) : null}
    </div>
  );
});

const Modal = createComponentImplementation(ModalApi, ({ props, buildChild }) => {
  const p = props as unknown as { trigger?: string; content?: string; entryPointChild?: string; contentChild?: string };
  const trigger = p.trigger ?? p.entryPointChild;
  const content = p.content ?? p.contentChild;
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      {trigger && (
        <div role="button" tabIndex={0} onClick={() => setOpen((o) => !o)}>
          {buildChild(trigger)}
        </div>
      )}
      {open && content && <div className="rounded-2xl bg-surface p-4">{buildChild(content)}</div>}
    </div>
  );
});

// ─── 글과 그림 ───────────────────────────────────────────────

/** **굵게**와 줄바꿈, - 목록만 그린다(디자인을 지키려 큰 제목·링크는 쓰지 않는다) */
function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("**") && p.endsWith("**") ? (
          <strong key={i} className="font-semibold text-foreground">
            {p.slice(2, -2)}
          </strong>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

function MiniMarkdown({ text, caption }: { text: string; caption: boolean }) {
  const lines = text.replace(/\r/g, "").split("\n");
  const out: React.ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (!list.length) return;
    out.push(
      <ul key={`ul-${out.length}`} className="flex list-disc flex-col gap-0.5 pl-5">
        {list.map((l, i) => (
          <li key={i}>
            <Inline text={l} />
          </li>
        ))}
      </ul>,
    );
    list = [];
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    const li = /^\s*[-*•]\s+(.*)$/.exec(line);
    if (li) {
      list.push(li[1]);
      continue;
    }
    flush();
    if (!line.trim()) continue;
    const h = /^#{1,6}\s+(.*)$/.exec(line);
    out.push(
      h ? (
        <p key={out.length} className="text-[16px] font-bold tracking-tight text-foreground">
          {h[1].replace(/\*\*/g, "")}
        </p>
      ) : (
        <p key={out.length}>
          <Inline text={line} />
        </p>
      ),
    );
  }
  flush();
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-1 break-words",
        caption ? "text-[13px] text-muted-foreground" : "text-[15px] leading-relaxed text-foreground",
      )}
    >
      {out}
    </div>
  );
}

// 금액처럼 보이면 고정폭 숫자(num)
const looksNumeric = (s: string) => /^[\s+−\-₩$]*[\d,.]+\s*(KRW|USDC|원|개|%|ウォン|韓元|枚)?$/.test(s.trim());

const Text = createComponentImplementation(TextApi, ({ props }) => {
  const text = typeof props.text === "string" ? props.text : String(props.text ?? "");
  return (
    <div
      className={cn("min-w-0", looksNumeric(text) && "num font-semibold")}
      style={weightStyle(props.weight)}
    >
      <MiniMarkdown text={text} caption={props.variant === "caption"} />
    </div>
  );
});

const Image = createComponentImplementation(ImageApi, ({ props }) => {
  const url = typeof props.url === "string" ? props.url : "";
  if (!/^(https?:\/\/|\/)/.test(url)) return null;
  const size =
    props.variant === "icon"
      ? "size-8 rounded-lg"
      : props.variant === "avatar"
        ? "size-12 rounded-full"
        : props.variant === "smallFeature"
          ? "h-28 w-full rounded-xl"
          : "h-44 w-full rounded-2xl";
  return (
    <img
      src={url}
      alt={typeof props.description === "string" ? props.description : ""}
      className={cn("bg-surface object-cover", size)}
      style={weightStyle(props.weight)}
    />
  );
});

const ICONS: Record<string, LucideIcon> = {
  accountCircle: CircleUser,
  add: Plus,
  arrowBack: ChevronLeft,
  arrowForward: ChevronRight,
  calendarToday: Calendar,
  camera: Camera,
  call: Phone,
  phone: Phone,
  check: Check,
  close: X,
  delete: Trash2,
  download: Download,
  error: CircleAlert,
  warning: CircleAlert,
  favorite: Heart,
  help: CircleHelp,
  home: House,
  info: Info,
  locationOn: MapPin,
  lock: Lock,
  menu: Menu,
  notifications: Bell,
  payment: CreditCard,
  person: CircleUser,
  refresh: RefreshCw,
  search: Search,
  send: Send,
  settings: Settings,
  share: Share2,
  shoppingCart: ShoppingCart,
  star: Star,
};

const Icon = createComponentImplementation(IconApi, ({ props }) => {
  const name = typeof props.name === "string" ? props.name : "";
  const I = ICONS[name] ?? Info;
  return <I aria-hidden className="size-5 shrink-0 text-brand" />;
});

// ─── 입력 ───────────────────────────────────────────────────

// 버튼: CTAButton과 같은 모양(12px 모서리, 보라 주 버튼, 회색 면 보조)
const Button = createComponentImplementation(ButtonApi, ({ props, buildChild }) => {
  const [busy, setBusy] = useState(false);
  const variant = props.variant ?? "default";
  const onClick = async () => {
    if (busy || typeof props.action !== "function") return;
    setBusy(true);
    try {
      await props.action();
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy || props.isValid === false}
      style={weightStyle(props.weight)}
      className={cn(
        "inline-flex min-h-12 min-w-0 items-center justify-center gap-2 rounded-lg px-4 py-2 text-center text-[15px] font-semibold tracking-tight transition-[transform,background-color,opacity] active:scale-[0.985] disabled:opacity-40 [&_p]:leading-snug",
        variant === "primary" && "bg-brand text-brand-foreground hover:bg-brand-strong [&_*]:!text-brand-foreground",
        variant === "default" && "bg-brand-soft text-brand-strong hover:bg-brand-soft/70 [&_*]:!text-brand-strong",
        variant === "borderless" && "min-h-10 px-2 text-brand hover:bg-surface [&_*]:!text-brand",
        props.weight === undefined && variant !== "borderless" && "w-full",
      )}
    >
      {typeof props.child === "string" ? buildChild(props.child) : null}
    </button>
  );
});

const Errors = ({ errors }: { errors?: string[] }) =>
  errors?.length ? <p className="text-[13px] text-destructive">{errors.join(" ")}</p> : null;

const TextField = createComponentImplementation(TextFieldApi, ({ props, accessibilityRef }) => {
  const numeric = props.variant === "number";
  return (
    <label className="flex flex-col gap-1.5" style={weightStyle(props.weight)}>
      {props.label ? <span className="text-[13px] font-semibold text-muted-foreground">{String(props.label)}</span> : null}
      {props.variant === "longText" ? (
        <textarea
          ref={accessibilityRef as React.Ref<HTMLTextAreaElement>}
          value={String(props.value ?? "")}
          placeholder={typeof props.placeholder === "string" ? props.placeholder : undefined}
          onChange={(e) => props.setValue?.(e.target.value)}
          className="min-h-24 rounded-lg bg-surface px-4 py-3 text-[16px] outline-none focus:ring-2 focus:ring-brand/40"
        />
      ) : (
        <input
          ref={accessibilityRef as React.Ref<HTMLInputElement>}
          value={String(props.value ?? "")}
          placeholder={typeof props.placeholder === "string" ? props.placeholder : undefined}
          inputMode={numeric ? "decimal" : undefined}
          type={props.variant === "obscured" ? "password" : "text"}
          onChange={(e) => props.setValue?.(numeric ? e.target.value.replace(/[^\d.,]/g, "") : e.target.value)}
          className={cn(
            "h-14 rounded-lg bg-surface px-4 text-[17px] font-semibold outline-none focus:ring-2 focus:ring-brand/40",
            numeric && "num text-right",
          )}
        />
      )}
      <Errors errors={props.validationErrors} />
    </label>
  );
});

const CheckBox = createComponentImplementation(CheckBoxApi, ({ props }) => (
  <label className="flex items-center gap-3 text-[15px]">
    <input
      type="checkbox"
      checked={!!props.value}
      onChange={(e) => props.setValue?.(e.target.checked)}
      className="size-5 accent-[var(--brand)]"
    />
    {String(props.label ?? "")}
  </label>
));

// 고르기: 부산픽 칩(고른 것은 보라)
const ChoicePicker = createComponentImplementation(ChoicePickerApi, ({ props }) => {
  const selected = Array.isArray(props.value) ? (props.value as string[]) : [];
  const multi = props.variant === "multipleSelection";
  const options = (Array.isArray(props.options) ? props.options : []) as { label: unknown; value: string }[];
  const toggle = (v: string) => {
    const next = multi ? (selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v]) : [v];
    props.setValue?.(next);
  };
  return (
    <div className="flex flex-col gap-2" style={weightStyle(props.weight)}>
      {props.label ? <span className="text-[13px] font-semibold text-muted-foreground">{String(props.label)}</span> : null}
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = selected.includes(o.value);
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(o.value)}
              className={cn(
                "h-10 rounded-full px-4 text-[14px] font-semibold transition-colors",
                on ? "bg-brand text-brand-foreground" : "bg-surface text-foreground hover:bg-muted",
              )}
            >
              {String(o.label ?? o.value)}
            </button>
          );
        })}
      </div>
      <Errors errors={props.validationErrors} />
    </div>
  );
});

const Slider = createComponentImplementation(SliderApi, ({ props }) => {
  const p = props as unknown as { label?: string; value?: number; min?: number; max?: number; setValue?: (v: number) => void };
  return (
    <label className="flex flex-col gap-1.5">
      {p.label ? <span className="text-[13px] font-semibold text-muted-foreground">{p.label}</span> : null}
      <input
        type="range"
        min={p.min ?? 0}
        max={p.max ?? 100}
        value={Number(p.value ?? 0)}
        onChange={(e) => p.setValue?.(Number(e.target.value))}
        className="accent-[var(--brand)]"
      />
      <span className="num text-right text-[14px] font-semibold">{Number(p.value ?? 0)}</span>
    </label>
  );
});

const DateTimeInput = createComponentImplementation(DateTimeInputApi, ({ props }) => {
  const p = props as unknown as { label?: string; value?: string; setValue?: (v: string) => void };
  return (
    <label className="flex flex-col gap-1.5">
      {p.label ? <span className="text-[13px] font-semibold text-muted-foreground">{p.label}</span> : null}
      <input
        type="datetime-local"
        value={String(p.value ?? "")}
        onChange={(e) => p.setValue?.(e.target.value)}
        className="h-12 rounded-lg bg-surface px-4 text-[15px] outline-none"
      />
    </label>
  );
});

/** basic catalog와 같은 id: 모델이 만든 화면(catalogId = basic)이 이 구현으로 그려진다. 동영상·소리는 없다. */
export const busanPickCatalog = new Catalog(
  basicCatalog.id,
  "1.0",
  [
    Column,
    Row,
    List,
    Card,
    Divider,
    Tabs,
    Modal,
    Text,
    Image,
    Icon,
    Button,
    TextField,
    CheckBox,
    ChoicePicker,
    Slider,
    DateTimeInput,
  ],
  BASIC_FUNCTIONS,
);
