import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { add, addClassWith, resetStore, S } from "@/test-utils";
import { addDays, dayLetter, expandRange, groupRanges, schoolDaysBetween } from "@/lib/calendar";
import { todaysSchedule, type Period } from "@/lib/schedule";
import { dayKey } from "@/lib/time";
import { DEFINITIONS } from "./definitions";
import { daysLeft, upcoming } from "./countdown/Countdown";
import Countdown from "./countdown/Countdown";
import Jobs, { assignments, rotationShift } from "./jobs/Jobs";
import ExitTicket from "./exitticket/ExitTicket";
import PackUp from "./packup/PackUp";
import Celebrate, { upcomingBirthdays } from "./celebrate/Celebrate";
import LessonFlow from "./lessonflow/LessonFlow";
import { onTimeUp, startAt, totalRemaining, type FlowConfig } from "./lessonflow/flowLogic";

beforeEach(() => resetStore());

// Mon 2026-11-23 … Fri 2026-11-27 (Thanksgiving week), Mon 2026-11-30.
describe("school calendar", () => {
  it("counts school days, skipping weekends and no-school days, in both directions", () => {
    expect(schoolDaysBetween("2026-11-20", "2026-11-23")).toBe(1); // Fri → Mon
    expect(schoolDaysBetween("2026-11-23", "2026-11-30", expandRange("2026-11-25", "2026-11-27"))).toBe(2); // Tue, Mon
    expect(schoolDaysBetween("2026-11-30", "2026-11-23", expandRange("2026-11-25", "2026-11-27"))).toBe(-2);
  });
  it("alternates A and B days over weekends and holidays", () => {
    const rot = { enabled: true, start: "2026-11-23", startLetter: "A" as const };
    const off = expandRange("2026-11-25", "2026-11-27");
    expect(dayLetter(rot, "2026-11-23", off)).toBe("A");
    expect(dayLetter(rot, "2026-11-24", off)).toBe("B");
    expect(dayLetter(rot, "2026-11-25", off)).toBeNull(); // holiday
    expect(dayLetter(rot, "2026-11-28", off)).toBeNull(); // Saturday
    expect(dayLetter(rot, "2026-11-30", off)).toBe("A");
    expect(dayLetter(rot, "2026-11-20", off)).toBe("B"); // the Friday before
  });
  it("groups dates into ranges", () => {
    expect(groupRanges(["2026-12-23", "2026-12-21", "2026-12-22", "2027-01-04"])).toEqual([
      { from: "2026-12-21", to: "2026-12-23" },
      { from: "2027-01-04", to: "2027-01-04" },
    ]);
  });
});

describe("Schedule: A/B days, alternate schedules and no-school days", () => {
  const periods: Period[] = [
    { id: "p1", name: "Homeroom", start: "08:00", end: "08:20" },
    { id: "p2", name: "Art", start: "08:20", end: "09:00", days: "A" },
    { id: "p3", name: "Music", start: "08:20", end: "09:00", days: "B" },
  ];
  const cfg = {
    periods,
    ab: { enabled: true, start: "2026-11-23", startLetter: "A" as const },
    alts: [{ id: "e", name: "Early Release", periods: [{ id: "e1", name: "Short day", start: "08:00", end: "12:00" }], dates: ["2026-11-24"] }],
    noSchool: expandRange("2026-11-25", "2026-11-27"),
  };
  it("picks the right bells for each day", () => {
    expect(todaysSchedule(cfg, "2026-11-23").periods.map((p) => p.name)).toEqual(["Homeroom", "Art"]);
    const tue = todaysSchedule(cfg, "2026-11-24");
    expect(tue.alt?.name).toBe("Early Release");
    expect(tue.letter).toBe("B");
    expect(tue.periods.map((p) => p.name)).toEqual(["Short day"]);
    expect(todaysSchedule(cfg, "2026-11-26")).toMatchObject({ noSchool: true, periods: [] });
    expect(todaysSchedule(cfg, "2026-11-30").periods.map((p) => p.name)).toEqual(["Homeroom", "Art"]);
    // A/B off: every period, every day (old behavior kept).
    expect(todaysSchedule({ periods }, "2026-11-28").periods).toHaveLength(3);
  });
});

