"use client";

/* eslint-disable @next/next/no-img-element -- quiz media comes from validated dynamic provider URLs */

import {
  ArrowLeft,
  BarChart3,
  ChevronRight,
  Download,
  Expand,
  Feather,
  Image as ImageIcon,
  Keyboard,
  MapPin,
  Menu,
  Moon,
  RefreshCw,
  Settings,
  Sun,
  Trash2,
  Upload,
  Volume2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DailyChallenge } from "./challenge/DailyChallenge";
import { EbirdSpeciesLink } from "./EbirdSpeciesLink";
import {
  birdsForTier,
  DEFAULT_REGION_ID,
  getBird,
  getRegion,
  loadRegionCatalog,
  regions,
} from "./domain/catalog";
import { clearMediaCache } from "./domain/media";
import { createQuestion } from "./domain/questions";
import {
  buildChallengeStats,
  browserTimeZone,
  dateKeyInTimeZone,
} from "./domain/daily-challenge";
import {
  buildStats,
  chooseSpecies,
  planModes,
  quizModeLabel,
  typedAnswerIsCorrect,
  type MediaExposure,
} from "./domain/quiz-engine";
import {
  clearChallengeHistory,
  completeSession,
  clearRegionStudyData,
  exportStudyData,
  importStudyData,
  loadStudyData,
  resetStudyData,
  saveAttempt,
  saveSpeciesSnapshots,
  saveSession,
} from "./domain/storage";
import type {
  ChallengeRun,
} from "./domain/challenge-types";
import type {
  Attempt,
  BirdCatalog,
  BirdSpecies,
  MediaAsset,
  QuestionOption,
  QuizMode,
  QuizModeSelection,
  QuizQuestion,
  SessionRecord,
  SpeciesSnapshot,
  StudyTier,
} from "./domain/types";

type View = "home" | "regions" | "configure" | "quiz" | "results" | "stats" | "settings";
type Theme = "system" | "light" | "dark";
type Feedback = { correct: boolean; response: string };
type SessionOutcome = {
  id: string;
  speciesId: string;
  mode: QuizMode;
  status: "correct" | "incorrect" | "skipped";
};

const MODE_OPTIONS: { value: QuizModeSelection; label: string; detail: string; icon: typeof Feather }[] = [
  {
    value: "mixed",
    label: "Mixed practice",
    detail: "Sight, sound, recall, and matching interleaved",
    icon: Feather,
  },
  {
    value: "image-choice",
    label: "Image · multiple choice",
    detail: "Identify one photograph from four names",
    icon: ImageIcon,
  },
  {
    value: "image-text",
    label: "Image · typed answer",
    detail: "Recall the exact common name from a photograph",
    icon: Keyboard,
  },
  {
    value: "audio-choice",
    label: "Audio · multiple choice",
    detail: "Identify a song or call from four names",
    icon: Volume2,
  },
  {
    value: "audio-text",
    label: "Audio · typed answer",
    detail: "Recall the exact common name from sound",
    icon: Volume2,
  },
];

function mediaIds(question: QuizQuestion) {
  return [question.media?.id, ...question.options.map((option) => option.media?.id)].filter(
    (id): id is string => Boolean(id),
  );
}

function challengeMediaHistory(runs: ChallengeRun[]): MediaExposure[] {
  return runs.map((run) => ({
    timestamp: run.completedAt ?? run.startedAt,
    mediaIds: run.manifest.questions.flatMap((question) => [
      question.image.primary.id,
      question.audio.primary.id,
    ]),
  }));
}

function percent(correct: number, total: number) {
  return total ? Math.round((correct / total) * 100) : 0;
}

function BirdIQHeader({
  view,
  onNavigate,
  theme,
  onThemeToggle,
}: {
  view: View;
  onNavigate: (view: View) => void;
  theme: Theme;
  onThemeToggle: () => void;
}) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    if (!mobileNavOpen) return;

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileNavOpen(false);
    };

    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [mobileNavOpen]);

  const navigateFromHeader = (nextView: View) => {
    setMobileNavOpen(false);
    onNavigate(nextView);
  };

  return (
    <header className="site-header">
      <button className="brand" onClick={() => navigateFromHeader("home")} aria-label="BirdIQ home">
        <span className="brand-mark"><Feather size={20} /></span>
        <span>BirdIQ</span>
      </button>
      {view !== "quiz" && (
        <div className="header-actions">
          <nav className={`main-nav ${mobileNavOpen ? "open" : ""}`} id="primary-navigation" aria-label="Primary navigation">
            <button className={view === "home" ? "active" : ""} onClick={() => navigateFromHeader("home")} aria-current={view === "home" ? "page" : undefined}>Daily challenge</button>
            <button className={view === "configure" || view === "regions" ? "active" : ""} onClick={() => navigateFromHeader("configure")} aria-current={view === "configure" || view === "regions" ? "page" : undefined}>Custom practice</button>
            <button className={view === "stats" ? "active" : ""} onClick={() => navigateFromHeader("stats")} aria-current={view === "stats" ? "page" : undefined}>Statistics</button>
            <button className={view === "settings" ? "active" : ""} onClick={() => navigateFromHeader("settings")} aria-current={view === "settings" ? "page" : undefined} aria-label="Settings"><Settings size={18} /><span className="settings-nav-label">Settings</span></button>
          </nav>
          <button className="theme-toggle" onClick={onThemeToggle} aria-label="Toggle light and dark mode">
            {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
          </button>
          <button
            className="mobile-nav-toggle"
            onClick={() => setMobileNavOpen((open) => !open)}
            aria-expanded={mobileNavOpen}
            aria-controls="primary-navigation"
            aria-label={mobileNavOpen ? "Close navigation menu" : "Open navigation menu"}
          >
            {mobileNavOpen ? <X size={18} /> : <Menu size={18} />}
            <span>{mobileNavOpen ? "Close" : "Menu"}</span>
          </button>
        </div>
      )}
    </header>
  );
}

