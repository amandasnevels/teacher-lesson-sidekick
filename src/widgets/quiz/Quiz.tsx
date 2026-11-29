"use client";
import { useEffect, useState } from "react";
import { Check, Eye, Pencil, Plus, RotateCcw, SkipForward, Volume2, X } from "lucide-react";
import { useConfig, useNow, useSession } from "@/store/hooks";
import { uid } from "@/lib/ids";
import { GRADE_BANDS, SUBJECTS, choicesFor, drawQuestion, type GradeBand, type QuizQuestion, type QuizSubject } from "@/lib/learning/quizBank";
import { Button, Field, IconButton, Segmented, Toggle, cx, inputCls } from "@/components/ui";
import { playEffect, speak } from "@/lib/audio";
import type { WidgetModule, WidgetProps } from "../types";

interface CustomQ {
  id: string;
  q: string;
  a: string;
}
export interface QuizConfig {
  grade: GradeBand;
  subject: QuizSubject;
  thinkSeconds: number;
  /** "choice" (default): tap one of four answers. "reveal": think time, then show the answer. */
  answerMode?: "choice" | "reveal";
  teams: boolean;
  teamNames: [string, string];
  custom: CustomQ[];
  /** Correct answers the class is aiming for (scoreboard goal). */
  goal?: number;
}
interface QuizSession {
  setKey: string;
  current: QuizQuestion | null;
  revealed: boolean;
  used: string[];
  count: number;
  done: boolean;
  scores: [number, number];
  thinkEnd: number | null;
  options?: string[];
  picked?: string | null;
  /** Scoreboard: correct answers, questions answered, current streak, best streak, whose turn (teams). */
  correct?: number;
  answered?: number;
  streak?: number;
  best?: number;
  turn?: 0 | 1;
  /** This question has already been scored. */
  scored?: boolean;
}

const setKeyOf = (c: QuizConfig) => `${c.grade}|${c.subject}`;
const fresh = (c: QuizConfig, scores: [number, number] = [0, 0]): QuizSession => ({ setKey: setKeyOf(c), current: null, revealed: false, used: [], count: 0, done: false, scores, thinkEnd: null });
const LETTERS = ["A", "B", "C", "D"];

/** Read the question (and the answer choices) out loud. */
function readAloud(q: QuizQuestion, options: string[] | undefined) {
  const opts = options && options.length > 1 ? " " + options.map((o, i) => `${LETTERS[i]}: ${o}.`).join(" ") : "";
  // Speak symbols the way a teacher would say them.
  const say = (q.q + opts).replace(/×/g, " times ").replace(/÷/g, " divided by ").replace(/−/g, " minus ").replace(/²/g, " squared").replace(/√/g, " the square root of ");
  speak(say);
}

function CustomEditor({ id }: { id: string }) {
  const [c, set] = useConfig<QuizConfig>(id);
  const list = c.custom ?? [];
  const upd = (qid: string, patch: Partial<CustomQ>) => set({ custom: list.map((x) => (x.id === qid ? { ...x, ...patch } : x)) });
  return (
    <div className="space-y-2">
      {list.length === 0 && <p className="text-sm text-ink-soft">Add your own questions and answers. They stay on this device.</p>}
      <ol className="space-y-2">
        {list.map((x, i) => (
          <li key={x.id} className="space-y-1 rounded-xl border-2 border-line p-2">
            <div className="flex gap-1">
              <input className={cx(inputCls, "min-h-10")} value={x.q} maxLength={200} placeholder={`Question ${i + 1}`} aria-label={`Question ${i + 1}`} onChange={(e) => upd(x.id, { q: e.target.value })} />
              <IconButton label={`Delete question ${i + 1}`} onClick={() => set({ custom: list.filter((y) => y.id !== x.id) })}>
                <X size={16} />
              </IconButton>
            </div>
            <input className={cx(inputCls, "min-h-10")} value={x.a} maxLength={120} placeholder="Answer" aria-label={`Answer ${i + 1}`} onChange={(e) => upd(x.id, { a: e.target.value })} />
          </li>
        ))}
      </ol>
      <Button size="sm" variant="outline" onClick={() => set({ custom: [...list, { id: uid("cq"), q: "", a: "" }] })}>
        <Plus size={14} /> Add question
      </Button>
    </div>
  );
}

