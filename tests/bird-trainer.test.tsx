// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../app/domain/storage", () => ({
  loadStudyData: vi.fn().mockResolvedValue({ attempts: [], sessions: [] }),
  saveAttempt: vi.fn().mockResolvedValue(undefined),
  saveSession: vi.fn().mockResolvedValue(undefined),
  completeSession: vi.fn().mockResolvedValue(undefined),
  exportStudyData: vi.fn().mockResolvedValue({ version: 1, attempts: [], sessions: [] }),
  importStudyData: vi.fn(),
  resetStudyData: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../app/domain/questions", () => ({
  createQuestion: vi.fn().mockResolvedValue({
    id: "question-1",
    mode: "image-choice",
    speciesId: "inat-7089",
    prompt: "Which species is pictured?",
    options: [
      { id: "inat-7089", speciesId: "inat-7089", label: "Canada Goose" },
      { id: "inat-6930", speciesId: "inat-6930", label: "Mallard" },
      { id: "inat-12727", speciesId: "inat-12727", label: "American Robin" },
    ],
  }),
}));

import { BirdTrainer } from "../app/BirdTrainer";
import { resetStudyData, saveAttempt } from "../app/domain/storage";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("BirdTrainer", () => {
  it("opens with the daily practice experience and catalog snapshot", async () => {
    render(<BirdTrainer />);
    expect(await screen.findByText(/Know the bird/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /BirdIQ home/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Start daily practice/i })).toBeEnabled();
    expect(screen.getByText(/357 regularly observed Midwest species/i)).toBeInTheDocument();
  });

  it("offers every directly selectable quiz mode", async () => {
    render(<BirdTrainer />);
    fireEvent.click(await screen.findByRole("button", { name: /Build a custom quiz/i }));
    expect(screen.getByRole("button", { name: /Mixed practice/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Image · multiple choice/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Image · typed answer/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Audio · multiple choice/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Audio · typed answer/i })).toBeInTheDocument();
    expect(screen.getByText(/species name → choose image/i)).toBeInTheDocument();
  });

  it("skips a question without saving a scored attempt", async () => {
    render(<BirdTrainer />);
    fireEvent.click(await screen.findByRole("button", { name: /Start daily practice/i }));
    const skip = await screen.findByRole("button", { name: /Skip this question/i });
    expect(skip).toHaveTextContent(/Not counted in your statistics/i);
    fireEvent.click(skip);
    expect(await screen.findByText("2 of 20")).toBeInTheDocument();
    expect(saveAttempt).not.toHaveBeenCalled();
  });

  it("clears statistics history after confirmation", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<BirdTrainer />);
    fireEvent.click(await screen.findByRole("button", { name: /Statistics/i }));
    fireEvent.click(screen.getByRole("button", { name: /Clear history/i }));
    expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(/Clear all statistics history/i));
    await waitFor(() => expect(resetStudyData).toHaveBeenCalled());
  });
});
