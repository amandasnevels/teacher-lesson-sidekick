"use client";
import { useEffect, useMemo, useState } from "react";
import { BookCheck, CalendarCheck, Check, Download, Gauge, MessageSquareQuote, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { useSidekick } from "@/store/store";
import { useActiveClass, useConfig } from "@/store/hooks";
import { uid } from "@/lib/ids";
import { TEKS_GRADES, TEKS_SUBJECTS, loadTeks, localDateKey, searchTeks, wordPattern, type TeksData, type TeksItem, type TeksSubject } from "@/lib/teks";
import type { TaughtEntry } from "@/lib/types";
import { ELPS_BANDS, ELPS_DOMAINS, LEVELS, LEGACY_LEVELS, LEVEL_STEMS, LEVEL_SUPPORTS, STEM_IDEAS, bandLabel, elpsBand, findPld, loadElps, searchElps, type ElpsData, type ElpsDomain, type ElpsItem, type PldBand, type ProficiencyLevel, type SavedProficiencyLevel } from "@/lib/elps";
import { accentStyle } from "@/components/WidgetFrame";
import { Button, EmptyState, Field, IconButton, Modal, Segmented, Toggle, cx, inputCls, useConfirm, usePrompt } from "@/components/ui";
import type { WidgetModule, WidgetProps } from "../types";

export interface ICanItem {
  id: string;
  text: string;
  code?: string | null;
  teksId?: string | null;
  subject?: string | null;
  course?: string | null;
  /** "I will" goals: language domain label and an optional sentence stem. */
  domain?: string | null;
  stem?: string | null;
  /** Proficiency levels this goal is planned for (I Will). */
  levels?: SavedProficiencyLevel[];
  /** New standard references and proficiency tags are versioned; old saved goals are not remapped. */
  elpsBand?: PldBand;
  elpsVersion?: "2024";
}
export interface ICanConfig {
  heading: string;
  items: ICanItem[];
  /** "xl" is a legacy value from earlier versions; it displays as large. */
  fontSize: "sm" | "md" | "lg" | "xl";
  showCodes: boolean;
  grade: string;
  subject: TeksSubject;
  /** I Will widget: last ELPS domain searched. */
  elpsDomain?: ElpsDomain | "all" | "strategies";
  /** Grade band of the adopted 2024 ELPS. Old pldBand values are intentionally not reused. */
  elpsBand?: PldBand;
}

const DOMAIN_KEY: Record<string, ElpsDomain | "strategies"> = { Listening: "listening", Speaking: "speaking", Reading: "reading", Writing: "writing", "Learning Strategies": "strategies" };
const legacyElps = (it: ICanItem) => it.teksId?.startsWith("74.4:") || it.course === "ELPS" || (it.code?.startsWith("ELPS ") && !it.elpsBand) || (!it.elpsVersion && !!it.levels?.length);
const levelOrder = (it: ICanItem) => (legacyElps(it) ? LEGACY_LEVELS : LEVELS).filter((l) => it.levels?.includes(l.value));

type Kind = "ican" | "iwill";
const KIND = {
  ican: { prefix: "I can", heading: "Today I can…", emptyTitle: "Add today’s objectives", emptyText: "Type your own, or search the TEKS by grade, subject and keyword.", find: "Find TEKS", codeLabel: (it: ICanItem) => `TEKS ${it.code}${it.course ? ` · ${it.course}` : ""}` },
  iwill: { prefix: "I will", heading: "Today I will…", emptyTitle: "Add today’s language goals", emptyText: "Type your own, or search the ELPS by language domain and keyword.", find: "Find ELPS", codeLabel: (it: ICanItem) => `${it.code}${it.elpsBand ? ` · ${bandLabel(it.elpsBand)}` : legacyElps(it) ? " · 2007 ELPS (legacy)" : ""}${it.domain ? ` · ${it.domain}` : ""}` },
} as const;

function useKind(id: string): Kind {
  return useSidekick((s) => (s.widgets[id]?.type === "iwill" ? "iwill" : "ican"));
}

type TextSize = "sm" | "md" | "lg";
export const textSizeOf = (v: string | undefined): TextSize => (v === "sm" || v === "md" ? v : "lg");
const sizes: Record<TextSize, { text: string; stem: string }> = {
  sm: { text: "text-sm", stem: "text-xs" },
  md: { text: "text-base", stem: "text-sm" },
  lg: { text: "text-xl", stem: "text-base" },
};
const SIZE_OPTIONS: { value: TextSize; label: string }[] = [
  { value: "sm", label: "Small" },
  { value: "md", label: "Medium" },
  { value: "lg", label: "Large" },
];

/** Adds "I can" / "I will" to typed objectives that don't already start with a stem. */
export function normalizeObjective(raw: string, prefix = "I can"): string {
  const t = raw.replace(/\s+/g, " ").trim();
  if (!t) return "";
  if (/^(i can|we can|students will|swbat|i will|we will)\b/i.test(t)) return t;
  return `${prefix} ${t.charAt(0).toLowerCase()}${t.slice(1)}`;
}

function toEntry(it: ICanItem, date: string, cls: { id: string; name: string } | null): Omit<TaughtEntry, "id" | "loggedAt"> {
  return { date, text: it.text, teksId: it.teksId ?? null, code: it.code ?? null, subject: it.subject ?? null, course: it.course ?? null, classId: cls?.id ?? null, className: cls?.name ?? null };
}

function Body({ id, view }: WidgetProps) {
  const [c, set] = useConfig<ICanConfig>(id);
  const kind = useKind(id);
  const K = KIND[kind];
  const [promptEl, prompt] = usePrompt();
  const color = useSidekick((s) => s.widgets[id]?.color ?? "sky");
  const cls = useActiveClass();
  const today = localDateKey();
  const taughtToday = useSidekick((s) => s.taught);
  const [dialog, setDialog] = useState<null | "search" | "type" | "tracker">(null);
  const [levelFor, setLevelFor] = useState<string | null>(null);
  const [confirmEl, ask] = useConfirm();
  const items = c.items ?? [];
  const big = view === "expanded";
  const loggedToday = (it: ICanItem) => taughtToday.some((t) => t.date === today && (t.teksId ? t.teksId === it.teksId : t.text === it.text) && (t.classId ?? null) === (cls?.id ?? null));
  const st = useSidekick.getState;

  return (
    <div className="space-y-3">
      {confirmEl}
      {promptEl}
      <div className="flex items-center gap-2">
        <p className={cx("min-w-0 flex-1 truncate font-black uppercase tracking-wide text-ink-soft", big ? "text-2xl" : "text-xs")}>{c.heading || K.heading}</p>
        {!big && (
          <div className="flex shrink-0 rounded-lg bg-black/5 p-0.5 dark:bg-white/10" role="radiogroup" aria-label="Text size">
            {SIZE_OPTIONS.map((o, i) => (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={textSizeOf(c.fontSize) === o.value}
                aria-label={`${o.label} text`}
                title={`${o.label} text`}
                onClick={() => set({ fontSize: o.value })}
                className={cx("flex h-8 w-8 items-center justify-center rounded-md font-black transition", textSizeOf(c.fontSize) === o.value ? "bg-card text-ink shadow-sm" : "text-ink-soft hover:text-ink")}
              >
                <span className={["text-[11px]", "text-sm", "text-base"][i]}>A</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {items.length === 0 ? (
        <EmptyState emoji={kind === "iwill" ? "🗣️" : "💡"} title={K.emptyTitle}>
          <p className="text-sm text-ink-soft">{K.emptyText}</p>
        </EmptyState>
      ) : (
        <ol className="space-y-2" data-testid="ican-list">
          {items.map((it) => {
            const done = loggedToday(it);
            return (
              <li key={it.id} className="group flex items-start gap-2 rounded-2xl bg-soft px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className={cx("font-bold leading-snug", big ? "text-4xl" : sizes[textSizeOf(c.fontSize)].text)} data-testid="ican-text">{it.text}</p>
                  {it.stem && (
                    <p className={cx("mt-1 rounded-xl bg-card/70 px-2 py-1 font-semibold italic", big ? "text-3xl" : sizes[textSizeOf(c.fontSize)].stem)} data-testid="iwill-stem">
                      💬 {it.stem}
                    </p>
                  )}
                  {kind === "iwill" && (it.levels?.length ?? 0) > 0 && (
                    <button type="button" onClick={() => setLevelFor(it.id)} className="mt-1 flex flex-wrap gap-1" aria-label={`Proficiency levels: ${levelOrder(it).map((l) => l.label).join(", ")}. Show supports`} data-testid="iwill-levels">
                      {levelOrder(it).map((l) => (
                        <span key={l.value} className="rounded-full px-2 py-0.5 text-[11px] font-black text-white" style={{ background: l.color }}>{l.label}</span>
                      ))}
                    </button>
                  )}
                  {c.showCodes && it.code && <p className="mt-0.5 text-xs font-black text-ink-soft">{K.codeLabel(it)}</p>}
                </div>
                <div className={cx("flex shrink-0 gap-1", big || textSizeOf(c.fontSize) === "lg" ? "flex-col" : "flex-row items-start")}>
                  <IconButton
                    size="md"
                    variant={done ? "accent" : "outline"}
                    label={done ? `Logged as taught today: ${it.text}` : `Log as taught today: ${it.text}`}
                    aria-pressed={done}
                    onClick={() => {
                      if (done) return;
                      const n = st().logTaught([toEntry(it, today, cls)]);
                      if (n) st().toast({ message: `📅 Logged as taught today${it.code ? ` (${it.code})` : ""}`, tone: "success", actionLabel: "Undo", onAction: () => st().undo(), timeout: 4000 });
                    }}
                  >
                    {done ? <CalendarCheck size={16} /> : <BookCheck size={16} />}
                  </IconButton>
                  {kind === "iwill" && (
                    <IconButton
                      size="md"
                      label={it.stem ? `Edit sentence stem: ${it.text}` : `Add sentence stem: ${it.text}`}
                      onClick={async () => {
                        const lv = !legacyElps(it) ? LEVELS.find((l) => it.levels?.includes(l.value))?.value : undefined;
                        const idea = lv ? LEVEL_STEMS[lv][0] : STEM_IDEAS[DOMAIN_KEY[it.domain ?? ""] ?? "speaking"][0];
                        const v = await prompt("Sentence stem", `Students can use this frame (e.g. “${idea}”). Leave blank to remove.`, it.stem ?? idea, "Save stem");
                        if (v !== null) set({ items: items.map((x) => (x.id === it.id ? { ...x, stem: v.trim() || null } : x)) });
                      }}
                    >
                      <MessageSquareQuote size={16} />
                    </IconButton>
                  )}
                  {kind === "iwill" && (
                    <IconButton size="md" label={`Proficiency levels and supports: ${it.text}`} onClick={() => setLevelFor(it.id)}>
                      <Gauge size={16} />
                    </IconButton>
                  )}
                  <IconButton size="md" label={`Remove from widget: ${it.text}`} onClick={() => set({ items: items.filter((x) => x.id !== it.id) })}>
                    <X size={16} />
                  </IconButton>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <div className="flex flex-wrap gap-1.5">
        <Button variant="accent" size="sm" onClick={() => setDialog("search")}>
          <Search size={14} /> {K.find}
        </Button>
        <Button variant="outline" size="sm" onClick={() => setDialog("type")}>
          <Pencil size={14} /> Type my own
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setDialog("tracker")}>
          <CalendarCheck size={14} /> Tracker
        </Button>
        {items.length > 0 && (
          <Button variant="ghost" size="sm" onClick={async () => { if (await ask("Clear all objectives from this widget? Your tracker history is kept.", "Clear")) set({ items: [] }); }}>
            <Trash2 size={14} /> Clear
          </Button>
        )}
      </div>
      {dialog === "type" && <TypeDialog id={id} style={accentStyle(color)} onClose={() => setDialog(null)} />}
      {dialog === "search" && (kind === "iwill" ? <ElpsSearchDialog id={id} style={accentStyle(color)} onClose={() => setDialog(null)} /> : <SearchDialog id={id} style={accentStyle(color)} onClose={() => setDialog(null)} />)}
      {dialog === "tracker" && <TrackerDialog style={accentStyle(color)} onClose={() => setDialog(null)} />}
      {levelFor && items.some((x) => x.id === levelFor) && <LevelDialog id={id} itemId={levelFor} style={accentStyle(color)} onClose={() => setLevelFor(null)} />}
    </div>
  );
}

function TypeDialog({ id, style, onClose }: { id: string; style: React.CSSProperties; onClose: () => void }) {
  const [c, set] = useConfig<ICanConfig>(id);
  const K = KIND[useKind(id)];
  const [draft, setDraft] = useState("");
  const lines = draft.split(/\r?\n/).map((l) => normalizeObjective(l, K.prefix)).filter(Boolean);
  return (
    <Modal
      open
      onClose={onClose}
      title="Type objectives"
      panelStyle={style}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!lines.length} onClick={() => { set({ items: [...(c.items ?? []), ...lines.map((text) => ({ id: uid("ic"), text: text.slice(0, 400), ...(K.prefix === "I will" ? { elpsVersion: "2024" as const } : {}) }))] }); onClose(); }}>
            Add {lines.length || ""}
          </Button>
        </>
      }
    >
      <Field label="One objective per line" hint={`“${K.prefix}” is added for you if you leave it off.`}>
        <textarea data-autofocus className={cx(inputCls, "min-h-36 py-2")} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={K.prefix === "I will" ? "I will explain my answer to a partner using the word “because.”\nwrite two sentences using new vocabulary" : "I can make inferences using text evidence.\nmultiply two-digit numbers"} aria-label="Objectives, one per line" />
      </Field>
      {lines.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm">
          {lines.map((l, i) => <li key={i} className="rounded-lg bg-black/5 px-2 py-1 dark:bg-white/10">{l}</li>)}
        </ul>
      )}
    </Modal>
  );
}

function highlight(text: string, query: string) {
  const pats = query.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1).map(wordPattern);
  if (!pats.length) return text;
  const re = new RegExp(`(${pats.map((p) => `${p}[a-z]*`).join("|")})`, "gi");
  return text.split(re).map((part, i) => (i % 2 === 1 ? <mark key={i} className="rounded bg-[#fff1a8] px-0.5 text-ink">{part}</mark> : part));
}

function SearchDialog({ id, style, onClose }: { id: string; style: React.CSSProperties; onClose: () => void }) {
  const [c, set] = useConfig<ICanConfig>(id);
  const cls = useActiveClass();
  const [data, setData] = useState<TeksData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [course, setCourse] = useState<string>("");
  const [picked, setPicked] = useState<Record<string, TeksItem>>({});
  const [logIt, setLogIt] = useState(true);
  const [date, setDate] = useState(localDateKey());
  const grade = c.grade ?? "3";
  const subject = c.subject ?? "ela";

  useEffect(() => {
    loadTeks().then(setData).catch(() => setError("The TEKS list couldn’t load. Check your connection and try again."));
  }, []);

  const courses = useMemo(() => (data ? data.courses.filter((x) => x.subject === subject && x.grade === grade) : []), [data, subject, grade]);
  useEffect(() => {
    setCourse(grade === "HS" ? courses[0]?.course ?? "" : "");
  }, [grade, subject, courses]);

  const results = useMemo(() => (data ? searchTeks(data.items, { subject, grade, course: course || null, query }) : []), [data, subject, grade, course, query]);
  const shown = results.slice(0, 150);
  const pickedList = Object.values(picked);

  const toggle = (it: TeksItem) => setPicked((p) => { const n = { ...p }; if (n[it.id]) delete n[it.id]; else n[it.id] = it; return n; });

  const addSelected = () => {
    const st = useSidekick.getState();
    const existing = new Set((c.items ?? []).map((x) => x.teksId).filter(Boolean));
    const add: ICanItem[] = pickedList.filter((t) => !existing.has(t.id)).map((t) => ({ id: uid("ic"), text: t.ican, code: t.code, teksId: t.id, subject: t.subject, course: t.course }));
    set({ items: [...(c.items ?? []), ...add] });
    let logged = 0;
    if (logIt) logged = st.logTaught(pickedList.map((t) => toEntry({ id: "", text: t.ican, code: t.code, teksId: t.id, subject: t.subject, course: t.course }, date, cls)));
    st.toast({ message: `Added ${pickedList.length} I can statement${pickedList.length === 1 ? "" : "s"}${logIt ? ` · ${logged} logged for ${date === localDateKey() ? "today" : date}` : ""}`, tone: "success" });
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      wide
      title="Find TEKS “I can” statements"
      panelStyle={style}
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm font-bold">
            <input type="checkbox" className="h-5 w-5 accent-[var(--accent)]" checked={logIt} onChange={(e) => setLogIt(e.target.checked)} />
            Log in tracker as taught on
          </label>
          <input type="date" className="min-h-10 rounded-xl border-2 border-line bg-card px-2 text-sm text-ink focus:border-brand focus:outline-none" value={date} onChange={(e) => setDate(e.target.value || localDateKey())} disabled={!logIt} aria-label="Date taught" />
          <span className="flex-1" />
          <Button variant="primary" disabled={!pickedList.length} onClick={addSelected}>
            <Plus size={16} /> Add {pickedList.length || ""} to Sidekick
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label="Grade">
            <select className={inputCls} value={grade} onChange={(e) => set({ grade: e.target.value })} aria-label="Grade level">
              {TEKS_GRADES.map((g) => <option key={g.value} value={g.value}>{g.value === "HS" ? g.label : g.value === "K" ? "Kindergarten" : `Grade ${g.label}`}</option>)}
            </select>
          </Field>
          {grade === "HS" && (
            <Field label="Course">
              <select className={inputCls} value={course} onChange={(e) => setCourse(e.target.value)} aria-label="Course">
                {courses.map((x) => <option key={x.course} value={x.course}>{x.course}</option>)}
              </select>
            </Field>
          )}
        </div>
        <Segmented label="Subject" value={subject} onChange={(v) => set({ subject: v })} options={TEKS_SUBJECTS.map((s) => ({ value: s.value, label: s.label }))} />
        <label className="relative block">
          <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" />
          <input data-autofocus className={cx(inputCls, "pl-10")} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Type a word like infer, multiply, or a code like 3.4K" aria-label="Search TEKS" />
        </label>
        {error && <p role="alert" className="text-sm font-semibold text-[#d93036]">{error}</p>}
        {!data && !error && <p className="animate-pulse text-sm text-ink-soft" role="status">Loading TEKS…</p>}
        {data && (
          <>
            <p className="text-xs font-semibold text-ink-soft" data-testid="teks-count" aria-live="polite">
              {results.length} statement{results.length === 1 ? "" : "s"}{results.length > shown.length ? ` (showing first ${shown.length}; type a word to narrow)` : ""}
              {pickedList.length > 0 && ` · ${pickedList.length} selected`}
            </p>
            <ul className="space-y-1.5" data-testid="teks-results">
              {shown.map((it) => {
                const on = !!picked[it.id];
                return (
                  <li key={it.id}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      onClick={() => toggle(it)}
                      className={cx("flex w-full items-start gap-3 rounded-2xl border-2 px-3 py-2 text-left transition", on ? "border-accent bg-soft" : "border-line hover:border-accent/60")}
                    >
                      <span className={cx("mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border-2", on ? "border-accent bg-accent text-on-accent" : "border-line")}>
                        {on && <Check size={16} strokeWidth={3} />}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-xs font-black text-ink-soft">{it.code} · {it.strand}</span>
                        <span className="block text-sm font-semibold leading-snug">{highlight(it.ican, query)}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
              {results.length === 0 && <li className="py-4 text-center text-sm text-ink-soft">No TEKS match “{query}” for this grade and subject. Try a shorter word.</li>}
            </ul>
            <p className="text-[11px] text-ink-soft">Source: {data.source}. Retrieved {data.retrieved}. “I can” wording is generated from each student expectation.</p>
          </>
        )}
      </div>
    </Modal>
  );
}

/** Tag a goal with proficiency levels and see official descriptors + suggested supports. */
function LevelDialog({ id, itemId, style, onClose }: { id: string; itemId: string; style: React.CSSProperties; onClose: () => void }) {
  const [c, set] = useConfig<ICanConfig>(id);
  const [data, setData] = useState<ElpsData | null>(null);
  useEffect(() => { loadElps().then(setData).catch(() => {}); }, []);
  const items = c.items ?? [];
  const it = items.find((x) => x.id === itemId)!;
  const levels = it.levels ?? [];
  const band = it.elpsBand ?? elpsBand(c.elpsBand, c.grade);
  const domain = DOMAIN_KEY[it.domain ?? ""] ?? null;
  const update = (patch: Partial<ICanItem>) => set({ items: items.map((x) => (x.id === itemId ? { ...x, ...patch } : x)) });
  const toggle = (l: ProficiencyLevel) => update({ elpsVersion: "2024", levels: levels.includes(l) ? levels.filter((x) => x !== l) : [...levels, l] });

  if (legacyElps(it)) return (
    <Modal open onClose={onClose} wide title="Legacy proficiency levels" panelStyle={style} footer={<Button variant="primary" onClick={onClose}>Done</Button>}>
      <p className="rounded-xl bg-soft px-3 py-2 text-sm font-bold">{it.text}</p>
      <p className="mt-3 text-sm">This saved goal or its proficiency tags use the earlier 2007 ELPS. Your original wording and tags are preserved, not mapped to the adopted 2024 standards. Add a current goal using Find ELPS to plan with the new levels.</p>
      <p className="mt-2 text-sm font-bold">{levelOrder(it).map((l) => l.label).join(", ") || "No saved levels"}</p>
    </Modal>
  );

  return (
    <Modal open onClose={onClose} wide title="Proficiency levels & supports" panelStyle={style} footer={<Button variant="primary" onClick={onClose}>Done</Button>}>
      <div className="space-y-4">
        <p className="rounded-xl bg-soft px-3 py-2 text-sm font-bold">{it.text}</p>
        <div>
          <p className="mb-1 text-xs font-black uppercase text-ink-soft">Plan this goal for</p>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Proficiency levels">
            {LEVELS.map((l) => {
              const on = levels.includes(l.value);
              return (
                <button key={l.value} type="button" aria-pressed={on} onClick={() => toggle(l.value)} className={cx("min-h-10 rounded-full border-2 px-3 text-sm font-black transition", on ? "text-white" : "bg-card")} style={on ? { background: l.color, borderColor: l.color } : { borderColor: l.color, color: l.color }}>
                  {on ? "✓ " : ""}{l.label}
                </button>
              );
            })}
          </div>
        </div>
        {it.elpsBand ? <p className="text-xs font-bold text-ink-soft">ELPS grade band: {bandLabel(band)}</p> : (
          <Field label="Grade band for proficiency descriptors">
            <Segmented label="Grade band" value={band} onChange={(elpsBand) => set({ elpsBand })} options={ELPS_BANDS} />
          </Field>
        )}
        <p className="text-xs text-ink-soft">2024 ELPS instructional levels (2026–27). TELPAS assessment uses the earlier four levels during the 2026–27 and 2027–28 transition.</p>
        {levels.length === 0 && <p className="text-sm text-ink-soft">Choose one or more levels to see what students at that level can do and supports that help.</p>}
        {LEVELS.filter((l) => levels.includes(l.value)).map((l) => {
          const pld = data && domain && domain !== "strategies" ? findPld(data.plds, domain, l.value, band) : null;
          const general = data?.levels.find((p) => p.level === l.value);
          return (
            <section key={l.value} className="space-y-2 rounded-2xl border-2 p-3" style={{ borderColor: l.color }} data-testid={`level-${l.value}`}>
              <h3 className="font-black" style={{ color: l.color }}>{l.label}{it.domain ? ` · ${it.domain}` : ""}</h3>
              {pld ? (
                <div className="text-sm">
                  <p className="font-semibold">{pld.summary}</p>
                  <p className="mt-2 text-xs font-bold">Selected official general descriptors</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5">
                    {pld.bullets.map((b, i) => <li key={i}>{b}</li>)}
                  </ul>
                  <p className="mt-1 text-[11px] text-ink-soft">{pld.cite} · <a className="underline" href={pld.url} target="_blank" rel="noreferrer">Full official descriptors</a></p>
                </div>
              ) : general ? (
                <div className="text-sm"><p>{general.summary}</p><p className="mt-1 text-[11px] text-ink-soft">{general.cite} · <a className="underline" href={data?.figureUrls[band]} target="_blank" rel="noreferrer">Full official descriptors</a></p></div>
              ) : !data ? (
                <p className="animate-pulse text-sm text-ink-soft">Loading descriptors…</p>
              ) : null}
              <div className="rounded-xl bg-soft p-2 text-sm">
                <p className="text-xs font-black uppercase text-ink-soft">Suggested supports</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-5">
                  {LEVEL_SUPPORTS[l.value].map((s) => <li key={s}>{s}</li>)}
                </ul>
                <p className="mt-2 text-xs font-black uppercase text-ink-soft">Stem ideas</p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {LEVEL_STEMS[l.value].map((s) => (
                    <button key={s} type="button" onClick={() => update({ stem: s })} aria-pressed={it.stem === s} className={cx("rounded-lg px-2 py-1 text-xs font-bold", it.stem === s ? "bg-accent text-on-accent" : "bg-card")} title="Use as this goal's sentence stem">
                      💬 {s}
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-[11px] text-ink-soft">Supports and stems are Sidekick suggestions, not TEA text.</p>
              </div>
            </section>
          );
        })}
      </div>
    </Modal>
  );
}

function ElpsSearchDialog({ id, style, onClose }: { id: string; style: React.CSSProperties; onClose: () => void }) {
  const [c, set] = useConfig<ICanConfig>(id);
  const cls = useActiveClass();
  const [data, setData] = useState<ElpsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Record<string, ElpsItem>>({});
  const [logIt, setLogIt] = useState(true);
  const [date, setDate] = useState(localDateKey());
  const band = elpsBand(c.elpsBand, c.grade);
  const domain = c.elpsDomain === "strategies" ? "all" : c.elpsDomain ?? "all";
  useEffect(() => {
    loadElps().then(setData).catch(() => setError("The ELPS list couldn’t load. Check your connection and try again."));
  }, []);
  const results = useMemo(() => (data ? searchElps(data.items, domain, query, band) : []), [data, domain, query, band]);
  const pickedList = Object.values(picked);
  const toItem = (e: ElpsItem): ICanItem => ({ id: uid("iw"), text: e.iwill, code: e.code, teksId: e.id, subject: "elps", course: `ELPS ${bandLabel(e.band)}`, domain: e.domainLabel, stem: null, elpsBand: e.band, elpsVersion: "2024" });

  const addSelected = () => {
    const st = useSidekick.getState();
    const existing = new Set((c.items ?? []).map((x) => x.teksId).filter(Boolean));
    set({ items: [...(c.items ?? []), ...pickedList.filter((e) => !existing.has(e.id)).map(toItem)] });
    let logged = 0;
    if (logIt) logged = st.logTaught(pickedList.map((e) => toEntry(toItem(e), date, cls)));
    st.toast({ message: `Added ${pickedList.length} I will statement${pickedList.length === 1 ? "" : "s"}${logIt ? ` · ${logged} logged for ${date === localDateKey() ? "today" : date}` : ""}`, tone: "success" });
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      wide
      title="Find ELPS “I will” statements"
      panelStyle={style}
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm font-bold">
            <input type="checkbox" className="h-5 w-5 accent-[var(--accent)]" checked={logIt} onChange={(e) => setLogIt(e.target.checked)} />
            Log in tracker as taught on
          </label>
          <input type="date" className="min-h-10 rounded-xl border-2 border-line bg-card px-2 text-sm text-ink focus:border-brand focus:outline-none" value={date} onChange={(e) => setDate(e.target.value || localDateKey())} disabled={!logIt} aria-label="Date taught" />
          <span className="flex-1" />
          <Button variant="primary" disabled={!pickedList.length} onClick={addSelected}>
            <Plus size={16} /> Add {pickedList.length || ""} to Sidekick
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-ink-soft">ELPS adopted 2024, implemented 2026–27. Select the grade band and language domain for your language goal.</p>
        <Field label="ELPS grade band">
          <Segmented label="ELPS grade band" value={band} onChange={(elpsBand) => { set({ elpsBand }); setPicked({}); }} options={ELPS_BANDS} />
        </Field>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Language domain">
          {ELPS_DOMAINS.map((d) => (
            <button key={d.value} type="button" role="radio" aria-checked={domain === d.value} onClick={() => set({ elpsDomain: d.value })} className={cx("min-h-9 rounded-full px-3 text-sm font-bold", domain === d.value ? "bg-accent text-on-accent" : "bg-black/5 dark:bg-white/10")}>
              {d.emoji} {d.label}
            </button>
          ))}
        </div>
        <label className="relative block">
          <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" />
          <input data-autofocus className={cx(inputCls, "pl-10")} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Type a word like vocabulary, retell, or a code like 1.A" aria-label="Search ELPS" />
        </label>
        {error && <p role="alert" className="text-sm font-semibold text-[#d93036]">{error}</p>}
        {!data && !error && <p className="animate-pulse text-sm text-ink-soft" role="status">Loading ELPS…</p>}
        {data && (
          <>
            <p className="text-xs font-semibold text-ink-soft" data-testid="elps-count" aria-live="polite">
              {results.length} statement{results.length === 1 ? "" : "s"}{pickedList.length > 0 && ` · ${pickedList.length} selected`}
            </p>
            <ul className="space-y-1.5" data-testid="elps-results">
              {results.map((it) => {
                const on = !!picked[it.id];
                return (
                  <li key={it.id}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      onClick={() => setPicked((p) => { const n = { ...p }; if (n[it.id]) delete n[it.id]; else n[it.id] = it; return n; })}
                      className={cx("flex w-full items-start gap-3 rounded-2xl border-2 px-3 py-2 text-left transition", on ? "border-accent bg-soft" : "border-line hover:border-accent/60")}
                    >
                      <span className={cx("mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border-2", on ? "border-accent bg-accent text-on-accent" : "border-line")}>
                        {on && <Check size={16} strokeWidth={3} />}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-xs font-black text-ink-soft">{it.code} · {bandLabel(it.band)} · {it.domainLabel}</span>
                        <span className="block text-sm font-semibold leading-snug">{highlight(it.iwill, query)}</span>
                        <span className="block text-[11px] text-ink-soft">{it.cite} · Official wording: {it.text}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
              {results.length === 0 && <li className="py-4 text-center text-sm text-ink-soft">No ELPS match “{query}”. Try a shorter word or “All”.</li>}
            </ul>
            <p className="text-[11px] text-ink-soft">Source: <a className="underline" href={data.sourceUrl} target="_blank" rel="noreferrer">{data.source}</a>. Verified {data.retrieved}. “I will” wording is adapted from the official expectation.</p>
          </>
        )}
      </div>
    </Modal>
  );
}

function csv(entries: TaughtEntry[]) {
  const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const rows = [["Date", "TEKS", "Course", "Class", "I can statement"], ...entries.map((e) => [e.date, e.code ?? "", e.course ?? "", e.className ?? "", e.text])];
  return rows.map((r) => r.map(cell).join(",")).join("\r\n");
}

function TrackerDialog({ style, onClose }: { style: React.CSSProperties; onClose: () => void }) {
  const taught = useSidekick((s) => s.taught);
  const classes = useSidekick((s) => s.classes);
  const [range, setRange] = useState<"week" | "month" | "all">("month");
  const [classFilter, setClassFilter] = useState("");
  const [coverage, setCoverage] = useState<{ course: string; subject: string } | null>(null);
  const [data, setData] = useState<TeksData | null>(null);
  const [elps, setElps] = useState<ElpsData | null>(null);
  const st = useSidekick.getState;
  useEffect(() => {
    loadTeks().then(setData).catch(() => {});
    loadElps().then(setElps).catch(() => {});
  }, []);

  const cutoff = useMemo(() => {
    const d = new Date();
    if (range === "week") d.setDate(d.getDate() - 7);
    else if (range === "month") d.setDate(d.getDate() - 31);
    else return "";
    return localDateKey(d);
  }, [range]);
  const rows = taught
    .filter((t) => (!cutoff || t.date >= cutoff) && (!classFilter || t.classId === classFilter))
    .sort((a, b) => (a.date === b.date ? b.loggedAt - a.loggedAt : a.date < b.date ? 1 : -1));
  const byDate = rows.reduce<Record<string, TaughtEntry[]>>((acc, t) => ((acc[t.date] ??= []).push(t), acc), {});
  const coursesTaught = Array.from(new Set(taught.filter((t) => t.course && t.subject).map((t) => `${t.subject}|${t.course}`))).map((k) => ({ subject: k.split("|")[0], course: k.split("|")[1] }));

  const legacyCoverage = coverage?.subject === "elps" && coverage.course === "ELPS";
  const cov = coverage && !legacyCoverage && (coverage.subject === "elps" ? elps : data) ? (() => {
    const all: { id: string; code: string; ican: string }[] =
      coverage.subject === "elps"
        ? elps!.items.filter((e) => `ELPS ${bandLabel(e.band)}` === coverage.course).map((e) => ({ id: e.id, code: e.code, ican: e.iwill }))
        : data!.items.filter((i) => i.subject === coverage.subject && i.course === coverage.course);
    const done = new Set(taught.filter((t) => !classFilter || t.classId === classFilter).map((t) => t.teksId));
    return { all, done: all.filter((i) => done.has(i.id)), todo: all.filter((i) => !done.has(i.id)) };
  })() : null;

  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv(rows)], { type: "text/csv" }));
    a.download = `teks-taught-${localDateKey()}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <Modal open onClose={onClose} wide title="TEKS & ELPS taught tracker" panelStyle={style}>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Segmented label="Time range" value={range} onChange={setRange} options={[{ value: "week", label: "7 days" }, { value: "month", label: "31 days" }, { value: "all", label: "All" }]} />
          {classes.length > 0 && (
            <select className={cx(inputCls, "min-h-10 w-auto")} value={classFilter} onChange={(e) => setClassFilter(e.target.value)} aria-label="Class">
              <option value="">All classes</option>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          )}
        </div>

        {coursesTaught.length > 0 && (
          <div className="rounded-2xl border-2 border-line p-3">
            <p className="mb-2 text-xs font-black uppercase text-ink-soft">Coverage</p>
            <div className="flex flex-wrap gap-1.5">
              {coursesTaught.map((x) => {
                const on = coverage?.course === x.course && coverage?.subject === x.subject;
                const label = x.subject === "elps" ? (x.course === "ELPS" ? "ELPS (2007 history)" : x.course) : `${x.course} ${({ ela: "ELAR", math: "Math", science: "Science", social: "Social Studies" } as Record<string, string>)[x.subject] ?? ""}`;
                return <button key={`${x.subject}|${x.course}`} type="button" aria-pressed={on} onClick={() => setCoverage(on ? null : x)} className={cx("min-h-9 rounded-full px-3 text-xs font-bold", on ? "bg-accent text-on-accent" : "bg-black/5 dark:bg-white/10")}>{label}</button>;
              })}
            </div>
            {legacyCoverage && <p className="mt-3 text-sm text-ink-soft">Original 2007 ELPS history is preserved. It is not counted toward the 2024 standards because the codes and expectations changed.</p>}
            {cov && (
              <div className="mt-3 space-y-2">
                <p className="text-sm font-bold" data-testid="teks-coverage">{cov.done.length} of {cov.all.length} {coverage?.subject === "elps" ? "ELPS" : "TEKS"} taught</p>
                <div className="h-2.5 overflow-hidden rounded-full bg-line" aria-hidden><div className="h-full rounded-full bg-accent" style={{ width: `${cov.all.length ? (cov.done.length / cov.all.length) * 100 : 0}%` }} /></div>
                <details className="text-sm">
                  <summary className="cursor-pointer font-semibold">Not taught yet ({cov.todo.length})</summary>
                  <ul className="mt-1 max-h-48 space-y-1 overflow-y-auto">
                    {cov.todo.map((i) => <li key={i.id}><b>{i.code}</b> {i.ican}</li>)}
                  </ul>
                </details>
              </div>
            )}
          </div>
        )}

        {rows.length === 0 ? (
          <p className="py-4 text-center text-sm text-ink-soft">Nothing logged in this range yet. Use the 📖 button on a statement, or tick “Log in tracker” when adding TEKS.</p>
        ) : (
          <div className="space-y-3" data-testid="teks-tracker">
            {Object.entries(byDate).map(([d, list]) => (
              <section key={d}>
                <h3 className="mb-1 text-sm font-black">{new Date(`${d}T12:00:00`).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", year: "numeric" })}</h3>
                <ul className="space-y-1">
                  {list.map((t) => (
                    <li key={t.id} className="flex items-start gap-2 rounded-xl bg-black/5 px-2 py-1.5 text-sm dark:bg-white/10">
                      <span className="w-16 shrink-0 font-black">{t.code ?? "—"}</span>
                      <span className="min-w-0 flex-1">{t.text}{t.subject === "elps" && t.course ? <span className="text-ink-soft"> · {t.course === "ELPS" ? "2007 ELPS (legacy)" : t.course}</span> : null}{t.className ? <span className="text-ink-soft"> · {t.className}</span> : null}</span>
                      <IconButton size="sm" label={`Remove ${t.code ?? "entry"} from ${d}`} onClick={() => st().removeTaught(t.id)}><X size={14} /></IconButton>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
        <Button variant="primary" size="sm" onClick={download} disabled={rows.length === 0}><Download size={14} /> Export CSV</Button>
      </div>
    </Modal>
  );
}

function Mini({ id }: { id: string }) {
  const [c] = useConfig<ICanConfig>(id);
  return <span className="max-w-32 truncate text-xs font-bold">{c.items?.length ? `${c.items.length} objective${c.items.length === 1 ? "" : "s"}` : ""}</span>;
}

function Settings({ id }: { id: string }) {
  const [c, set] = useConfig<ICanConfig>(id);
  return (
    <div className="space-y-3">
      <Field label="Heading">
        <input className={inputCls} value={c.heading} maxLength={40} onChange={(e) => set({ heading: e.target.value })} />
      </Field>
      <Field label="Text size">
        <Segmented label="Text size" value={textSizeOf(c.fontSize)} onChange={(fontSize) => set({ fontSize })} options={SIZE_OPTIONS} />
      </Field>
      <Toggle checked={c.showCodes} onChange={(showCodes) => set({ showCodes })} label="Show TEKS / ELPS codes under statements" />
    </div>
  );
}

const ICanWidget: WidgetModule = { Body, Mini, Settings };
/** Same widget, "I will" mode with the ELPS (chosen by widget type). */
export const IWillWidget: WidgetModule = { Body, Mini, Settings };
export default ICanWidget;
