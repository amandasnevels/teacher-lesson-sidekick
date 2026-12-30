"use client";
/** Lesson Flow: today's agenda with a time for each step; it moves to the next step on its own. */
import { ChevronLeft, ChevronRight, Pause, Play, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useConfig, useNow, useSession } from "@/store/hooks";
import { formatDuration } from "@/lib/time";
import { uid } from "@/lib/ids";
import { Button, IconButton, Toggle, cx, inputCls } from "@/components/ui";
import { idle, remaining, startAt, totalRemaining, type FlowConfig, type FlowSession, type FlowStep } from "./flowLogic";
import type { WidgetModule, WidgetProps } from "../types";


function Body({ id, view }: WidgetProps) {
  const [c] = useConfig<FlowConfig>(id);
  const [raw, setS] = useSession<FlowSession>(id);
  const steps = c.steps ?? [];
  const s = raw && raw.index < Math.max(1, steps.length) ? raw : idle();
  const running = s.status === "running";
  useNow(250, running);
  const now = Date.now();
  const left = remaining(s, c, now);
  const current = steps[s.index];
  const big = view === "expanded";
  const pct = current ? 100 - (left / Math.max(1, current.minutes * 60_000)) * 100 : 0;

  if (!steps.length) return <p className="text-sm text-ink-soft">Add your lesson steps in More Settings.</p>;

  const go = (i: number) => setS(startAt(c, i, Date.now()));
  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-2xl bg-soft p-3 text-center">
        <p className="text-xs font-black uppercase tracking-wide text-ink-soft">
          {s.status === "done" ? "Lesson complete" : `Step ${s.index + 1} of ${steps.length}`}
        </p>
        <p className={cx("font-black leading-tight", big ? "text-5xl" : "text-2xl")} data-testid="flow-current">
          {s.status === "done" ? "🎉 All done!" : current?.title}
        </p>
        {s.status !== "done" && (
          <p className={cx("big-digits font-black", big ? "text-6xl" : "text-3xl", s.status === "waiting" && "text-[#d93036]")} data-testid="flow-time">
            {s.status === "waiting" ? "Time’s up" : formatDuration(left)}
          </p>
        )}
        {(running || s.status === "paused") && (
          <div className="absolute inset-x-0 bottom-0 h-1.5 bg-line" aria-hidden>
            <div className="h-full bg-accent transition-[width] duration-200 ease-linear" style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-1.5">
        <IconButton label="Previous step" onClick={() => go(s.index - 1)} disabled={s.index === 0 || s.status === "idle"}>
          <ChevronLeft size={18} />
        </IconButton>
        {s.status === "idle" && (
          <Button variant="accent" onClick={() => go(0)}>
            <Play size={16} /> Start lesson
          </Button>
        )}
        {running && (
          <Button variant="outline" onClick={() => setS({ ...s, status: "paused", endAt: null, left })}>
            <Pause size={16} /> Pause
          </Button>
        )}
        {s.status === "paused" && (
          <Button variant="accent" onClick={() => setS({ ...s, status: "running", endAt: Date.now() + (s.left ?? 0), left: null })}>
            <Play size={16} /> Resume
          </Button>
        )}
        {(s.status === "waiting" || running || s.status === "paused") && s.index < steps.length - 1 && (
          <Button variant={s.status === "waiting" ? "accent" : "outline"} onClick={() => go(s.index + 1)}>
            Next <ChevronRight size={16} />
          </Button>
        )}
        {s.status !== "idle" && (
          <IconButton label="Reset lesson" onClick={() => setS(idle())}>
            <RotateCcw size={16} />
          </IconButton>
        )}
      </div>

      <ol className="space-y-1 text-sm">
        {steps.map((st, i) => {
          const isNow = i === s.index && s.status !== "done" && s.status !== "idle";
          const past = s.status === "done" || (s.status !== "idle" && i < s.index);
          return (
            <li key={st.id}>
              <button
                type="button"
                onClick={() => go(i)}
                className={cx("flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1 text-left", isNow ? "bg-accent font-bold text-on-accent" : "hover:bg-soft", past && !isNow && "text-ink-soft line-through")}
                aria-label={`Jump to ${st.title}`}
              >
                <span className="min-w-0 truncate">
                  {i + 1}. {st.title}
                </span>
                <span className="shrink-0 tabular-nums">{st.minutes} min</span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className="text-center text-xs font-bold text-ink-soft" data-testid="flow-total">
        {s.status === "done" ? "Lesson finished" : `${formatDuration(totalRemaining(s, c, now))} left in the lesson`}
      </p>
    </div>
  );
}

function Mini({ id }: { id: string }) {
  const [c] = useConfig<FlowConfig>(id);
  const [s] = useSession<FlowSession>(id);
  useNow(1000, s?.status === "running");
  if (!s || s.status === "idle") return <span className="text-xs font-bold">—</span>;
  return <span className="text-xs font-bold">{s.status === "done" ? "Done" : formatDuration(remaining(s, c, Date.now()))}</span>;
}

function Settings({ id }: { id: string }) {
  const [c, set] = useConfig<FlowConfig>(id);
  const steps = c.steps ?? [];
  const update = (sid: string, patch: Partial<FlowStep>) => set({ steps: steps.map((x) => (x.id === sid ? { ...x, ...patch } : x)) });
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= steps.length) return;
    const next = [...steps];
    [next[i], next[j]] = [next[j], next[i]];
    set({ steps: next });
  };
  const total = steps.reduce((a, s) => a + (s.minutes || 0), 0);
  return (
    <div className="space-y-3">
      <ol className="space-y-1.5">
        {steps.map((st, i) => (
          <li key={st.id} className="flex items-center gap-1.5">
            <input className={inputCls} value={st.title} maxLength={60} aria-label={`Step ${i + 1}`} onChange={(e) => update(st.id, { title: e.target.value })} />
            <input
              type="number"
              min={1}
              max={180}
              className={cx(inputCls, "!w-20 shrink-0")}
              value={st.minutes}
              aria-label={`${st.title} minutes`}
              onChange={(e) => update(st.id, { minutes: Math.max(1, Math.min(180, Number(e.target.value) || 1)) })}
            />
            <IconButton size="sm" label={`Move ${st.title} up`} onClick={() => move(i, -1)} disabled={i === 0}>
              <ChevronLeft size={14} className="rotate-90" />
            </IconButton>
            <IconButton size="sm" label={`Move ${st.title} down`} onClick={() => move(i, 1)} disabled={i === steps.length - 1}>
              <ChevronRight size={14} className="rotate-90" />
            </IconButton>
            <IconButton size="sm" label={`Delete ${st.title}`} onClick={() => set({ steps: steps.filter((x) => x.id !== st.id) })}>
              <Trash2 size={14} />
            </IconButton>
          </li>
        ))}
      </ol>
      <div className="flex items-center justify-between gap-2">
        <Button size="sm" variant="outline" onClick={() => set({ steps: [...steps, { id: uid("fs"), title: "New step", minutes: 5 }] })}>
          <Plus size={14} /> Add step
        </Button>
        <span className="text-sm font-bold">Total: {total} min</span>
      </div>
      <Toggle checked={c.autoAdvance} onChange={(autoAdvance) => set({ autoAdvance })} label="Move to the next step on its own" description="Off: a chime plays and the step waits for you to tap Next." />
      <Toggle checked={c.announce} onChange={(announce) => set({ announce })} label="Read each new step aloud" />
    </div>
  );
}

const LessonFlowWidget: WidgetModule = { Body, Settings, Mini };
export default LessonFlowWidget;