function MediaCredit({ asset }: { asset: MediaAsset }) {
  return (
    <p className="media-credit">
      <a href={asset.sourceUrl} target="_blank" rel="noreferrer">{asset.attribution}</a>
      <span aria-hidden="true"> · </span>
      <a href={asset.licenseUrl} target="_blank" rel="noreferrer">{asset.licenseCode}</a>
      {asset.scope === "fallback" && <span className="media-scope"> · recorded outside this study region</span>}
    </p>
  );
}

function AudioPlayer({ asset, compact = false }: { asset: MediaAsset; compact?: boolean }) {
  const stopOtherPlayers = (event: React.SyntheticEvent<HTMLAudioElement>) => {
    document.querySelectorAll("audio").forEach((player) => {
      if (player !== event.currentTarget) player.pause();
    });
  };
  return (
    <div className={compact ? "audio-wrap compact" : "audio-wrap"}>
      <div className="audio-label"><Volume2 size={18} /><span>{asset.vocalizationType ?? "Song or call"}</span></div>
      <audio controls preload="metadata" src={asset.url} onPlay={stopOtherPlayers}>
        Your browser does not support audio playback.
      </audio>
      <MediaCredit asset={asset} />
    </div>
  );
}

function ImageMedia({
  asset,
  revealedName,
  onExpand,
  compact = false,
}: {
  asset: MediaAsset;
  revealedName?: string;
  onExpand: (asset: MediaAsset) => void;
  compact?: boolean;
}) {
  return (
    <div className={compact ? "image-wrap compact" : "image-wrap"}>
      <img src={asset.url} alt={revealedName ? revealedName : "Bird identification quiz photograph"} />
      <button className="expand-button" onClick={(event) => { event.stopPropagation(); onExpand(asset); }} aria-label="Enlarge photograph">
        <Expand size={17} />
      </button>
      <MediaCredit asset={asset} />
    </div>
  );
}

function ChoiceState({ option, selected, feedback, answerId }: { option: QuestionOption; selected: boolean; feedback?: Feedback; answerId: string }) {
  if (!feedback) return selected ? "selected" : "";
  if (option.speciesId === answerId) return "correct";
  if (selected) return "incorrect";
  return "muted";
}

function QuizQuestionView({
  question,
  catalog,
  response,
  feedback,
  onResponse,
  onSubmit,
  onSkip,
  onNext,
  onExpand,
  isLast,
}: {
  question: QuizQuestion;
  catalog: BirdCatalog;
  response: string;
  feedback?: Feedback;
  onResponse: (value: string) => void;
  onSubmit: () => void;
  onSkip: () => void;
  onNext: () => void;
  onExpand: (asset: MediaAsset) => void;
  isLast: boolean;
}) {
  const answer = getBird(catalog, question.speciesId);
  const typed = question.mode === "image-text" || question.mode === "audio-text";
  const mediaChoice = question.mode === "name-to-image" || question.mode === "name-to-audio";
  const revealedName = feedback ? answer?.commonName : undefined;

  return (
    <article className="question-card">
      <div className="question-heading">
        <span className="eyebrow">{quizModeLabel(question.mode)}</span>
        <h1>{question.prompt}</h1>
      </div>

      {question.media?.kind === "image" && <ImageMedia asset={question.media} revealedName={revealedName} onExpand={onExpand} />}
      {question.media?.kind === "audio" && <AudioPlayer asset={question.media} />}

      {typed && (
        <form className="typed-answer" onSubmit={(event) => { event.preventDefault(); if (!feedback) onSubmit(); }}>
          <label htmlFor="species-answer">Common name</label>
          <div className="input-row">
            <input
              id="species-answer"
              value={response}
              onChange={(event) => onResponse(event.target.value)}
              placeholder="e.g. American Robin"
              autoCapitalize="words"
              autoComplete="off"
              spellCheck={false}
              disabled={Boolean(feedback)}
              autoFocus
            />
            {!feedback && <button className="primary-button" type="submit" disabled={!response.trim()}>Check answer</button>}
          </div>
          <p className="answer-rule">Capitalization is flexible; spelling and punctuation must match the common name.</p>
        </form>
      )}

      {!typed && (
        <div className={mediaChoice ? "media-options" : "text-options"} role="radiogroup" aria-label="Answer choices">
          {question.options.map((option, index) => {
            const selected = response === option.speciesId;
            const state = ChoiceState({ option, selected, feedback, answerId: question.speciesId });
            if (mediaChoice) {
              return (
                <div
                  className={`answer-option ${state}`}
                  key={option.id}
                  aria-checked={selected}
                  role="radio"
                >
                  {option.media?.kind === "image" && (
                    <ImageMedia
                      asset={option.media}
                      revealedName={feedback ? getBird(catalog, option.speciesId)?.commonName : undefined}
                      onExpand={onExpand}
                      compact
                    />
                  )}
                  {option.media?.kind === "audio" && <AudioPlayer asset={option.media} compact />}
                  <button
                    type="button"
                    className="select-media-button"
                    onClick={() => !feedback && onResponse(option.speciesId)}
                    disabled={Boolean(feedback)}
                  >
                    <span className="option-letter">{String.fromCharCode(65 + index)}</span>
                    {selected ? "Selected" : "Choose this example"}
                  </button>
                </div>
              );
            }
            return (
              <button
                type="button"
                className={`answer-option ${state}`}
                key={option.id}
                onClick={() => !feedback && onResponse(option.speciesId)}
                aria-checked={selected}
                role="radio"
                disabled={Boolean(feedback)}
              >
                {option.label && <><span className="option-letter">{String.fromCharCode(65 + index)}</span><span>{option.label}</span></>}
              </button>
            );
          })}
        </div>
      )}

      {!typed && !feedback && <button className="primary-button submit-choice" onClick={onSubmit} disabled={!response}>Check answer</button>}

      {!feedback && (
        <div className="skip-row">
          <button type="button" className="skip-button" onClick={onSkip}>
            <span><strong>Skip this question</strong><small>Not counted in your statistics</small></span>
            <ChevronRight size={17} />
          </button>
        </div>
      )}

      {feedback && (
        <div className={`feedback-panel ${feedback.correct ? "correct" : "incorrect"}`} role="status">
          <div>
            <span className="feedback-kicker">{feedback.correct ? "Correct" : "Not quite"}</span>
            {answer && (
              <strong>
                <EbirdSpeciesLink
                  commonName={answer.commonName}
                  scientificName={answer.scientificName}
                />
              </strong>
            )}
            {answer?.scientificName && <em>{answer.scientificName}</em>}
          </div>
          <button className="primary-button" onClick={onNext}>{isLast ? "See results" : "Next question"}<ChevronRight size={18} /></button>
        </div>
      )}
    </article>
  );
}

