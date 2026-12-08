// AI 모드(대화 + A2UI). 말을 보내거나 AI가 그린 화면(A2UI v1.0)의 버튼을 누르면 /api/ai가 답과 새 화면을 준다.
// 돈이 움직이는 버튼(충전·환전·결제·좋아요·청약·매매)은 눌렀을 때만 서버가 실행한다(app/.server/ai/agent.ts).
// A2UI 렌더러(@a2ui/react + basic catalog 웹 컴포넌트)는 브라우저에서만 불러온다.
import { Bot, LoaderCircle, RotateCcw, SendHorizontal } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRevalidator } from "react-router";

import { AppBar } from "~/components/app-bar";
import { beginBusy } from "~/components/busy-guard";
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
  /** 맨 아래를 따라갈지(아래 "맨 아래 따라가기") */
  const follow = useRef(true);
  const log = useRef<HTMLDivElement>(null);

  // 렌더러 준비 + 지난 대화 되살리기
  useEffect(() => {
    let alive = true;
    let dispose: (() => void) | undefined;
    (async () => {
      const [{ MessageProcessor }, { busanPickCatalog }, react] = await Promise.all([
        import("@a2ui/web_core"),
        import("~/components/a2ui-catalog"),
        import("@a2ui/react"),
      ]);
      if (!alive) return;
      const processor = new MessageProcessor([busanPickCatalog], (action) => {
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
      const done = beginBusy({ spinner: false });
      follow.current = true; // 내가 보냈으면 답까지 따라 내려간다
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
        done();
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

  // 맨 아래 따라가기: 바닥 근처에 있으면(또는 방금 보냈으면) 내용이 자랄 때마다 바닥으로.
  // AI 화면(A2UI)은 메시지가 들어온 뒤에 그려지며 높이가 늘어나므로, 한 번 내리는 것으로는 모자라다.
  // 위로 올려 읽는 중이면 끌어내리지 않는다.
  const toBottom = useCallback(() => {
    window.scrollTo({ top: document.documentElement.scrollHeight });
  }, []);
  useEffect(() => {
    const onScroll = () => {
      const gap = document.documentElement.scrollHeight - (window.scrollY + window.innerHeight);
      follow.current = gap < 160;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    const el = log.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (follow.current) toBottom();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [toBottom]);
  useEffect(() => {
    if (follow.current) requestAnimationFrame(toBottom);
  }, [items.length, busy, toBottom]);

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

  return (
    <div className="flex flex-1 flex-col">
      <AppBar
        title={
          <span className="inline-flex items-center gap-1.5">
            <Bot aria-hidden className="size-5 text-brand" />
            <span className="sr-only">{t("AI 모드")}</span>
            <span aria-hidden className="hidden min-[360px]:inline">AI</span>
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
      <div ref={log} className="flex flex-1 flex-col gap-3 px-4 pt-2 pb-4">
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
              {!!surface && Surface && (
                <div className="bp-a2ui">
                  <Surface surface={surface as never} />
                </div>
              )}
            </div>
          );
        })}
        {busy && <Thinking label={t("AI가 화면을 그리는 중")} />}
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
