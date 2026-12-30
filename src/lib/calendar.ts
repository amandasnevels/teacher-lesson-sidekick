/**
 * School-calendar helpers: day keys (YYYY-MM-DD, local time), school days, A/B day rotation and
 * countdowns. Pure functions so they're easy to test.
 */
import { dayKey } from "./time";

export type DayLetter = "A" | "B";

export interface AbRotation {
  enabled: boolean;
  /** A school day whose letter is known. */
  start: string;
  startLetter: DayLetter;
}

const DAY_MS = 86_400_000;

/** A day key → a Date at local noon (noon avoids daylight-saving edge cases). */
export function fromKey(key: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key ?? "");
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
  return Number.isNaN(d.getTime()) ? null : d;
}

export const isWeekend = (key: string) => {
  const d = fromKey(key);
  return !!d && (d.getDay() === 0 || d.getDay() === 6);
};

export function isSchoolDay(key: string, noSchool: readonly string[] = []): boolean {
  return !!fromKey(key) && !isWeekend(key) && !noSchool.includes(key);
}

export function addDays(key: string, n: number): string {
  const d = fromKey(key);
  if (!d) return key;
  return dayKey(new Date(d.getTime() + n * DAY_MS));
}

/** Calendar days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  const a = fromKey(from);
  const b = fromKey(to);
  if (!a || !b) return 0;
  return Math.round((b.getTime() - a.getTime()) / DAY_MS);
}

/** School days after `from` up to and including `to` (negative when `to` is earlier). */
export function schoolDaysBetween(from: string, to: string, noSchool: readonly string[] = []): number {
  const span = daysBetween(from, to);
  if (span === 0) return 0;
  const step = span > 0 ? 1 : -1;
  let n = 0;
  // Bounded walk; school years are short, and a cap keeps bad dates from hanging the page.
  for (let i = 1; i <= Math.min(Math.abs(span), 4000); i++) {
    const k = addDays(from, i * step);
    // Walking backwards, count the days strictly after `to`.
    const counted = step > 0 ? k : addDays(k, 1);
    if (isSchoolDay(counted, noSchool)) n += step;
  }
  return n;
}

/** Today's A/B letter, or null on a day off or when rotation is off. */
export function dayLetter(rot: AbRotation | undefined, key: string, noSchool: readonly string[] = []): DayLetter | null {
  if (!rot?.enabled || !isSchoolDay(key, noSchool) || !fromKey(rot.start)) return null;
  const n = schoolDaysBetween(rot.start, key, noSchool);
  const flip = Math.abs(n) % 2 === 1;
  return flip ? (rot.startLetter === "A" ? "B" : "A") : rot.startLetter;
}

/** Every day from a to b inclusive (either order), capped at a year. */
export function expandRange(a: string, b: string): string[] {
  if (!fromKey(a) || !fromKey(b)) return [];
  const [lo, hi] = daysBetween(a, b) >= 0 ? [a, b] : [b, a];
  const n = Math.min(daysBetween(lo, hi), 366);
  return Array.from({ length: n + 1 }, (_, i) => addDays(lo, i));
}

/** Group sorted day keys into contiguous ranges for display, e.g. "Nov 25 – Nov 27". */
export function groupRanges(keys: readonly string[]): { from: string; to: string }[] {
  const sorted = [...new Set(keys)].filter((k) => fromKey(k)).sort();
  const out: { from: string; to: string }[] = [];
  for (const k of sorted) {
    const last = out[out.length - 1];
    if (last && daysBetween(last.to, k) === 1) last.to = k;
    else out.push({ from: k, to: k });
  }
  return out;
}

export function formatDay(key: string, opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" }): string {
  const d = fromKey(key);
  return d ? d.toLocaleDateString(undefined, opts) : key;
}
