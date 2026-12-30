/** Lesson Flow timing: pure functions over a session so the engine and the widget agree. */
export interface FlowStep {
  id: string;
  title: string;
  minutes: number;
}
export interface FlowConfig {
  steps: FlowStep[];
  /** Move to the next step on its own when time runs out. */
  autoAdvance: boolean;
  /** Read the new step's name aloud when it starts. */
  announce: boolean;
}
export interface FlowSession {
  status: "idle" | "running" | "paused" | "waiting" | "done";
  index: number;
  endAt: number | null;
  /** Remaining ms while paused. */
  left: number | null;
}

export const idle = (): FlowSession => ({ status: "idle", index: 0, endAt: null, left: null });

const stepMs = (s: FlowStep | undefined) => Math.max(1, Math.round((s?.minutes ?? 1) * 60_000));

export function startAt(cfg: FlowConfig, index: number, now: number): FlowSession {
  const i = Math.max(0, Math.min(index, cfg.steps.length - 1));
  return { status: "running", index: i, endAt: now + stepMs(cfg.steps[i]), left: null };
}

export function remaining(sess: FlowSession, cfg: FlowConfig, now: number): number {
  if (sess.status === "running" && sess.endAt != null) return Math.max(0, sess.endAt - now);
  if (sess.status === "paused" && sess.left != null) return sess.left;
  if (sess.status === "idle") return stepMs(cfg.steps[sess.index]);
  return 0;
}

/** Time left in the whole lesson (current step + the steps after it). */
export function totalRemaining(sess: FlowSession, cfg: FlowConfig, now: number): number {
  if (sess.status === "done") return 0;
  const rest = cfg.steps.slice(sess.index + 1).reduce((a, s) => a + stepMs(s), 0);
  if (sess.status === "idle") return cfg.steps.slice(sess.index).reduce((a, s) => a + stepMs(s), 0);
  return remaining(sess, cfg, now) + rest;
}

/** What happens when the current step's time is up. */
export function onTimeUp(sess: FlowSession, cfg: FlowConfig, now: number): { session: FlowSession; event: "next" | "done" | "waiting" } {
  const last = sess.index >= cfg.steps.length - 1;
  if (last) return { session: { ...sess, status: "done", endAt: null, left: 0 }, event: "done" };
  if (!cfg.autoAdvance) return { session: { ...sess, status: "waiting", endAt: null, left: 0 }, event: "waiting" };
  // Start the next step from the moment the last one ended, so a sleeping tab catches up correctly.
  let i = sess.index + 1;
  let endAt = (sess.endAt ?? now) + stepMs(cfg.steps[i]);
  while (endAt <= now && i < cfg.steps.length - 1) {
    i++;
    endAt += stepMs(cfg.steps[i]);
  }
  if (endAt <= now) return { session: { status: "done", index: cfg.steps.length - 1, endAt: null, left: 0 }, event: "done" };
  return { session: { status: "running", index: i, endAt, left: null }, event: "next" };
}
