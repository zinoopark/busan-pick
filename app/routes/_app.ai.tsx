// AI 모드(대화 + A2UI). 말을 보내거나 AI가 그린 화면(A2UI v1.0)의 버튼을 누르면 /api/ai가 답과 새 화면을 준다.
// 돈이 움직이는 버튼(충전·환전·결제·좋아요·청약·매매)은 눌렀을 때만 서버가 실행한다(app/.server/ai/agent.ts).
// A2UI 렌더러(@a2ui/react + basic catalog 웹 컴포넌트)는 브라우저에서만 불러온다.
import { Bot, LoaderCircle, RotateCcw, SendHorizontal } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRevalidator } from "react-router";

import { AppBar } from "~/components/app-bar";
import { tNow, useT } from "~/lib/i18n";
import { cn } from "~/lib/utils";

type ChatTurn = { role: "user" | "assistant"; content: string };
type Item =
  | { id: string; role: "user"; text: string }
  | { id: string; role: "assistant"; text: string; surfaceId: string | null }
  | { id: string; role: "error"; text: string };
type Reply = { text: string; a2ui: unknown[]; surfaceId: string | null; memo: string; changed: boolean };
type Saved = { items: Item[]; history: ChatTurn[]; a2ui: unknown[] };

const STORE = "bp_ai_chat_v1";

/** 돈이 움직이는 버튼(app/.server/ai/agent.ts ACTIONS)을 눌렀을 때 말풍선 */
const ACTION_LABEL: Record<string, string> = {
  topup: "시연용 충전",
  exchange: "환전하기",
  pay: "결제하기",
  like: "좋아요",
  subscribe: "청약하기",
  trade: "거래하기",
};

// 렌더러 모듈(브라우저에서 한 번 불러온다)
type Renderer = {
  processor: {
    processMessages: (m: unknown) => void;
    processMessagesWithErrors: (m: unknown) => unknown[];
    getSurface: (id: string) => unknown;
    onSurfaceCreated: (h: () => void) => { unsubscribe: () => void };
    dispose: () => void;
  };
  A2uiSurface: React.ComponentType<{ surface: never }>;
  MarkdownContext: React.Context<unknown>;
  renderMarkdown: unknown;
};