describe("Countdown", () => {
  it("shows the next event in school days or calendar days, and skips past ones", () => {
    const today = dayKey();
    const events = [
      { id: "a", name: "Old", date: addDays(today, -3), emoji: "📌" },
      { id: "b", name: "STAAR", date: addDays(today, 10), emoji: "📝" },
      { id: "c", name: "Field trip", date: addDays(today, 4), emoji: "🚌" },
    ];
    expect(upcoming(events, today).map((e) => e.name)).toEqual(["Field trip", "STAAR"]);
    expect(daysLeft(events[1], today, false, [])).toBe(10);
    const id = add("countdown", { events, schoolDays: false });
    render(<Countdown.Body id={id} view="normal" size="M" />);
    expect(screen.getByTestId("countdown-days")).toHaveTextContent("4");
    expect(screen.getByTestId("countdown-main")).toHaveTextContent("Field trip");
  });
});

describe("Class Jobs", () => {
  it("rotates through the roster: by hand, daily on school days and weekly on Mondays", () => {
    const jobs = [
      { id: "j1", name: "Line Leader", emoji: "🚶" },
      { id: "j2", name: "Door Holder", emoji: "🚪" },
    ];
    const st = { offset: 0, anchor: "2026-11-20" }; // a Friday
    expect(rotationShift({ rotate: "manual" }, st, "2026-11-30", [])).toBe(0);
    expect(rotationShift({ rotate: "daily" }, st, "2026-11-30", expandRange("2026-11-25", "2026-11-27"))).toBe(3); // Mon, Tue, next Mon
    expect(rotationShift({ rotate: "weekly" }, st, "2026-11-30", [])).toBe(2);
    expect(assignments(jobs, ["Ann", "Ben", "Cy"], 2).map((a) => a.student)).toEqual(["Cy", "Ann"]);
  });
  it("shows the chart for the active class and rotates on tap", () => {
    const cid = addClassWith("P1", ["Ann", "Ben", "Cy"]);
    S().setActiveClass(cid);
    const id = add("jobs", { ...DEFINITIONS.jobs.defaultConfig(), rotate: "manual" });
    render(<Jobs.Body id={id} view="normal" size="M" />);
    expect(screen.getAllByTestId("job-student")[0]).toHaveTextContent("Ann");
    fireEvent.click(screen.getByRole("button", { name: /Rotate now/ }));
    expect(screen.getAllByTestId("job-student")[0]).toHaveTextContent("Ben");
    // A favorite never carries class rotation data.
    expect(DEFINITIONS.jobs.favoriteConfig!(S().widgets[id].config).byClass).toEqual({});
  });
});

describe("Exit Ticket", () => {
  it("counts taps and starts a new ticket", () => {
    const id = add("exitticket", DEFINITIONS.exitticket.defaultConfig());
    render(<ExitTicket.Body id={id} view="normal" size="M" />);
    fireEvent.click(screen.getByRole("button", { name: /^Got it/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Got it/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Not yet/ }));
    expect(screen.getByTestId("exit-count-2")).toHaveTextContent("2");
    expect(screen.getByTestId("exit-total")).toHaveTextContent("3 answers");
  });
});

describe("Pack-Up Check", () => {
  it("celebrates when every step is checked", () => {
    const id = add("packup", DEFINITIONS.packup.defaultConfig());
    render(<PackUp.Body id={id} view="normal" size="M" />);
    const steps = (S().widgets[id].config.steps as { text: string }[]).map((s) => s.text);
    for (const t of steps) fireEvent.click(screen.getByRole("button", { name: new RegExp(t) }));
    expect(screen.getByTestId("packup-done")).toHaveTextContent("All packed up");
  });
});

describe("Star Student & Birthdays", () => {
  it("finds today's and this week's birthdays, Feb 29 on Feb 28 in other years", () => {
    const list = [
      { id: "1", name: "Ann", month: 3, day: 5 },
      { id: "2", name: "Ben", month: 3, day: 8 },
      { id: "3", name: "Leap", month: 2, day: 29 },
    ];
    const r = upcomingBirthdays(list, new Date(2027, 2, 5));
    expect(r.map((x) => [x.b.name, x.inDays])).toEqual([["Ann", 0], ["Ben", 3]]);
    expect(upcomingBirthdays(list, new Date(2027, 1, 28), 0).map((x) => x.b.name)).toEqual(["Leap"]);
  });
  it("shows the birthday banner and Star Student, and never shares them", () => {
    const now = new Date();
    const cid = addClassWith("P1", ["Ann"]);
    S().setActiveClass(cid);
    const id = add("celebrate", { party: false, byClass: { [cid]: { star: { name: "Ann", reason: "Kindness", since: dayKey() }, birthdays: [{ id: "b", name: "Ann", month: now.getMonth() + 1, day: now.getDate() }] } } });
    render(<Celebrate.Body id={id} view="normal" size="M" />);
    expect(screen.getByTestId("birthday-banner")).toHaveTextContent("Happy Birthday, Ann!");
    expect(screen.getByTestId("star-name")).toHaveTextContent("Ann");
    expect(DEFINITIONS.celebrate.favoriteConfig!(S().widgets[id].config).byClass).toEqual({});
  });
});

