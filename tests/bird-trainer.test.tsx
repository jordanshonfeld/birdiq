// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../app/domain/storage", () => ({
  loadStudyData: vi.fn().mockResolvedValue({ attempts: [], sessions: [], speciesSnapshots: [], challengeRuns: [] }),
  saveAttempt: vi.fn().mockResolvedValue(undefined),
  saveChallengeRun: vi.fn().mockResolvedValue(undefined),
  saveSpeciesSnapshots: vi.fn().mockResolvedValue(undefined),
  saveSession: vi.fn().mockResolvedValue(undefined),
  completeSession: vi.fn().mockResolvedValue(undefined),
  exportStudyData: vi.fn().mockResolvedValue({ version: 3, exportedAt: "2026-07-24T00:00:00.000Z", attempts: [], sessions: [], speciesSnapshots: [], challengeRuns: [] }),
  importStudyData: vi.fn(),
  clearChallengeHistory: vi.fn().mockResolvedValue(undefined),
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
import type {
  ChallengeRun,
  DailyChallengeManifest,
} from "../app/domain/challenge-types";
import {
  clearRegionStudyData,
  loadStudyData,
  saveAttempt,
} from "../app/domain/storage";

const media = (id: string, kind: "image" | "audio") => ({
  id,
  speciesId: "inat-12727",
  kind,
  url: `https://example.com/${id}`,
  sourceUrl: "https://www.inaturalist.org/observations/1",
  attribution: "Test contributor",
  licenseCode: "CC-BY",
  licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
  scope: "challenge",
});

const manifest = {
  version: 1,
  id: "daily-2026-07-28",
  challengeDate: "2026-07-28",
  challengeNumber: 1,
  generatorVersion: 1,
  gradingVersion: 1,
  catalogRevision: "test.1",
  questions: Array.from({ length: 10 }, (_, index) => ({
    id: `daily-question-${index + 1}`,
    speciesId: "inat-12727",
    commonName: "American Robin",
    scientificName: "Turdus migratorius",
    acceptedAnswers: [],
    continent: index < 7 ? "North America" : "Europe",
    image: { primary: media(`photo-${index}`, "image"), backups: [] },
    audio: { primary: media(`audio-${index}`, "audio"), backups: [] },
    clipStartSeconds: 0,
    clipDurationSeconds: 10,
  })),
};

function savedChallengeRun(
  responseCount: number,
  status: ChallengeRun["status"],
): ChallengeRun {
  const dailyManifest = manifest as DailyChallengeManifest;
  return {
    challengeId: dailyManifest.id,
    challengeDate: dailyManifest.challengeDate,
    challengeNumber: dailyManifest.challengeNumber,
    timeZone: "America/Chicago",
    manifest: dailyManifest,
    responses: dailyManifest.questions.slice(0, responseCount).map((question) => ({
      questionId: question.id,
      response: question.commonName,
      normalizedResponse: "american robin",
      correct: true,
      answeredAt: "2026-07-28T12:01:00.000Z",
    })),
    status,
    startedAt: "2026-07-28T12:00:00.000Z",
    completedAt:
      status === "completed" ? "2026-07-28T12:10:00.000Z" : undefined,
  };
}

