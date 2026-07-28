// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../app/domain/storage", () => ({
  loadStudyData: vi.fn().mockResolvedValue({ attempts: [], sessions: [], speciesSnapshots: [] }),
  saveAttempt: vi.fn().mockResolvedValue(undefined),
  saveSpeciesSnapshots: vi.fn().mockResolvedValue(undefined),
  saveSession: vi.fn().mockResolvedValue(undefined),
  completeSession: vi.fn().mockResolvedValue(undefined),
  exportStudyData: vi.fn().mockResolvedValue({ version: 2, exportedAt: "2026-07-24T00:00:00.000Z", attempts: [], sessions: [], speciesSnapshots: [] }),
  importStudyData: vi.fn(),
  clearRegionStudyData: vi.fn().mockResolvedValue(undefined),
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
import { clearRegionStudyData, saveAttempt } from "../app/domain/storage";

beforeEach(() => {
  Object.defineProperty(window, "scrollTo", { configurable: true, value: vi.fn() });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  window.localStorage.clear();
});

describe("BirdTrainer", () => {
  it("opens with the daily practice experience and catalog snapshot", async () => {
    render(<BirdTrainer />);
    expect(await screen.findByText(/Know the bird/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /BirdIQ home/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Start daily practice/i })).toBeEnabled();
    expect(screen.getByText(/318 Midwest species/i)).toBeInTheDocument();
  });

  it("switches broad regions without clearing existing progress", async () => {
    render(<BirdTrainer />);
    fireEvent.click(await screen.findByRole("button", { name: /Change study region/i }));
    fireEvent.click(screen.getByRole("button", { name: /Select Northeast study pack/i }));
    expect(await screen.findByText(/309 Northeast species/i)).toBeInTheDocument();
    expect(window.localStorage.getItem("birdiq-region")).toBe("us-northeast");
    expect(clearRegionStudyData).not.toHaveBeenCalled();
  });

  it("offers a deduplicated all-regions quiz pool", async () => {
    render(<BirdTrainer />);
    fireEvent.click(await screen.findByRole("button", { name: /Change study region/i }));
    fireEvent.click(screen.getByRole("button", { name: /Select All regions study pack/i }));
    expect(await screen.findByText(/688 species from every available region/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Start daily practice/i })).toBeEnabled();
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
    fireEvent.click(screen.getByRole("button", { name: /Clear Midwest pack/i }));
    expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(/Clear statistics history for Midwest study pack/i));
    await waitFor(() => expect(clearRegionStudyData).toHaveBeenCalledWith("us-midwest"));
  });
});
