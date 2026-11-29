import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { add, resetStore, S } from "@/test-utils";
import { SOUNDS, isSoundId } from "@/lib/audio";
import { DEFINITIONS } from "@/widgets/definitions";
import Soundboard, { tileOrder } from "./Soundboard";

beforeEach(() => resetStore());
const order = (id: string) => tileOrder(S().widgets[id].config);

describe("Soundboard", () => {
  it("has 15 built-in sounds, every one playable; new boards start with 8, older starred favorites first", () => {
    expect(SOUNDS).toHaveLength(15);
    for (const s of SOUNDS) expect(isSoundId(s.id)).toBe(true);
    const id = add("soundboard", { favorites: ["gong"] });
    expect(order(id)[0]).toBe("sound:gong");
    expect(order(id)).toHaveLength(9); // the 8 starter sounds plus the old favorite
  });

  it("every sound can be removed, rearranged, and added back", () => {
    const id = add("soundboard", { favorites: [] });
    render(<Soundboard.Body id={id} view="normal" size="M" />);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove Bell" }));
    expect(order(id)).not.toContain("sound:bell");
    fireEvent.click(screen.getByRole("button", { name: "Move Chime later" }));
    expect(order(id).slice(0, 2)).toEqual(["sound:applause", "sound:chime"]);
    fireEvent.click(screen.getByRole("button", { name: "Add sounds" }));
    fireEvent.click(within(screen.getByTestId("add-sounds")).getByRole("button", { name: "Add Bell" }));
    expect(order(id).at(-1)).toBe("sound:bell");
  });

  it("teachers' own clips play from the board but are never saved to an account or pack", () => {
    const id = add("soundboard", { custom: [{ id: "c1", name: "Line up", emoji: "🎵", src: "data:audio/webm;base64,AAAA" }], order: ["clip:c1", "sound:bell"] });
    render(<Soundboard.Body id={id} view="normal" size="M" />);
    expect(screen.getByRole("button", { name: "Play Line up" })).toBeInTheDocument();
    const saved = DEFINITIONS.soundboard.favoriteConfig!(S().widgets[id].config);
    expect(saved.custom).toEqual([]);
    expect(saved.order).toEqual(["sound:bell"]);
  });
});
