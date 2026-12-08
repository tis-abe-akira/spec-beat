import {
  type CSSProperties,
  type ChangeEvent,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { stepDurationSec, triggerDrum } from "../lib/drumSynth";
import {
  DEFAULT_TLC_PHRASE,
  LIMBS,
  MIN_LIMB_COUNT,
  PRESET_PHRASES,
  formatTlcPhrase,
  parseTlcPhrase,
  validatePhrase,
  type Limb,
} from "../lib/tlcParser";

const LOOKAHEAD_MS = 25;
const SCHEDULE_AHEAD_SEC = 0.1;
const MIN_BPM = 50;
const MAX_BPM = 160;
const DEFAULT_BPM = 105;
const STEPS_PER_BEAT = 4;
const SUBDIVISION_LABELS = ["e", "&", "a"] as const;

interface ScheduledNote {
  readonly step: number;
  readonly time: number;
}

interface LimbMeta {
  readonly code: Limb;
  readonly name: string;
  readonly shortName: string;
}

interface BeatGroup {
  readonly beatNumber: number;
  readonly firstStepNumber: number;
  readonly lastStepNumber: number;
  readonly items: readonly {
    readonly stepIndex: number;
    readonly limb: Limb;
    readonly subdivisionLabel: string;
  }[];
}

interface RangeProgressStyle extends CSSProperties {
  readonly "--progress": string;
}

const LIMB_META: Readonly<Record<Limb, LimbMeta>> = {
  K: { code: "K", name: "Kick", shortName: "Kick" },
  R: { code: "R", name: "Hi-Hat", shortName: "Hat" },
  L: { code: "L", name: "Snare", shortName: "Snare" },
};

const INITIAL_PARSE_RESULT = parseTlcPhrase(DEFAULT_TLC_PHRASE);
const INITIAL_STEPS: readonly Limb[] = INITIAL_PARSE_RESULT.ok
  ? INITIAL_PARSE_RESULT.steps
  : [];

function groupStepsIntoBeats(steps: readonly Limb[]): readonly BeatGroup[] {
  const groups: BeatGroup[] = [];

  for (let start = 0; start < steps.length; start += STEPS_PER_BEAT) {
    const beatNumber = Math.floor(start / STEPS_PER_BEAT) + 1;
    const items: {
      readonly stepIndex: number;
      readonly limb: Limb;
      readonly subdivisionLabel: string;
    }[] = [];

    for (
      let offset = 0;
      offset < STEPS_PER_BEAT && start + offset < steps.length;
      offset += 1
    ) {
      const stepIndex = start + offset;
      const limb = steps[stepIndex];
      if (limb === undefined) {
        continue;
      }
      const subdivisionLabel =
        offset === 0
          ? String(beatNumber)
          : (SUBDIVISION_LABELS[offset - 1] ?? "");

      items.push({
        stepIndex,
        limb,
        subdivisionLabel,
      });
    }

    const firstStepNumber = start + 1;
    const lastStepNumber = start + items.length;
    groups.push({ beatNumber, firstStepNumber, lastStepNumber, items });
  }

  return groups;
}

function isInteractiveShortcutTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  if (
    target.matches("textarea, input, button, select") ||
    target.isContentEditable
  ) {
    return true;
  }
  return target.closest("button") !== null;
}

