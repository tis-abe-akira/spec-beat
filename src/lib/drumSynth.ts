import type { Limb } from "./tlcParser";

export const DRUM_VOICE_IDS = [
  "ride",
  "hihatOpen",
  "hihatClosed",
  "snare",
  "kick",
] as const;

export type DrumVoiceId = (typeof DRUM_VOICE_IDS)[number];

export const LIMB_TO_VOICE: Readonly<Record<Limb, DrumVoiceId>> = {
  K: "kick",
  R: "hihatClosed",
  L: "snare",
};

const MIN_GAIN = 0.0001;
const noiseBufferCache = new WeakMap<BaseAudioContext, AudioBuffer>();

type DrumVoice = (
  ctx: BaseAudioContext,
  time: number,
  destination: AudioNode,
) => void;

function getNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const cached = noiseBufferCache.get(ctx);
  if (cached !== undefined) {
    return cached;
  }

  const sampleCount = Math.max(1, Math.floor(ctx.sampleRate));
  const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
  const channelData = buffer.getChannelData(0);

  for (let i = 0; i < sampleCount; i += 1) {
    channelData[i] = Math.random() * 2 - 1;
  }

  noiseBufferCache.set(ctx, buffer);
  return buffer;
}

function disconnectOnEnded(
  source: AudioScheduledSourceNode,
  nodes: readonly AudioNode[],
): void {
  source.addEventListener(
    "ended",
    () => {
      for (const node of nodes) {
        node.disconnect();
      }
    },
    { once: true },
  );
}

function disconnectAllOnEnded(
  sources: readonly AudioScheduledSourceNode[],
  sharedNodes: readonly AudioNode[],
): void {
  let remaining = sources.length;
  for (const source of sources) {
    source.addEventListener(
      "ended",
      () => {
        source.disconnect();
        remaining -= 1;
        if (remaining === 0) {
          for (const node of sharedNodes) {
            node.disconnect();
          }
        }
      },
      { once: true },
    );
  }
}

const triggerKick: DrumVoice = (ctx, time, destination) => {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = "sine";
  osc.frequency.setValueAtTime(140, time);
  osc.frequency.exponentialRampToValueAtTime(40, time + 0.11);

  gain.gain.setValueAtTime(MIN_GAIN, time);
  gain.gain.linearRampToValueAtTime(0.95, time + 0.004);
  gain.gain.exponentialRampToValueAtTime(MIN_GAIN, time + 0.24);

  osc.connect(gain);
  gain.connect(destination);

  disconnectOnEnded(osc, [osc, gain]);
  osc.start(time);
  osc.stop(time + 0.25);
};

const triggerClosedHiHat: DrumVoice = (ctx, time, destination) => {
  const noise = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();

  noise.buffer = getNoiseBuffer(ctx);

  filter.type = "highpass";
  filter.frequency.setValueAtTime(7000, time);

  gain.gain.setValueAtTime(0.45, time);
  gain.gain.exponentialRampToValueAtTime(MIN_GAIN, time + 0.045);

  noise.connect(filter);
  filter.connect(gain);
  gain.connect(destination);

  disconnectOnEnded(noise, [noise, filter, gain]);
  noise.start(time);
  noise.stop(time + 0.05);
};

const triggerOpenHiHat: DrumVoice = (ctx, time, destination) => {
  const noise = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();

  noise.buffer = getNoiseBuffer(ctx);

  filter.type = "highpass";
  filter.frequency.setValueAtTime(6500, time);
  filter.Q.setValueAtTime(0.8, time);

  gain.gain.setValueAtTime(0.42, time);
  gain.gain.exponentialRampToValueAtTime(MIN_GAIN, time + 0.32);

  noise.connect(filter);
  filter.connect(gain);
  gain.connect(destination);

  disconnectOnEnded(noise, [noise, filter, gain]);
  noise.start(time);
  noise.stop(time + 0.34);
};

