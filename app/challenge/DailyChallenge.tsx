"use client";

/* eslint-disable @next/next/no-img-element -- challenge media uses frozen licensed provider URLs */

import {
  Check,
  ChevronRight,
  Copy,
  Feather,
  Flame,
  Globe2,
  Play,
  RefreshCw,
  Share2,
  Volume2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type {
  ChallengeMediaSet,
  ChallengeResponse,
  ChallengeRun,
  ChallengeStats,
  DailyChallengeEnvelope,
} from "../domain/challenge-types";
import {
  browserTimeZone,
  buildChallengeStats,
  challengeAnswerIsCorrect,
  challengeScore,
  createChallengeShareText,
  formatResetCountdown,
  normalizeChallengeAnswer,
} from "../domain/daily-challenge";
import { saveChallengeRun } from "../domain/storage";
import type { MediaAsset } from "../domain/types";

type ChallengeScreen = "landing" | "play" | "results";

interface DailyChallengeProps {
  runs: ChallengeRun[];
  onRunSaved: (run: ChallengeRun) => void;
  onOpenPractice: () => void;
  onOpenStats: () => void;
}

function MediaCredit({ asset }: { asset: MediaAsset }) {
  return (
    <p className="media-credit">
      <a href={asset.sourceUrl} target="_blank" rel="noreferrer">
        {asset.attribution}
      </a>
      <span aria-hidden="true"> · </span>
      <a href={asset.licenseUrl} target="_blank" rel="noreferrer">
        {asset.licenseCode}
      </a>
    </p>
  );
}

function ChallengeImage({
  media,
  alt,
  compact = false,
}: {
  media: ChallengeMediaSet;
  alt: string;
  compact?: boolean;
}) {
  const assets = [media.primary, ...media.backups];
  const [assetIndex, setAssetIndex] = useState(0);
  const asset = assets[Math.min(assetIndex, assets.length - 1)];

  return (
    <figure className={compact ? "challenge-image compact" : "challenge-image"}>
      <img
        src={asset.url}
        alt={alt}
        onError={() =>
          setAssetIndex((current) =>
            Math.min(current + 1, assets.length - 1),
          )
        }
      />
      <figcaption>
        <MediaCredit asset={asset} />
      </figcaption>
    </figure>
  );
}

function ChallengeSoundbite({
  media,
  startSeconds,
  durationSeconds,
  compact = false,
}: {
  media: ChallengeMediaSet;
  startSeconds: number;
  durationSeconds: number;
  compact?: boolean;
}) {
  const assets = [media.primary, ...media.backups];
  const [assetIndex, setAssetIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [played, setPlayed] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);
  const asset = assets[Math.min(assetIndex, assets.length - 1)];

  useEffect(() => {
    const player = audioRef.current;
    return () => {
      player?.pause();
    };
  }, []);

  const play = async () => {
    const player = audioRef.current;
    if (!player) return;
    document.querySelectorAll("audio").forEach((other) => {
      if (other !== player) other.pause();
    });
    player.currentTime = startSeconds;
    try {
      await player.play();
      setPlaying(true);
      setPlayed(true);
    } catch {
      setPlaying(false);
    }
  };

  const stopAtBoundary = () => {
    const player = audioRef.current;
    if (!player) return;
    if (player.currentTime >= startSeconds + durationSeconds) {
      player.pause();
      setPlaying(false);
    }
  };

  return (
    <div className={compact ? "challenge-audio compact" : "challenge-audio"}>
      <audio
        ref={audioRef}
        preload="metadata"
        src={asset.url}
        onTimeUpdate={stopAtBoundary}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onError={() => {
          setPlaying(false);
          setAssetIndex((current) =>
            Math.min(current + 1, assets.length - 1),
          );
        }}
      />
      <button
        type="button"
        className="soundbite-button"
        onClick={play}
        aria-label={`${played ? "Replay" : "Play"} ${durationSeconds}-second bird soundbite`}
      >
        <span className={playing ? "soundbite-icon playing" : "soundbite-icon"}>
          {playing ? <Volume2 /> : played ? <RefreshCw /> : <Play fill="currentColor" />}
        </span>
        <span>
          <strong>{playing ? "Playing soundbite…" : played ? "Replay soundbite" : "Play soundbite"}</strong>
          <small>{durationSeconds} seconds · unlimited replays</small>
        </span>
      </button>
      <MediaCredit asset={asset} />
    </div>
  );
}

function ChallengeSnapshot({ stats }: { stats: ChallengeStats }) {
  return (
    <aside className="field-card challenge-snapshot" aria-label="Your challenge statistics">
      <div className="field-card-top">
        <span className="eyebrow">Challenge record</span>
        <span className="edition">LOCAL / 01</span>
      </div>
      <div className="field-card-mark">
        <Flame size={48} strokeWidth={1.25} />
      </div>
      <dl className="snapshot-grid">
        <div>
          <dt>Played</dt>
          <dd>{stats.plays}<small> challenges</small></dd>
        </div>
        <div>
          <dt>Accuracy</dt>
          <dd>{Math.round(stats.accuracy * 100)}<small>%</small></dd>
        </div>
        <div>
          <dt>Streak</dt>
          <dd>{stats.currentStreak}<small> days</small></dd>
        </div>
      </dl>
      <div className="field-card-footer">
        <span>Best streak</span>
        <span>{stats.bestStreak} days</span>
      </div>
    </aside>
  );
}

function ChallengeLanding({
  envelope,
  run,
  stats,
  countdown,
  onStart,
  onOpenPractice,
}: {
  envelope: DailyChallengeEnvelope;
  run?: ChallengeRun;
  stats: ChallengeStats;
  countdown: string;
  onStart: () => void;
  onOpenPractice: () => void;
}) {
  const action =
    run?.status === "completed"
      ? "View today’s results"
      : run?.status === "in-progress"
        ? `Resume question ${run.responses.length + 1}`
        : "Play today’s challenge";

  return (
    <main>
      <section className="hero challenge-hero page-width">
        <div className="hero-copy">
          <span className="eyebrow">
            Challenge #{envelope.manifest.challengeNumber} · resets in {countdown}
          </span>
          <h1>
            Daily BirdIQ
            <br />
            <em>Challenge.</em>
          </h1>
          <p>
            Ten birds. One photograph and one soundbite each. Write the common
            name, then compare your spoiler-free result with everyone playing
            today.
          </p>
          <div className="challenge-composition" aria-label="Challenge composition">
            <span><strong>7</strong> North America</span>
            <span><strong>3</strong> Around the world</span>
            <span><strong>10s</strong> Soundbites</span>
          </div>
          <div className="hero-actions">
            <button className="primary-button large" onClick={onStart}>
              <Play size={18} fill="currentColor" />
              {action}
            </button>
            <button className="secondary-button large" onClick={onOpenPractice}>
              Custom practice
            </button>
          </div>
          <p className="quiet-note">
            One scored run per browser · written answers · no skips
          </p>
        </div>
        <ChallengeSnapshot stats={stats} />
      </section>
      <section className="practice-principles challenge-principles page-width">
        <div className="section-heading">
          <span className="eyebrow">A shared daily field test</span>
          <h2>Same birds. Same examples. Your recall.</h2>
        </div>
        <div className="principle-grid">
          <article>
            <span>01</span>
            <Globe2 />
            <h3>Continental mix</h3>
            <p>Seven North American birds meet three species from elsewhere in the world.</p>
          </article>
          <article>
            <span>02</span>
            <Volume2 />
            <h3>Sight and sound</h3>
            <p>Every prompt pairs a licensed photograph with the same bird’s ten-second recording.</p>
          </article>
          <article>
            <span>03</span>
            <Feather />
            <h3>Separate from practice</h3>
            <p>Challenge scores build streaks without changing regional practice or species statistics.</p>
          </article>
        </div>
      </section>
    </main>
  );
}

function ChallengePlayer({
  envelope,
  run,
  questionIndex,
  response,
  feedback,
  onResponse,
  onSubmit,
  onNext,
  onLeave,
}: {
  envelope: DailyChallengeEnvelope;
  run: ChallengeRun;
  questionIndex: number;
  response: string;
  feedback?: ChallengeResponse;
  onResponse: (value: string) => void;
  onSubmit: () => void;
  onNext: () => void;
  onLeave: () => void;
}) {
  const question = envelope.manifest.questions[questionIndex];
  const isLast = questionIndex === envelope.manifest.questions.length - 1;

  return (
    <main className="quiz-page challenge-player page-width">
      <div className="quiz-topbar">
        <button className="back-button" onClick={onLeave}>
          <X size={18} />
          Save & exit
        </button>
        <div className="quiz-progress">
          <span>{questionIndex + 1} of {envelope.manifest.questions.length}</span>
          <div>
            <i
              style={{
                width: `${((questionIndex + Number(Boolean(feedback))) / envelope.manifest.questions.length) * 100}%`,
              }}
            />
          </div>
        </div>
        <span className="quiz-score">
          Challenge #{envelope.manifest.challengeNumber} · {challengeScore(run)} correct
        </span>
      </div>

      <article className="question-card challenge-question-card">
        <div className="question-heading">
          <span className="eyebrow">Photograph + sound · written answer</span>
          <h1>Which bird is this?</h1>
        </div>
        <div className="challenge-media-grid">
          <ChallengeImage
            key={question.image.primary.id}
            media={question.image}
            alt={feedback ? question.commonName : "Daily bird identification challenge photograph"}
          />
          <ChallengeSoundbite
            key={question.audio.primary.id}
            media={question.audio}
            startSeconds={question.clipStartSeconds}
            durationSeconds={question.clipDurationSeconds}
          />
        </div>

        <form
          className="typed-answer challenge-answer"
          onSubmit={(event) => {
            event.preventDefault();
            if (!feedback) onSubmit();
          }}
        >
          <label htmlFor="daily-species-answer">Common name</label>
          <div className="input-row">
            <input
              id="daily-species-answer"
              value={response}
              onChange={(event) => onResponse(event.target.value)}
              placeholder="e.g. American Robin"
              autoCapitalize="words"
              autoComplete="off"
              spellCheck={false}
              disabled={Boolean(feedback)}
              autoFocus
            />
            {!feedback && (
              <button
                className="primary-button"
                type="submit"
                disabled={!response.trim()}
              >
                Check answer
              </button>
            )}
          </div>
          <p className="answer-rule">
            Capitalization, punctuation, hyphens, and accent marks are flexible.
          </p>
        </form>

        {feedback && (
          <div
            className={`feedback-panel ${feedback.correct ? "correct" : "incorrect"}`}
            role="status"
          >
            <div>
              <span className="feedback-kicker">
                {feedback.correct ? "Correct" : "Not quite"}
              </span>
              <strong>{question.commonName}</strong>
              <em>{question.scientificName} · {question.continent}</em>
            </div>
            <button className="primary-button" onClick={onNext}>
              {isLast ? "See results" : "Next bird"}
              <ChevronRight size={18} />
            </button>
          </div>
        )}
      </article>
    </main>
  );
}

function ChallengeResults({
  envelope,
  run,
  stats,
  countdown,
  shareStatus,
  onShare,
  onCopy,
  onOpenStats,
}: {
  envelope: DailyChallengeEnvelope;
  run: ChallengeRun;
  stats: ChallengeStats;
  countdown: string;
  shareStatus: string;
  onShare: () => void;
  onCopy: () => void;
  onOpenStats: () => void;
}) {
  const shareText = createChallengeShareText(envelope.manifest, run);
  const xUrl = `https://x.com/intent/post?${new URLSearchParams({ text: shareText })}`;

  return (
    <main className="page-width results-page challenge-results">
      <span className="eyebrow">
        Daily BirdIQ Challenge #{envelope.manifest.challengeNumber}
      </span>
      <h1>{challengeScore(run)}/10</h1>
      <div className="share-grid" aria-label="Challenge outcomes">
        {run.responses.map((item, index) => (
          <span
            key={item.questionId}
            className={item.correct ? "correct" : "incorrect"}
            aria-label={`Question ${index + 1}: ${item.correct ? "correct" : "incorrect"}`}
          >
            {item.correct ? <Check /> : <X />}
          </span>
        ))}
      </div>
      <p className="results-lead">
        {challengeScore(run)} of 10 birds identified correctly. Your practice
        statistics were not changed. The next challenge arrives in {countdown}.
      </p>
      <div className="result-actions challenge-share-actions">
        <button className="primary-button large" onClick={onShare}>
          <Share2 size={18} />
          Share results
        </button>
        <button className="secondary-button large" onClick={onCopy}>
          <Copy size={18} />
          Copy
        </button>
        <a className="secondary-button large" href={xUrl} target="_blank" rel="noreferrer">
          Share to X
        </a>
      </div>
      {shareStatus && <p className="share-status" role="status">{shareStatus}</p>}

      <section className="challenge-result-stats" aria-label="Challenge statistics">
        <div><strong>{stats.plays}</strong><span>played</span></div>
        <div><strong>{Math.round(stats.accuracy * 100)}%</strong><span>accuracy</span></div>
        <div><strong>{stats.currentStreak}</strong><span>current streak</span></div>
        <div><strong>{stats.bestStreak}</strong><span>best streak</span></div>
        <button className="text-button" onClick={onOpenStats}>View all statistics</button>
      </section>

      <section className="challenge-review">
        <div className="section-heading">
          <span className="eyebrow">Today’s field notes</span>
          <h2>Review all ten birds.</h2>
        </div>
        <div className="challenge-review-grid">
          {envelope.manifest.questions.map((question, index) => {
            const answer = run.responses.find(
              (item) => item.questionId === question.id,
            );
            return (
              <article key={question.id}>
                <ChallengeImage
                  media={question.image}
                  alt={question.commonName}
                  compact
                />
                <div className="challenge-review-copy">
                  <span className={answer?.correct ? "review-correct" : "review-incorrect"}>
                    {String(index + 1).padStart(2, "0")} · {answer?.correct ? "Correct" : "Review"}
                  </span>
                  <h3>{question.commonName}</h3>
                  <em>{question.scientificName}</em>
                  <p>{question.continent}</p>
                  {!answer?.correct && <small>Your answer: {answer?.response}</small>}
                  <ChallengeSoundbite
                    media={question.audio}
                    startSeconds={question.clipStartSeconds}
                    durationSeconds={question.clipDurationSeconds}
                    compact
                  />
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </main>
  );
}

export function DailyChallenge({
  runs,
  onRunSaved,
  onOpenPractice,
  onOpenStats,
}: DailyChallengeProps) {
  const [envelope, setEnvelope] = useState<DailyChallengeEnvelope>();
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [screen, setScreen] = useState<ChallengeScreen>("landing");
  const [run, setRun] = useState<ChallengeRun>();
  const [questionIndex, setQuestionIndex] = useState(0);
  const [response, setResponse] = useState("");
  const [feedback, setFeedback] = useState<ChallengeResponse>();
  const [shareStatus, setShareStatus] = useState("");
  const [clock, setClock] = useState(() => Date.now());
  const requestNumber = useRef(0);

  const loadChallenge = async () => {
    const currentRequest = ++requestNumber.current;
    setStatus("loading");
    try {
      const timeZone = browserTimeZone();
      const result = await fetch(
        `/api/daily?${new URLSearchParams({ timeZone })}`,
        { cache: "no-store" },
      );
      if (!result.ok) throw new Error(`Daily challenge returned ${result.status}`);
      const nextEnvelope = (await result.json()) as DailyChallengeEnvelope;
      if (currentRequest !== requestNumber.current) return;
      const saved = runs.find(
        (item) => item.challengeId === nextEnvelope.manifest.id,
      );
      setEnvelope(nextEnvelope);
      setRun(saved);
      setQuestionIndex(saved?.responses.length ?? 0);
      setResponse("");
      setFeedback(undefined);
      setScreen(saved?.status === "completed" ? "results" : "landing");
      setStatus("ready");
    } catch {
      if (currentRequest === requestNumber.current) setStatus("error");
    }
  };

  useEffect(() => {
    const timeout = window.setTimeout(() => void loadChallenge(), 0);
    return () => {
      window.clearTimeout(timeout);
      requestNumber.current += 1;
    };
    // Runs are intentionally read at request time; saved updates are handled locally.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const interval = window.setInterval(() => setClock(Date.now()), 30_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (
      envelope &&
      status === "ready" &&
      screen !== "play" &&
      clock >= new Date(envelope.resetAt).getTime()
    ) {
      const timeout = window.setTimeout(() => void loadChallenge(), 0);
      return () => window.clearTimeout(timeout);
    }
    // loadChallenge intentionally reads the latest runs at the reset boundary.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clock, envelope?.resetAt, screen, status]);

  const stats = useMemo(
    () =>
      buildChallengeStats(
        runs.some((item) => item.challengeId === run?.challengeId)
          ? runs
          : run
            ? [...runs, run]
            : runs,
        envelope?.manifest.challengeDate ?? new Date().toISOString().slice(0, 10),
      ),
    [envelope?.manifest.challengeDate, run, runs],
  );
  const countdown = envelope
    ? formatResetCountdown(envelope.resetAt, clock)
    : "—";

  const persistRun = async (nextRun: ChallengeRun) => {
    await saveChallengeRun(nextRun);
    setRun(nextRun);
    onRunSaved(nextRun);
  };

  const start = async () => {
    if (!envelope) return;
    if (run?.status === "completed") {
      setScreen("results");
      return;
    }
    if (run?.status === "in-progress") {
      setQuestionIndex(run.responses.length);
      setScreen("play");
      return;
    }
    const nextRun: ChallengeRun = {
      challengeId: envelope.manifest.id,
      challengeDate: envelope.manifest.challengeDate,
      challengeNumber: envelope.manifest.challengeNumber,
      timeZone: envelope.timeZone,
      manifest: envelope.manifest,
      responses: [],
      status: "in-progress",
      startedAt: new Date().toISOString(),
    };
    await persistRun(nextRun);
    setQuestionIndex(0);
    setScreen("play");
  };

  const submit = async () => {
    if (!envelope || !run || feedback || !response.trim()) return;
    const question = envelope.manifest.questions[questionIndex];
    const answeredAt = new Date().toISOString();
    const answer: ChallengeResponse = {
      questionId: question.id,
      response: response.trim(),
      normalizedResponse: normalizeChallengeAnswer(response),
      correct: challengeAnswerIsCorrect(
        response,
        question.commonName,
        question.acceptedAnswers,
      ),
      answeredAt,
    };
    const responses = [...run.responses, answer];
    const complete = responses.length === envelope.manifest.questions.length;
    await persistRun({
      ...run,
      responses,
      status: complete ? "completed" : "in-progress",
      completedAt: complete ? answeredAt : undefined,
    });
    setFeedback(answer);
  };

  const next = () => {
    if (!envelope || !feedback) return;
    if (questionIndex >= envelope.manifest.questions.length - 1) {
      setScreen("results");
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    setQuestionIndex((current) => current + 1);
    setResponse("");
    setFeedback(undefined);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const shareText =
    envelope && run ? createChallengeShareText(envelope.manifest, run) : "";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setShareStatus("Results copied to your clipboard.");
    } catch {
      setShareStatus("We couldn’t access the clipboard. Select Share results instead.");
    }
  };

  const share = async () => {
    if (!navigator.share) {
      await copy();
      return;
    }
    try {
      await navigator.share({
        title: "Daily BirdIQ Challenge",
        text: shareText,
      });
      setShareStatus("Results shared.");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      await copy();
    }
  };

  if (status === "loading") {
    return (
      <main className="app-loading">
        <span className="brand-mark"><Feather /></span>
        <p>Preparing today’s shared challenge…</p>
      </main>
    );
  }

  if (status === "error" || !envelope) {
    return (
      <main className="challenge-unavailable page-width">
        <Globe2 />
        <h1>Today’s challenge is temporarily unavailable.</h1>
        <p>Custom regional practice is still ready while we reconnect to the daily field set.</p>
        <div className="hero-actions">
          <button className="primary-button" onClick={() => void loadChallenge()}>
            Try again
          </button>
          <button className="secondary-button" onClick={onOpenPractice}>
            Open custom practice
          </button>
        </div>
      </main>
    );
  }

  if (screen === "play" && run) {
    return (
      <ChallengePlayer
        envelope={envelope}
        run={run}
        questionIndex={questionIndex}
        response={response}
        feedback={feedback}
        onResponse={setResponse}
        onSubmit={() => void submit()}
        onNext={next}
        onLeave={() => {
          setFeedback(undefined);
          setResponse("");
          setScreen("landing");
        }}
      />
    );
  }

  if (screen === "results" && run?.status === "completed") {
    return (
      <ChallengeResults
        envelope={envelope}
        run={run}
        stats={stats}
        countdown={countdown}
        shareStatus={shareStatus}
        onShare={() => void share()}
        onCopy={() => void copy()}
        onOpenStats={onOpenStats}
      />
    );
  }

  return (
    <ChallengeLanding
      envelope={envelope}
      run={run}
      stats={stats}
      countdown={countdown}
      onStart={() => void start()}
      onOpenPractice={onOpenPractice}
    />
  );
}
