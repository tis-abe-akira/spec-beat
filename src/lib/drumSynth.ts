import type { Limb } from "./tlcParser";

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

const DRUM_VOICES: Readonly<Record<Limb, DrumVoice>> = {
  K: triggerKick,
  R: triggerClosedHiHat,
  L: triggerSnare,
};

export function triggerDrum(
  ctx: BaseAudioContext,
  limb: Limb,
  time: number,
  destination: AudioNode = ctx.destination,
): void {
  const startTime = Math.max(time, ctx.currentTime);
  DRUM_VOICES[limb](ctx, startTime, destination);
}

export function stepDurationSec(bpm: number): number {
  if (!Number.isFinite(bpm) || bpm <= 0) {
    throw new RangeError(`BPM must be a positive finite number, received: ${bpm}`);
  }
  return 60 / bpm / 4;
}