export function BirdTrainer() {
  const [view, setView] = useState<View>("home");
  const [activeRegionId, setActiveRegionId] = useState(() => {
    if (typeof window === "undefined") return DEFAULT_REGION_ID;
    const saved = window.localStorage.getItem("birdiq-region");
    return regions.some((region) => region.id === saved) ? saved! : DEFAULT_REGION_ID;
  });
  const [theme, setTheme] = useState<Theme>(() => {
    if (typeof window === "undefined") return "system";
    return (window.localStorage.getItem("birdiq-theme") as Theme | null) ?? "system";
  });
  const [dataReady, setDataReady] = useState(false);
  const [catalog, setCatalog] = useState<BirdCatalog>();
  const [catalogStatus, setCatalogStatus] = useState<"loading" | "ready" | "error">("loading");
  const [catalogReload, setCatalogReload] = useState(0);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [speciesSnapshots, setSpeciesSnapshots] = useState<SpeciesSnapshot[]>([]);
  const [challengeRuns, setChallengeRuns] = useState<ChallengeRun[]>([]);
  const [studyTier, setStudyTier] = useState<StudyTier>("core");
  const [selection, setSelection] = useState<QuizModeSelection>("mixed");
  const [questionCount, setQuestionCount] = useState(20);
  const [customCount, setCustomCount] = useState(40);
  const [session, setSession] = useState<SessionRecord>();
  const [sessionCatalog, setSessionCatalog] = useState<BirdCatalog>();
  const [modes, setModes] = useState<QuizMode[]>([]);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [question, setQuestion] = useState<QuizQuestion>();
  const [questionStatus, setQuestionStatus] = useState<"idle" | "loading" | "error">("idle");
  const [response, setResponse] = useState("");
  const [feedback, setFeedback] = useState<Feedback>();
  const [runAttempts, setRunAttempts] = useState<Attempt[]>([]);
  const [runOutcomes, setRunOutcomes] = useState<SessionOutcome[]>([]);
  const [expandedImage, setExpandedImage] = useState<MediaAsset>();
  const [settingsMessage, setSettingsMessage] = useState("");
  const [statsSearch, setStatsSearch] = useState("");
  const [statsScope, setStatsScope] = useState<"current" | "all">("current");
  const [statsCategory, setStatsCategory] = useState<"challenge" | "practice">(
    "challenge",
  );

  const attemptsRef = useRef<Attempt[]>([]);
  const challengeRunsRef = useRef<ChallengeRun[]>([]);
  const sessionCatalogRef = useRef<BirdCatalog | undefined>(undefined);
  const sessionBirdsRef = useRef<BirdSpecies[]>([]);
  const recentSpeciesRef = useRef<string[]>([]);
  const usedMediaRef = useRef(new Set<string>());

  useEffect(() => {
    loadStudyData()
      .then((data) => {
        setAttempts(data.attempts);
        attemptsRef.current = data.attempts;
        setSessions(data.sessions);
        setSpeciesSnapshots(data.speciesSnapshots);
        setChallengeRuns(data.challengeRuns);
        challengeRunsRef.current = data.challengeRuns;
      })
      .finally(() => setDataReady(true));
  }, []);

  useEffect(() => {
    challengeRunsRef.current = challengeRuns;
  }, [challengeRuns]);

  useEffect(() => {
    let active = true;
    loadRegionCatalog(activeRegionId)
      .then((nextCatalog) => {
        if (!active) return;
        setCatalog(nextCatalog);
        setCatalogStatus("ready");
      })
      .catch(() => {
        if (active) setCatalogStatus("error");
      });
    return () => {
      active = false;
    };
  }, [activeRegionId, catalogReload]);

  useEffect(() => {
    if (theme === "system") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.dataset.theme = theme;
    window.localStorage.setItem("birdiq-theme", theme);
  }, [theme]);

  useEffect(() => {
    window.localStorage.setItem("birdiq-region", activeRegionId);
  }, [activeRegionId]);

  useEffect(() => {
    if (!catalog || !dataReady) return;
    const known = new Set(speciesSnapshots.map((snapshot) => snapshot.id));
    const attemptedInCatalog = new Set(
      attempts
        .filter((attempt) => attempt.regionId === catalog.id)
        .map((attempt) => attempt.speciesId),
    );
    const missing = catalog.species
      .filter((bird) => attemptedInCatalog.has(bird.id) && !known.has(bird.id))
      .map((bird) => ({
        id: bird.id,
        commonName: bird.commonName,
        scientificName: bird.scientificName,
      }));
    if (!missing.length) return;
    let active = true;
    void saveSpeciesSnapshots(missing).then(() => {
      if (active) setSpeciesSnapshots((current) => [...current, ...missing]);
    });
    return () => {
      active = false;
    };
  }, [attempts, catalog, dataReady, speciesSnapshots]);

  const activeRegion = getRegion(activeRegionId) ?? regions[0];
  const birds = useMemo(
    () => (catalog ? birdsForTier(catalog, studyTier) : []),
    [catalog, studyTier],
  );
  const regionalAttempts = useMemo(
    () => attempts.filter((attempt) => attempt.regionId === activeRegionId),
    [activeRegionId, attempts],
  );
  const regionalSessions = useMemo(
    () => sessions.filter((item) => item.regionId === activeRegionId),
    [activeRegionId, sessions],
  );
  const displayedAttempts = statsScope === "current" ? regionalAttempts : attempts;
  const stats = useMemo(() => buildStats(displayedAttempts), [displayedAttempts]);
  const totalCorrect = displayedAttempts.reduce(
    (sum, attempt) => sum + Number(attempt.correct),
    0,
  );
  const reviewedSpecies = stats.size;
  const snapshotById = useMemo(
    () => new Map(speciesSnapshots.map((snapshot) => [snapshot.id, snapshot])),
    [speciesSnapshots],
  );
  const challengeStats = useMemo(
    () =>
      buildChallengeStats(
        challengeRuns,
        dateKeyInTimeZone(new Date(), browserTimeZone()),
      ),
    [challengeRuns],
  );

  const loadQuestion = useCallback(async (mode: QuizMode) => {
    setQuestionStatus("loading");
    setQuestion(undefined);
    setFeedback(undefined);
    setResponse("");
    let lastError: unknown;
    const excluded = new Set<string>();

    for (let tryNumber = 0; tryNumber < 22; tryNumber += 1) {
      const available = sessionBirdsRef.current.filter((bird) => !excluded.has(bird.id));
      const activeSessionCatalog = sessionCatalogRef.current;
      if (!activeSessionCatalog) break;
      const answer = chooseSpecies(
        available,
        attemptsRef.current,
        recentSpeciesRef.current,
        activeSessionCatalog.id,
      );
      if (!answer) break;
      try {
        const next = await createQuestion({
          mode,
          answer,
          catalog: sessionBirdsRef.current,
          region: activeSessionCatalog,
          attempts: attemptsRef.current.filter(
            (attempt) => attempt.regionId === activeSessionCatalog.id,
          ),
          mediaHistory: [
            ...attemptsRef.current,
            ...challengeMediaHistory(challengeRunsRef.current),
          ],
          usedMediaIds: usedMediaRef.current,
        });
        recentSpeciesRef.current = [...recentSpeciesRef.current, answer.id].slice(-8);
        mediaIds(next).forEach((id) => usedMediaRef.current.add(id));
        setQuestion(next);
        setQuestionStatus("idle");
        return;
      } catch (error) {
        lastError = error;
        excluded.add(answer.id);
      }
    }

    console.error(lastError);
    setQuestionStatus("error");
  }, []);

  const startPractice = async (
    nextSelection: QuizModeSelection,
    length: number,
  ) => {
    if (!catalog || !birds.length) return;
    const nextSession: SessionRecord = {
      id: crypto.randomUUID(),
      regionId: catalog.id,
      catalogRevision: catalog.revision,
      studyTier,
      kind: "custom",
      selection: nextSelection,
      requestedLength: length,
      startedAt: new Date().toISOString(),
    };
    const nextModes = planModes(nextSelection, length);
    sessionCatalogRef.current = catalog;
    setSessionCatalog(catalog);
    sessionBirdsRef.current = birds;
    await saveSession(nextSession);
    setSessions((current) => [...current, nextSession]);
    setSession(nextSession);
    setModes(nextModes);
    setQuestionIndex(0);
    setRunAttempts([]);
    setRunOutcomes([]);
    recentSpeciesRef.current = [];
    usedMediaRef.current = new Set();
    clearMediaCache();
    setView("quiz");
    await loadQuestion(nextModes[0]);
  };

  const submitAnswer = async () => {
    if (!question || !session || feedback || !response.trim()) return;
    const answer = getBird(sessionCatalogRef.current, question.speciesId);
    if (!answer) return;
    const typed = question.mode === "image-text" || question.mode === "audio-text";
    const correct = typed ? typedAnswerIsCorrect(response, answer.commonName) : response === answer.id;
    const attempt: Attempt = {
      id: crypto.randomUUID(),
      sessionId: session.id,
      regionId: session.regionId,
      catalogRevision: session.catalogRevision,
      speciesId: answer.id,
      mode: question.mode,
      correct,
      response,
      mediaIds: mediaIds(question),
      timestamp: new Date().toISOString(),
    };
    const speciesSnapshot = {
      id: answer.id,
      commonName: answer.commonName,
      scientificName: answer.scientificName,
    };
    await saveAttempt(attempt, speciesSnapshot);
    const nextAttempts = [...attemptsRef.current, attempt];
    attemptsRef.current = nextAttempts;
    setAttempts(nextAttempts);
    setSpeciesSnapshots((current) =>
      current.some((snapshot) => snapshot.id === speciesSnapshot.id)
        ? current
        : [...current, speciesSnapshot],
    );
    setRunAttempts((current) => [...current, attempt]);
    setRunOutcomes((current) => [
      ...current,
      {
        id: question.id,
        speciesId: answer.id,
        mode: question.mode,
        status: correct ? "correct" : "incorrect",
      },
    ]);
    setFeedback({ correct, response });
  };

  const nextQuestion = async () => {
    if (!session) return;
    if (questionIndex >= modes.length - 1) {
      const completedAt = new Date().toISOString();
      await completeSession(session.id, completedAt);
      setSessions((current) => current.map((item) => item.id === session.id ? { ...item, completedAt } : item));
      setView("results");
      return;
    }
    const nextIndex = questionIndex + 1;
    setQuestionIndex(nextIndex);
    await loadQuestion(modes[nextIndex]);
  };

  const skipQuestion = async () => {
    if (!question || feedback) return;
    setRunOutcomes((current) => [
      ...current,
      {
        id: question.id,
        speciesId: question.speciesId,
        mode: question.mode,
        status: "skipped",
      },
    ]);
    await nextQuestion();
  };

  const navigate = (next: View) => {
    if (view === "quiz" && next !== "quiz") {
      if (!window.confirm("Leave this practice session? Completed answers will remain saved.")) return;
    }
    setView(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const toggleTheme = () => setTheme((current) => current === "dark" ? "light" : "dark");

  const handleExport = async () => {
    const bundle = await exportStudyData();
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `birdiq-progress-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    setSettingsMessage("Progress exported.");
  };

  const handleImport = async (file?: File) => {
    if (!file) return;
    try {
      const bundle = await importStudyData(JSON.parse(await file.text()));
      setAttempts(bundle.attempts);
      attemptsRef.current = bundle.attempts;
      setSessions(bundle.sessions);
      setSpeciesSnapshots(bundle.speciesSnapshots);
      setChallengeRuns(bundle.challengeRuns);
      setSettingsMessage("Progress imported successfully.");
    } catch {
      setSettingsMessage("That file is not a valid BirdIQ export.");
    }
  };

  const handleClearHistory = async (scope: "current" | "all") => {
    const targetAttempts = scope === "current" ? regionalAttempts : attempts;
    const targetSessions = scope === "current" ? regionalSessions : sessions;
    const label =
      scope === "current"
        ? `${activeRegion.name} study pack`
        : "complete history across every region";
    if (!window.confirm(`Clear statistics history for ${label}? ${targetSessions.length} saved sessions and ${targetAttempts.length} answers will be deleted. This cannot be undone.`)) return;
    if (scope === "current") {
      await clearRegionStudyData(activeRegionId);
      const nextAttempts = attempts.filter((attempt) => attempt.regionId !== activeRegionId);
      const retainedSpecies = new Set(nextAttempts.map((attempt) => attempt.speciesId));
      setAttempts(nextAttempts);
      attemptsRef.current = nextAttempts;
      setSessions(sessions.filter((item) => item.regionId !== activeRegionId));
      setSpeciesSnapshots((current) => current.filter((snapshot) => retainedSpecies.has(snapshot.id)));
    } else {
      await resetStudyData();
      setAttempts([]);
      attemptsRef.current = [];
      setSessions([]);
      setSpeciesSnapshots([]);
    }
    setStatsSearch("");
    setSettingsMessage(`Statistics history cleared for ${label}.`);
  };

  const handleClearChallengeHistory = async () => {
    if (
      !window.confirm(
        `Clear ${challengeRuns.length} saved Daily BirdIQ Challenge ${challengeRuns.length === 1 ? "run" : "runs"}? Practice history will not be changed.`,
      )
    ) {
      return;
    }
    await clearChallengeHistory();
    setChallengeRuns([]);
    setSettingsMessage("Daily challenge history cleared.");
  };

  const statsRows = useMemo(() => {
    const query = statsSearch.trim().toLocaleLowerCase("en-US");
    return [...stats.values()]
      .map((record) => ({
        ...record,
        bird: getBird(catalog, record.speciesId) ?? snapshotById.get(record.speciesId),
      }))
      .filter((record) => record.bird?.commonName.toLocaleLowerCase("en-US").includes(query))
      .sort((a, b) => a.accuracy - b.accuracy || b.reviews - a.reviews);
  }, [catalog, snapshotById, stats, statsSearch]);

  const selectRegion = (regionId: string) => {
    if (regionId !== activeRegionId) setCatalogStatus("loading");
    setActiveRegionId(regionId);
    setStudyTier("core");
    setStatsScope("current");
    setView("configure");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  if (!dataReady) {
    return <main className="app-loading"><span className="brand-mark"><Feather /></span><p>Opening your field notebook…</p></main>;
  }

  if (view === "home") {
    return (
      <div className="app-shell">
        <BirdIQHeader
          view={view}
          onNavigate={navigate}
          theme={theme}
          onThemeToggle={toggleTheme}
        />
        <DailyChallenge
          runs={challengeRuns}
          onRunSaved={(nextRun) =>
            setChallengeRuns((current) => [
              ...current.filter(
                (item) => item.challengeId !== nextRun.challengeId,
              ),
              nextRun,
            ])
          }
          onOpenPractice={() => setView("configure")}
          onOpenStats={() => {
            setStatsCategory("challenge");
            setView("stats");
          }}
        />
      </div>
    );
  }

  if (catalogStatus === "loading") {
    return <main className="app-loading"><span className="brand-mark"><Feather /></span><p>Opening your regional catalog…</p></main>;
  }

  if (catalogStatus === "error" || !catalog) {
    return <main className="app-loading"><span className="brand-mark"><Feather /></span><h1>We couldn’t open this regional catalog.</h1><button className="primary-button" onClick={() => { setCatalogStatus("loading"); setCatalogReload((value) => value + 1); }}>Try again</button></main>;
  }

  return (
    <div className="app-shell">
      <BirdIQHeader view={view} onNavigate={navigate} theme={theme} onThemeToggle={toggleTheme} />

      {view === "regions" && (
        <main className="page-width regions-page">
          <div className="section-heading"><span className="eyebrow">Study geography</span><h1>Choose your region.</h1><p>Each broad study pack has its own species pool. Switching regions never removes progress from another region.</p></div>
          <div className="region-grid">
            {regions.map((region) => (
              <button key={region.id} className={`region-card ${region.scheme === "birdiq-composite" ? "composite" : ""} ${region.id === activeRegionId ? "selected" : ""}`} onClick={() => selectRegion(region.id)} aria-pressed={region.id === activeRegionId} aria-label={`Select ${region.name} study pack: ${region.expandedSpeciesCount} species`}>
                <span className="region-card-top"><MapPin size={19} /><em>{region.id === activeRegionId ? "Current region" : region.scheme === "birdiq-composite" ? "Combined study pack" : "US study pack"}</em></span>
                <strong>{region.name}</strong>
                <p>{region.description}</p>
                <span className="region-counts"><b>{region.coreSpeciesCount}<small> core</small></b><b>{region.expandedSpeciesCount}<small> expanded</small></b></span>
              </button>
            ))}
          </div>
          <p className="region-note">Catalogs describe birds regularly observed at some point in the year; they are not a live “near me now” forecast.</p>
        </main>
      )}

      {view === "configure" && (
        <main className="page-width narrow-page">
          <button className="back-button" onClick={() => setView("home")}><ArrowLeft size={17} />Back to daily challenge</button>
          <div className="section-heading configure-heading"><span className="eyebrow">Custom quiz · {activeRegion.name}</span><h1>Set your practice.</h1><p>Questions draw from the selected {activeRegion.name} study pack. Region changes never erase saved history.</p></div>
          <section className="config-section region-config">
            <div><span className="eyebrow">Study region</span><h2>{activeRegion.name}</h2><p>{activeRegion.description}</p></div>
            <button className="secondary-button" onClick={() => setView("regions")}><MapPin size={17} />Change region</button>
          </section>
          <section className="config-section">
            <h2>Species pool</h2>
            <div className="tier-options">
              <button className={studyTier === "core" ? "selected" : ""} onClick={() => setStudyTier("core")}><strong>Core species</strong><span>{catalog.species.filter((bird) => bird.tier === "core").length} regularly encountered birds</span></button>
              <button className={studyTier === "expanded" ? "selected" : ""} onClick={() => setStudyTier("expanded")}><strong>Expanded catalog</strong><span>{catalog.species.length} regular and less-common birds</span></button>
            </div>
          </section>
          <section className="config-section">
            <h2>Quiz style</h2>
            <div className="mode-grid">
              {MODE_OPTIONS.map((option) => {
                const Icon = option.icon;
                return <button key={option.value} className={`mode-card ${selection === option.value ? "selected" : ""}`} onClick={() => setSelection(option.value)}><Icon /><span><strong>{option.label}</strong><small>{option.detail}</small></span></button>;
              })}
            </div>
            {selection === "mixed" && <p className="config-note">Mixed practice also includes species name → choose image and species name → choose recording.</p>}
          </section>
          <section className="config-section">
            <h2>Session length</h2>
            <div className="length-options">
              {[10, 20, 30].map((length) => <button key={length} className={questionCount === length ? "selected" : ""} onClick={() => setQuestionCount(length)}><strong>{length}</strong><span>questions</span></button>)}
              <button className={questionCount === -1 ? "selected" : ""} onClick={() => setQuestionCount(-1)}><strong>Custom</strong><span>your pace</span></button>
            </div>
            {questionCount === -1 && <label className="custom-length">Questions<input type="number" min={1} max={100} value={customCount} onChange={(event) => setCustomCount(Math.max(1, Math.min(100, Number(event.target.value))))} /></label>}
          </section>
          <button className="primary-button large start-custom" onClick={() => startPractice(selection, questionCount === -1 ? customCount : questionCount)}>Start {questionCount === -1 ? customCount : questionCount}-question quiz<ChevronRight size={19} /></button>
        </main>
      )}

      {view === "quiz" && (
        <main className="quiz-page page-width">
          <div className="quiz-topbar">
            <button className="back-button" onClick={() => navigate("home")}><X size={18} />End session</button>
            <div className="quiz-progress"><span>{questionIndex + 1} of {modes.length}</span><div><i style={{ width: `${((questionIndex + Number(Boolean(feedback))) / modes.length) * 100}%` }} /></div></div>
            <span className="quiz-score">{activeRegion.shortName} · {runAttempts.filter((item) => item.correct).length} correct · {runOutcomes.filter((item) => item.status === "skipped").length} skipped</span>
          </div>
          {questionStatus === "loading" && <div className="question-loading"><span className="pulse-ring"><Feather /></span><h1>Finding a licensed field example…</h1><p>Photographs and recordings are selected fresh for each question.</p></div>}
          {questionStatus === "error" && <div className="question-loading"><Volume2 /><h1>We couldn’t load enough media.</h1><p>Check your connection, then try another licensed example.</p><button className="primary-button" onClick={() => loadQuestion(modes[questionIndex])}>Try again</button></div>}
          {question && questionStatus === "idle" && <QuizQuestionView question={question} catalog={sessionCatalog ?? catalog} response={response} feedback={feedback} onResponse={setResponse} onSubmit={submitAnswer} onSkip={skipQuestion} onNext={nextQuestion} onExpand={setExpandedImage} isLast={questionIndex === modes.length - 1} />}
        </main>
      )}

      {view === "results" && (
        <main className="page-width results-page">
          <span className="eyebrow">Session complete · {activeRegion.name}</span>
          <h1>{runAttempts.length ? `${percent(runAttempts.filter((item) => item.correct).length, runAttempts.length)}%` : "—"}</h1>
          <p className="results-lead">{runAttempts.filter((item) => item.correct).length} of {runAttempts.length} answered correctly. {runOutcomes.filter((item) => item.status === "skipped").length} skipped {runOutcomes.filter((item) => item.status === "skipped").length === 1 ? "question was" : "questions were"} excluded from your statistics.</p>
          <div className="result-actions"><button className="primary-button large" onClick={() => setView("configure")}>Build another practice quiz</button><button className="secondary-button large" onClick={() => { setStatsCategory("practice"); setView("stats"); }}>Review practice statistics</button></div>
          <section className="session-list">
            <h2>Birds from this session</h2>
            {runOutcomes.map((outcome, index) => {
              const bird = getBird(sessionCatalog, outcome.speciesId);
              return (
                <div key={outcome.id}>
                  <span>{String(index + 1).padStart(2, "0")}</span>
                  <strong>
                    {bird && (
                      <EbirdSpeciesLink
                        commonName={bird.commonName}
                        scientificName={bird.scientificName}
                      />
                    )}
                  </strong>
                  <em>{quizModeLabel(outcome.mode)}</em>
                  <b className={outcome.status}>
                    {outcome.status === "correct"
                      ? "Correct"
                      : outcome.status === "incorrect"
                        ? "Review"
                        : "Skipped"}
                  </b>
                </div>
              );
            })}
          </section>
        </main>
      )}

      {view === "stats" && (
        <main className="page-width stats-page">
          <div className="stats-category" role="group" aria-label="Statistics category">
            <button className={statsCategory === "challenge" ? "active" : ""} onClick={() => setStatsCategory("challenge")}>Daily challenge</button>
            <button className={statsCategory === "practice" ? "active" : ""} onClick={() => setStatsCategory("practice")}>Custom practice</button>
          </div>

          {statsCategory === "challenge" ? (
            <>
              <div className="section-heading stats-heading">
                <div>
                  <span className="eyebrow">Daily BirdIQ Challenge · local record</span>
                  <h1>Challenge statistics.</h1>
                  <p>Lightweight results stay in this browser and never change adaptive practice.</p>
                </div>
                <div className="stats-summary">
                  <span>{challengeStats.plays}<small>played</small></span>
                  <span>{Math.round(challengeStats.accuracy * 100)}%<small>accuracy</small></span>
                  <span>{challengeStats.currentStreak}<small>day streak</small></span>
                </div>
              </div>
              <div className="challenge-stats-grid">
                <article><strong>{challengeStats.averageScore.toFixed(1)}</strong><span>average score</span><small>out of 10</small></article>
                <article><strong>{challengeStats.bestStreak}</strong><span>best streak</span><small>consecutive days</small></article>
                <article><strong>{challengeStats.perfectScores}</strong><span>perfect scores</span><small>10 out of 10</small></article>
                <article><strong>{challengeStats.correct}</strong><span>correct answers</span><small>of {challengeStats.questions}</small></article>
              </div>
              {challengeStats.plays ? (
                <section className="score-distribution">
                  <h2>Score distribution</h2>
                  {challengeStats.scoreDistribution.map((count, score) => (
                    <div key={score}>
                      <span>{score}</span>
                      <i style={{ width: `${count ? Math.max(8, (count / challengeStats.plays) * 100) : 0}%` }} />
                      <b>{count}</b>
                    </div>
                  ))}
                </section>
              ) : (
                <div className="empty-state"><BarChart3 /><h2>No completed challenges yet.</h2><p>Finish today’s ten birds to begin your challenge record.</p><button className="primary-button" onClick={() => setView("home")}>Open today’s challenge</button></div>
              )}
              <div className="stats-toolbar challenge-stats-toolbar">
                <button className="danger-button" onClick={handleClearChallengeHistory}><Trash2 size={17} />Clear challenge history</button>
              </div>
            </>
          ) : (
            <>
              <div className="section-heading stats-heading"><div><span className="eyebrow">Practice record · {statsScope === "current" ? activeRegion.name : "Complete history"}</span><h1>Species statistics.</h1><p>Lowest accuracy appears first so problem birds stay visible.</p></div><div className="stats-summary"><span>{displayedAttempts.length}<small>reviews</small></span><span>{percent(totalCorrect, displayedAttempts.length)}%<small>accuracy</small></span><span>{reviewedSpecies}<small>species</small></span></div></div>
              <div className="stats-scope" role="group" aria-label="Practice statistics scope"><button className={statsScope === "current" ? "active" : ""} onClick={() => setStatsScope("current")}>{activeRegion.name} pack</button><button className={statsScope === "all" ? "active" : ""} onClick={() => setStatsScope("all")}>Complete history</button></div>
              <div className="stats-toolbar"><button className="danger-button" onClick={() => handleClearHistory(statsScope)}><Trash2 size={17} />Clear {statsScope === "current" ? `${activeRegion.shortName} pack` : "practice history"}</button><label>Find a species<input value={statsSearch} onChange={(event) => setStatsSearch(event.target.value)} placeholder="Search common names" /></label></div>
              {statsRows.length ? <div className="stats-table" role="table" aria-label="Species statistics"><div className="stats-row header" role="row"><span>Species</span><span>Reviews</span><span>Accuracy</span></div>{statsRows.map((record) => <div className="stats-row" role="row" key={record.speciesId}><span><strong>{record.bird?.commonName}</strong><em>{record.bird?.scientificName}</em></span><span>{record.reviews}</span><span><i style={{ width: `${record.accuracy * 100}%` }} /><b>{record.correct}/{record.reviews} · {Math.round(record.accuracy * 100)}%</b></span></div>)}</div> : <div className="empty-state"><BarChart3 /><h2>No practice reviews yet.</h2><p>Complete a custom practice question and its species statistics will appear here.</p><button className="primary-button" onClick={() => setView("configure")}>Build custom practice</button></div>}
            </>
          )}
        </main>
      )}

      {view === "settings" && (
        <main className="page-width settings-page">
          <div className="section-heading"><span className="eyebrow">Preferences & data</span><h1>Your field notebook.</h1><p>Your practice and challenge history stay in this browser. Shared daily challenge content contains no personal data.</p></div>
          <div className="settings-grid">
            <section><h2>Appearance</h2><p>Choose a theme or follow this device.</p><div className="theme-options">{(["system", "light", "dark"] as Theme[]).map((option) => <button key={option} className={theme === option ? "selected" : ""} onClick={() => setTheme(option)}>{option === "light" ? <Sun /> : option === "dark" ? <Moon /> : <RefreshCw />}<span>{option}</span></button>)}</div></section>
            <section><h2>Progress data</h2><p>Export or restore both records, or clear challenge and practice history independently.</p><div className="settings-actions"><button className="secondary-button" onClick={handleExport}><Download size={17} />Export JSON</button><label className="secondary-button file-button"><Upload size={17} />Import JSON<input type="file" accept="application/json" onChange={(event) => handleImport(event.target.files?.[0])} /></label><button className="danger-button" onClick={handleClearChallengeHistory}><Trash2 size={17} />Clear challenges</button><button className="danger-button" onClick={() => handleClearHistory("current")}><Trash2 size={17} />Clear {activeRegion.shortName} practice</button><button className="danger-button" onClick={() => handleClearHistory("all")}><Trash2 size={17} />Clear all practice</button></div>{settingsMessage && <p className="settings-message" role="status">{settingsMessage}</p>}</section>
            <section className="catalog-info"><h2>{activeRegion.name} catalog</h2><p><strong>{catalog.species.length} species</strong> across {catalog.geographicUnits.length} geographic {catalog.geographicUnits.length === 1 ? "unit" : "units"}. The default core pool contains {catalog.species.filter((bird) => bird.tier === "core").length} species.</p><dl><div><dt>Catalog generated</dt><dd>{new Date(catalog.generatedAt).toLocaleDateString()}</dd></div><div><dt>Occurrence source</dt><dd>iNaturalist research-grade observations</dd></div><div><dt>Media source</dt><dd>Regional licensed media, then fallback</dd></div></dl></section>
            <section className="credits-info"><h2>Media & licensing</h2><p>Each asset keeps its creator credit, source link, and Creative Commons license. Noncommercial assets are flagged by their displayed license and should be audited before any commercial release.</p><a href="https://www.inaturalist.org" target="_blank" rel="noreferrer">Visit iNaturalist <ChevronRight size={16} /></a></section>
          </div>
        </main>
      )}

      {expandedImage && <div className="lightbox" role="dialog" aria-modal="true" aria-label="Enlarged bird photograph" onClick={() => setExpandedImage(undefined)}><button aria-label="Close enlarged image"><X /></button><img src={expandedImage.url} alt="Enlarged bird identification photograph" /><MediaCredit asset={expandedImage} /></div>}
    </div>
  );
}