describe("Lesson Flow", () => {
  const cfg: FlowConfig = {
    steps: [
      { id: "a", title: "Warm-up", minutes: 5 },
      { id: "b", title: "Lesson", minutes: 10 },
      { id: "c", title: "Exit", minutes: 5 },
    ],
    autoAdvance: true,
    announce: false,
  };
  it("advances on time, catches up after a sleeping tab, and waits when auto-advance is off", () => {
    const s = startAt(cfg, 0, 0);
    expect(totalRemaining(s, cfg, 0)).toBe(20 * 60_000);
    expect(onTimeUp(s, cfg, 5 * 60_000).session).toMatchObject({ index: 1, status: "running", endAt: 15 * 60_000 });
    expect(onTimeUp(s, cfg, 16 * 60_000).session).toMatchObject({ index: 2, endAt: 20 * 60_000 });
    expect(onTimeUp(s, cfg, 21 * 60_000).event).toBe("done");
    expect(onTimeUp(s, { ...cfg, autoAdvance: false }, 5 * 60_000).session.status).toBe("waiting");
  });
  it("starts and shows the current step", () => {
    const id = add("lessonflow", DEFINITIONS.lessonflow.defaultConfig());
    render(<LessonFlow.Body id={id} view="normal" size="M" />);
    fireEvent.click(screen.getByRole("button", { name: /Start lesson/ }));
    expect(screen.getByTestId("flow-current")).toHaveTextContent("Warm-up");
    fireEvent.click(screen.getByRole("button", { name: /^Next/ }));
    expect(screen.getByTestId("flow-current")).toHaveTextContent("Mini-lesson");
  });
});

import Schedule from "./schedule/Schedule";
describe("Schedule settings", () => {
  it("turns on A/B days and adds an alternate schedule and a no-school day", () => {
    const id = add("schedule", DEFINITIONS.schedule.defaultConfig());
    const ScheduleSettings = Schedule.Settings!;
    render(<ScheduleSettings id={id} />);
    fireEvent.click(screen.getByRole("switch", { name: /A\/B day rotation/ }));
    expect(S().widgets[id].config.ab).toMatchObject({ enabled: true });
    expect(screen.getByTestId("ab-today")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Add alternate schedule/ }));
    expect((S().widgets[id].config.alts as unknown[]).length).toBe(1);
    const addButtons = screen.getAllByRole("button", { name: /^Add$/ });
    fireEvent.click(addButtons[addButtons.length - 1]);
    expect((S().widgets[id].config.noSchool as string[]).length).toBe(1);
  });
});

import { demoClassroomState } from "@/store/demoClassroom";
describe("Demo Classroom", () => {
  it("builds a made-up class with every planning and community tool filled in", () => {
    const st = demoClassroomState(undefined, new Date(2026, 11, 2, 10, 0)); // a Wednesday, 10:00
    expect(st.classes[0].students).toHaveLength(18);
    expect(st.activeClassId).toBe(st.classes[0].id);
    const types = st.workspaces[0].widgetIds.map((i) => st.widgets[i].type);
    for (const t of ["schedule", "lessonflow", "countdown", "celebrate", "jobs", "exitticket", "packup"]) expect(types).toContain(t);
    const sched = Object.values(st.widgets).find((w) => w.type === "schedule")!.config as never;
    const today = todaysSchedule(sched, "2026-12-02");
    expect(today.letter).toBe("A");
    expect(today.periods.some((p) => p.name === "Reading")).toBe(true);
    expect(today.periods.some((p) => p.name === "Science")).toBe(false);
    const cel = Object.values(st.widgets).find((w) => w.type === "celebrate")!.config.byClass as Record<string, { birthdays: { month: number; day: number }[] }>;
    expect(cel[st.classes[0].id].birthdays[0]).toMatchObject({ month: 12, day: 2 });
  });
});
