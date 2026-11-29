import { beforeEach, describe, expect, it } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { add, resetStore, S } from "@/test-utils";
import Quiz from "./quiz/Quiz";
import FastFacts from "./fastfacts/FastFacts";

beforeEach(() => resetStore());

describe("Quick Fact Game widget", () => {
  it("shows a question for the chosen grade and subject, reveals the answer, and scores teams", () => {
    const id = add("quiz", { grade: "K-2", subject: "science", answerMode: "reveal", thinkSeconds: 0, teams: true });
    render(<Quiz.Body id={id} view="normal" size="M" />);
    fireEvent.click(screen.getByRole("button", { name: /Start/ }));
    expect(screen.getByTestId("quiz-question").textContent).toBeTruthy();
    expect(screen.queryByTestId("quiz-answer")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Reveal answer/ }));
    expect(screen.getByTestId("quiz-answer").textContent).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add a point to Team 1" }));
    expect(screen.getByTestId("quiz-score-0")).toHaveTextContent("1");
    // Switching subject starts a new set.
    fireEvent.click(screen.getByRole("radio", { name: /ELA/ }));
    expect(S().widgets[id].config.subject).toBe("ela");
    expect(screen.queryByTestId("quiz-question")).toBeNull();
  });
});

describe("Quick Fact Game: multiple choice, read aloud and scoreboard", () => {
  it("offers four choices with exactly one right answer and counts correct answers toward the goal", () => {
    const id = add("quiz", { grade: "3-5", subject: "science", teams: false, goal: 5 });
    render(<Quiz.Body id={id} view="normal" size="M" />);
    fireEvent.click(screen.getByRole("button", { name: /Start/ }));
    expect(screen.getByRole("button", { name: "Read the question aloud" })).toBeInTheDocument();
    const choices = screen.getByTestId("quiz-choices").querySelectorAll("button");
    expect(choices).toHaveLength(4);
    const q = S().sessions[id] as { current: { a: string } };
    const labels = [...choices].map((b) => b.getAttribute("aria-label")!.replace(/^[A-D]: /, ""));
    expect(labels.filter((l) => l === q.current.a)).toHaveLength(1);
    expect(new Set(labels).size).toBe(4);
    // Tap the right one.
    fireEvent.click([...choices].find((b) => b.getAttribute("aria-label")!.endsWith(q.current.a))!);
    expect(screen.getByTestId("quiz-result")).toHaveTextContent("Correct");
    expect(screen.getByTestId("quiz-correct")).toHaveTextContent("1");
    expect(screen.getByTestId("quiz-cheer")).toHaveTextContent("4 more to reach 5");
  });

  it("teams take turns and a correct answer scores for the team whose turn it is", () => {
    const id = add("quiz", { grade: "K-2", subject: "math", teams: true });
    render(<Quiz.Body id={id} view="normal" size="M" />);
    fireEvent.click(screen.getByRole("button", { name: /Start/ }));
    expect(screen.getByTestId("quiz-turn")).toHaveTextContent("Team 1");
    const a = (S().sessions[id] as { current: { a: string } }).current.a;
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^[A-D]: ${a}$`) }));
    expect(screen.getByTestId("quiz-score-0")).toHaveTextContent("1");
    fireEvent.click(screen.getByRole("button", { name: /Next question/ }));
    expect(screen.getByTestId("quiz-turn")).toHaveTextContent("Team 2");
  });
});

describe("Fast Facts widget", () => {
  it("shows facts for the chosen topic, reveals answers and counts the set", () => {
    const id = add("fastfacts", { op: "add", level: "within10", pace: 0, setSize: 10 });
    render(<FastFacts.Body id={id} view="normal" size="M" />);
    fireEvent.click(screen.getByRole("button", { name: /Start/ }));
    expect(screen.getByTestId("fact-prompt").textContent).toMatch(/^\d+ \+ \d+ = \?$/);
    fireEvent.click(screen.getByRole("button", { name: /Show answer/ }));
    const [a, b, ans] = screen.getByTestId("fact-prompt").textContent!.match(/\d+/g)!.map(Number);
    expect(a + b).toBe(ans);
    for (let i = 0; i < 9; i++) fireEvent.click(screen.getByRole("button", { name: /Next/ }));
    expect(screen.getByTestId("fact-count")).toHaveTextContent("10 of 10");
    fireEvent.click(screen.getByRole("button", { name: /Show answer/ }));
    expect(screen.getByText(/Set complete/)).toBeInTheDocument();
    // Changing topic starts fresh.
    act(() => S().updateConfig(id, { op: "mul", level: "to12" }));
    expect(screen.queryByTestId("fact-count")).toBeNull();
  });
});
