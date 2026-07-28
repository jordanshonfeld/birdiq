import type {
  ChallengeRun,
  ChallengeStats,
  DailyChallengeManifest,
} from "./challenge-types";

export const CHALLENGE_LENGTH = 10;

export function normalizeChallengeAnswer(value: string) {
  return value
    .normalize("NFKD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[’‘'ʻʼ]/g, "")
    .replace(/[-–—]/g, " ")
    .replace(/[^\p{Letter}\p{Number}\s]/gu, " ")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("en-US");
}

export function challengeAnswerIsCorrect(
  response: string,
  commonName: string,
  acceptedAnswers: string[] = [],
) {
  const normalized = normalizeChallengeAnswer(response);
  return [commonName, ...acceptedAnswers].some(
    (answer) => normalizeChallengeAnswer(answer) === normalized,
  );
}

function dateValue(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

function dayDifference(later: string, earlier: string) {
  return Math.round((dateValue(later) - dateValue(earlier)) / 86_400_000);
}

function previousDate(dateKey: string) {
  return new Date(dateValue(dateKey) - 86_400_000)
    .toISOString()
    .slice(0, 10);
}

export function challengeScore(run: ChallengeRun) {
  return run.responses.filter((response) => response.correct).length;
}

export function buildChallengeStats(
  runs: ChallengeRun[],
  currentChallengeDate: string,
): ChallengeStats {
  const completed = runs
    .filter(
      (run) =>
        run.status === "completed" &&
        run.responses.length === run.manifest.questions.length,
    )
    .sort((a, b) => a.challengeDate.localeCompare(b.challengeDate));
  const byDate = new Map(completed.map((run) => [run.challengeDate, run]));
  const dates = [...byDate.keys()].sort();
  const scores = [...byDate.values()].map(challengeScore);
  const correct = scores.reduce((sum, score) => sum + score, 0);
  const questions = [...byDate.values()].reduce(
    (sum, run) => sum + run.manifest.questions.length,
    0,
  );
  let bestStreak = 0;
  let streak = 0;
  let previous = "";

  for (const date of dates) {
    streak = previous && dayDifference(date, previous) === 1 ? streak + 1 : 1;
    bestStreak = Math.max(bestStreak, streak);
    previous = date;
  }

  const latestAllowed = byDate.has(currentChallengeDate)
    ? currentChallengeDate
    : previousDate(currentChallengeDate);
  let currentStreak = 0;
  let cursor = latestAllowed;
  while (byDate.has(cursor)) {
    currentStreak += 1;
    cursor = previousDate(cursor);
  }

  const scoreDistribution = Array.from({ length: CHALLENGE_LENGTH + 1 }, () => 0);
  scores.forEach((score) => {
    scoreDistribution[score] += 1;
  });

  return {
    plays: byDate.size,
    correct,
    questions,
    accuracy: questions ? correct / questions : 0,
    averageScore: byDate.size ? correct / byDate.size : 0,
    currentStreak,
    bestStreak,
    perfectScores: scores.filter((score) => score === CHALLENGE_LENGTH).length,
    scoreDistribution,
  };
}

export function createChallengeShareText(
  manifest: DailyChallengeManifest,
  run: ChallengeRun,
  canonicalUrl = "https://bird-iq.com",
) {
  const outcomes = manifest.questions.map((question) => {
    const response = run.responses.find((item) => item.questionId === question.id);
    return response?.correct ? "🟩" : "🟥";
  });
  const rows = [
    outcomes.slice(0, 5).join(""),
    outcomes.slice(5, 10).join(""),
  ];
  return [
    `Daily BirdIQ Challenge #${manifest.challengeNumber} — ${challengeScore(run)}/${manifest.questions.length}`,
    "",
    ...rows,
    "",
    canonicalUrl,
  ].join("\n");
}

export function browserTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export function dateKeyInTimeZone(
  date = new Date(),
  timeZone = browserTimeZone(),
) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value;
  return `${value("year")}-${value("month")}-${value("day")}`;
}

export function formatResetCountdown(resetAt: string, now = Date.now()) {
  const remaining = Math.max(0, new Date(resetAt).getTime() - now);
  const totalMinutes = Math.ceil(remaining / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours ? `${hours}h ${minutes}m` : `${minutes}m`;
}
