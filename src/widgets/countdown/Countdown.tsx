"use client";
/** Countdown: days until tests, breaks, concerts and events, counted in school days or calendar days. */
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useConfig, useNow } from "@/store/hooks";
import { dayKey } from "@/lib/time";
import { daysBetween, formatDay, fromKey, schoolDaysBetween } from "@/lib/calendar";
import { uid } from "@/lib/ids";
import { Button, IconButton, Toggle, cx, inputCls } from "@/components/ui";
import { useNoSchoolDays } from "../schoolDays";
import type { WidgetModule, WidgetProps } from "../types";

export interface CountdownEvent {
  id: string;
  name: string;
  date: string;
  emoji: string;
}
export interface CountdownConfig {
  events: CountdownEvent[];
  /** Count school days (skip weekends and no-school days) instead of calendar days. */
  schoolDays: boolean;
}

/** Upcoming events (today included), soonest first. */
export function upcoming(events: CountdownEvent[], today: string): CountdownEvent[] {
  return events.filter((e) => fromKey(e.date) && daysBetween(today, e.date) >= 0).sort((a, b) => a.date.localeCompare(b.date));
}

export function daysLeft(e: CountdownEvent, today: string, schoolDays: boolean, noSchool: string[]): number {
  return schoolDays ? schoolDaysBetween(today, e.date, noSchool) : daysBetween(today, e.date);
}

function AddForm({ onAdd }: { onAdd: (e: CountdownEvent) => void }) {
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [emoji, setEmoji] = useState("🎯");
  return (
    <form
      className="flex flex-wrap items-end gap-1.5"
      onSubmit={(ev) => {
        ev.preventDefault();
        if (!name.trim() || !date) return;
        onAdd({ id: uid("cd"), name: name.trim().slice(0, 60), date, emoji: emoji || "🎯" });
        setName("");
        setDate("");
      }}
    >
      <input className={cx(inputCls, "!w-14 shrink-0 text-center")} value={emoji} maxLength={4} aria-label="Event emoji" onChange={(e) => setEmoji(e.target.value)} />
      <input className={cx(inputCls, "min-w-[8rem] flex-1")} value={name} maxLength={60} placeholder="Event, e.g. STAAR Reading" aria-label="Event name" onChange={(e) => setName(e.target.value)} />
      <input type="date" className={cx(inputCls, "min-w-[9rem] flex-1")} value={date} aria-label="Event date" onChange={(e) => setDate(e.target.value)} />
      <Button type="submit" size="sm" variant="accent" disabled={!name.trim() || !date}>
        <Plus size={14} /> Add
      </Button>
    </form>
  );
}

function Body({ id, view }: WidgetProps) {
  const [c, set] = useConfig<CountdownConfig>(id);
  useNow(60_000);
  const noSchool = useNoSchoolDays();
  const today = dayKey();
  const list = upcoming(c.events ?? [], today);
  const big = view === "expanded";
  const [adding, setAdding] = useState(false);
  const unit = (n: number) => (c.schoolDays ? (n === 1 ? "school day" : "school days") : n === 1 ? "day" : "days");
  const first = list[0];
  return (
    <div className="space-y-3">
      {first ? (
        <div className="rounded-2xl bg-soft p-3 text-center" data-testid="countdown-main">
          {daysBetween(today, first.date) === 0 ? (
            <p className={cx("pop-in font-black", big ? "text-5xl" : "text-2xl")}>
              {first.emoji} Today: {first.name}!
            </p>
          ) : (
            <>
              <p className={cx("big-digits font-black leading-none", big ? "text-8xl" : "text-6xl")} data-testid="countdown-days">
                {daysLeft(first, today, c.schoolDays, noSchool)}
              </p>
              <p className={cx("font-bold", big ? "text-3xl" : "text-lg")}>
                {unit(daysLeft(first, today, c.schoolDays, noSchool))} until {first.emoji} {first.name}
              </p>
              <p className="text-xs text-ink-soft">{formatDay(first.date, { weekday: "long", month: "long", day: "numeric" })}</p>
            </>
          )}
        </div>
      ) : (
        <p className="rounded-2xl bg-soft p-3 text-center text-sm text-ink-soft">Add a test, a break or a special day to count down to.</p>
      )}
      {list.length > 1 && (
        <ul className="space-y-1 text-sm">
          {list.slice(1, big ? 8 : 4).map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-2 rounded-lg bg-soft px-2 py-1">
              <span className="min-w-0 truncate font-bold">
                {e.emoji} {e.name}
              </span>
              <span className="shrink-0 tabular-nums">
                {daysLeft(e, today, c.schoolDays, noSchool)} {unit(daysLeft(e, today, c.schoolDays, noSchool))}
              </span>
            </li>
          ))}
        </ul>
      )}
      {adding || !first ? (
        <AddForm
          onAdd={(e) => {
            set({ events: [...(c.events ?? []), e] });
            setAdding(false);
          }}
        />
      ) : (
        <Button size="sm" variant="ghost" onClick={() => setAdding(true)}>
          <Plus size={14} /> Add a countdown
        </Button>
      )}
    </div>
  );
}

function Settings({ id }: { id: string }) {
  const [c, set] = useConfig<CountdownConfig>(id);
  const events = [...(c.events ?? [])].sort((a, b) => a.date.localeCompare(b.date));
  const update = (eid: string, patch: Partial<CountdownEvent>) => set({ events: (c.events ?? []).map((e) => (e.id === eid ? { ...e, ...patch } : e)) });
  return (
    <div className="space-y-3">
      <Toggle
        checked={c.schoolDays}
        onChange={(schoolDays) => set({ schoolDays })}
        label="Count school days"
        description="Skips weekends and the no-school days in your Schedule widget."
      />
      <ul className="space-y-2">
        {events.map((e) => (
          <li key={e.id} className="flex flex-wrap items-center gap-1.5 rounded-xl border-2 border-line p-2">
            <input className={cx(inputCls, "!w-14 shrink-0 text-center")} value={e.emoji} maxLength={4} aria-label={`${e.name} emoji`} onChange={(ev) => update(e.id, { emoji: ev.target.value })} />
            <input className={cx(inputCls, "min-w-[8rem] flex-1")} value={e.name} maxLength={60} aria-label="Event name" onChange={(ev) => update(e.id, { name: ev.target.value })} />
            <input type="date" className={cx(inputCls, "min-w-[9rem] flex-1")} value={e.date} aria-label={`${e.name} date`} onChange={(ev) => update(e.id, { date: ev.target.value })} />
            <IconButton label={`Delete ${e.name}`} onClick={() => set({ events: (c.events ?? []).filter((x) => x.id !== e.id) })}>
              <Trash2 size={16} />
            </IconButton>
          </li>
        ))}
      </ul>
      <AddForm onAdd={(e) => set({ events: [...(c.events ?? []), e] })} />
    </div>
  );
}

function Mini({ id }: { id: string }) {
  const [c] = useConfig<CountdownConfig>(id);
  const noSchool = useNoSchoolDays();
  const today = dayKey();
  const first = upcoming(c.events ?? [], today)[0];
  return <span className="text-xs font-bold">{first ? `${daysLeft(first, today, c.schoolDays, noSchool)}d` : "—"}</span>;
}

const CountdownWidget: WidgetModule = { Body, Settings, Mini };
export default CountdownWidget;
