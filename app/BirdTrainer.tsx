"use client";

/* eslint-disable @next/next/no-img-element -- quiz media comes from validated dynamic provider URLs */

import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  ChevronRight,
  Download,
  Expand,
  Feather,
  Image as ImageIcon,
  Keyboard,
  MapPin,
  Moon,
  Play,
  RefreshCw,
  Settings,
  Sun,
  Target,
  Trash2,
  Upload,
  Volume2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  buildStats,
  chooseSpecies,
  planModes,
  quizModeLabel,
  typedAnswerIsCorrect,
} from "./domain/quiz-engine";
import {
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
  Attempt,
  BirdCatalog,
  BirdSpecies,
  MediaAsset,
  QuestionOption,
  QuizMode,
  QuizModeSelection,
  QuizQuestion,
  RegionDefinition,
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

function percent(correct: number, total: number) {
  return total ? Math.round((correct / total) * 100) : 0;
}

function BirdIQHeader({
  view,
  onNavigate,
  region,
  theme,
  onThemeToggle,
}: {
  view: View;
  onNavigate: (view: View) => void;
  region: RegionDefinition;
  theme: Theme;
  onThemeToggle: () => void;
}) {
  return (
    <header className="site-header">
      <button className="brand" onClick={() => onNavigate("home")} aria-label="BirdIQ home">
        <span className="brand-mark"><Feather size={20} /></span>
        <span>BirdIQ</span>
      </button>
      {view !== "quiz" && (
        <nav className="main-nav" aria-label="Primary navigation">
          <button className={`region-nav ${view === "regions" ? "active" : ""}`} onClick={() => onNavigate("regions")} aria-label={`Change study region. Current region: ${region.name}`}><MapPin size={16} /><span>{region.shortName}</span></button>
          <button className={view === "home" || view === "configure" ? "active" : ""} onClick={() => onNavigate("home")}>Practice</button>
          <button className={view === "stats" ? "active" : ""} onClick={() => onNavigate("stats")}>Statistics</button>
          <button className={view === "settings" ? "active" : ""} onClick={() => onNavigate("settings")} aria-label="Settings"><Settings size={18} /></button>
          <button className="theme-toggle" onClick={onThemeToggle} aria-label="Toggle light and dark mode">
            {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
          </button>
        </nav>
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
            <strong>{answer?.commonName}</strong>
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

  const attemptsRef = useRef<Attempt[]>([]);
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
      })
      .finally(() => setDataReady(true));
  }, []);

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
  const currentStats = useMemo(() => buildStats(regionalAttempts), [regionalAttempts]);
  const totalCorrect = displayedAttempts.reduce(
    (sum, attempt) => sum + Number(attempt.correct),
    0,
  );
  const regionalCorrect = regionalAttempts.reduce(
    (sum, attempt) => sum + Number(attempt.correct),
    0,
  );
  const reviewedSpecies = stats.size;
  const regionalReviewedSpecies = currentStats.size;
  const activeSpeciesDescription =
    activeRegion.id === "all-regions"
      ? "species from every available region"
      : `${activeRegion.name} species`;
  const snapshotById = useMemo(
    () => new Map(speciesSnapshots.map((snapshot) => [snapshot.id, snapshot])),
    [speciesSnapshots],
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

  const startPractice = async (kind: "daily" | "custom", nextSelection: QuizModeSelection, length: number) => {
    if (!catalog || !birds.length) return;
    const nextSession: SessionRecord = {
      id: crypto.randomUUID(),
      regionId: catalog.id,
      catalogRevision: catalog.revision,
      studyTier,
      kind,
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
    setView("home");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  if (!dataReady || catalogStatus === "loading") {
    return <main className="app-loading"><span className="brand-mark"><Feather /></span><p>Opening your field notebook…</p></main>;
  }

  if (catalogStatus === "error" || !catalog) {
    return <main className="app-loading"><span className="brand-mark"><Feather /></span><h1>We couldn’t open this regional catalog.</h1><button className="primary-button" onClick={() => { setCatalogStatus("loading"); setCatalogReload((value) => value + 1); }}>Try again</button></main>;
  }

  return (
    <div className="app-shell">
      <BirdIQHeader view={view} onNavigate={navigate} region={activeRegion} theme={theme} onThemeToggle={toggleTheme} />

      {view === "home" && (
        <main>
          <section className="hero page-width">
            <div className="hero-copy">
              <span className="eyebrow">{activeRegion.name} · sight & sound</span>
              <h1>Know the bird<br /><em>before</em> the reveal.</h1>
              <p>Adaptive identification practice drawn from {birds.length} {activeSpeciesDescription}—built to strengthen recall, not recognition shortcuts.</p>
              <div className="hero-actions">
                <button className="primary-button large" onClick={() => startPractice("daily", "mixed", 20)}><Play size={18} fill="currentColor" />Start daily practice</button>
                <button className="secondary-button large" onClick={() => setView("configure")}>Build a custom quiz</button>
              </div>
              <p className="quiet-note">20 questions · balanced modes · no streak pressure</p>
            </div>
            <aside className="field-card" aria-label="Your practice snapshot">
              <div className="field-card-top">
                <span className="eyebrow">Field notes</span>
                <span className="edition">{activeRegion.shortName.toUpperCase()} / 01</span>
              </div>
              <div className="field-card-mark"><Feather size={48} strokeWidth={1.25} /></div>
              <dl className="snapshot-grid">
                <div><dt>Reviewed</dt><dd>{regionalReviewedSpecies}<small> / {birds.length} species</small></dd></div>
                <div><dt>Accuracy</dt><dd>{percent(regionalCorrect, regionalAttempts.length)}<small>%</small></dd></div>
                <div><dt>Observations</dt><dd>{regionalAttempts.length}<small> questions</small></dd></div>
              </dl>
              <div className="field-card-footer"><span>Local study record</span><span>{regionalSessions.filter((item) => item.completedAt).length} sessions</span></div>
            </aside>
          </section>

          <section className="practice-principles page-width">
            <div className="section-heading"><span className="eyebrow">Built for durable learning</span><h2>Practice that changes with you.</h2></div>
            <div className="principle-grid">
              <article><span>01</span><Target /><h3>Adaptive selection</h3><p>Unseen and troublesome species receive more attention without pushing familiar birds out of rotation.</p></article>
              <article><span>02</span><RefreshCw /><h3>Varied examples</h3><p>Fresh photographs and recordings keep you learning field marks and voices—not memorizing one asset.</p></article>
              <article><span>03</span><BookOpen /><h3>Useful difficulty</h3><p>Related birds become distractors, so each choice asks you to discriminate between plausible answers.</p></article>
            </div>
          </section>
        </main>
      )}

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
          <button className="back-button" onClick={() => setView("home")}><ArrowLeft size={17} />Back to practice</button>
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
          <button className="primary-button large start-custom" onClick={() => startPractice("custom", selection, questionCount === -1 ? customCount : questionCount)}>Start {questionCount === -1 ? customCount : questionCount}-question quiz<ChevronRight size={19} /></button>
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
          <div className="result-actions"><button className="primary-button large" onClick={() => startPractice("daily", "mixed", 20)}>Practice another 20</button><button className="secondary-button large" onClick={() => setView("stats")}>Review statistics</button></div>
          <section className="session-list">
            <h2>Birds from this session</h2>
            {runOutcomes.map((outcome, index) => <div key={outcome.id}><span>{String(index + 1).padStart(2, "0")}</span><strong>{getBird(sessionCatalog, outcome.speciesId)?.commonName}</strong><em>{quizModeLabel(outcome.mode)}</em><b className={outcome.status}>{outcome.status === "correct" ? "Correct" : outcome.status === "incorrect" ? "Review" : "Skipped"}</b></div>)}
          </section>
        </main>
      )}

      {view === "stats" && (
        <main className="page-width stats-page">
          <div className="section-heading stats-heading"><div><span className="eyebrow">Study record · {statsScope === "current" ? activeRegion.name : "Complete history"}</span><h1>Species statistics.</h1><p>Lowest accuracy appears first so problem birds stay visible.</p></div><div className="stats-summary"><span>{displayedAttempts.length}<small>reviews</small></span><span>{percent(totalCorrect, displayedAttempts.length)}%<small>accuracy</small></span><span>{reviewedSpecies}<small>species</small></span></div></div>
          <div className="stats-scope" role="group" aria-label="Statistics scope"><button className={statsScope === "current" ? "active" : ""} onClick={() => setStatsScope("current")}>{activeRegion.name} pack</button><button className={statsScope === "all" ? "active" : ""} onClick={() => setStatsScope("all")}>Complete history</button></div>
          <div className="stats-toolbar"><button className="danger-button" onClick={() => handleClearHistory(statsScope)}><Trash2 size={17} />Clear {statsScope === "current" ? `${activeRegion.shortName} pack` : "complete history"}</button><label>Find a species<input value={statsSearch} onChange={(event) => setStatsSearch(event.target.value)} placeholder="Search common names" /></label></div>
          {statsRows.length ? <div className="stats-table" role="table" aria-label="Species statistics"><div className="stats-row header" role="row"><span>Species</span><span>Reviews</span><span>Accuracy</span></div>{statsRows.map((record) => <div className="stats-row" role="row" key={record.speciesId}><span><strong>{record.bird?.commonName}</strong><em>{record.bird?.scientificName}</em></span><span>{record.reviews}</span><span><i style={{ width: `${record.accuracy * 100}%` }} /><b>{record.correct}/{record.reviews} · {Math.round(record.accuracy * 100)}%</b></span></div>)}</div> : <div className="empty-state"><BarChart3 /><h2>No reviews yet.</h2><p>Complete a practice question and its species statistics will appear here.</p><button className="primary-button" onClick={() => setView("home")}>Start practicing</button></div>}
        </main>
      )}

      {view === "settings" && (
        <main className="page-width settings-page">
          <div className="section-heading"><span className="eyebrow">Preferences & data</span><h1>Your field notebook.</h1><p>Everything is stored only in this browser. No account or local database service is required.</p></div>
          <div className="settings-grid">
            <section><h2>Appearance</h2><p>Choose a theme or follow this device.</p><div className="theme-options">{(["system", "light", "dark"] as Theme[]).map((option) => <button key={option} className={theme === option ? "selected" : ""} onClick={() => setTheme(option)}>{option === "light" ? <Sun /> : option === "dark" ? <Moon /> : <RefreshCw />}<span>{option}</span></button>)}</div></section>
            <section><h2>Progress data</h2><p>Export every region, restore a backup, or clear statistics by scope.</p><div className="settings-actions"><button className="secondary-button" onClick={handleExport}><Download size={17} />Export JSON</button><label className="secondary-button file-button"><Upload size={17} />Import JSON<input type="file" accept="application/json" onChange={(event) => handleImport(event.target.files?.[0])} /></label><button className="danger-button" onClick={() => handleClearHistory("current")}><Trash2 size={17} />Clear {activeRegion.shortName} pack</button><button className="danger-button" onClick={() => handleClearHistory("all")}><Trash2 size={17} />Clear complete history</button></div>{settingsMessage && <p className="settings-message" role="status">{settingsMessage}</p>}</section>
            <section className="catalog-info"><h2>{activeRegion.name} catalog</h2><p><strong>{catalog.species.length} species</strong> across {catalog.geographicUnits.length} geographic {catalog.geographicUnits.length === 1 ? "unit" : "units"}. The default core pool contains {catalog.species.filter((bird) => bird.tier === "core").length} species.</p><dl><div><dt>Catalog generated</dt><dd>{new Date(catalog.generatedAt).toLocaleDateString()}</dd></div><div><dt>Occurrence source</dt><dd>iNaturalist research-grade observations</dd></div><div><dt>Media source</dt><dd>Regional licensed media, then fallback</dd></div></dl></section>
            <section className="credits-info"><h2>Media & licensing</h2><p>Each asset keeps its creator credit, source link, and Creative Commons license. Noncommercial assets are flagged by their displayed license and should be audited before any commercial release.</p><a href="https://www.inaturalist.org" target="_blank" rel="noreferrer">Visit iNaturalist <ChevronRight size={16} /></a></section>
          </div>
        </main>
      )}

      {expandedImage && <div className="lightbox" role="dialog" aria-modal="true" aria-label="Enlarged bird photograph" onClick={() => setExpandedImage(undefined)}><button aria-label="Close enlarged image"><X /></button><img src={expandedImage.url} alt="Enlarged bird identification photograph" /><MediaCredit asset={expandedImage} /></div>}
    </div>
  );
}
