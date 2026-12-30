"use client";
import { useSelectValue } from "@/store/hooks";
import type { SidekickState } from "@/store/store";

/** No-school dates entered in any Schedule widget, so other tools can skip them too. */
export function noSchoolDays(s: Pick<SidekickState, "widgets">): string[] {
  const all = Object.values(s.widgets)
    .filter((w) => w.type === "schedule" && !w.removedAt)
    .flatMap((w) => (Array.isArray(w.config.noSchool) ? (w.config.noSchool as string[]) : []));
  return [...new Set(all)].sort();
}

export const useNoSchoolDays = () => useSelectValue((s) => noSchoolDays(s));