const CHEERS = ["Nice work!", "Keep it going!", "You're on fire!", "Super smart!", "Unstoppable!"];

/** Whole-class progress: stars toward a goal, a streak, and encouraging words. */
function ClassScoreboard({ s, goal, big }: { s: QuizSession; goal: number; big: boolean }) {
  const correct = s.correct ?? 0;
  const answered = s.answered ?? 0;
  const streak = s.streak ?? 0;
  if (!answered && !s.current) return null;
  const reached = correct >= goal;
  const pct = Math.min(100, (correct / Math.max(1, goal)) * 100);
  const toGo = Math.max(0, goal - correct);
  return (
    <div className="space-y-1.5 rounded-2xl bg-soft p-3" data-testid="quiz-scoreboard">
      <div className="flex items-center justify-between gap-2">
        <p className={cx("font-black", big ? "text-3xl" : "text-lg")}>
          ⭐ <span data-testid="quiz-correct">{correct}</span> <span className="text-sm font-bold text-ink-soft">correct of {answered}</span>
        </p>
        {streak >= 2 && (
          <p className={cx("pop-in rounded-full bg-[#ffe7d1] px-2 py-0.5 font-black text-[#9a3d00]", big ? "text-2xl" : "text-sm")} data-testid="quiz-streak">
            🔥 {streak} in a row!
          </p>
        )}
      </div>
      <div className="h-3 overflow-hidden rounded-full bg-line" role="progressbar" aria-label="Class goal" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={Math.min(correct, goal)}>
        <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </div>
      <p className="text-center text-sm font-bold" data-testid="quiz-cheer">
        {reached
          ? `🎉 Goal reached: ${goal} correct! Amazing job, class!`
          : correct === 0
            ? `Goal: ${goal} correct answers. You can do it!`
            : `${CHEERS[Math.min(CHEERS.length - 1, Math.floor(streak / 2))]} ${toGo} more to reach ${goal}!`}
      </p>
    </div>
  );
}

