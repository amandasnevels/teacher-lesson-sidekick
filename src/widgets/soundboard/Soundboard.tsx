"use client";
/**
 * Soundboard: built-in classroom sounds plus the teacher's own clips (uploaded or recorded).
 * Every sound can be removed and rearranged. Clips are kept in this widget on this device only.
 */
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Mic, Pencil, Plus, RotateCcw, Square, Trash2, Upload, Volume2, VolumeX } from "lucide-react";
import { useSidekick } from "@/store/store";
import { useConfig } from "@/store/hooks";
import { SOUNDS, isSoundId, playClip, playSound, stopAllSounds } from "@/lib/audio";
import { uid } from "@/lib/ids";
import type { SoundId } from "@/lib/types";
import { Button, IconButton, Modal, cx, inputCls, useConfirm } from "@/components/ui";
import type { WidgetModule, WidgetProps } from "../types";

export interface CustomSound {
  id: string;
  name: string;
  emoji: string;
  /** data: URL of the audio (uploaded file or recording). */
  src: string;
}
export interface SoundboardConfig {
  /** Order of the tiles: "sound:<id>" for built-ins, "clip:<id>" for the teacher's own. */
  order?: string[];
  custom?: CustomSound[];
  /** Older versions starred favorites; they still come first until the teacher rearranges. */
  favorites?: SoundId[];
}

/** What a new Soundboard starts with; the other built-ins are one tap away in "Add sounds". */
const STARTER: SoundId[] = ["bell", "chime", "applause", "fanfare", "drumroll", "attention", "magic", "sadTrombone"];

const MAX_CLIP_BYTES = 1_500_000; // ~1.5 MB per clip keeps the saved workspace small
const MAX_RECORD_SECONDS = 15;

/** The tiles in order, with built-ins the teacher removed left out. */
export function tileOrder(c: SoundboardConfig): string[] {
  if (c.order) return c.order.filter((k) => (k.startsWith("sound:") ? isSoundId(k.slice(6)) : (c.custom ?? []).some((x) => `clip:${x.id}` === k)));
  const favs = c.favorites ?? [];
  const starter = [...favs.filter((f) => !STARTER.includes(f)), ...STARTER];
  const builtIns = starter.sort((a, b) => Number(favs.includes(b)) - Number(favs.includes(a))).map((s) => `sound:${s}`);
  return [...builtIns, ...(c.custom ?? []).map((x) => `clip:${x.id}`)];
}

function tileInfo(c: SoundboardConfig, key: string) {
  if (key.startsWith("sound:")) {
    const s = SOUNDS.find((x) => x.id === key.slice(6))!;
    return { name: s.name, emoji: s.emoji, play: () => playSound(s.id), clip: null as CustomSound | null };
  }
  const clip = (c.custom ?? []).find((x) => `clip:${x.id}` === key)!;
  return { name: clip.name, emoji: clip.emoji, play: () => playClip(clip.src), clip };
}

const readAsDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("Couldn't read that file."));
    r.readAsDataURL(blob);
  });

