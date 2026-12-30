"use client";
import { useEffect } from "react";
import { useSidekick } from "@/store/store";
import { playSound, speak } from "@/lib/audio";
import { onTimeUp, type FlowConfig, type FlowSession } from "@/widgets/lessonflow/flowLogic";

/** Advances Lesson Flow steps app-wide, even when the widget is collapsed or in another workspace. */
export function checkLessonFlows(now = Date.now()) {
  const s = useSidekick.getState();
  for (const w of Object.values(s.widgets)) {
    if (w.type !== "lessonflow" || w.removedAt) continue;
    const sess = s.sessions[w.id] as FlowSession | undefined;
    if (!sess || sess.status !== "running" || sess.endAt == null || sess.endAt > now) continue;
    const cfg = w.config as unknown as FlowConfig;
    if (!cfg.steps?.length) continue;
    const { session, event } = onTimeUp(sess, cfg, now);
    s.setSession(w.id, session);
    const step = cfg.steps[session.index];
    if (event === "next") {
      playSound("ding");
      s.toast({ message: `➡️ Next: ${step?.title ?? ""}`, tone: "info", timeout: 6000 });
      if (cfg.announce && step) setTimeout(() => speak(`Time for ${step.title}.`), 700);
    } else if (event === "waiting") {
      playSound("chime");
      s.toast({ message: `⏰ Time's up for ${cfg.steps[sess.index]?.title ?? "this step"}`, tone: "info", timeout: 8000 });
    } else {
      playSound("chime");
      s.toast({ message: "✅ Lesson complete!", tone: "success", timeout: 8000 });
    }
  }
}

export function LessonFlowEngine() {
  useEffect(() => {
    const t = setInterval(() => checkLessonFlows(), 500);
    const onVis = () => checkLessonFlows();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);
  return null;
}