export default function AiScreen() {
  const { t } = useT();
  const revalidator = useRevalidator();
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState("");
  const [renderer, setRenderer] = useState<Renderer | null>(null);
  const [, setTick] = useState(0);
  const history = useRef<ChatTurn[]>([]);
  const allA2ui = useRef<unknown[]>([]);
  const sendRef = useRef<(input: Record<string, unknown>, label: string) => void>(() => {});
  const bottom = useRef<HTMLDivElement>(null);

  // 렌더러 준비 + 지난 대화 되살리기
  useEffect(() => {
    let alive = true;
    let dispose: (() => void) | undefined;
    (async () => {
      const [{ MessageProcessor }, basic, react, md] = await Promise.all([
        import("@a2ui/web_core"),
        import("@a2ui/web_core/catalogs/basic/v1"),
        import("@a2ui/react"),
        import("@a2ui/markdown-it"),
      ]);
      if (!alive) return;
      basic.injectBasicCatalogStyles();
      const processor = new MessageProcessor([basic.basicCatalog], (action) => {
        const known = ACTION_LABEL[action.name];
        const label =
          typeof action.userMessage === "string" && action.userMessage
            ? action.userMessage
            : known
              ? tNow(known)
              : `▸ ${action.name.replace(/_/g, " ")}`;
        sendRef.current(
          { type: "action", name: action.name, context: action.context ?? {}, surfaceId: action.surfaceId },
          label,
        );
      });
      const sub = processor.onSurfaceCreated(() => setTick((n) => n + 1));
      dispose = () => {
        sub.unsubscribe();
        processor.dispose();
      };
      const saved = load();
      if (saved) {
        history.current = saved.history;
        allA2ui.current = saved.a2ui;
        processor.processMessagesWithErrors(saved.a2ui);
        setItems(saved.items);
      }
      setRenderer({
        processor: processor as unknown as Renderer["processor"],
        A2uiSurface: react.A2uiSurface as unknown as Renderer["A2uiSurface"],
        MarkdownContext: react.MarkdownContext as unknown as React.Context<unknown>,
        renderMarkdown: md.renderMarkdown,
      });
    })();
    return () => {
      alive = false;
      dispose?.();
    };
  }, []);

  const send = useCallback(
    async (input: Record<string, unknown>, label: string | null) => {
      if (busy) return;
      setBusy(true);
      const userItem: Item | null = label ? { id: uid(), role: "user", text: label } : null;
      if (userItem) setItems((xs) => [...xs, userItem]);
      try {
        const res = await fetch("/api/ai", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ history: history.current, input }),
        });
        const data = (await res.json().catch(() => null)) as Reply | { error: string } | null;
        if (!data || "error" in data) {
          setItems((xs) => [...xs, { id: uid(), role: "error", text: data?.error ?? t("AI가 답하지 못했어요. 잠시 뒤 다시 해 주세요.") }]);
          return;
        }
        if (data.a2ui.length && renderer) {
          const errs = renderer.processor.processMessagesWithErrors(data.a2ui);
          if (errs.length) console.warn("[a2ui]", errs);
          allA2ui.current = [...allA2ui.current, ...data.a2ui].slice(-60);
        }
        const userLine =
          input.type === "text" ? String(input.text) : `[tapped ${String(input.name)} ${JSON.stringify(input.context ?? {})}]`;
        history.current = [
          ...history.current,
          { role: "user" as const, content: userLine },
          { role: "assistant" as const, content: data.memo },
        ].slice(-12);
        setItems((xs) => {
          const next = [...xs, { id: uid(), role: "assistant" as const, text: data.text, surfaceId: data.surfaceId }];
          save({ items: next.slice(-30), history: history.current, a2ui: allA2ui.current });
          return next;
        });
        if (data.changed) revalidator.revalidate();
      } catch {
        setItems((xs) => [...xs, { id: uid(), role: "error", text: t("서버에 닿지 못했어요. 연결을 확인해 주세요.") }]);
      } finally {
        setBusy(false);
      }
    },
    [busy, renderer, revalidator, t],
  );
  sendRef.current = (input, label) => void send(input, label);

  // 처음 들어오면 첫 화면(메뉴)을 받아 온다
  const started = useRef(false);
  useEffect(() => {
    if (!renderer || started.current) return;
    started.current = true;
    if (items.length === 0) void send({ type: "action", name: "home", context: {} }, null);
  }, [renderer, items.length, send]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [items.length, busy]);

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    setDraft("");
    void send({ type: "text", text }, text);
  };

  const reset = () => {
    sessionStorage.removeItem(STORE);
    window.location.reload();
  };

  const Surface = renderer?.A2uiSurface;
  const Md = renderer?.MarkdownContext;

  return (
    <div className="flex flex-1 flex-col">
      <AppBar
        title={
          <span className="inline-flex items-center gap-1.5">
            <Bot aria-hidden className="size-5 text-brand" />
            {t("AI 모드")}
          </span>
        }
        right={
          <button
            type="button"
            onClick={reset}
            aria-label={t("새 대화")}
            className="flex size-10 items-center justify-center rounded-full text-muted-foreground hover:bg-surface"
          >
            <RotateCcw aria-hidden className="size-5" />
          </button>
        }
      />
      <div className="flex flex-1 flex-col gap-3 px-4 pt-2 pb-4">
        {!renderer && <Thinking label={t("AI 화면을 준비하는 중")} />}
        {items.map((item) => {
          if (item.role === "user") {
            return (
              <p key={item.id} className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-brand px-4 py-2.5 text-[15px] text-brand-foreground animate-rise">
                {item.text}
              </p>
            );
          }
          if (item.role === "error") {
            return (
              <p key={item.id} role="alert" className="max-w-[90%] rounded-2xl bg-up-soft px-4 py-2.5 text-[14px] text-up animate-rise">
                {item.text}
              </p>
            );
          }
          const surface = item.surfaceId && renderer ? renderer.processor.getSurface(item.surfaceId) : null;
          return (
            <div key={item.id} className="flex flex-col gap-2 animate-rise">
              {item.text && (
                <p className="max-w-[90%] rounded-2xl rounded-bl-md bg-surface px-4 py-2.5 text-[15px] leading-relaxed">
                  {item.text}
                </p>
              )}
              {!!surface && Surface && Md && renderer && (
                <div className="bp-a2ui rounded-2xl border border-border p-3">
                  <Md.Provider value={renderer.renderMarkdown}>
                    <Surface surface={surface as never} />
                  </Md.Provider>
                </div>
              )}
            </div>
          );
        })}
        {busy && <Thinking label={t("AI가 화면을 그리는 중")} />}
        <div ref={bottom} />
      </div>
      <form
        onSubmit={onSubmit}
        className="sticky bottom-0 z-20 flex items-center gap-2 border-t border-border/70 bg-background px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]"
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t("예: 100 USDC를 원화로 바꿔 줘")}
          aria-label={t("AI에게 말하기")}
          className="h-11 min-w-0 flex-1 rounded-full bg-surface px-4 text-[15px] outline-none focus:ring-2 focus:ring-brand/40"
        />
        <button
          type="submit"
          disabled={busy || !draft.trim()}
          aria-label={t("보내기")}
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand text-brand-foreground transition-opacity disabled:opacity-40"
        >
          <SendHorizontal aria-hidden className="size-5" />
        </button>
      </form>
    </div>
  );
}

function Thinking({ label }: { label: string }) {
  return (
    <p className={cn("flex items-center gap-2 text-[14px] text-muted-foreground animate-fade")}>
      <LoaderCircle aria-hidden className="size-4 animate-spin" />
      {label}
    </p>
  );
}

const uid = () => Math.random().toString(36).slice(2, 10);

function load(): Saved | null {
  try {
    const raw = sessionStorage.getItem(STORE);
    return raw ? (JSON.parse(raw) as Saved) : null;
  } catch {
    return null;
  }
}

function save(s: Saved) {
  try {
    sessionStorage.setItem(STORE, JSON.stringify(s));
  } catch {
    // 저장 칸이 차면 되살리기만 못 한다
  }
}
