"use client";
/**
 * Class Jobs: a job chart that rotates through the roster by hand, every school day or every
 * Monday. Each class keeps its own rotation. Assignments are computed (never stored), so they
 * stay correct even if Sidekick was closed for a week.
 */
import { useEffect } from "react";
import { Plus, RotateCw, Trash2 } from "lucide-react";
import { useActiveClass, useConfig, useNow } from "@/store/hooks";
import { dayKey } from "@/lib/time";
import { addDays, daysBetween, fromKey, schoolDaysBetween } from "@/lib/calendar";
import { uid } from "@/lib/ids";
import { Button, IconButton, Segmented, cx, inputCls } from "@/components/ui";
import { RosterGate } from "../RosterGate";
import { useNoSchoolDays } from "../schoolDays";
import type { WidgetModule, WidgetProps } from "../types";

export interface Job {
  id: string;
  name: string;
  emoji: string;
}
export interface JobsConfig {
  jobs: Job[];
  rotate: "manual" | "daily" | "weekly";
  /** Per class: extra turns from "Rotate now", counted from the anchor date. */
  byClass?: Record<string, { offset: number; anchor: string }>;
}


const mondayOf = (key: string) => {
  const d = fromKey(key);
  if (!d) return key;
  return addDays(key, -((d.getDay() + 6) % 7));
};

/** How many turns the chart has moved for this class by `today`. */
export function rotationShift(c: Pick<JobsConfig, "rotate">, state: { offset: number; anchor: string } | undefined, today: string, noSchool: string[]): number {
  if (!state) return 0;
  let auto = 0;
  if (c.rotate === "daily") auto = Math.max(0, schoolDaysBetween(state.anchor, today, noSchool));
  if (c.rotate === "weekly") auto = Math.max(0, Math.floor(daysBetween(mondayOf(state.anchor), mondayOf(today)) / 7));
  return state.offset + auto;
}

/** Job i goes to student (i + shift) mod n. */
export function assignments<T>(jobs: Job[], students: T[], shift: number): { job: Job; student: T | null }[] {
  const n = students.length;
  return jobs.map((job, i) => ({ job, student: n ? students[(((i + shift) % n) + n) % n] : null }));
}

function Body({ id, view }: WidgetProps) {
  return (
    <RosterGate>
      <Inner id={id} big={view === "expanded"} />
    </RosterGate>
  );
}

function Inner({ id, big }: { id: string; big: boolean }) {
  const [c, set] = useConfig<JobsConfig>(id);
  const cls = useActiveClass()!;
  useNow(60_000);
  const noSchool = useNoSchoolDays();
  const today = dayKey();
  const state = c.byClass?.[cls.id];
  const shift = rotationShift(c, state, today, noSchool);
  const rows = assignments(c.jobs ?? [], cls.students, shift);
  const bump = (d: number) =>
    set({ byClass: { ...(c.byClass ?? {}), [cls.id]: { anchor: state?.anchor ?? today, offset: (state?.offset ?? 0) + d } } });
  // Start this class's rotation the first time the chart is shown.
  const needsStart = !state && cls.students.length > 0;
  useEffect(() => {
    if (needsStart) set({ byClass: { ...(c.byClass ?? {}), [cls.id]: { anchor: dayKey(), offset: 0 } } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsStart, cls.id]);
  return (
    <div className="space-y-3">
      {rows.length === 0 ? (
        <p className="text-sm text-ink-soft">Add jobs in More Settings.</p>
      ) : (
        <ul className={cx("grid gap-2", big ? "grid-cols-[repeat(auto-fill,minmax(220px,1fr))]" : "grid-cols-[repeat(auto-fill,minmax(150px,1fr))]")} data-testid="job-list">
          {rows.map(({ job, student }) => (
            <li key={job.id} className="flex items-center gap-2 rounded-xl bg-soft p-2">
              <span className={cx("shrink-0", big ? "text-4xl" : "text-2xl")} aria-hidden>
                {job.emoji}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-xs font-black uppercase tracking-wide text-ink-soft">{job.name}</span>
                <span className={cx("block truncate font-black", big ? "text-2xl" : "text-base")} data-testid="job-student">
                  {student?.name ?? "—"}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="accent" onClick={() => bump(1)}>
          <RotateCw size={14} /> Rotate now
        </Button>
        <Button size="sm" variant="ghost" onClick={() => bump(-1)}>
          Undo rotate
        </Button>
        <span className="text-xs text-ink-soft">
          {c.rotate === "daily" ? "Rotates every school day" : c.rotate === "weekly" ? "Rotates every Monday" : "Rotates when you tap Rotate"}
        </span>
      </div>
    </div>
  );
}

function Settings({ id }: { id: string }) {
  const [c, set] = useConfig<JobsConfig>(id);
  const jobs = c.jobs ?? [];
  const update = (jid: string, patch: Partial<Job>) => set({ jobs: jobs.map((j) => (j.id === jid ? { ...j, ...patch } : j)) });
  return (
    <div className="space-y-3">
      <Segmented
        label="Rotation"
        value={c.rotate}
        onChange={(rotate) => set({ rotate })}
        options={[
          { value: "manual", label: "By hand" },
          { value: "daily", label: "Every school day" },
          { value: "weekly", label: "Every Monday" },
        ]}
      />
      <ul className="space-y-1.5">
        {jobs.map((j) => (
          <li key={j.id} className="flex items-center gap-1.5">
            <input className={cx(inputCls, "!w-14 shrink-0 text-center")} value={j.emoji} maxLength={4} aria-label={`${j.name} emoji`} onChange={(e) => update(j.id, { emoji: e.target.value })} />
            <input className={inputCls} value={j.name} maxLength={40} aria-label="Job name" onChange={(e) => update(j.id, { name: e.target.value })} />
            <IconButton label={`Delete ${j.name}`} onClick={() => set({ jobs: jobs.filter((x) => x.id !== j.id) })}>
              <Trash2 size={16} />
            </IconButton>
          </li>
        ))}
      </ul>
      <Button size="sm" variant="outline" onClick={() => set({ jobs: [...jobs, { id: uid("job"), name: "New job", emoji: "⭐" }] })}>
        <Plus size={14} /> Add job
      </Button>
      <p className="text-xs text-ink-soft">Each class rotates on its own. Jobs go to students in roster order.</p>
    </div>
  );
}

const JobsWidget: WidgetModule = { Body, Settings };
export default JobsWidget;