function Body({ id, view }: WidgetProps) {
  const [c, set] = useConfig<SoundboardConfig>(id);
  const volume = useSidekick((s) => s.prefs.volume);
  const muted = useSidekick((s) => s.prefs.muted);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [confirmEl, ask] = useConfirm();
  const order = tileOrder(c);

  const setOrder = (next: string[]) => set({ order: next });
  const move = (key: string, dir: -1 | 1) => {
    const i = order.indexOf(key);
    const j = i + dir;
    if (j < 0 || j >= order.length) return;
    const next = [...order];
    [next[i], next[j]] = [next[j], next[i]];
    setOrder(next);
  };
  const dropOn = (target: string) => {
    if (!dragKey || dragKey === target) return;
    const next = order.filter((k) => k !== dragKey);
    next.splice(next.indexOf(target), 0, dragKey);
    setOrder(next);
    setDragKey(null);
  };
  const remove = async (key: string) => {
    const t = tileInfo(c, key);
    if (t.clip) {
      if (!(await ask(`Delete your sound “${t.name}”? This can’t be undone.`, "Delete"))) return;
      set({ order: order.filter((k) => k !== key), custom: (c.custom ?? []).filter((x) => x.id !== t.clip!.id) });
    } else {
      setOrder(order.filter((k) => k !== key)); // built-ins can be added back any time
    }
  };
  const play = (key: string) => {
    if (muted) {
      useSidekick.getState().toast({ message: "Sound is muted", tone: "warn", actionLabel: "Unmute", onAction: () => useSidekick.getState().setPrefs({ muted: false }) });
      return;
    }
    tileInfo(c, key).play();
  };

  return (
    <div className="space-y-3">
      {confirmEl}
      {order.length === 0 && <p className="rounded-2xl bg-soft p-3 text-center text-sm font-semibold text-ink-soft">No sounds yet. Tap “Add sounds” to choose some.</p>}
      <ul className={cx("grid gap-2", view === "expanded" ? "grid-cols-3 sm:grid-cols-4" : "grid-cols-[repeat(auto-fill,minmax(96px,1fr))]")} data-testid="sound-tiles">
        {order.map((key, i) => {
          const t = tileInfo(c, key);
          return (
            <li
              key={key}
              className={cx("relative", editing && "cursor-grab", dragKey === key && "opacity-40")}
              draggable={editing}
              onDragStart={() => setDragKey(key)}
              onDragOver={(e) => editing && e.preventDefault()}
              onDrop={() => dropOn(key)}
              onDragEnd={() => setDragKey(null)}
              data-sound={key}
            >
              <button
                type="button"
                onClick={() => (editing ? undefined : play(key))}
                className={cx(
                  "flex min-h-16 w-full flex-col items-center justify-center rounded-2xl bg-soft px-2 py-2 font-bold transition",
                  editing ? "ring-2 ring-dashed ring-line" : "hover:brightness-95 active:scale-95",
                )}
                aria-label={editing ? t.name : `Play ${t.name}`}
              >
                <span className="text-2xl" aria-hidden>{t.emoji}</span>
                <span className="line-clamp-2 text-center text-sm leading-tight">{t.name}</span>
              </button>
              {editing && (
                <div className="mt-1 flex justify-center gap-0.5">
                  <IconButton size="sm" label={`Move ${t.name} earlier`} onClick={() => move(key, -1)} disabled={i === 0}>
                    <ArrowLeft size={14} />
                  </IconButton>
                  <IconButton size="sm" label={`Move ${t.name} later`} onClick={() => move(key, 1)} disabled={i === order.length - 1}>
                    <ArrowRight size={14} />
                  </IconButton>
                  <IconButton size="sm" label={`Remove ${t.name}`} onClick={() => void remove(key)}>
                    <Trash2 size={14} />
                  </IconButton>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {editing && order.length > 1 && <p className="text-center text-xs text-ink-soft">Drag sounds to rearrange them, or use the arrows.</p>}

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant={editing ? "accent" : "outline"} onClick={() => setEditing(!editing)} aria-pressed={editing}>
          {editing ? <Check size={14} /> : <Pencil size={14} />} {editing ? "Done" : "Edit"}
        </Button>
        <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
          <Plus size={14} /> Add sounds
        </Button>
        <Button size="sm" variant="outline" onClick={stopAllSounds}>
          <Square size={14} /> Stop
        </Button>
        <IconButton label={muted ? "Unmute" : "Mute"} onClick={() => useSidekick.getState().setPrefs({ muted: !muted })} aria-pressed={muted}>
          {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
        </IconButton>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={volume}
          aria-label="Volume"
          className="min-w-16 flex-1 accent-[var(--accent)]"
          onChange={(e) => useSidekick.getState().setPrefs({ volume: Number(e.target.value) })}
        />
      </div>
      {adding && <AddSounds id={id} onClose={() => setAdding(false)} />}
    </div>
  );
}

/** Add built-in sounds back, upload a sound file, or record a clip. */
function AddSounds({ id, onClose }: { id: string; onClose: () => void }) {
  const [c, set] = useConfig<SoundboardConfig>(id);
  const order = tileOrder(c);
  const missing = SOUNDS.filter((s) => !order.includes(`sound:${s.id}`));
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState("🔊");
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const rec = useRecorder();

  const addClip = (src: string, fallbackName: string) => {
    const clip: CustomSound = { id: uid("clip"), name: (name.trim() || fallbackName).slice(0, 40), emoji: emoji || "🔊", src };
    set({ custom: [...(c.custom ?? []), clip], order: [...order, `clip:${clip.id}`] });
    setName("");
    useSidekick.getState().toast({ message: `Added “${clip.name}”`, tone: "success" });
  };
  const onFile = async (f: File | undefined) => {
    setErr(null);
    if (!f) return;
    if (!f.type.startsWith("audio/")) return setErr("Please choose a sound file (MP3, WAV or M4A).");
    if (f.size > MAX_CLIP_BYTES) return setErr("That file is too big. Please use a sound under 1.5 MB (about 30 seconds).");
    try {
      addClip(await readAsDataUrl(f), f.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "));
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <Modal open onClose={onClose} title="Add sounds" footer={<Button variant="primary" onClick={onClose}>Done</Button>}>
      <div className="space-y-4" data-testid="add-sounds">
        <section className="space-y-2">
          <h3 className="font-extrabold">Built-in sounds</h3>
          {missing.length === 0 ? (
            <p className="text-sm text-ink-soft">All built-in sounds are already on your soundboard.</p>
          ) : (
            <ul className="flex flex-wrap gap-1.5">
              {missing.map((s) => (
                <li key={s.id}>
                  <Button size="sm" variant="outline" onClick={() => set({ order: [...order, `sound:${s.id}`] })} aria-label={`Add ${s.name}`}>
                    {s.emoji} {s.name}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {missing.length > 1 && (
            <Button size="sm" variant="ghost" onClick={() => set({ order: [...order, ...missing.map((s) => `sound:${s.id}`)] })}>
              <RotateCcw size={14} /> Add all {missing.length}
            </Button>
          )}
        </section>

        <section className="space-y-2 rounded-2xl border-2 border-line p-3">
          <h3 className="font-extrabold">Your own sound</h3>
          <div className="flex gap-2">
            <input className={cx(inputCls, "!w-16 shrink-0 text-center text-xl")} value={emoji} maxLength={4} aria-label="Sound emoji" onChange={(e) => setEmoji(e.target.value)} />
            <input className={inputCls} value={name} maxLength={40} placeholder="Name, e.g. “Line up song”" aria-label="Sound name" onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()}>
              <Upload size={14} /> Upload a sound file
            </Button>
            <input ref={fileRef} type="file" accept="audio/*" className="sr-only" aria-label="Upload a sound file" data-testid="sound-upload" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} />
            {rec.supported && (
              rec.recording ? (
                <Button size="sm" variant="accent" onClick={rec.stop}>
                  <Square size={14} /> Stop recording ({rec.seconds}s)
                </Button>
              ) : (
                <Button size="sm" variant="outline" onClick={() => void rec.start((src) => addClip(src, "My recording"), setErr)}>
                  <Mic size={14} /> Record (up to {MAX_RECORD_SECONDS}s)
                </Button>
              )
            )}
          </div>
          {err && <p className="text-sm font-bold text-[#d93036]" role="alert">{err}</p>}
          <p className="text-xs text-ink-soft">Your sounds stay in this widget on this device. Recording only starts when you tap Record, and the microphone turns off as soon as you stop.</p>
        </section>
      </div>
    </Modal>
  );
}

function useRecorder() {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const mr = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const supported = typeof window !== "undefined" && "MediaRecorder" in window && !!navigator.mediaDevices?.getUserMedia;

  const stop = () => {
    if (mr.current?.state === "recording") mr.current.stop();
  };
  useEffect(
    () => () => {
      if (mr.current?.state === "recording") mr.current.stop();
    },
    [],
  );

  const start = async (onDone: (src: string) => void, onError: (msg: string) => void) => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks: Blob[] = [];
      const r = new MediaRecorder(stream);
      mr.current = r;
      r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      r.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop()); // microphone off right away
        if (timer.current) clearInterval(timer.current);
        setRecording(false);
        const blob = new Blob(chunks, { type: r.mimeType || "audio/webm" });
        if (blob.size > MAX_CLIP_BYTES) return onError("That recording is too long.");
        if (blob.size) onDone(await readAsDataUrl(blob));
      };
      r.start();
      setRecording(true);
      setSeconds(0);
      const began = Date.now();
      timer.current = setInterval(() => {
        const s = Math.floor((Date.now() - began) / 1000);
        setSeconds(s);
        if (s >= MAX_RECORD_SECONDS && r.state === "recording") r.stop();
      }, 250);
    } catch {
      onError("Couldn't use the microphone. Allow microphone access for Sidekick and try again.");
    }
  };
  return { supported, recording, seconds, start, stop };
}

const SoundboardWidget: WidgetModule = { Body };
export default SoundboardWidget;