function Body({ id, view }: WidgetProps) {
  const [c, set] = useConfig<QuizConfig>(id);
  const [raw, setS] = useSession<QuizSession>(id);
  const [editing, setEditing] = useState(false);
  /** The answer being read aloud before it's checked, and the brief green/red flash after. */
  const [pending, setPending] = useState<string | null>(null);
  const [flash, setFlash] = useState<"right" | "wrong" | null>(null);
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 1600);
    return () => clearTimeout(t);
  }, [flash]);
  const s = raw && raw.setKey === setKeyOf(c) ? raw : fresh(c, raw?.scores);
  const big = view === "expanded";
  const choiceMode = (c.answerMode ?? "choice") === "choice";
  const options = choiceMode && s.options && s.options.length > 1 ? s.options : null;
  const thinking = !!s.thinkEnd && !s.revealed && Date.now() < s.thinkEnd;
  useNow(200, thinking);
  const thinkLeft = s.thinkEnd ? Math.max(0, s.thinkEnd - Date.now()) : 0;

  // Think time is up → reveal automatically.
  useEffect(() => {
    if (!s.thinkEnd || s.revealed || !s.current) return;
    const ms = s.thinkEnd - Date.now();
    const t = setTimeout(() => setS((p) => (p && p.current && !p.revealed ? { ...p, revealed: true } : p)), Math.max(0, ms));
    return () => clearTimeout(t);
  }, [s.thinkEnd, s.revealed, s.current, setS]);

  const next = () => {
    const d = drawQuestion(c.grade, c.subject, s.used, c.custom);
    if (!d.question) {
      setS({ ...s, current: null, done: true, revealed: false, thinkEnd: null });
      return;
    }
    const opts = choiceMode ? choicesFor(d.question, c.grade, c.custom) : undefined;
    const useTimer = !choiceMode || !opts || opts.length < 2;
    setS({
      ...s,
      current: d.question,
      used: d.used,
      count: s.count + 1,
      revealed: false,
      done: false,
      options: opts,
      picked: null,
      scored: false,
      turn: c.teams && s.current ? (((s.turn ?? 0) === 0 ? 1 : 0) as 0 | 1) : (s.turn ?? 0),
      thinkEnd: useTimer && c.thinkSeconds > 0 ? Date.now() + c.thinkSeconds * 1000 : null,
    });
  };
  /** Count this question on the scoreboard (once). Teams: the team whose turn it is scores. */
  const tally = (base: QuizSession, right: boolean): QuizSession => {
    if (base.scored) return base;
    const streak = right ? (base.streak ?? 0) + 1 : 0;
    const turn = base.turn ?? 0;
    const scores = (c.teams && right ? (turn === 0 ? [base.scores[0] + 1, base.scores[1]] : [base.scores[0], base.scores[1] + 1]) : base.scores) as [number, number];
    return { ...base, scored: true, correct: (base.correct ?? 0) + (right ? 1 : 0), answered: (base.answered ?? 0) + 1, streak, best: Math.max(base.best ?? 0, streak), scores };
  };
  /** Tap an answer: it's read aloud, then checked with a fanfare (right) or a sad trombone (wrong). */
  const pick = (o: string) => {
    if (!s.current || s.revealed || pending) return;
    const current = s.current;
    const right = o === current.a.trim();
    const letter = LETTERS[(options ?? []).indexOf(o)] ?? "";
    const check = () => {
      setPending(null);
      setS((p) => (p && p.current?.id === current.id && !p.revealed ? tally({ ...p, picked: o, revealed: true }, right) : p));
      playEffect(right ? "fanfare" : "lose");
      setFlash(right ? "right" : "wrong");
    };
    setPending(o);
    if (!speak(`${letter}. ${o}`, check)) check();
  };
  const markReveal = (right: boolean) => {
    setS(tally(s, right));
    playEffect(right ? "fanfare" : "lose");
    setFlash(right ? "right" : "wrong");
  };
  const reveal = () => setS({ ...s, revealed: true });
  const score = (i: 0 | 1, d: number) => setS({ ...s, scores: (i === 0 ? [Math.max(0, s.scores[0] + d), s.scores[1]] : [s.scores[0], Math.max(0, s.scores[1] + d)]) as [number, number] });
  const customCount = (c.custom ?? []).filter((x) => x.q.trim()).length;

  return (
    <div className="space-y-3">
      <Segmented label="Grade level" value={c.grade} onChange={(grade) => set({ grade })} options={GRADE_BANDS.map((g) => ({ value: g.value, label: g.label }))} />
      <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Subject">
        {SUBJECTS.map((x) => (
          <button key={x.value} type="button" role="radio" aria-checked={c.subject === x.value} onClick={() => set({ subject: x.value })} className={cx("min-h-9 rounded-full px-3 text-xs font-bold", c.subject === x.value ? "bg-accent text-on-accent" : "bg-soft")}>
            {x.emoji} {x.label}
          </button>
        ))}
      </div>

      {c.subject === "custom" && (editing || customCount === 0) ? (
        <div className="space-y-2">
          <CustomEditor id={id} />
          {customCount > 0 && <Button size="sm" variant="accent" onClick={() => setEditing(false)}>Done</Button>}
        </div>
      ) : (
        <>
          <div
            className={cx(
              "relative flex min-h-36 flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl px-4 py-5 text-center transition-colors duration-300",
              flash === "right" ? "quiz-flash-right" : flash === "wrong" ? "quiz-flash-wrong" : "bg-soft",
            )}
            aria-live="polite"
            data-flash={flash ?? undefined}
          >
            {s.current ? (
              <>
                <span className="text-xs font-black uppercase tracking-wide text-ink-soft">Question {s.count}</span>
                <p className={cx("font-black leading-snug", big ? "text-5xl" : "text-xl")} data-testid="quiz-question">{s.current.q}</p>
                <Button size="sm" variant="ghost" onClick={() => readAloud(s.current!, options ?? undefined)} aria-label="Read the question aloud">
                  <Volume2 size={16} /> Read aloud
                </Button>
                {options ? (
                  <div className={cx("grid w-full gap-2", big ? "grid-cols-2" : "grid-cols-1 min-[360px]:grid-cols-2")} role="group" aria-label="Answer choices" data-testid="quiz-choices">
                    {options.map((o, i) => {
                      const correct = o === s.current!.a.trim();
                      const show = s.revealed;
                      return (
                        <button
                          key={o}
                          type="button"
                          disabled={show || !!pending}
                          onClick={() => pick(o)}
                          aria-label={`${LETTERS[i]}: ${o}`}
                          className={cx(
                            "flex min-h-11 items-center gap-2 rounded-xl border-2 px-3 py-2 text-left font-bold transition",
                            big ? "text-3xl" : "text-base",
                            !show && pending === o && "border-accent bg-card ring-4 ring-[var(--accent)]/40",
                            !show && pending !== o && "border-line bg-card hover:border-accent",
                            show && correct && "border-[#1d7f4f] bg-[#e3f6ec] text-[#0f5132]",
                            show && !correct && s.picked === o && "border-[#d93036] bg-[#fde8e8] text-[#8a1c1f]",
                            show && !correct && s.picked !== o && "border-line bg-card opacity-60",
                          )}
                          data-correct={show && correct ? "true" : undefined}
                        >
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-soft text-sm font-black">{show && correct ? <Check size={16} /> : LETTERS[i]}</span>
                          <span className="min-w-0">{o}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : null}
                {options && s.revealed ? (
                  <p className="pop-in text-lg font-black" data-testid="quiz-result">
                    {s.picked === s.current.a.trim() ? "🎉 Correct!" : <>Not quite. The answer is <span data-testid="quiz-answer">{s.current.a}</span>.</>}
                  </p>
                ) : options ? null : s.revealed ? (
                  <p className={cx("pop-in rounded-xl bg-accent px-3 py-1 font-black text-on-accent", big ? "text-4xl" : "text-lg")} data-testid="quiz-answer">{s.current.a}</p>
                ) : thinking ? (
                  <p className="text-sm font-bold text-ink-soft">Think time… {Math.ceil(thinkLeft / 1000)}</p>
                ) : null}
                {thinking && (
                  <div className="absolute inset-x-0 bottom-0 h-1.5 bg-line" aria-hidden>
                    <div className="h-full bg-accent transition-[width] duration-200 ease-linear" style={{ width: `${(thinkLeft / (c.thinkSeconds * 1000)) * 100}%` }} />
                  </div>
                )}
              </>
            ) : s.done ? (
              <p className="font-bold">🎉 You’ve used every question in this set!</p>
            ) : (
              <p className="font-semibold text-ink-soft">Pick a grade and subject, then tap Start.</p>
            )}
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            {s.current && !s.revealed && (
              <Button variant="outline" onClick={reveal}><Eye size={16} /> {options ? "Show answer" : "Reveal answer"}</Button>
            )}
            {s.done ? (
              <Button variant="accent" onClick={() => setS(fresh(c, s.scores))}><RotateCcw size={16} /> New round</Button>
            ) : (
              <Button variant="accent" onClick={next}><SkipForward size={16} /> {s.current ? "Next question" : "Start"}</Button>
            )}
            {c.subject === "custom" && <Button variant="ghost" onClick={() => setEditing(true)}><Pencil size={14} /> Edit questions</Button>}
          </div>
        </>
      )}

      {s.current && s.revealed && !options && !s.scored && (
        <div className="flex justify-center gap-2" data-testid="quiz-mark">
          <Button size="sm" variant="accent" onClick={() => markReveal(true)}>✅ {c.teams ? `${c.teamNames?.[s.turn ?? 0] || `Team ${(s.turn ?? 0) + 1}`} got it` : "We got it"}</Button>
          <Button size="sm" variant="outline" onClick={() => markReveal(false)}>Not this time</Button>
        </div>
      )}

      {!c.teams && <ClassScoreboard s={s} goal={c.goal ?? 10} big={big} />}

      {c.teams && s.current && (
        <p className="text-center text-sm font-black" data-testid="quiz-turn">
          {c.teamNames?.[s.turn ?? 0] || `Team ${(s.turn ?? 0) + 1}`}’s turn
        </p>
      )}
      {c.teams && (
        <div className="grid grid-cols-2 gap-2">
          {[0, 1].map((i) => (
            <div key={i} className={cx("rounded-xl bg-soft p-2 text-center transition", s.current && (s.turn ?? 0) === i && "ring-4 ring-[var(--accent)]", s.scores[i] > s.scores[1 - i] && "bg-[#fff6d6]")}>
              {s.scores[i] > s.scores[1 - i] && <p className="text-xs font-black" aria-hidden>👑 Leading</p>}
              <p className="truncate text-xs font-black uppercase text-ink-soft">{c.teamNames?.[i] || `Team ${i + 1}`}</p>
              <p className="big-digits text-3xl font-black" data-testid={`quiz-score-${i}`}>{s.scores[i]}</p>
              <div className="flex justify-center gap-1">
                <IconButton size="sm" label={`Subtract a point from ${c.teamNames?.[i] || `Team ${i + 1}`}`} onClick={() => score(i as 0 | 1, -1)}>−</IconButton>
                <IconButton size="sm" variant="accent" label={`Add a point to ${c.teamNames?.[i] || `Team ${i + 1}`}`} onClick={() => score(i as 0 | 1, 1)}>+</IconButton>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Settings({ id }: { id: string }) {
  const [c, set] = useConfig<QuizConfig>(id);
  return (
    <div className="space-y-3">
      <Field label="How students answer">
        <Segmented
          label="Answer style"
          value={c.answerMode ?? "choice"}
          onChange={(answerMode) => set({ answerMode })}
          options={[{ value: "choice", label: "Multiple choice" }, { value: "reveal", label: "Think time + reveal" }]}
        />
      </Field>
      {(c.answerMode ?? "choice") === "reveal" && (
      <Field label="Think time before the answer appears">
        <Segmented label="Think time" value={c.thinkSeconds} onChange={(thinkSeconds) => set({ thinkSeconds })} options={[{ value: 0, label: "Off" }, { value: 5, label: "5 s" }, { value: 10, label: "10 s" }, { value: 20, label: "20 s" }]} />
      </Field>
      )}
      <Toggle checked={c.teams} onChange={(teams) => set({ teams })} label="Two teams take turns (correct answers score automatically)" />
      {!c.teams && (
        <Field label="Class goal (correct answers)">
          <Segmented label="Class goal" value={c.goal ?? 10} onChange={(goal) => set({ goal })} options={[5, 10, 15, 20].map((n) => ({ value: n, label: String(n) }))} />
        </Field>
      )}
      {c.teams && (
        <div className="grid grid-cols-2 gap-2">
          {[0, 1].map((i) => (
            <input key={i} className={inputCls} value={c.teamNames?.[i] ?? ""} maxLength={20} aria-label={`Team ${i + 1} name`} onChange={(e) => set({ teamNames: (i === 0 ? [e.target.value, c.teamNames?.[1] ?? "Team 2"] : [c.teamNames?.[0] ?? "Team 1", e.target.value]) as [string, string] })} />
          ))}
        </div>
      )}
      <Field label="My questions">
        <CustomEditor id={id} />
      </Field>
    </div>
  );
}

const QuizWidget: WidgetModule = { Body, Settings };
export default QuizWidget;
