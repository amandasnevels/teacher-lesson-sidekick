import { beforeEach, describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { add, resetStore, S } from "@/test-utils";
import { loadElps, searchElps } from "@/lib/elps";
import { localDateKey } from "@/lib/teks";
import { IWillWidget, normalizeObjective } from "./ICan";

beforeEach(() => resetStore());

describe("ELPS data and search", () => {
  it("includes all 52 current grade-banded expectations without reusing old IDs", async () => {
    const d = await loadElps();
    expect(d.items).toHaveLength(52);
    expect(new Set(d.items.map((i) => i.id)).size).toBe(52);
    for (const band of ["K-3", "4-12"] as const) {
      const count = (dom: string) => d.items.filter((i) => i.band === band && i.domain === dom).length;
      expect([count("listening"), count("speaking"), count("reading"), count("writing")]).toEqual([6, 6, 8, 6]);
    }
    expect(d.items.find((i) => i.id === "120.20:1A")!.iwill).toBe("I will distinguish sounds and intonation patterns by responding orally, in writing, or with gestures.");
    expect(d.items.find((i) => i.id === "120.21:1A")!.iwill).toBe("I will distinguish sounds and intonation patterns by responding with gestures or images, orally, or in writing.");
    expect(d.items.every((i) => !i.id.startsWith("74.4:"))).toBe(true);
  });

  it("filters by grade band, domain, keyword and dotted or undotted code", async () => {
    const d = await loadElps();
    expect(searchElps(d.items, "speaking", "", "K-3").every((i) => i.domain === "speaking" && i.band === "K-3")).toBe(true);
    const vocab = searchElps(d.items, "writing", "vocabulary", "4-12");
    expect(vocab.length).toBeGreaterThan(0);
    expect(vocab.every((i) => i.domain === "writing" && /vocabulary/i.test(i.text))).toBe(true);
    expect(searchElps(d.items, "all", "1.a", "K-3").map((i) => i.id)).toEqual(["120.20:1A"]);
    expect(searchElps(d.items, "all", "ELPS 1A", "4-12").map((i) => i.id)).toEqual(["120.21:1A"]);
    expect(searchElps(d.items, "all", "5A", "K-3")).toEqual([]);
  });

  it("adds “I will” to typed goals", () => {
    expect(normalizeObjective("explain my thinking to a partner", "I will")).toBe("I will explain my thinking to a partner");
    expect(normalizeObjective("I will write two sentences.", "I will")).toBe("I will write two sentences.");
  });
});

describe("I Will widget", () => {
  it("searches ELPS by domain, adds a goal, logs it, and shows ELPS coverage", async () => {
    const id = add("iwill");
    render(<IWillWidget.Body id={id} view="normal" size="M" />);
    expect(screen.getByText("Today I will…")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Find ELPS/ }));
    const dialog = await screen.findByRole("dialog", { name: /Find ELPS/ });
    fireEvent.click(within(dialog).getByRole("radio", { name: /Speaking/ }));
    await waitFor(() => expect(within(dialog).getByTestId("elps-count")).toHaveTextContent("6 statements"));
    fireEvent.click(within(dialog).getByRole("checkbox", { name: /ELPS 2F/ }));
    fireEvent.click(within(dialog).getByRole("button", { name: /Add 1 to Sidekick/ }));
    const list = screen.getByTestId("ican-list");
    expect(list).toHaveTextContent("I will restate, ask questions about, or respond to information during formal and informal classroom interactions.");
    expect(list).toHaveTextContent("ELPS 2F · K–3 · Speaking");
    expect(S().taught[0]).toMatchObject({ code: "ELPS 2F", subject: "elps", course: "ELPS K–3", teksId: "120.20:2F", date: localDateKey() });

    fireEvent.click(screen.getByRole("button", { name: /Tracker/ }));
    fireEvent.click(await screen.findByRole("button", { name: "ELPS K–3" }));
    await waitFor(() => expect(screen.getByTestId("teks-coverage")).toHaveTextContent("1 of 26 ELPS taught"));
  });

  it("switches grade bands without mixing same-code expectations", async () => {
    const id = add("iwill");
    render(<IWillWidget.Body id={id} view="normal" size="M" />);
    fireEvent.click(screen.getByRole("button", { name: /Find ELPS/ }));
    const dialog = await screen.findByRole("dialog", { name: /Find ELPS/ });
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Search ELPS" }), { target: { value: "1.A" } });
    await waitFor(() => expect(within(dialog).getByTestId("elps-results")).toHaveTextContent("responding orally, in writing, or with gestures"));
    fireEvent.click(within(dialog).getByRole("checkbox", { name: /ELPS 1A/ }));
    fireEvent.click(within(dialog).getByText("Grades 4–12"));
    await waitFor(() => expect(within(dialog).getByTestId("elps-results")).toHaveTextContent("responding with gestures or images, orally, or in writing"));
    expect(within(dialog).getByRole("checkbox", { name: /ELPS 1A/ })).toHaveAttribute("aria-checked", "false");
    fireEvent.click(within(dialog).getByRole("checkbox", { name: /ELPS 1A/ }));
    fireEvent.click(within(dialog).getByRole("button", { name: /Add 1 to Sidekick/ }));
    expect(S().taught[0]).toMatchObject({ teksId: "120.21:1A", course: "ELPS 4–12" });
  });

  it("adds a sentence stem to a goal", async () => {
    const id = add("iwill");
    S().updateConfig(id, { items: [{ id: "g1", text: "I will share information in cooperative learning interactions.", code: "ELPS 3E", domain: "Speaking" }] });
    render(<IWillWidget.Body id={id} view="normal" size="M" />);
    fireEvent.click(screen.getByRole("button", { name: /Add sentence stem/ }));
    const box = await screen.findByRole("dialog", { name: "Sentence stem" });
    fireEvent.change(within(box).getByRole("textbox"), { target: { value: "I think ___ because ___." } });
    await act(async () => {
      fireEvent.click(within(box).getByRole("button", { name: "Save stem" }));
    });
    expect(screen.getByTestId("iwill-stem")).toHaveTextContent("I think ___ because ___.");
  });

  it("types language goals with the “I will” prefix", () => {
    const id = add("iwill");
    render(<IWillWidget.Body id={id} view="normal" size="M" />);
    fireEvent.click(screen.getByRole("button", { name: /Type my own/ }));
    fireEvent.change(screen.getByRole("textbox", { name: /Objectives/ }), { target: { value: "retell the story to a partner" } });
    fireEvent.click(screen.getByRole("button", { name: "Add 1" }));
    expect(screen.getByTestId("ican-list")).toHaveTextContent("I will retell the story to a partner");
  });
});

