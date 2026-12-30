"use client";
import { useState } from "react";
import { CalendarOff, ChevronDown, ChevronUp, Copy, Plus, Trash2, Volume2 } from "lucide-react";
import { useConfig, useNow, useSelectValue } from "@/store/hooks";
import { SOUNDS, playSound, speak } from "@/lib/audio";
import type { SoundId } from "@/lib/types";
import { dayKey, formatHM, minutesNow, parseHM } from "@/lib/time";
import { formatDuration } from "@/lib/time";
import { endMessage, scheduleAt, sortedPeriods, todaysSchedule, type AltSchedule, type Period, type ScheduleCalendar } from "@/lib/schedule";
import { dayLetter, expandRange, formatDay, groupRanges, isSchoolDay, type AbRotation, type DayLetter } from "@/lib/calendar";
import { uid } from "@/lib/ids";
import { Button, Field, IconButton, Segmented, Toggle, cx, inputCls } from "@/components/ui";
import type { WidgetModule, WidgetProps } from "../types";

export interface ScheduleConfig extends ScheduleCalendar {
  periods: Period[];
  remindMinutes: number;
  remindSound: boolean;
  use24h: boolean;
  /** Switch the Active Class to the period's class when it starts. */
  autoClass?: boolean;
  /** What happens when a period ends. */
  endAlert?: "off" | "sound" | "voice" | "both";
  endSound?: SoundId;
  /** Spoken at the end of a period; {period} = the period's name. */
  endText?: string;
}

const useClassList = () => useSelectValue((s) => s.classes.map((c) => ({ id: c.id, name: c.name })));

