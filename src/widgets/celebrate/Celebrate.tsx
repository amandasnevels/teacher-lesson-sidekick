"use client";
/**
 * Star Student & Birthdays: a Star Student of the week with the reason, and birthday banners on
 * the day. Each class keeps its own. Birthdays are month and day only, stay on this computer and
 * are never saved to an account or shared pack.
 */
import { useEffect, useRef, useState } from "react";
import { Cake, Plus, Star, Trash2 } from "lucide-react";
import { useActiveClass, useConfig, useNow } from "@/store/hooks";
import { playEffect } from "@/lib/audio";
import { dayKey } from "@/lib/time";
import { uid } from "@/lib/ids";
import { Button, Confetti, IconButton, Modal, Toggle, cx, inputCls } from "@/components/ui";
import type { WidgetModule, WidgetProps } from "../types";

export interface Birthday {
  id: string;
  name: string;
  month: number; // 1–12
  day: number; // 1–31
}
export interface StarStudent {
  name: string;
  reason: string;
  since: string;
}
export interface CelebrateConfig {
  byClass?: Record<string, { star?: StarStudent | null; birthdays?: Birthday[] }>;
  /** Play a fanfare and confetti on birthdays. */
  party: boolean;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const NO_CLASS = "_none";

/** Birthdays in the next `days` days (0 = today), soonest first. Feb 29 counts on Feb 28 in other years. */
export function upcomingBirthdays(list: Birthday[], today: Date, days = 7): { b: Birthday; inDays: number }[] {
  const out: { b: Birthday; inDays: number }[] = [];
  for (let i = 0; i <= days; i++) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i, 12);
    const leap = new Date(d.getFullYear(), 1, 29).getMonth() === 1;
    for (const b of list) {
      const month = b.month === 2 && b.day === 29 && !leap ? 2 : b.month;
      const day = b.month === 2 && b.day === 29 && !leap ? 28 : b.day;
      if (d.getMonth() + 1 === month && d.getDate() === day) out.push({ b, inDays: i });
    }
  }
  return out;
}