describe("proficiency levels", () => {
  it("keeps legacy goal wording and proficiency tags without relabeling them as current", async () => {
    const id = add("iwill");
    const goal = { id: "old", text: "I will use prior knowledge and experiences.", code: "ELPS 1A", teksId: "74.4:1A", course: "ELPS", domain: "Learning Strategies", levels: ["advancedHigh"] };
    S().updateConfig(id, { items: [goal] });
    render(<IWillWidget.Body id={id} view="normal" size="M" />);
    expect(screen.getByTestId("ican-list")).toHaveTextContent("2007 ELPS (legacy)");
    expect(screen.getByTestId("iwill-levels")).toHaveTextContent("Advanced High (2007)");
    fireEvent.click(screen.getByRole("button", { name: /Proficiency levels and supports/ }));
    expect(await screen.findByRole("dialog", { name: "Legacy proficiency levels" })).toBeInTheDocument();
    expect(S().widgets[id].config.items).toEqual([goal]);
  });
  it("has official descriptors for every domain, band and level", async () => {
    const { findPld, LEVELS } = await import("@/lib/elps");
    const d = await loadElps();
    expect(d.plds).toHaveLength(40);
    expect(LEVELS.map((l) => l.value)).toEqual(["preProduction", "beginning", "intermediate", "highIntermediate", "advanced"]);
    for (const dom of ["listening", "speaking", "reading", "writing"])
      for (const band of ["K-3", "4-12"] as const)
        for (const l of LEVELS) {
          const p = findPld(d.plds, dom, l.value, band)!;
          expect(p, `${dom} ${band} ${l.value}`).toBeTruthy();
          expect(p.bullets.length).toBe(3);
          expect(p.url).toContain("https://www.txel.org/");
        }
    expect(findPld(d.plds, "reading", "beginning", "K-3")!.bullets[0]).toMatch(/pictorial models or cognates/);
    expect(findPld(d.plds, "reading", "beginning", "4-12")!.bullets[0]).toMatch(/Greek and Latin/);
    expect(findPld(d.plds, "speaking", "preProduction", "K-3")!.summary).toMatch(/mostly non-verbal/);
  });

  it("tags a goal with levels, shows the descriptor and supports, and applies a stem", async () => {
    const id = add("iwill");
    S().updateConfig(id, { items: [{ id: "g1", text: "I will speak using content-area vocabulary.", code: "ELPS 2B", teksId: "120.20:2B", course: "ELPS K–3", domain: "Speaking", elpsBand: "K-3", elpsVersion: "2024" }] });
    render(<IWillWidget.Body id={id} view="normal" size="M" />);
    fireEvent.click(screen.getByRole("button", { name: /Proficiency levels and supports/ }));
    const dialog = await screen.findByRole("dialog", { name: "Proficiency levels & supports" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Beginning" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Advanced" }));
    const beginning = await within(dialog).findByTestId("level-beginning");
    await waitFor(() => expect(beginning).toHaveTextContent("speech emergence"));
    expect(beginning).toHaveTextContent("Picture word bank");
    expect(within(dialog).getByTestId("level-advanced")).toHaveTextContent("little to no linguistic support");
    fireEvent.click(within(beginning).getByRole("button", { name: /This is ___\./ }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Done" }));
    expect(S().widgets[id].config.items).toMatchObject([{ levels: ["beginning", "advanced"], stem: "This is ___." }]);
    expect(screen.getByTestId("iwill-levels")).toHaveTextContent("BeginningAdvanced");
    expect(screen.getByTestId("iwill-stem")).toHaveTextContent("This is ___.");
  });
});
