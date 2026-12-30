"use client";
/**
 * Exit Ticket: one quick check on the way out. Students tap how well they understood today's
 * lesson; the teacher sees the counts. Optionally check off who has answered. Results are kept
 * for this session only, per class, and never leave the computer.
 */
import { RotateCcw } from "lucide-react";
import { useActiveClass, useConfig, useSession } from "@/store/hooks";
import { playSound } from "@/lib/audio";
import { Button, Field, Segmented, Toggle, cx, inputCls, useConfirm } from "@/components/ui";
import type { WidgetModule, WidgetProps } from "../types";

export type ExitScale = "four" | "thumbs" | "yesno";
export interface ExitTicketConfig {
  question: string;
  scale: ExitScale;
  /** Show the class list so the teacher can see who still needs to answer. */
  checkOff: boolean;
  /** Hide the counts from students until the teacher reveals them. */
  hideResults: boolean;
}
interface ExitSession {
  classId: string | null;
  counts: number[];
  done: string[];
  revealed: boolean;
}

export const SCALES: Record<ExitScale, { emoji: string; label: string }[]> = {
  four: [
    { emoji: "😕", label: "Not yet" },
    { emoji: "🙂", label: "Getting there" },
    { emoji: "😀", label: "Got it" },
    { emoji: "🤩", label: "I can teach it" },
  ],
  thumbs: [
    { emoji: "👎", label: "Confused" },
    { emoji: "👌", label: "Kind of" },
    { emoji: "👍", label: "I get it" },
  ],
  yesno: [
    { emoji: "❌", label: "No" },
    { emoji: "✅", label: "Yes" },
  ],
};

export const PROMPTS = [
  "How well do you understand today's lesson?",
  "Can you explain today's I Can statement?",
  "How confident do you feel about the homework?",
  "Did you meet today's learning target?",
  "How did group work go today?",
];

function Body({ id, view }: WidgetProps) {
  const [c] = useConfig<ExitTicketConfig>(id);
  const [raw, setS] = useSession<ExitSession>(id);
  const cls = useActiveClass();
  const [confirmEl, ask] = useConfirm();
  const scale = SCALES[c.scale] ?? SCALES.four;
  const classId = cls?.id ?? null;
  const s: ExitSession = raw && raw.classId === classId && raw.counts.length === scale.length ? raw : { classId, counts: scale.map(() => 0), done: [], revealed: false };
  const total = s.counts.reduce((a, b) => a + b, 0);
  const big = view === "expanded";
  const showResults = !c.hideResults || s.revealed;

  const tap = (i: number) => {
    playSound("ding");
    setS({ ...s, counts: s.counts.map((n, j) => (j === i ? n + 1 : n)) });
  };
  const toggleDone = (sid: string) => setS({ ...s, done: s.done.includes(sid) ? s.done.filter((x) => x !== sid) : [...s.done, sid] });

  return (
    <div className="space-y-3">
      {confirmEl}
      <p className={cx("text-center font-black leading-snug", big ? "text-4xl" : "text-lg")} data-testid="exit-question">
        {c.question || PROMPTS[0]}
      </p>
      <div className={cx("grid gap-2", scale.length === 4 ? "grid-cols-2" : scale.length === 3 ? "grid-cols-3" : "grid-cols-2")} role="group" aria-label="Answers">
        {scale.map((o, i) => (
          <button
            key={o.label}
            type="button"
            onClick={() => tap(i)}
            className="flex min-h-20 flex-col items-center justify-center rounded-2xl border-2 border-line bg-card p-2 font-bold transition hover:border-accent active:scale-95"
            aria-label={`${o.label}${showResults ? `, ${s.counts[i]} so far` : ""}`}
          >
            <span className={big ? "text-6xl" : "text-4xl"} aria-hidden>
              {o.emoji}
            </span>
            <span className="text-sm">{o.label}</span>
            {showResults && (
              <span className="big-digits text-lg font-black" data-testid={`exit-count-${i}`}>
                {s.counts[i]}
              </span>
            )}
          </button>
        ))}
      </div>
      {showResults && total > 0 && (
        <div className="flex h-3 overflow-hidden rounded-full bg-line" aria-hidden>
          {s.counts.map((n, i) => (
            <div key={i} style={{ width: `${(n / total) * 100}%`, opacity: 0.45 + (0.55 * (i + 1)) / scale.length }} className="bg-accent" />
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-bold" data-testid="exit-total">
          {total} answer{total === 1 ? "" : "s"}
        </span>
        <div className="flex gap-1.5">
          {c.hideResults && (
            <Button size="sm" variant="outline" onClick={() => setS({ ...s, revealed: !s.revealed })}>
              {s.revealed ? "Hide results" : "Show results"}
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            onClick={async () => {
              if (total === 0 || (await ask("Clear this exit ticket and start a new one?", "Clear"))) setS({ classId, counts: scale.map(() => 0), done: [], revealed: false });
            }}
          >
            <RotateCcw size={14} /> New ticket
          </Button>
        </div>
      </div>
      {c.checkOff && cls && cls.students.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs font-black uppercase tracking-wide text-ink-soft">
            Answered: {s.done.filter((d) => cls.students.some((x) => x.id === d)).length} of {cls.students.length}
          </p>
          <ul className="flex flex-wrap gap-1">
            {cls.students.map((st) => {
              const on = s.done.includes(st.id);
              return (
                <li key={st.id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleDone(st.id)}
                    className={cx("min-h-8 rounded-full px-2.5 text-xs font-bold", on ? "bg-accent text-on-accent" : "bg-soft")}
                  >
                    {on ? "✓ " : ""}
                    {st.name}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

function Settings({ id }: { id: string }) {
  const [c, set] = useConfig<ExitTicketConfig>(id);
  return (
    <div className="space-y-3">
      <Field label="Question">
        <input className={inputCls} value={c.question} maxLength={160} onChange={(e) => set({ question: e.target.value })} />
      </Field>
      <div className="flex flex-wrap gap-1">
        {PROMPTS.map((p) => (
          <button key={p} type="button" className="rounded-full bg-soft px-2.5 py-1 text-xs font-bold hover:brightness-95" onClick={() => set({ question: p })}>
            {p}
          </button>
        ))}
      </div>
      <Field label="Answer choices">
        <Segmented
          label="Answer choices"
          value={c.scale}
          onChange={(scale) => set({ scale })}
          options={[
            { value: "four", label: "😕🙂😀🤩" },
            { value: "thumbs", label: "👎👌👍" },
            { value: "yesno", label: "❌✅" },
          ]}
        />
      </Field>
      <Toggle checked={c.checkOff} onChange={(checkOff) => set({ checkOff })} label="Check off who has answered" description="Shows your class list under the ticket." />
      <Toggle checked={c.hideResults} onChange={(hideResults) => set({ hideResults })} label="Hide counts until I show them" description="So students answer honestly instead of following the crowd." />
    </div>
  );
}

const ExitTicketWidget: WidgetModule = { Body, Settings };
export default ExitTicketWidget;