/** Compact class picker shown next to each period's time. */
function ClassChip({ period, onChange, active }: { period: Period; onChange: (classId: string | null) => void; active: boolean }) {
  const classes = useClassList();
  if (!classes.length) return null;
  return (
    <select
      className={cx("h-7 max-w-[7.5rem] shrink-0 truncate rounded-lg border px-1 text-xs font-bold", active ? "border-white/60 bg-white/20 text-current" : "border-line bg-card text-ink")}
      value={period.classId ?? ""}
      aria-label={`Class for ${period.name}`}
      onChange={(e) => onChange(e.target.value || null)}
      onClick={(e) => e.stopPropagation()}
    >
      <option value="">No class</option>
      {classes.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </select>
  );
}

/** "Today is an A day · Early Release schedule" style line. */
function dayBanner(t: ReturnType<typeof todaysSchedule>): string | null {
  if (t.noSchool) return "No school today 🎉";
  const parts: string[] = [];
  if (t.letter) parts.push(`${t.letter} day`);
  if (t.alt) parts.push(`${t.alt.name} schedule`);
  if (!parts.length && t.weekend) return null;
  return parts.length ? parts.join(" · ") : null;
}

function Body({ id, view }: WidgetProps) {
  const [c, set] = useConfig<ScheduleConfig>(id);
  useNow(1000);
  const nowMin = minutesNow();
  const today = todaysSchedule(c, dayKey());
  const editingAlt = today.alt;
  const setClass = (pid: string, classId: string | null) => {
    // Class chips edit whichever list is running today.
    if (editingAlt) set({ alts: (c.alts ?? []).map((a) => (a.id === editingAlt.id ? { ...a, periods: a.periods.map((p) => (p.id === pid ? { ...p, classId } : p)) } : a)) });
    else set({ periods: c.periods.map((p) => (p.id === pid ? { ...p, classId } : p)) });
  };
  const s = scheduleAt(today.periods, nowMin);
  const list = sortedPeriods(today.periods);
  const big = view === "expanded";
  const banner = dayBanner(today);
  return (
    <div className="space-y-3">
      {banner && (
        <p className="rounded-xl bg-accent px-3 py-1 text-center text-sm font-black text-on-accent" data-testid="schedule-day">
          {banner}
        </p>
      )}
      <div className="rounded-2xl bg-soft p-3 text-center">
        <p className="text-xs font-black uppercase tracking-wide text-ink-soft">{s.current ? "Now" : "Between periods"}</p>
        <p className={cx("font-black", big ? "text-5xl" : "text-2xl")} data-testid="schedule-current">
          {s.current?.name ?? (today.noSchool ? "Enjoy the day off" : s.next ? "Free time" : "Schedule finished")}
        </p>
        {s.minutesToTransition != null && (
          <p className={cx("font-bold", big ? "text-3xl" : "text-lg")}>
            {s.transitionLabel} in <span className="big-digits">{formatDuration(s.minutesToTransition * 60000)}</span>
          </p>
        )}
      </div>
      {list.length === 0 ? (
        !today.noSchool && <p className="text-sm text-ink-soft">Add your periods in More Settings.</p>
      ) : (
        <ol className="space-y-1 text-sm">
          {list.map((p) => {
            const isNow = p.id === s.current?.id;
            const past = parseHM(p.end)! <= nowMin;
            return (
              <li key={p.id} className={cx("flex items-center justify-between gap-2 rounded-lg px-2 py-1", isNow && "bg-accent font-bold text-on-accent", past && !isNow && "text-ink-soft")}>
                <span className={cx("min-w-0 flex-1 truncate", past && !isNow && "line-through")}>{p.name}</span>
                <span className="shrink-0 tabular-nums">{formatHM(parseHM(p.start)!, c.use24h)}–{formatHM(parseHM(p.end)!, c.use24h)}</span>
                <ClassChip period={p} active={isNow} onChange={(cid) => setClass(p.id, cid)} />
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

function Mini({ id }: { id: string }) {
  const [c] = useConfig<ScheduleConfig>(id);
  useNow(1000);
  const s = scheduleAt(todaysSchedule(c, dayKey()).periods, minutesNow());
  return <span className="text-xs font-bold">{s.minutesToTransition != null ? `${formatDuration(s.minutesToTransition * 60000)}` : "—"}</span>;
}

/** Edit a list of periods (the regular day, or an alternate schedule). */
function PeriodEditor({ periods, onChange, abOn }: { periods: Period[]; onChange: (p: Period[]) => void; abOn: boolean }) {
  const classes = useClassList();
  const update = (pid: string, patch: Partial<Period>) => onChange(periods.map((p) => (p.id === pid ? { ...p, ...patch } : p)));
  return (
    <div className="space-y-2">
      <ul className="space-y-2">
        {periods.map((p) => (
          <li key={p.id} className="space-y-1 rounded-xl border-2 border-line p-2">
            <div className="flex gap-1.5">
              <input className={inputCls} value={p.name} aria-label="Period name" onChange={(e) => update(p.id, { name: e.target.value })} />
              <IconButton label={`Delete ${p.name}`} onClick={() => onChange(periods.filter((x) => x.id !== p.id))}>
                <Trash2 size={16} />
              </IconButton>
            </div>
            <div className="flex gap-1.5">
              <input type="time" className={inputCls} value={p.start} aria-label={`${p.name} start`} onChange={(e) => update(p.id, { start: e.target.value })} />
              <input type="time" className={inputCls} value={p.end} aria-label={`${p.name} end`} onChange={(e) => update(p.id, { end: e.target.value })} />
            </div>
            {abOn && (
              <Segmented
                label={`${p.name} meets on`}
                value={p.days ?? "all"}
                onChange={(days) => update(p.id, { days })}
                options={[
                  { value: "all", label: "Every day" },
                  { value: "A", label: "A days" },
                  { value: "B", label: "B days" },
                ]}
              />
            )}
            {classes.length > 0 && (
              <select className={inputCls} value={p.classId ?? ""} aria-label={`${p.name} class`} onChange={(e) => update(p.id, { classId: e.target.value || null })}>
                <option value="">No class (keep the current Active Class)</option>
                {classes.map((cl) => (
                  <option key={cl.id} value={cl.id}>
                    Active Class: {cl.name}
                  </option>
                ))}
              </select>
            )}
          </li>
        ))}
      </ul>
      <Button variant="outline" size="sm" onClick={() => onChange([...periods, { id: uid("p"), name: "New period", start: "12:00", end: "12:45" }])}>
        <Plus size={14} /> Add period
      </Button>
    </div>
  );
}

/** Pick one date, or a range, and add it. */
function DateAdder({ onAdd, label, allowRange }: { onAdd: (keys: string[]) => void; label: string; allowRange?: boolean }) {
  const [from, setFrom] = useState(dayKey());
  const [to, setTo] = useState("");
  return (
    <div className="flex flex-wrap items-end gap-1.5">
      <label className="min-w-0 flex-1 space-y-0.5 text-xs font-bold">
        {allowRange ? "From" : "Date"}
        <input type="date" className={inputCls} value={from} onChange={(e) => setFrom(e.target.value)} aria-label={`${label} ${allowRange ? "from" : "date"}`} />
      </label>
      {allowRange && (
        <label className="min-w-0 flex-1 space-y-0.5 text-xs font-bold">
          To (optional)
          <input type="date" className={inputCls} value={to} onChange={(e) => setTo(e.target.value)} aria-label={`${label} to`} />
        </label>
      )}
      <Button
        size="sm"
        variant="outline"
        disabled={!from}
        onClick={() => {
          onAdd(to ? expandRange(from, to) : [from]);
          setTo("");
        }}
      >
        <Plus size={14} /> Add
      </Button>
    </div>
  );
}

function DateChips({ dates, onRemove, label }: { dates: string[]; onRemove: (keys: string[]) => void; label: string }) {
  const ranges = groupRanges(dates);
  if (!ranges.length) return null;
  return (
    <ul className="flex flex-wrap gap-1" aria-label={label}>
      {ranges.map((r) => {
        const text = r.from === r.to ? formatDay(r.from, { weekday: "short", month: "short", day: "numeric" }) : `${formatDay(r.from)} – ${formatDay(r.to)}`;
        return (
          <li key={r.from} className="flex items-center gap-1 rounded-full bg-soft py-0.5 pl-2.5 pr-1 text-xs font-bold">
            {text}
            <button type="button" className="rounded-full p-0.5 hover:bg-black/10" aria-label={`Remove ${text}`} onClick={() => onRemove(expandRange(r.from, r.to))}>
              <Trash2 size={12} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function AltEditor({ alt, onChange, onDelete, abOn }: { alt: AltSchedule; onChange: (a: AltSchedule) => void; onDelete: () => void; abOn: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="space-y-2 rounded-xl border-2 border-line p-2" data-testid="alt-schedule">
      <div className="flex items-center gap-1.5">
        <input className={inputCls} value={alt.name} aria-label="Alternate schedule name" onChange={(e) => onChange({ ...alt, name: e.target.value })} />
        <IconButton label={open ? `Hide ${alt.name} periods` : `Edit ${alt.name} periods`} onClick={() => setOpen(!open)}>
          {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </IconButton>
        <IconButton label={`Delete ${alt.name}`} onClick={onDelete}>
          <Trash2 size={16} />
        </IconButton>
      </div>
      <p className="text-xs text-ink-soft">
        {alt.periods.length} period{alt.periods.length === 1 ? "" : "s"} · used on {alt.dates.length} date{alt.dates.length === 1 ? "" : "s"}
      </p>
      {open && <PeriodEditor periods={alt.periods} abOn={abOn} onChange={(periods) => onChange({ ...alt, periods })} />}
      <DateChips dates={alt.dates} label={`${alt.name} dates`} onRemove={(keys) => onChange({ ...alt, dates: alt.dates.filter((d) => !keys.includes(d)) })} />
      <DateAdder label={`${alt.name}`} allowRange onAdd={(keys) => onChange({ ...alt, dates: [...new Set([...alt.dates, ...keys])].sort() })} />
    </li>
  );
}

function Settings({ id }: { id: string }) {
  const [c, set] = useConfig<ScheduleConfig>(id);
  const alert = c.endAlert ?? "off";
  const ab: AbRotation = c.ab ?? { enabled: false, start: dayKey(), startLetter: "A" };
  const noSchool = c.noSchool ?? [];
  const alts = c.alts ?? [];
  const today = dayKey();
  const todayLetter = dayLetter(ab, today, noSchool);
  const test = () => {
    const p = c.periods[0] ?? { id: "x", name: "Math", start: "09:00", end: "10:00" };
    if (alert === "sound" || alert === "both") playSound(c.endSound ?? "bell");
    if (alert === "voice" || alert === "both") setTimeout(() => speak(endMessage(c.endText ?? "", p)), alert === "both" ? 1200 : 0);
  };
  return (
    <div className="space-y-4">
      <section className="space-y-2">
        <h3 className="font-extrabold">Regular bell schedule</h3>
        <PeriodEditor periods={c.periods} abOn={ab.enabled} onChange={(periods) => set({ periods })} />
      </section>

      <section className="space-y-2 rounded-2xl bg-soft p-3">
        <Toggle
          checked={ab.enabled}
          onChange={(enabled) => set({ ab: { ...ab, enabled } })}
          label="A/B day rotation"
          description="Days alternate A, B, A, B… and skip weekends and no-school days on their own."
        />
        {ab.enabled && (
          <>
            <div className="flex flex-wrap items-end gap-2">
              <label className="min-w-0 flex-1 space-y-0.5 text-xs font-bold">
                This school day…
                <input type="date" className={inputCls} value={ab.start} aria-label="A/B reference date" onChange={(e) => set({ ab: { ...ab, start: e.target.value } })} />
              </label>
              <label className="space-y-0.5 text-xs font-bold">
                …is a
                <Segmented label="Reference day letter" value={ab.startLetter} onChange={(startLetter: DayLetter) => set({ ab: { ...ab, startLetter } })} options={[{ value: "A", label: "A day" }, { value: "B", label: "B day" }]} />
              </label>
            </div>
            <p className="text-sm font-bold" data-testid="ab-today">
              {todayLetter ? `Today is ${todayLetter === "A" ? "an" : "a"} ${todayLetter} day.` : isSchoolDay(today, noSchool) ? "Pick a school day above." : "Today isn't a school day."}
            </p>
            <p className="text-xs text-ink-soft">Set each period to Every day, A days or B days above.</p>
          </>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="font-extrabold">Alternate schedules</h3>
        <p className="text-xs text-ink-soft">Early release, testing, assemblies: a different set of bells on the dates you pick.</p>
        {alts.length > 0 && (
          <ul className="space-y-2">
            {alts.map((a) => (
              <AltEditor
                key={a.id}
                alt={a}
                abOn={ab.enabled}
                onChange={(next) => set({ alts: alts.map((x) => (x.id === a.id ? next : x)) })}
                onDelete={() => set({ alts: alts.filter((x) => x.id !== a.id) })}
              />
            ))}
          </ul>
        )}
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            set({
              alts: [...alts, { id: uid("alt"), name: alts.length ? `Schedule ${alts.length + 1}` : "Early Release", periods: c.periods.map((p) => ({ ...p, id: uid("p") })), dates: [] }],
            })
          }
        >
          <Copy size={14} /> Add alternate schedule (copies today’s bells)
        </Button>
      </section>

      <section className="space-y-2">
        <h3 className="flex items-center gap-1.5 font-extrabold">
          <CalendarOff size={16} /> No-school days
        </h3>
        <p className="text-xs text-ink-soft">Holidays and breaks: no bells, and A/B days skip right over them.</p>
        <DateChips dates={noSchool} label="No-school days" onRemove={(keys) => set({ noSchool: noSchool.filter((d) => !keys.includes(d)) })} />
        <DateAdder label="No-school" allowRange onAdd={(keys) => set({ noSchool: [...new Set([...noSchool, ...keys])].sort() })} />
      </section>

      <section className="space-y-3">
        <h3 className="font-extrabold">Bells and reminders</h3>
        <Field label="Transition reminder (minutes before; 0 = off)">
          <input type="number" min={0} max={30} className={inputCls} value={c.remindMinutes} onChange={(e) => set({ remindMinutes: Math.max(0, Math.min(30, Number(e.target.value) || 0)) })} />
        </Field>
        <Toggle checked={c.remindSound} onChange={(remindSound) => set({ remindSound })} label="Play a chime with transition reminders" />
        <Toggle checked={c.use24h} onChange={(use24h) => set({ use24h })} label="24-hour times" />
        <Toggle
          checked={c.autoClass !== false}
          onChange={(autoClass) => set({ autoClass })}
          label="Switch the Active Class automatically"
          description="When a period with a class starts, Sidekick changes the Active Class (your workspace stays the same)."
        />
        <Field label="When a period ends">
          <Segmented
            label="When a period ends"
            value={alert}
            onChange={(endAlert) => set({ endAlert })}
            options={[
              { value: "off", label: "Nothing" },
              { value: "sound", label: "Sound" },
              { value: "voice", label: "Voice" },
              { value: "both", label: "Both" },
            ]}
          />
        </Field>
        {(alert === "sound" || alert === "both") && (
          <Field label="End-of-period sound">
            <select className={inputCls} value={c.endSound ?? "bell"} onChange={(e) => set({ endSound: e.target.value as SoundId })}>
              {SOUNDS.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.emoji} {x.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        {(alert === "voice" || alert === "both") && (
          <Field label="Spoken message ({period} = period name)">
            <input className={inputCls} value={c.endText ?? ""} maxLength={200} onChange={(e) => set({ endText: e.target.value })} placeholder="{period} is over." />
          </Field>
        )}
        {alert !== "off" && (
          <Button variant="outline" size="sm" onClick={test}>
            <Volume2 size={14} /> Test it
          </Button>
        )}
      </section>
    </div>
  );
}

const ScheduleWidget: WidgetModule = { Body, Mini, Settings };
export default ScheduleWidget;
