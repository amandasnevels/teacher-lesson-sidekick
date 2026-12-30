"use client";
/** Pack-Up Check: big end-of-day steps with a countdown and a celebration when the room is ready. */
import { useEffect, useRef, useState } from "react";
import { Check, Pause, Play, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useConfig, useNow, useSession } from "@/store/hooks";
import { playEffect, playSound } from "@/lib/audio";
import { formatDuration } from "@/lib/time";
import { uid } from "@/lib/ids";
import { Button, Confetti, Field, IconButton, Segmented, cx, inputCls } from "@/components/ui";
import type { WidgetModule, WidgetProps } from "../types";

export interface PackUpStep {
  id: string;
  text: string;
  emoji: string;
}
export interface PackUpConfig {
  steps: PackUpStep[];
  seconds: number;
}
interface PackUpSession {
  checked: string[];
  endAt: number | null;
  /** Remaining ms while paused. */
  left: number | null;
  rang: boolean;
}


const fresh = (): PackUpSession => ({ checked: [], endAt: null, left: null, rang: false });

function Body({ id, view }: WidgetProps) {
  const [c, set] = useConfig<PackUpConfig>(id);
  const [raw, setS] = useSession<PackUpSession>(id);
  const s = raw ?? fresh();
  const steps = c.steps ?? [];
  const running = s.endAt != null;
  useNow(250, running);
  const left = s.endAt != null ? Math.max(0, s.endAt - Date.now()) : s.left ?? c.seconds * 1000;
  const allDone = steps.length > 0 && steps.every((st) => s.checked.includes(st.id));
  const [burst, setBurst] = useState(0);
  const celebrated = useRef(false);
  const big = view === "expanded";

  // Time's up → one chime.
  useEffect(() => {
    if (running && left === 0 && !s.rang) {
      playSound("bell");
      setS({ ...s, endAt: null, left: 0, rang: true });
    }
  }, [running, left, s, setS]);
  // Everything checked → celebrate once.
  useEffect(() => {
    if (allDone && !celebrated.current) {
      celebrated.current = true;
      playEffect("fanfare");
      setBurst((b) => b + 1);
      if (s.endAt != null) setS({ ...s, endAt: null, left: Math.max(0, s.endAt - Date.now()) });
    }
    if (!allDone) celebrated.current = false;
  }, [allDone, s, setS]);

  const toggle = (sid: string) => setS({ ...s, checked: s.checked.includes(sid) ? s.checked.filter((x) => x !== sid) : [...s.checked, sid] });
  const start = () => setS({ ...s, endAt: Date.now() + (s.left && s.left > 0 ? s.left : c.seconds * 1000), left: null, rang: false });
  const pause = () => setS({ ...s, endAt: null, left });

  return (
    <div className="relative space-y-3">
      <Confetti burst={burst} />
      <div className="flex items-center justify-between gap-2 rounded-2xl bg-soft px-3 py-2">
        <span className={cx("big-digits font-black", big ? "text-6xl" : "text-3xl", left === 0 && "text-[#d93036]")} data-testid="packup-time">
          {formatDuration(left)}
        </span>
        <div className="flex gap-1.5">
          {running ? (
            <Button size="sm" variant="outline" onClick={pause}>
              <Pause size={14} /> Pause
            </Button>
          ) : (
            <Button size="sm" variant="accent" onClick={start} disabled={allDone}>
              <Play size={14} /> {s.left != null && s.left < c.seconds * 1000 && s.left > 0 ? "Resume" : "Start"}
            </Button>
          )}
          <IconButton label="Reset pack-up check" onClick={() => setS(fresh())}>
            <RotateCcw size={16} />
          </IconButton>
        </div>
      </div>
      {allDone ? (
        <p className={cx("pop-in rounded-2xl bg-[#e3f6ec] p-3 text-center font-black text-[#0f5132]", big ? "text-4xl" : "text-xl")} data-testid="packup-done">
          🎉 All packed up!
        </p>
      ) : left === 0 ? (
        <p className="rounded-2xl bg-[#fde8e8] p-2 text-center font-black text-[#8a1c1f]">⏰ Time! Finish your last steps.</p>
      ) : null}
      <ul className="space-y-1.5">
        {steps.map((st) => {
          const on = s.checked.includes(st.id);
          return (
            <li key={st.id}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => toggle(st.id)}
                className={cx(
                  "flex w-full items-center gap-3 rounded-2xl border-2 px-3 py-2 text-left font-bold transition",
                  big ? "text-3xl" : "text-lg",
                  on ? "border-[#1d7f4f] bg-[#e3f6ec] text-[#0f5132]" : "border-line bg-card hover:border-accent",
                )}
              >
                <span className={cx("flex shrink-0 items-center justify-center rounded-full border-2", big ? "h-12 w-12" : "h-8 w-8", on ? "border-[#1d7f4f] bg-[#1d7f4f] text-white" : "border-line")}>
                  {on ? <Check size={big ? 26 : 18} /> : <span aria-hidden>{st.emoji}</span>}
                </span>
                <span className={cx(on && "line-through decoration-2")}>{st.text}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Mini({ id }: { id: string }) {
  const [c] = useConfig<PackUpConfig>(id);
  const [s] = useSession<PackUpSession>(id);
  useNow(1000, s?.endAt != null);
  const done = (c.steps ?? []).filter((st) => s?.checked.includes(st.id)).length;
  return (
    <span className="text-xs font-bold">
      {done}/{(c.steps ?? []).length}
    </span>
  );
}

function Settings({ id }: { id: string }) {
  const [c, set] = useConfig<PackUpConfig>(id);
  const steps = c.steps ?? [];
  const update = (sid: string, patch: Partial<PackUpStep>) => set({ steps: steps.map((x) => (x.id === sid ? { ...x, ...patch } : x)) });
  return (
    <div className="space-y-3">
      <Field label="Time to pack up">
        <Segmented
          label="Time to pack up"
          value={c.seconds}
          onChange={(seconds) => set({ seconds })}
          options={[60, 120, 180, 300].map((n) => ({ value: n, label: `${n / 60} min` }))}
        />
      </Field>
      <ul className="space-y-1.5">
        {steps.map((st) => (
          <li key={st.id} className="flex items-center gap-1.5">
            <input className={cx(inputCls, "!w-14 shrink-0 text-center")} value={st.emoji} maxLength={4} aria-label={`${st.text} emoji`} onChange={(e) => update(st.id, { emoji: e.target.value })} />
            <input className={inputCls} value={st.text} maxLength={60} aria-label="Step" onChange={(e) => update(st.id, { text: e.target.value })} />
            <IconButton label={`Delete ${st.text}`} onClick={() => set({ steps: steps.filter((x) => x.id !== st.id) })}>
              <Trash2 size={16} />
            </IconButton>
          </li>
        ))}
      </ul>
      <Button size="sm" variant="outline" onClick={() => set({ steps: [...steps, { id: uid("pk"), text: "New step", emoji: "✅" }] })}>
        <Plus size={14} /> Add step
      </Button>
    </div>
  );
}

const PackUpWidget: WidgetModule = { Body, Settings, Mini };
export default PackUpWidget;