function Body({ id, view }: WidgetProps) {
  const [c, set] = useConfig<CelebrateConfig>(id);
  const cls = useActiveClass();
  useNow(60_000);
  const key = cls?.id ?? NO_CLASS;
  const data = c.byClass?.[key] ?? {};
  const birthdays = data.birthdays ?? [];
  const upcoming = upcomingBirthdays(birthdays, new Date());
  const todays = upcoming.filter((u) => u.inDays === 0);
  const soon = upcoming.filter((u) => u.inDays > 0);
  const big = view === "expanded";
  const [editing, setEditing] = useState<null | "star" | "birthdays">(null);
  const [burst, setBurst] = useState(0);
  const partied = useRef<string>("");

  const save = (patch: { star?: StarStudent | null; birthdays?: Birthday[] }) => set({ byClass: { ...(c.byClass ?? {}), [key]: { ...data, ...patch } } });

  // Celebrate today's birthdays once per class per day.
  const partyKey = todays.length ? `${key}:${dayKey()}` : "";
  useEffect(() => {
    if (partyKey && partied.current !== partyKey) {
      partied.current = partyKey;
      setBurst((b) => b + 1);
      if (c.party) playEffect("fanfare");
    }
  }, [partyKey, c.party]);

  return (
    <div className="relative space-y-3">
      <Confetti burst={burst} />
      {todays.length > 0 && (
        <div className="pop-in rounded-2xl bg-[#ffe8f3] p-3 text-center text-[#7a1f4f]" data-testid="birthday-banner">
          <p className={big ? "text-6xl" : "text-4xl"} aria-hidden>
            🎂🎈
          </p>
          <p className={cx("font-black", big ? "text-4xl" : "text-xl")}>Happy Birthday, {todays.map((t) => t.b.name).join(" & ")}!</p>
        </div>
      )}
      <div className="rounded-2xl bg-[#fff6d6] p-3 text-center text-[#5c4300]" data-testid="star-card">
        <p className="text-xs font-black uppercase tracking-wide">⭐ Star Student</p>
        {data.star?.name ? (
          <>
            <p className={cx("font-black", big ? "text-5xl" : "text-2xl")} data-testid="star-name">
              {data.star.name}
            </p>
            {data.star.reason && <p className={cx("font-semibold", big ? "text-2xl" : "text-sm")}>{data.star.reason}</p>}
          </>
        ) : (
          <p className="text-sm font-semibold">Choose this week’s Star Student.</p>
        )}
      </div>
      {soon.length > 0 && (
        <ul className="space-y-1 text-sm" aria-label="Birthdays this week">
          {soon.map(({ b, inDays }) => (
            <li key={b.id} className="flex items-center justify-between gap-2 rounded-lg bg-soft px-2 py-1">
              <span className="truncate font-bold">🎂 {b.name}</span>
              <span className="shrink-0 text-ink-soft">{inDays === 1 ? "tomorrow" : `in ${inDays} days`}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" variant="accent" onClick={() => setEditing("star")}>
          <Star size={14} /> {data.star?.name ? "Change Star Student" : "Choose Star Student"}
        </Button>
        <Button size="sm" variant="outline" onClick={() => setEditing("birthdays")}>
          <Cake size={14} /> Birthdays ({birthdays.length})
        </Button>
      </div>
      {editing === "star" && (
        <StarDialog
          initial={data.star ?? null}
          students={cls?.students.map((s) => s.name) ?? []}
          onClose={() => setEditing(null)}
          onSave={(star) => {
            save({ star });
            setEditing(null);
            if (star) setBurst((b) => b + 1);
          }}
        />
      )}
      {editing === "birthdays" && (
        <BirthdayDialog list={birthdays} students={cls?.students.map((s) => s.name) ?? []} onClose={() => setEditing(null)} onChange={(list) => save({ birthdays: list })} />
      )}
    </div>
  );
}

function StarDialog({ initial, students, onSave, onClose }: { initial: StarStudent | null; students: string[]; onSave: (s: StarStudent | null) => void; onClose: () => void }) {
  const [name, setName] = useState(initial?.name ?? "");
  const [reason, setReason] = useState(initial?.reason ?? "");
  return (
    <Modal
      open
      onClose={onClose}
      title="Star Student"
      footer={
        <>
          {initial?.name && (
            <Button variant="ghost" onClick={() => onSave(null)}>
              Clear
            </Button>
          )}
          <Button variant="primary" disabled={!name.trim()} onClick={() => onSave({ name: name.trim().slice(0, 60), reason: reason.trim().slice(0, 140), since: dayKey() })}>
            Celebrate!
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {students.length > 0 && (
          <ul className="flex max-h-40 flex-wrap gap-1 overflow-y-auto" aria-label="Students">
            {students.map((n) => (
              <li key={n}>
                <button type="button" aria-pressed={name === n} onClick={() => setName(n)} className={cx("min-h-8 rounded-full px-2.5 text-sm font-bold", name === n ? "bg-accent text-on-accent" : "bg-soft")}>
                  {n}
                </button>
              </li>
            ))}
          </ul>
        )}
        <label className="block space-y-1">
          <span className="text-sm font-bold">Name</span>
          <input className={inputCls} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-bold">Why (shown on the board)</span>
          <input className={inputCls} value={reason} maxLength={140} placeholder="For helping a classmate without being asked" onChange={(e) => setReason(e.target.value)} />
        </label>
      </div>
    </Modal>
  );
}

function BirthdayDialog({ list, students, onChange, onClose }: { list: Birthday[]; students: string[]; onChange: (l: Birthday[]) => void; onClose: () => void }) {
  const [name, setName] = useState("");
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [day, setDay] = useState(1);
  const sorted = [...list].sort((a, b) => a.month - b.month || a.day - b.day);
  return (
    <Modal open onClose={onClose} title="Birthdays" footer={<Button variant="primary" onClick={onClose}>Done</Button>}>
      <div className="space-y-3">
        <form
          className="flex flex-wrap items-end gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            onChange([...list, { id: uid("bd"), name: name.trim().slice(0, 60), month, day: Math.max(1, Math.min(31, day)) }]);
            setName("");
          }}
        >
          <label className="min-w-[8rem] flex-1 space-y-0.5 text-xs font-bold">
            Name
            <input className={inputCls} list="celebrate-students" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} aria-label="Birthday name" />
            <datalist id="celebrate-students">
              {students.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          </label>
          <label className="space-y-0.5 text-xs font-bold">
            Month
            <select className={inputCls} value={month} onChange={(e) => setMonth(Number(e.target.value))} aria-label="Birthday month">
              {MONTHS.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              ))}
            </select>
          </label>
          <label className="w-20 space-y-0.5 text-xs font-bold">
            Day
            <input type="number" min={1} max={31} className={inputCls} value={day} onChange={(e) => setDay(Number(e.target.value) || 1)} aria-label="Birthday day" />
          </label>
          <Button type="submit" size="sm" variant="accent" disabled={!name.trim()}>
            <Plus size={14} /> Add
          </Button>
        </form>
        <ul className="space-y-1">
          {sorted.map((b) => (
            <li key={b.id} className="flex items-center justify-between gap-2 rounded-lg bg-soft px-2 py-1 text-sm">
              <span className="font-bold">{b.name}</span>
              <span className="flex items-center gap-1">
                {MONTHS[b.month - 1]} {b.day}
                <IconButton size="sm" label={`Remove ${b.name}`} onClick={() => onChange(list.filter((x) => x.id !== b.id))}>
                  <Trash2 size={14} />
                </IconButton>
              </span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-ink-soft">Only month and day are kept, on this computer. Birthdays are never saved to your account or included in shared workspaces.</p>
      </div>
    </Modal>
  );
}

function Settings({ id }: { id: string }) {
  const [c, set] = useConfig<CelebrateConfig>(id);
  return <Toggle checked={c.party} onChange={(party) => set({ party })} label="Fanfare on birthdays" description="Plays a trumpet ta-da with the confetti when a birthday banner appears." />;
}

const CelebrateWidget: WidgetModule = { Body, Settings };
export default CelebrateWidget;