const triggerRide: DrumVoice = (ctx, time, destination) => {
  const shimmerNoise = ctx.createBufferSource();
  const shimmerFilter = ctx.createBiquadFilter();
  const shimmerGain = ctx.createGain();

  shimmerNoise.buffer = getNoiseBuffer(ctx);

  shimmerFilter.type = "bandpass";
  shimmerFilter.frequency.setValueAtTime(6200, time);
  shimmerFilter.Q.setValueAtTime(1.6, time);

  shimmerGain.gain.setValueAtTime(0.26, time);
  shimmerGain.gain.exponentialRampToValueAtTime(MIN_GAIN, time + 0.44);

  shimmerNoise.connect(shimmerFilter);
  shimmerFilter.connect(shimmerGain);
  shimmerGain.connect(destination);

  disconnectOnEnded(shimmerNoise, [shimmerNoise, shimmerFilter, shimmerGain]);
  shimmerNoise.start(time);
  shimmerNoise.stop(time + 0.46);

  const pingOscA = ctx.createOscillator();
  const pingOscB = ctx.createOscillator();
  const pingFilter = ctx.createBiquadFilter();
  const pingGain = ctx.createGain();

  pingOscA.type = "triangle";
  pingOscA.frequency.setValueAtTime(485, time);

  pingOscB.type = "square";
  pingOscB.frequency.setValueAtTime(727, time);

  pingFilter.type = "highpass";
  pingFilter.frequency.setValueAtTime(2800, time);

  pingGain.gain.setValueAtTime(0.18, time);
  pingGain.gain.exponentialRampToValueAtTime(MIN_GAIN, time + 0.28);

  pingOscA.connect(pingFilter);
  pingOscB.connect(pingFilter);
  pingFilter.connect(pingGain);
  pingGain.connect(destination);

  disconnectAllOnEnded([pingOscA, pingOscB], [pingFilter, pingGain]);
  pingOscA.start(time);
  pingOscB.start(time);
  pingOscA.stop(time + 0.3);
  pingOscB.stop(time + 0.3);
};

const triggerSnare: DrumVoice = (ctx, time, destination) => {
  const noise = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const noiseGain = ctx.createGain();

  noise.buffer = getNoiseBuffer(ctx);

  filter.type = "bandpass";
  filter.frequency.setValueAtTime(1800, time);
  filter.Q.setValueAtTime(0.9, time);

  noiseGain.gain.setValueAtTime(0.65, time);
  noiseGain.gain.exponentialRampToValueAtTime(MIN_GAIN, time + 0.13);

  noise.connect(filter);
  filter.connect(noiseGain);
  noiseGain.connect(destination);

  disconnectOnEnded(noise, [noise, filter, noiseGain]);
  noise.start(time);
  noise.stop(time + 0.14);

  const body = ctx.createOscillator();
  const bodyGain = ctx.createGain();

  body.type = "sine";
  body.frequency.setValueAtTime(180, time);
  body.frequency.exponentialRampToValueAtTime(120, time + 0.06);

  bodyGain.gain.setValueAtTime(0.55, time);
  bodyGain.gain.exponentialRampToValueAtTime(MIN_GAIN, time + 0.09);

  body.connect(bodyGain);
  bodyGain.connect(destination);

  disconnectOnEnded(body, [body, bodyGain]);
  body.start(time);
  body.stop(time + 0.1);
};

const VOICE_SYNTHS: Readonly<Record<DrumVoiceId, DrumVoice>> = {
  ride: triggerRide,
  hihatOpen: triggerOpenHiHat,
  hihatClosed: triggerClosedHiHat,
  snare: triggerSnare,
  kick: triggerKick,
};

export function triggerVoice(
  ctx: BaseAudioContext,
  voice: DrumVoiceId,
  time: number,
  destination: AudioNode = ctx.destination,
): void {
  const startTime = Math.max(time, ctx.currentTime);
  VOICE_SYNTHS[voice](ctx, startTime, destination);
}

export function triggerDrum(
  ctx: BaseAudioContext,
  limb: Limb,
  time: number,
  destination: AudioNode = ctx.destination,
): void {
  triggerVoice(ctx, LIMB_TO_VOICE[limb], time, destination);
}

export function stepDurationSec(bpm: number): number {
  if (!Number.isFinite(bpm) || bpm <= 0) {
    throw new RangeError(`BPM must be a positive finite number, received: ${bpm}`);
  }
  return 60 / bpm / 4;
}

export function swingStepDurationSec(
  baseStepSec: number,
  stepIndex: number,
  swingPercent: number,
  groupSize: 1 | 2 = 1,
): number {
  if (!Number.isFinite(baseStepSec) || baseStepSec <= 0) {
    throw new RangeError(
      `Base step duration must be a positive finite number, received: ${baseStepSec}`,
    );
  }
  if (!Number.isFinite(swingPercent)) {
    throw new RangeError(
      `Swing percent must be a finite number, received: ${swingPercent}`,
    );
  }

  const clampedSwing = Math.min(100, Math.max(0, swingPercent));
  const delta = (clampedSwing / 100) * (baseStepSec / 3);
  const groupIndex = Math.floor(Math.abs(stepIndex) / groupSize);
  return groupIndex % 2 === 0 ? baseStepSec + delta : baseStepSec - delta;
}
