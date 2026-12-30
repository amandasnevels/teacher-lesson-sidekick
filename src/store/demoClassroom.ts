/**
 * The Demo Classroom: a ready-to-explore session with a made-up class and the planning and
 * community tools filled in. Every name is fictional (DEMO_NAMES); dates are relative to today
 * so the demo always looks current. Nothing here is personal data.
 */
import type { ClassRoom, PersistedState, WidgetInstance, WidgetType, Workspace } from "@/lib/types";
import { uid } from "@/lib/ids";
import { dayKey } from "@/lib/time";
import { addDays, expandRange, fromKey, isSchoolDay } from "@/lib/calendar";
import { DEMO_NAMES, createDefaultState, makeInstance } from "./defaults";
import { ensureAllRequired } from "./workspaceLogic";

const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Bell times placed around the current time, so "Now" and the countdown show something real. */
function demoPeriods(now: Date, classId: string) {
  const plan: [string, number, ("A" | "B")?][] = [
    ["Homeroom", 20],
    ["Reading", 50, "A"],
    ["Science", 50, "B"],
    ["Math", 50],
    ["Lunch", 30],
    ["Writing", 45],
    ["Specials", 45],
  ];
  // Reading and Science share a slot (A/B days), so the day is one 50-minute block shorter.
  const total = plan.reduce((a, [, m, d]) => a + (d === "B" ? 0 : m), 0) + 5 * 5;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  let t = Math.max(0, Math.min(Math.floor((nowMin - 25) / 5) * 5, 23 * 60 + 55 - total));
  const periods = [];
  let slotStart = t;
  for (const [name, mins, days] of plan) {
    if (days === "B") {
      periods.push({ id: uid("p"), name, start: hm(slotStart), end: hm(slotStart + mins), days, classId });
      continue;
    }
    slotStart = t;
    periods.push({ id: uid("p"), name, start: hm(t), end: hm(t + mins), ...(days ? { days } : {}), classId });
    t += mins + 5;
  }
  return periods;
}

/** The most recent school day on or before today. */
function lastSchoolDay(today: string): string {
  let k = today;
  for (let i = 0; i < 7 && !isSchoolDay(k); i++) k = addDays(k, -1);
  return k;
}

function nextWeekday(today: string, weekday: number): string {
  const d = fromKey(today)!;
  return addDays(today, ((weekday - d.getDay() + 7) % 7) || 7);
}

export function demoClassroomState(prefs?: Partial<PersistedState["prefs"]>, now = new Date()): PersistedState {
  const base = createDefaultState();
  const today = dayKey(now);
  const cls: ClassRoom = {
    id: uid("c"),
    name: "Demo Class · 3rd Grade",
    students: DEMO_NAMES.map((name) => ({ id: uid("s"), name })),
    groups: [],
    defaultWorkspaceId: null,
  };
  const ws: Workspace = { id: uid("ws"), name: "Demo Classroom", widgetIds: [], kind: "custom" };
  const widgets: Record<string, WidgetInstance> = {};
  const add = (type: WidgetType, w: number, config?: Record<string, unknown>) => {
    const inst = makeInstance(type, ws.id, { w, ...(config ? { config } : {}) });
    widgets[inst.id] = inst;
    ws.widgetIds.push(inst.id);
  };
  const st = (i: number) => cls.students[i];

  add("schedule", 2, {
    periods: demoPeriods(now, cls.id),
    autoClass: false,
    ab: { enabled: true, start: lastSchoolDay(today), startLetter: "A" },
    alts: [
      {
        id: uid("alt"),
        name: "Early Release",
        periods: [
          { id: uid("p"), name: "Homeroom", start: "08:00", end: "08:15" },
          { id: uid("p"), name: "Reading", start: "08:15", end: "09:30" },
          { id: uid("p"), name: "Math", start: "09:35", end: "10:50" },
          { id: uid("p"), name: "Lunch & Dismissal", start: "10:55", end: "12:00" },
        ],
        dates: [nextWeekday(today, 3)],
      },
    ],
    noSchool: expandRange(addDays(today, 21), addDays(today, 25)),
  });
  add("lessonflow", 2);
  add("countdown", 1, {
    schoolDays: true,
    events: [
      { id: uid("cd"), name: "Field Trip", date: addDays(today, 6), emoji: "🚌" },
      { id: uid("cd"), name: "Science Fair", date: addDays(today, 13), emoji: "🔬" },
      { id: uid("cd"), name: "STAAR Practice Test", date: addDays(today, 27), emoji: "📝" },
      { id: uid("cd"), name: "Spring Break", date: addDays(today, 70), emoji: "🌴" },
    ],
  });
  add("celebrate", 2, {
    party: false,
    byClass: {
      [cls.id]: {
        star: { name: st(0).name, reason: "For helping a classmate without being asked", since: today },
        birthdays: [0, 2, 5].map((offset, i) => {
          const d = fromKey(addDays(today, offset))!;
          return { id: uid("bd"), name: st(i + 1).name, month: d.getMonth() + 1, day: d.getDate() };
        }),
      },
    },
  });
  add("jobs", 2, { rotate: "weekly", byClass: { [cls.id]: { anchor: today, offset: 0 } } });
  add("exitticket", 2, { checkOff: true });
  add("packup", 2);
  add("picker", 1);

  const state: PersistedState = {
    ...base,
    prefs: { ...base.prefs, ...(prefs ?? {}) },
    classes: [cls],
    activeClassId: cls.id,
    workspaces: [ws],
    activeWorkspaceId: ws.id,
    widgets,
    sessions: {},
    dock: base.dock.filter((d) => d.kind !== "widget"),
  };
  return ensureAllRequired(state);
}