beforeEach(() => {
  Object.defineProperty(window, "scrollTo", { configurable: true, value: vi.fn() });
  Object.defineProperty(HTMLMediaElement.prototype, "pause", {
    configurable: true,
    value: vi.fn(),
  });
  Object.defineProperty(HTMLMediaElement.prototype, "play", {
    configurable: true,
    value: vi.fn().mockResolvedValue(undefined),
  });
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({
        manifest,
        serverNow: "2026-07-28T12:00:00.000Z",
        timeZone: "America/Chicago",
        resetAt: "2099-07-29T05:00:00.000Z",
      }),
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("BirdTrainer", () => {
  it("opens with the global Daily BirdIQ Challenge", async () => {
    render(<BirdTrainer />);
    expect(await screen.findByText(/Daily BirdIQ/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /BirdIQ home/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Play today’s challenge/i })).toBeEnabled();
    expect(screen.getByLabelText("Challenge composition")).toHaveTextContent(
      /7 North America/i,
    );
  });

  it("opens custom practice from the compact navigation menu and labels the return destination", async () => {
    render(<BirdTrainer />);
    const menu = await screen.findByRole("button", {
      name: "Open navigation menu",
    });

    fireEvent.click(menu);
    expect(menu).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Primary navigation" })).getByRole(
        "button",
        { name: "Custom practice" },
      ),
    );

    expect(await screen.findByText(/Custom quiz · Midwest/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Open navigation menu" }),
    ).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(
      screen.getByRole("button", { name: "Back to daily challenge" }),
    );
    expect(
      await screen.findByRole("button", { name: /Play today’s challenge/i }),
    ).toBeInTheDocument();
  });

  it("switches broad regions without clearing existing progress", async () => {
    render(<BirdTrainer />);
    fireEvent.click(await screen.findByRole("button", { name: /Custom practice/i }));
    fireEvent.click(screen.getByRole("button", { name: /Change region/i }));
    fireEvent.click(screen.getByRole("button", { name: /Select Northeast study pack/i }));
    expect(await screen.findByText(/Custom quiz · Northeast/i)).toBeInTheDocument();
    expect(window.localStorage.getItem("birdiq-region")).toBe("us-northeast");
    expect(clearRegionStudyData).not.toHaveBeenCalled();
  });

  it("offers a deduplicated all-regions quiz pool", async () => {
    render(<BirdTrainer />);
    fireEvent.click(await screen.findByRole("button", { name: /Custom practice/i }));
    fireEvent.click(screen.getByRole("button", { name: /Change region/i }));
    fireEvent.click(screen.getByRole("button", { name: /Select All regions study pack/i }));
    expect(await screen.findByText(/688 regularly encountered birds/i)).toBeInTheDocument();
    expect(screen.getByText(/Custom quiz · All regions/i)).toBeInTheDocument();
  });

  it("offers every directly selectable quiz mode", async () => {
    render(<BirdTrainer />);
    fireEvent.click(await screen.findByRole("button", { name: /Custom practice/i }));
    expect(screen.getByRole("button", { name: /Mixed practice/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Image · multiple choice/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Image · typed answer/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Audio · multiple choice/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Audio · typed answer/i })).toBeInTheDocument();
    expect(screen.getByText(/species name → choose image/i)).toBeInTheDocument();
  });

  it("skips a question without saving a scored attempt", async () => {
    render(<BirdTrainer />);
    fireEvent.click(await screen.findByRole("button", { name: /Custom practice/i }));
    fireEvent.click(screen.getByRole("button", { name: /Start 20-question quiz/i }));
    const skip = await screen.findByRole("button", { name: /Skip this question/i });
    expect(skip).toHaveTextContent(/Not counted in your statistics/i);
    fireEvent.click(skip);
    expect(await screen.findByText("2 of 20")).toBeInTheDocument();
    expect(saveAttempt).not.toHaveBeenCalled();
  });

  it("requires a written answer and offers no skip in the daily challenge", async () => {
    render(<BirdTrainer />);
    fireEvent.click(await screen.findByRole("button", { name: /Play today’s challenge/i }));
    expect(await screen.findByRole("heading", { name: /Which bird is this/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Skip/i })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /Common name/i })).toBeInTheDocument();
  });

  it("links the revealed daily answer to eBird", async () => {
    render(<BirdTrainer />);
    fireEvent.click(await screen.findByRole("button", { name: /Play today’s challenge/i }));
    fireEvent.change(
      await screen.findByRole("textbox", { name: /Common name/i }),
      { target: { value: "American Robin" } },
    );
    fireEvent.click(screen.getByRole("button", { name: /Check answer/i }));

    expect(
      await screen.findByRole("link", {
        name: "American Robin on eBird (opens in a new tab)",
      }),
    ).toHaveAttribute(
      "href",
      "https://ebird.org/species/amerob?continue",
    );
  });

  it("links the revealed custom-practice answer to eBird", async () => {
    render(<BirdTrainer />);
    fireEvent.click(await screen.findByRole("button", { name: /Custom practice/i }));
    fireEvent.click(screen.getByRole("button", { name: /Start 20-question quiz/i }));
    fireEvent.click(await screen.findByRole("radio", { name: /Canada Goose/i }));
    fireEvent.click(screen.getByRole("button", { name: /Check answer/i }));

    expect(
      await screen.findByRole("link", {
        name: "Canada Goose on eBird (opens in a new tab)",
      }),
    ).toHaveAttribute(
      "href",
      "https://ebird.org/species/cangoo?continue",
    );
  });

  it("resumes the browser’s single in-progress run", async () => {
    vi.mocked(loadStudyData).mockResolvedValueOnce({
      attempts: [],
      sessions: [],
      speciesSnapshots: [],
      challengeRuns: [savedChallengeRun(3, "in-progress")],
    });
    render(<BirdTrainer />);

    fireEvent.click(
      await screen.findByRole("button", { name: /Resume question 4/i }),
    );
    expect(
      await screen.findByText("4 of 10"),
    ).toBeInTheDocument();
  });

  it("restores a completed run directly to its results", async () => {
    vi.mocked(loadStudyData).mockResolvedValueOnce({
      attempts: [],
      sessions: [],
      speciesSnapshots: [],
      challengeRuns: [savedChallengeRun(10, "completed")],
    });
    render(<BirdTrainer />);

    expect(
      await screen.findByRole("heading", { name: "10/10" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Play today’s challenge/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.getAllByRole("link", {
        name: "American Robin on eBird (opens in a new tab)",
      }),
    ).toHaveLength(10);
  });

  it("clears statistics history after confirmation", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<BirdTrainer />);
    fireEvent.click(await screen.findByRole("button", { name: /Statistics/i }));
    fireEvent.click(
      within(screen.getByRole("group", { name: "Statistics category" })).getByRole(
        "button",
        { name: "Custom practice" },
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: /Clear Midwest pack/i }));
    expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(/Clear statistics history for Midwest study pack/i));
    await waitFor(() => expect(clearRegionStudyData).toHaveBeenCalledWith("us-midwest"));
  });
});