export function LinearDrumPlayer() {
  const [tlcText, setTlcText] = useState<string>(DEFAULT_TLC_PHRASE);
  const [lastValidSteps, setLastValidSteps] =
    useState<readonly Limb[]>(INITIAL_STEPS);
  const [bpm, setBpm] = useState<number>(DEFAULT_BPM);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [activeStep, setActiveStep] = useState<number | null>(null);

  const bpmInputId = useId();
  const tlcInputId = useId();
  const tlcHelpId = useId();
  const tlcErrorId = useId();

  const audioCtxRef = useRef<AudioContext | null>(null);
  const isPlayingRef = useRef<boolean>(false);
  const playbackSessionRef = useRef<number>(0);
  const bpmRef = useRef<number>(DEFAULT_BPM);
  const stepsRef = useRef<readonly Limb[]>(INITIAL_STEPS);
  const currentStepRef = useRef<number>(0);
  const nextNoteTimeRef = useRef<number>(0);
  const timerIdRef = useRef<number | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const noteQueueRef = useRef<ScheduledNote[]>([]);

  const parseResult = useMemo(() => parseTlcPhrase(tlcText), [tlcText]);
  const displaySteps = parseResult.ok ? parseResult.steps : lastValidSteps;
  const validationReport = useMemo(
    () => (parseResult.ok ? validatePhrase(parseResult.steps) : null),
    [parseResult],
  );
  const beatGroups = useMemo(
    () => groupStepsIntoBeats(displaySteps),
    [displaySteps],
  );
  const normalizedCurrentPhrase = useMemo(
    () => (parseResult.ok ? formatTlcPhrase(parseResult.steps) : null),
    [parseResult],
  );

  const stepIntervalMs = stepDurationSec(bpm) * 1000;
  const bpmProgressPercent = ((bpm - MIN_BPM) / (MAX_BPM - MIN_BPM)) * 100;
  const sliderStyle: RangeProgressStyle = {
    "--progress": `${bpmProgressPercent.toFixed(1)}%`,
  };

  const ensureAudioContext = useCallback(async (): Promise<AudioContext> => {
    let ctx = audioCtxRef.current;
    if (ctx === null || ctx.state === "closed") {
      ctx = new AudioContext();
      audioCtxRef.current = ctx;
    }
    if (ctx.state === "suspended") {
      await ctx.resume();
    }
    return ctx;
  }, []);

  const stopPlayback = useCallback(() => {
    playbackSessionRef.current += 1;
    isPlayingRef.current = false;

    if (timerIdRef.current !== null) {
      window.clearInterval(timerIdRef.current);
      timerIdRef.current = null;
    }

    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }

    noteQueueRef.current = [];
    currentStepRef.current = 0;
    setIsPlaying(false);
    setActiveStep(null);
  }, []);

  const scheduleAhead = useCallback(() => {
    const ctx = audioCtxRef.current;
    if (!isPlayingRef.current || ctx === null) {
      return;
    }

    const steps = stepsRef.current;
    if (steps.length === 0) {
      return;
    }

    if (nextNoteTimeRef.current < ctx.currentTime - SCHEDULE_AHEAD_SEC) {
      nextNoteTimeRef.current = ctx.currentTime;
    }

    while (nextNoteTimeRef.current < ctx.currentTime + SCHEDULE_AHEAD_SEC) {
      const stepIndex = currentStepRef.current % steps.length;
      const limb = steps[stepIndex];
      const scheduledTime = nextNoteTimeRef.current;

      if (limb !== undefined) {
        noteQueueRef.current.push({ step: stepIndex, time: scheduledTime });
        triggerDrum(ctx, limb, scheduledTime);
      }

      nextNoteTimeRef.current += stepDurationSec(bpmRef.current);
      currentStepRef.current = (stepIndex + 1) % steps.length;
    }
  }, []);

  const startPlayback = useCallback(async () => {
    if (isPlayingRef.current || stepsRef.current.length === 0) {
      return;
    }

    const sessionId = playbackSessionRef.current + 1;
    playbackSessionRef.current = sessionId;
    isPlayingRef.current = true;
    setIsPlaying(true);

    try {
      const ctx = await ensureAudioContext();
      if (!isPlayingRef.current || playbackSessionRef.current !== sessionId) {
        return;
      }

      if (timerIdRef.current !== null) {
        window.clearInterval(timerIdRef.current);
        timerIdRef.current = null;
      }
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }

      currentStepRef.current = 0;
      noteQueueRef.current = [];
      nextNoteTimeRef.current = ctx.currentTime + 0.04;

      scheduleAhead();
      timerIdRef.current = window.setInterval(scheduleAhead, LOOKAHEAD_MS);

      const syncVisualPlayhead = () => {
        if (!isPlayingRef.current || playbackSessionRef.current !== sessionId) {
          return;
        }

        const activeCtx = audioCtxRef.current;
        if (activeCtx !== null) {
          const now = activeCtx.currentTime;
          const queue = noteQueueRef.current;
          let nextStep: number | null = null;

          while (queue.length > 0) {
            const head = queue[0];
            if (head === undefined || head.time > now) {
              break;
            }
            nextStep = head.step;
            queue.shift();
          }

          if (nextStep !== null) {
            setActiveStep((prev) => (prev === nextStep ? prev : nextStep));
          }
        }

        rafIdRef.current = window.requestAnimationFrame(syncVisualPlayhead);
      };

      rafIdRef.current = window.requestAnimationFrame(syncVisualPlayhead);
    } catch {
      if (playbackSessionRef.current === sessionId) {
        stopPlayback();
      }
    }
  }, [ensureAudioContext, scheduleAhead, stopPlayback]);

  const togglePlayback = useCallback(() => {
    if (isPlayingRef.current) {
      stopPlayback();
    } else {
      void startPlayback();
    }
  }, [startPlayback, stopPlayback]);

  const applyPhraseText = useCallback((nextText: string) => {
    setTlcText(nextText);
    const parsed = parseTlcPhrase(nextText);
    if (parsed.ok && parsed.steps.length > 0) {
      stepsRef.current = parsed.steps;
      setLastValidSteps(parsed.steps);
    }
  }, []);

  const handleTlcChange = useCallback(
    (event: ChangeEvent<HTMLTextAreaElement>) => {
      applyPhraseText(event.target.value);
    },
    [applyPhraseText],
  );

  const handleBpmChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const nextBpm = Number(event.target.value);
      if (!Number.isFinite(nextBpm)) {
        return;
      }
      const clampedBpm = Math.min(MAX_BPM, Math.max(MIN_BPM, nextBpm));
      bpmRef.current = clampedBpm;
      setBpm(clampedBpm);
    },
    [],
  );

  const handleFormatPhrase = useCallback(() => {
    if (!parseResult.ok) {
      return;
    }
    setTlcText(formatTlcPhrase(parseResult.steps));
  }, [parseResult]);

  const handleAuditionStep = useCallback(
    (limb: Limb) => {
      void ensureAudioContext()
        .then((ctx) => {
          triggerDrum(ctx, limb, ctx.currentTime);
        })
        .catch(() => undefined);
    },
    [ensureAudioContext],
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.code !== "Space" ||
        event.repeat ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      ) {
        return;
      }
      if (isInteractiveShortcutTarget(event.target)) {
        return;
      }
      event.preventDefault();
      togglePlayback();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [togglePlayback]);

  useEffect(() => {
    return () => {
      playbackSessionRef.current += 1;
      isPlayingRef.current = false;
      if (timerIdRef.current !== null) {
        window.clearInterval(timerIdRef.current);
        timerIdRef.current = null;
      }
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      noteQueueRef.current = [];

      const ctx = audioCtxRef.current;
      audioCtxRef.current = null;
      if (ctx !== null && ctx.state !== "closed") {
        void ctx.close();
      }
    };
  }, []);

  const failedCheckCount =
    validationReport === null
      ? 0
      : validationReport.checks.filter((check) => !check.passed).length;

  const summaryStatus = !parseResult.ok
    ? "error"
    : validationReport?.isValid
      ? "pass"
      : "fail";

  const summaryLabel = !parseResult.ok
    ? "パースエラー"
    : validationReport?.isValid
      ? "TLA+ 制約 100% 適合"
      : `制約違反あり (${failedCheckCount}件)`;

  return (
    <div className="player-layout">
      <section className="panel transport-panel">
        <div className="panel-header">
          <h2 className="panel-title">Transport &amp; Presets</h2>
          <span className="transport-hint">
            <kbd>Space</kbd> で再生 / 停止
          </span>
        </div>

        <div className="transport-controls">
          <button
            type="button"
            className="play-button"
            data-playing={isPlaying ? "true" : "false"}
            onClick={togglePlayback}
            disabled={displaySteps.length === 0}
          >
            <svg
              className="play-icon"
              viewBox="0 0 16 16"
              aria-hidden="true"
              focusable="false"
            >
              {isPlaying ? (
                <rect x="3" y="3" width="10" height="10" rx="1.5" />
              ) : (
                <path d="M4 2.5v11l9.5-5.5L4 2.5z" />
              )}
            </svg>
            <span>{isPlaying ? "停止" : "再生"}</span>
          </button>

          <div className="bpm-control">
            <div className="bpm-header">
              <label htmlFor={bpmInputId} className="bpm-label">
                テンポ (BPM)
              </label>
              <div className="bpm-readouts">
                <span className="bpm-value">{bpm} BPM</span>
                <span className="step-interval">
                  16分音符間隔 {stepIntervalMs.toFixed(1)} ms
                </span>
              </div>
            </div>
            <input
              id={bpmInputId}
              className="bpm-slider"
              type="range"
              min={MIN_BPM}
              max={MAX_BPM}
              step={1}
              value={bpm}
              style={sliderStyle}
              aria-valuetext={`${bpm} BPM（16分音符間隔 ${stepIntervalMs.toFixed(1)} ミリ秒）`}
              onChange={handleBpmChange}
            />
            <div className="bpm-scale" aria-hidden="true">
              <span>{MIN_BPM}</span>
              <span>105</span>
              <span>{MAX_BPM}</span>
            </div>
          </div>
        </div>

        <div className="preset-section">
          <h3 className="subsection-title">検証済みプリセット</h3>
          <div className="preset-grid">
            {PRESET_PHRASES.map((preset) => {
              const isSelected = normalizedCurrentPhrase === preset.tlcText;
              return (
                <button
                  key={preset.id}
                  type="button"
                  className="preset-button"
                  data-active={isSelected ? "true" : "false"}
                  aria-pressed={isSelected}
                  onClick={() => applyPhraseText(preset.tlcText)}
                >
                  <span className="preset-name">{preset.name}</span>
                  <span className="preset-description">{preset.description}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <section className="panel grid-panel">
        <div className="panel-header">
          <h2 className="panel-title">16-Step Linear Grid</h2>
          <p className="panel-meta">
            {displaySteps.length} ステップ ・ 各パッドをクリックで単音試聴
            {!parseResult.ok && isPlaying
              ? " ・ 前回の有効フレーズを再生中"
              : ""}
          </p>
        </div>

        <div
          className="beat-groups"
          data-stale={!parseResult.ok ? "true" : "false"}
        >
          {beatGroups.map((group) => (
            <div key={group.beatNumber} className="beat-group">
              <div className="beat-header">
                <span className="beat-label">Beat {group.beatNumber}</span>
                <span className="beat-range">
                  #{group.firstStepNumber}–{group.lastStepNumber}
                </span>
              </div>

              <div className="beat-steps">
                {group.items.map(({ stepIndex, limb, subdivisionLabel }) => {
                  const meta = LIMB_META[limb];
                  const isActive = activeStep === stepIndex;
                  const isViolating =
                    validationReport !== null &&
                    validationReport.violatingSteps.has(stepIndex);

                  return (
                    <button
                      key={stepIndex}
                      type="button"
                      className="step-pad"
                      data-limb={limb}
                      data-active={isActive ? "true" : "false"}
                      data-violation={isViolating ? "true" : "false"}
                      data-downbeat={stepIndex % STEPS_PER_BEAT === 0 ? "true" : "false"}
                      aria-label={`Step ${stepIndex + 1} (${subdivisionLabel}): ${meta.name} (${limb})${isViolating ? "、制約違反" : ""} を試聴`}
                      onClick={() => handleAuditionStep(limb)}
                    >
                      <span className="step-top">
                        <span className="step-subdivision">
                          {subdivisionLabel}
                        </span>
                        <span className="step-number">{stepIndex + 1}</span>
                      </span>
                      <span className="step-limb-code">{limb}</span>
                      <span className="step-limb-name">{meta.shortName}</span>
                      {isViolating && (
                        <span className="violation-dot" aria-hidden="true">
                          !
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="lower-panels">
        <section className="panel validation-panel">
          <div className="panel-header">
            <h2 className="panel-title">TLA+ 制約検証</h2>
            <div
              className="status-banner"
              data-status={summaryStatus}
              aria-live="polite"
              aria-atomic="true"
            >
              <span className="status-indicator" aria-hidden="true">
                {summaryStatus === "pass" ? "✓" : "!"}
              </span>
              <span>{summaryLabel}</span>
            </div>
          </div>

          {validationReport !== null ? (
            <>
              <div className="limb-counts">
                {LIMBS.map((limb) => {
                  const count = validationReport.counts[limb];
                  const meetsMin = count >= MIN_LIMB_COUNT;
                  return (
                    <div
                      key={limb}
                      className="limb-count-card"
                      data-limb={limb}
                      data-pass={meetsMin ? "true" : "false"}
                    >
                      <span className="limb-count-label">
                        {LIMB_META[limb].name} ({limb})
                      </span>
                      <span className="limb-count-value">
                        {count}
                        <span className="limb-count-target">
                          /{MIN_LIMB_COUNT}+
                        </span>
                      </span>
                    </div>
                  );
                })}
              </div>

              <ul className="constraint-list" role="list">
                {validationReport.checks.map((check) => (
                  <li
                    key={check.id}
                    className="constraint-item"
                    data-passed={check.passed ? "true" : "false"}
                  >
                    <span className="constraint-badge" aria-hidden="true">
                      {check.passed ? "✓" : "✕"}
                    </span>
                    <div className="constraint-body">
                      <span className="constraint-label">
                        {check.label}
                        <span className="visually-hidden">
                          {check.passed ? "（適合）" : "（違反）"}
                        </span>
                      </span>
                      <span className="constraint-detail">{check.detail}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="validation-placeholder">
              有効なタプルが入力されると、5項目の TLA+ 制約チェック結果とリム配分を表示します。
            </p>
          )}
        </section>

        <section className="panel input-panel">
          <div className="panel-header">
            <h2 className="panel-title">TLC Error-Trace 入力</h2>
            <button
              type="button"
              className="format-button"
              onClick={handleFormatPhrase}
              disabled={!parseResult.ok}
            >
              整形 (Format)
            </button>
          </div>

          <div className="tlc-field">
            <label htmlFor={tlcInputId} className="tlc-label">
              TLC 出力ログまたは <code>&lt;&lt; &quot;K&quot;, &quot;R&quot;, ... &gt;&gt;</code> タプル
            </label>
            <p id={tlcHelpId} className="tlc-help">
              TLC の Error-Trace 全文をそのまま貼り付けると、最終状態のタプルを自動抽出して再生・検証します。再生中の編集もリアルタイムに反映されます。
            </p>
            <textarea
              id={tlcInputId}
              className="tlc-textarea"
              value={tlcText}
              onChange={handleTlcChange}
              rows={6}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              aria-invalid={!parseResult.ok}
              aria-describedby={
                parseResult.ok ? tlcHelpId : `${tlcHelpId} ${tlcErrorId}`
              }
            />
            <div
              id={tlcErrorId}
              className="parse-error"
              data-visible={!parseResult.ok ? "true" : "false"}
              aria-live="polite"
              aria-atomic="true"
            >
              {!parseResult.ok && (
                <>
                  <strong>構文エラー:</strong> {parseResult.error.message}
                  {isPlaying && (
                    <span className="parse-error-note">
                      （再生は直前の有効なフレーズで継続しています）
                    </span>
                  )}
                </>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
