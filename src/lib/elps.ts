/** English Language Proficiency Standards, adopted 2024; implemented beginning 2026–27. */
import { queryRegexes } from "./teks";

export type ElpsDomain = "listening" | "speaking" | "reading" | "writing";
export type PldBand = "K-3" | "4-12";
export type ProficiencyLevel = "preProduction" | "beginning" | "intermediate" | "highIntermediate" | "advanced";
export type SavedProficiencyLevel = ProficiencyLevel | "advancedHigh";

export const ELPS_BANDS: { value: PldBand; label: string }[] = [
  { value: "K-3", label: "K–3" },
  { value: "4-12", label: "Grades 4–12" },
];
export const bandLabel = (band: PldBand) => band === "K-3" ? "K–3" : "4–12";
export function elpsBand(value?: string, grade?: string): PldBand {
  if (value === "K-3" || value === "4-12") return value;
  return grade === "HS" || (Number(grade) >= 4) ? "4-12" : "K-3";
}

export interface ElpsItem {
  id: string; // e.g. "120.20:1A"; never reuse the former §74.4 IDs
  code: string;
  band: PldBand;
  domain: ElpsDomain;
  domainLabel: string;
  text: string;
  iwill: string;
  cite: string;
}
export interface GeneralLevel {
  level: ProficiencyLevel;
  summary: string;
  cite: string;
}
export interface Pld extends GeneralLevel {
  domain: ElpsDomain;
  band: PldBand;
  bullets: string[];
  url: string;
}
export interface ElpsData {
  source: string;
  sourceUrl: string;
  retrieved: string;
  items: ElpsItem[];
  levels: GeneralLevel[];
  plds: Pld[];
  figureUrls: Record<PldBand, string>;
}
export const ELPS_DOMAINS: { value: ElpsDomain | "all"; label: string; emoji: string }[] = [
  { value: "all", label: "All", emoji: "🌐" },
  { value: "listening", label: "Listening", emoji: "👂" },
  { value: "speaking", label: "Speaking", emoji: "🗣️" },
  { value: "reading", label: "Reading", emoji: "📖" },
  { value: "writing", label: "Writing", emoji: "✏️" },
];
/** Legacy domain retained only for saved objectives; it is not a current ELPS domain. */
export const STEM_IDEAS: Record<ElpsDomain | "strategies", string[]> = {
  listening: ["I heard ___.", "The speaker said ___, which means ___."],
  speaking: ["I think ___ because ___.", "I agree/disagree with ___ because ___.", "First ___, then ___."],
  reading: ["The text says ___.", "I can tell ___ because the text states ___."],
  writing: ["In my opinion, ___ because ___.", "One example is ___."],
  strategies: ["This reminds me of ___.", "Another way to say ___ is ___."],
};
let cache: Promise<ElpsData> | null = null;
export function loadElps(): Promise<ElpsData> {
  if (!cache) cache = import("@/data/elps.json").then((m) => (m.default ?? m) as unknown as ElpsData);
  return cache;
}
export function searchElps(items: ElpsItem[], domain: ElpsDomain | "all", query: string, band: PldBand): ElpsItem[] {
  const pool = items.filter((i) => i.band === band && (domain === "all" || i.domain === domain));
  const raw = query.trim().toLowerCase();
  if (!raw) return pool;
  const code = raw.replace(/^elps\s*/, "").replace(/[.\s]/g, "").toUpperCase();
  if (/^[1-4][A-H]$/.test(code)) return pool.filter((i) => i.code === `ELPS ${code}`);
  const res = queryRegexes(raw);
  return pool.filter((i) => res.every((r) => r.test(`${i.code} ${i.domainLabel} ${i.text}`)));
}
export const LEVELS: { value: ProficiencyLevel; label: string; short: string; color: string }[] = [
  { value: "preProduction", label: "Pre-production", short: "PP", color: "#7c3aed" },
  { value: "beginning", label: "Beginning", short: "B", color: "#e5484d" },
  { value: "intermediate", label: "Intermediate", short: "I", color: "#f76b15" },
  { value: "highIntermediate", label: "High Intermediate", short: "HI", color: "#0c8ce9" },
  { value: "advanced", label: "Advanced", short: "A", color: "#2bb673" },
];
export const LEGACY_LEVELS: { value: SavedProficiencyLevel; label: string; color: string }[] = [
  { value: "beginning", label: "Beginning (2007)", color: "#e5484d" },
  { value: "intermediate", label: "Intermediate (2007)", color: "#f76b15" },
  { value: "advanced", label: "Advanced (2007)", color: "#0c8ce9" },
  { value: "advancedHigh", label: "Advanced High (2007)", color: "#2bb673" },
];
export function findPld(plds: Pld[], domain: string, level: ProficiencyLevel, band: PldBand): Pld | null {
  return plds.find((p) => p.domain === domain && p.level === level && p.band === band) ?? null;
}
/** Sidekick instructional suggestions; not official TEA wording. */
export const LEVEL_SUPPORTS: Record<ProficiencyLevel, string[]> = {
  preProduction: ["Model with visuals, gestures, objects and demonstrations", "Allow pointing, matching, drawing or other nonverbal responses", "Offer home-language support and plenty of wait time; do not require speech"],
  beginning: ["Visuals, real objects, gestures and modeling", "Picture word bank for key vocabulary", "Let students point, draw, label or use single words and short phrases", "Fill-in sentence frames with a word bank", "Home-language support: cognates, bilingual glossary, a peer buddy"],
  intermediate: ["Sentence stems for each turn of talk", "Pre-teach vocabulary with visuals", "Graphic organizers to plan before speaking or writing", "Repeat and paraphrase directions; check for understanding"],
  highIntermediate: ["Academic language starters (because, however, therefore)", "Model texts or exemplar answers", "Prompt elaboration, justification and clarification", "Offer targeted vocabulary and organizational support"],
  advanced: ["Focus on precise academic vocabulary and nuance", "Idioms, figurative language and multiple-meaning words", "Extended discussions and writing with a self-check rubric", "Opportunities to explain, justify and lead discussions"],
};
export const LEVEL_STEMS: Record<ProficiencyLevel, string[]> = {
  preProduction: ["(Point to ___.)", "(Match ___ to the picture.)"],
  beginning: ["This is ___.", "I see ___.", "It is ___."],
  intermediate: ["I think ___ because ___.", "First ___, then ___."],
  highIntermediate: ["Based on ___, I can infer that ___.", "I agree with ___ because ___, but ___."],
  advanced: ["Although ___, the evidence suggests ___.", "One could argue that ___; however, ___."],
};
