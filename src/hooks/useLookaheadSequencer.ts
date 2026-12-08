import { useCallback, useEffect, useRef, useState } from "react";

export const LOOKAHEAD_MS = 25;
export const SCHEDULE_AHEAD_SEC = 0.1;
const START_LEAD_SEC = 0.04;

interface ScheduledNote {
  readonly step: number;
  readonly time: number;
}

export interface LookaheadSequencerOptions {
  readonly enabled: boolean;
  readonly stepCount: number;
  readonly getStepDurationSec: (stepIndex: number) => number;
  readonly onTriggerStep: (
    ctx: AudioContext,
    stepIndex: number,
    time: number,
  ) => void;
}

export interface LookaheadSequencerState {
  readonly isPlaying: boolean;
  readonly activeStep: number | null;
  readonly start: () => Promise<void>;
  readonly stop: () => void;
  readonly toggle: () => void;
  readonly audition: (trigger: (ctx: AudioContext, time: number) => void) => void;
}

function isInteractiveShortcutTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return false;
  }
  if (target instanceof HTMLElement && target.isContentEditable) {
    return true;
  }
  if (target.matches('textarea, input, button, select, [role="tab"]')) {
    return true;
  }
  return target.closest('button, [role="tab"]') !== null;
}

export function useLookaheadSequencer(
  options: LookaheadSequencerOptions,
): LookaheadSequencerState {
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [activeStep, setActiveStep] = useState<number | null>(null);

  const optionsRef = useRef<LookaheadSequencerOptions>(options);
  optionsRef.current = options;

  const audioCtxRef = useRef<AudioContext | null>(null);
  const isPlayingRef = useRef<boolean>(false);
  const playbackSessionRef = useRef<number>(0);
  const currentStepRef = useRef<number>(0);
  const nextNoteTimeRef = useRef<number>(0);
  const timerIdRef = useRef<number | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const noteQueueRef = useRef<ScheduledNote[]>([]);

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

  const stop = useCallback(() => {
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

    const { stepCount, getStepDurationSec, onTriggerStep } = optionsRef.current;
    if (stepCount <= 0) {
      return;
    }

    if (nextNoteTimeRef.current < ctx.currentTime - SCHEDULE_AHEAD_SEC) {
      nextNoteTimeRef.current = ctx.currentTime;
    }

    while (nextNoteTimeRef.current < ctx.currentTime + SCHEDULE_AHEAD_SEC) {
      const stepIndex = currentStepRef.current % stepCount;
      const scheduledTime = nextNoteTimeRef.current;
      const durationSec = getStepDurationSec(stepIndex);
      if (!Number.isFinite(durationSec) || durationSec <= 0) {
        return;
      }

      noteQueueRef.current.push({ step: stepIndex, time: scheduledTime });
      onTriggerStep(ctx, stepIndex, scheduledTime);

      nextNoteTimeRef.current += durationSec;
      currentStepRef.current = (stepIndex + 1) % stepCount;
    }
  }, []);

  const start = useCallback(async () => {
    if (
      isPlayingRef.current ||
      !optionsRef.current.enabled ||
      optionsRef.current.stepCount <= 0
    ) {
      return;
    }

    const sessionId = playbackSessionRef.current + 1;
    playbackSessionRef.current = sessionId;
    isPlayingRef.current = true;
    setIsPlaying(true);

    try {
      const ctx = await ensureAudioContext();
      if (
        !isPlayingRef.current ||
        playbackSessionRef.current !== sessionId ||
        !optionsRef.current.enabled
      ) {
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
      nextNoteTimeRef.current = ctx.currentTime + START_LEAD_SEC;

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
        stop();
      }
    }
  }, [ensureAudioContext, scheduleAhead, stop]);

  const toggle = useCallback(() => {
    if (isPlayingRef.current) {
      stop();
    } else {
      void start();
    }
  }, [start, stop]);

  const audition = useCallback(
    (trigger: (ctx: AudioContext, time: number) => void) => {
      void ensureAudioContext()
        .then((ctx) => {
          if (ctx.state === "closed" || audioCtxRef.current !== ctx) {
            return;
          }
          trigger(ctx, ctx.currentTime);
        })
        .catch(() => undefined);
    },
    [ensureAudioContext],
  );

  useEffect(() => {
    if (!options.enabled) {
      stop();
    }
  }, [options.enabled, stop]);

  useEffect(() => {
    if (!options.enabled) {
      return;
    }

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
      toggle();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [options.enabled, toggle]);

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

  return {
    isPlaying,
    activeStep,
    start,
    stop,
    toggle,
    audition,
  };
}
