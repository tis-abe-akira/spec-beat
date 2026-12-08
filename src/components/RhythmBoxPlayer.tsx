import {
  type CSSProperties,
  type ChangeEvent,
  useCallback,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { useLookaheadSequencer } from "../hooks/useLookaheadSequencer";
import { triggerVoice, type DrumVoiceId } from "../lib/drumSynth";
import {
  RHYTHM_PATTERNS,
  RHYTHM_TRACKS,
  clearTracks,
  cloneTracks,
  getStepSubdivisionLabel,
  getVoicesAtStep,
  patternStepDurationSec,
  toggleTrackCell,
  type RhythmPattern,
  type RhythmTracks,
} from "../lib/rhythmPatterns";

const MIN_BPM = 50;
const MAX_BPM = 160;
const MIN_SWING = 0;
const MAX_SWING = 100;
const INITIAL_PATTERN: RhythmPattern = RHYTHM_PATTERNS[0];

export interface RhythmBoxPlayerProps {
  readonly enabled?: boolean;
}

interface RangeProgressStyle extends CSSProperties {
  readonly "--progress": string;
}

interface MatrixGridStyle extends CSSProperties {
  readonly "--step-count": number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function describeSwingAmount(swing: number): string {
  if (swing === 0) {
    return "ストレート";
  }
  if (swing === 100) {
    return "3連スウィング";
  }
  return "スウィング調整中";
}

export function RhythmBoxPlayer({ enabled = true }: RhythmBoxPlayerProps) {
  const initialBpm = clamp(INITIAL_PATTERN.defaultBpm, MIN_BPM, MAX_BPM);
  const initialSwing = clamp(INITIAL_PATTERN.defaultSwing, MIN_SWING, MAX_SWING);

  const [selectedPattern, setSelectedPattern] =
    useState<RhythmPattern>(INITIAL_PATTERN);
  const [tracks, setTracks] = useState<RhythmTracks>(() =>
    cloneTracks(INITIAL_PATTERN.tracks),
  );
  const [bpm, setBpm] = useState<number>(initialBpm);
  const [swing, setSwing] = useState<number>(initialSwing);

  const bpmInputId = useId();
  const swingInputId = useId();
  const swingHelpId = useId();

  const patternRef = useRef<RhythmPattern>(INITIAL_PATTERN);
  const tracksRef = useRef<RhythmTracks>(tracks);
  const bpmRef = useRef<number>(initialBpm);
  const swingRef = useRef<number>(initialSwing);

  const getStepDurationSec = useCallback(
    (stepIndex: number) =>
      patternStepDurationSec(
        patternRef.current,
        bpmRef.current,
        stepIndex,
        swingRef.current,
      ),
    [],
  );

  const onTriggerStep = useCallback(
    (ctx: AudioContext, stepIndex: number, time: number) => {
      for (const voice of getVoicesAtStep(tracksRef.current, stepIndex)) {
        triggerVoice(ctx, voice, time);
      }
    },
    [],
  );

  const {
    isPlaying,
    activeStep,
    toggle: togglePlayback,
    audition,
  } = useLookaheadSequencer({
    enabled,
    stepCount: selectedPattern.stepCount,
    getStepDurationSec,
    onTriggerStep,
  });

  const stepColumns = useMemo(
    () =>
      Array.from({ length: selectedPattern.stepCount }, (_, stepIndex) => ({
        stepIndex,
        subdivisionLabel: getStepSubdivisionLabel(selectedPattern, stepIndex),
        isBeatStart: stepIndex % selectedPattern.stepsPerBeat === 0,
      })),
    [selectedPattern],
  );

  const handleSelectPattern = useCallback((preset: RhythmPattern) => {
    const nextTracks = cloneTracks(preset.tracks);
    const nextBpm = clamp(preset.defaultBpm, MIN_BPM, MAX_BPM);
    const nextSwing = clamp(preset.defaultSwing, MIN_SWING, MAX_SWING);

    patternRef.current = preset;
    tracksRef.current = nextTracks;
    bpmRef.current = nextBpm;
    swingRef.current = nextSwing;

    setSelectedPattern(preset);
    setTracks(nextTracks);
    setBpm(nextBpm);
    setSwing(nextSwing);
  }, []);

  const handleBpmChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const parsed = Number(event.target.value);
      if (!Number.isFinite(parsed)) {
        return;
      }
      const clampedBpm = clamp(parsed, MIN_BPM, MAX_BPM);
      bpmRef.current = clampedBpm;
      setBpm(clampedBpm);
    },
    [],
  );

  const handleSwingChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const parsed = Number(event.target.value);
      if (!Number.isFinite(parsed)) {
        return;
      }
      const clampedSwing = clamp(parsed, MIN_SWING, MAX_SWING);
      swingRef.current = clampedSwing;
      setSwing(clampedSwing);
    },
    [],
  );

  const handleAuditionVoice = useCallback(
    (voice: DrumVoiceId) => {
      audition((ctx, time) => triggerVoice(ctx, voice, time));
    },
    [audition],
  );

  const handleToggleCell = useCallback(
    (voice: DrumVoiceId, stepIndex: number) => {
      const wasOn = tracksRef.current[voice][stepIndex] === true;
      const nextTracks = toggleTrackCell(tracksRef.current, voice, stepIndex);
      tracksRef.current = nextTracks;
      setTracks(nextTracks);

      if (!wasOn && !isPlaying) {
        audition((ctx, time) => triggerVoice(ctx, voice, time));
      }
    },
    [audition, isPlaying],
  );

  const handleResetTracks = useCallback(() => {
    const nextTracks = cloneTracks(patternRef.current.tracks);
    tracksRef.current = nextTracks;
    setTracks(nextTracks);
  }, []);

  const handleClearTracks = useCallback(() => {
    const nextTracks = clearTracks(patternRef.current.stepCount);
    tracksRef.current = nextTracks;
    setTracks(nextTracks);
  }, []);

  const swingEnabled = selectedPattern.swingSubdivision !== "none";
  const swingScopeLabel =
    selectedPattern.swingSubdivision === "8th" ? "8分" : "16分";

  const bpmProgressPercent = ((bpm - MIN_BPM) / (MAX_BPM - MIN_BPM)) * 100;
  const bpmSliderStyle: RangeProgressStyle = {
    "--progress": `${bpmProgressPercent.toFixed(1)}%`,
  };

  const swingProgressPercent =
    ((swing - MIN_SWING) / (MAX_SWING - MIN_SWING)) * 100;
  const swingSliderStyle: RangeProgressStyle = {
    "--progress": `${swingProgressPercent.toFixed(1)}%`,
  };

  const matrixGridStyle: MatrixGridStyle = {
    "--step-count": selectedPattern.stepCount,
  };

  return (
    <div className="player-layout">
      <section className="panel transport-panel">
        <div className="panel-header">
          <h2 className="panel-title">Transport &amp; Styles</h2>
          <span className="transport-hint">
            <kbd>Space</kbd> で再生 / 停止
          </span>
        </div>

        <div className="rhythm-transport-controls">
          <button
            type="button"
            className="play-button"
            data-playing={isPlaying ? "true" : "false"}
            onClick={togglePlayback}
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
                <span className="meter-pill">
                  {selectedPattern.timeSignature}・{selectedPattern.stepCount}
                  ステップ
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
              style={bpmSliderStyle}
              aria-valuetext={`${bpm} BPM（${selectedPattern.timeSignature}・${selectedPattern.stepCount}ステップ）`}
              onChange={handleBpmChange}
            />
            <div className="bpm-scale" aria-hidden="true">
              <span>{MIN_BPM}</span>
              <span>105</span>
              <span>{MAX_BPM}</span>
            </div>
          </div>

          <div
            className="bpm-control swing-control"
            data-disabled={swingEnabled ? "false" : "true"}
          >
            <div className="bpm-header">
              <label htmlFor={swingInputId} className="bpm-label">
                スウィング (Swing)
              </label>
              <div className="bpm-readouts">
                {swingEnabled ? (
                  <>
                    <span className="bpm-value">{swing}%</span>
                    <span className="step-interval">
                      {swingScopeLabel}・{describeSwingAmount(swing)}
                    </span>
                  </>
                ) : (
                  <span className="swing-locked-note">
                    3連 / 6/8 グリッド固定
                  </span>
                )}
              </div>
            </div>
            <input
              id={swingInputId}
              className="bpm-slider"
              type="range"
              min={MIN_SWING}
              max={MAX_SWING}
              step={1}
              value={swing}
              disabled={!swingEnabled}
              style={swingSliderStyle}
              aria-describedby={swingEnabled ? undefined : swingHelpId}
              aria-valuetext={
                swingEnabled
                  ? `${swing}%（${swingScopeLabel}スウィング、0% ストレート、100% 3連スウィング）`
                  : "3連 / 6/8 グリッド固定"
              }
              onChange={handleSwingChange}
            />
            {swingEnabled ? (
              <div className="bpm-scale" aria-hidden="true">
                <span>0% ストレート</span>
                <span>50%</span>
                <span>100% {swingScopeLabel}3連</span>
              </div>
            ) : (
              <span id={swingHelpId} className="swing-helper-note">
                3連 / 6/8 グリッド固定のためスウィング調整は無効です
              </span>
            )}
          </div>
        </div>

        <div className="preset-section">
          <h3 className="subsection-title">リズムスタイル・プリセット</h3>
          <div className="rhythm-preset-grid">
            {RHYTHM_PATTERNS.map((preset) => {
              const isSelected = selectedPattern.id === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  className="preset-button rhythm-preset-button"
                  data-active={isSelected ? "true" : "false"}
                  aria-pressed={isSelected}
                  onClick={() => handleSelectPattern(preset)}
                >
                  <span className="preset-badges">
                    <span
                      className="preset-category-badge"
                      data-category={preset.category}
                    >
                      {preset.categoryLabel}
                    </span>
                    <span className="preset-meter-tag">
                      {preset.timeSignature}
                    </span>
                  </span>
                  <span className="preset-name">{preset.name}</span>
                  <span className="preset-description">
                    {preset.description}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <section className="panel matrix-panel">
        <div className="panel-header">
          <div className="matrix-heading-group">
            <h2 className="panel-title">Multi-Track Step Matrix</h2>
            <p className="panel-meta">
              {selectedPattern.name} ・ {selectedPattern.timeSignature} ・{" "}
              {selectedPattern.stepCount} ステップ ・ 左の楽器ラベルで単音試聴
            </p>
          </div>
          <div className="matrix-actions">
            <button
              type="button"
              className="format-button"
              onClick={handleResetTracks}
            >
              プリセットに戻す
            </button>
            <button
              type="button"
              className="format-button matrix-clear-button"
              onClick={handleClearTracks}
            >
              全クリア
            </button>
          </div>
        </div>

        <div className="matrix-scroll">
          <div className="matrix-grid" style={matrixGridStyle}>
            <div className="matrix-header-row" aria-hidden="true">
              <div className="matrix-corner-cell">Voice / Step</div>
              {stepColumns.map(
                ({ stepIndex, subdivisionLabel, isBeatStart }) => {
                  const isPlayingStep = activeStep === stepIndex;
                  return (
                    <div
                      key={stepIndex}
                      className="matrix-step-header"
                      data-beat-start={isBeatStart ? "true" : "false"}
                      data-playing-step={isPlayingStep ? "true" : "false"}
                    >
                      <span className="matrix-step-subdivision">
                        {subdivisionLabel}
                      </span>
                      <span className="matrix-step-number">
                        {stepIndex + 1}
                      </span>
                    </div>
                  );
                },
              )}
            </div>

            {RHYTHM_TRACKS.map((track) => {
              const row = tracks[track.id];
              return (
                <div
                  key={track.id}
                  className="matrix-track-row"
                  data-voice={track.id}
                >
                  <button
                    type="button"
                    className="track-label-button"
                    data-voice={track.id}
                    aria-label={`${track.label} (${track.shortCode}) を試聴`}
                    onClick={() => handleAuditionVoice(track.id)}
                  >
                    <span className="track-code" aria-hidden="true">
                      {track.shortCode}
                    </span>
                    <span className="track-name">{track.label}</span>
                  </button>

                  {stepColumns.map(
                    ({ stepIndex, subdivisionLabel, isBeatStart }) => {
                      const isOn = row[stepIndex] === true;
                      const isPlayingStep = activeStep === stepIndex;

                      return (
                        <button
                          key={stepIndex}
                          type="button"
                          className="matrix-cell"
                          aria-pressed={isOn}
                          aria-label={`${track.label} Step ${stepIndex + 1} (${subdivisionLabel})`}
                          data-voice={track.id}
                          data-on={isOn ? "true" : "false"}
                          data-beat-start={isBeatStart ? "true" : "false"}
                          data-playing-step={isPlayingStep ? "true" : "false"}
                          onClick={() => handleToggleCell(track.id, stepIndex)}
                        >
                          <span
                            className="matrix-cell-indicator"
                            aria-hidden="true"
                          />
                        </button>
                      );
                    },
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
