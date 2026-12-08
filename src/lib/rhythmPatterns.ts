import {
  DRUM_VOICE_IDS,
  swingStepDurationSec,
  type DrumVoiceId,
} from "./drumSynth";

export type RhythmStyleCategory = "8beat" | "16beat" | "six_eight" | "swing";
export type SwingSubdivision = "none" | "8th" | "16th";
export type RhythmTracks = Readonly<Record<DrumVoiceId, readonly boolean[]>>;

export interface RhythmTrackMeta {
  readonly id: DrumVoiceId;
  readonly shortCode: string;
  readonly label: string;
}

export interface RhythmPattern {
  readonly id: string;
  readonly category: RhythmStyleCategory;
  readonly categoryLabel: string;
  readonly name: string;
  readonly description: string;
  readonly timeSignature: "4/4" | "6/8";
  readonly stepCount: 12 | 16;
  readonly stepsPerBeat: 3 | 4;
  readonly defaultBpm: number;
  readonly defaultSwing: number;
  readonly swingSubdivision: SwingSubdivision;
  readonly tracks: RhythmTracks;
}

const TRACK_LABELS: Readonly<Record<DrumVoiceId, Omit<RhythmTrackMeta, "id">>> =
  {
    ride: { shortCode: "RD", label: "Ride" },
    hihatOpen: { shortCode: "OH", label: "Open HH" },
    hihatClosed: { shortCode: "CH", label: "Closed HH" },
    snare: { shortCode: "SN", label: "Snare" },
    kick: { shortCode: "BD", label: "Kick" },
  };

export const RHYTHM_TRACKS: readonly RhythmTrackMeta[] = DRUM_VOICE_IDS.map(
  (id) => ({
    id,
    ...TRACK_LABELS[id],
  }),
);

function buildTrackRow(
  stepCount: 12 | 16,
  steps: readonly number[] | undefined,
): readonly boolean[] {
  const row = Array.from<boolean>({ length: stepCount }).fill(false);
  if (steps !== undefined) {
    for (const stepIndex of steps) {
      if (
        Number.isInteger(stepIndex) &&
        stepIndex >= 0 &&
        stepIndex < stepCount
      ) {
        row[stepIndex] = true;
      }
    }
  }
  return row;
}

export function buildTracks(
  stepCount: 12 | 16,
  activeSteps: Partial<Record<DrumVoiceId, readonly number[]>>,
): RhythmTracks {
  return {
    ride: buildTrackRow(stepCount, activeSteps.ride),
    hihatOpen: buildTrackRow(stepCount, activeSteps.hihatOpen),
    hihatClosed: buildTrackRow(stepCount, activeSteps.hihatClosed),
    snare: buildTrackRow(stepCount, activeSteps.snare),
    kick: buildTrackRow(stepCount, activeSteps.kick),
  };
}

export const RHYTHM_PATTERNS: readonly [RhythmPattern, ...RhythmPattern[]] = [
  {
    id: "classic-8beat",
    category: "8beat",
    categoryLabel: "8ビート",
    name: "8ビート定番",
    description:
      "8分ハイハットに2・4拍のスネアとシンコペーションのキックを合わせた定番ビート。",
    timeSignature: "4/4",
    stepCount: 16,
    stepsPerBeat: 4,
    defaultBpm: 112,
    defaultSwing: 0,
    swingSubdivision: "8th",
    tracks: buildTracks(16, {
      hihatClosed: [0, 2, 4, 6, 8, 10, 12],
      hihatOpen: [14],
      snare: [4, 12],
      kick: [0, 6, 8, 10],
    }),
  },
  {
    id: "funk-16beat",
    category: "16beat",
    categoryLabel: "16ビート",
    name: "16ビートファンク",
    description:
      "細かく刻む16分ハイハットに裏のスネアと跳ねるキックを絡めたファンクグルーヴ。",
    timeSignature: "4/4",
    stepCount: 16,
    stepsPerBeat: 4,
    defaultBpm: 98,
    defaultSwing: 15,
    swingSubdivision: "16th",
    tracks: buildTracks(16, {
      hihatClosed: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15],
      hihatOpen: [14],
      snare: [4, 7, 12, 15],
      kick: [0, 2, 6, 10],
    }),
  },
  {
    id: "ballad-6-8",
    category: "six_eight",
    categoryLabel: "ハチロク (6/8)",
    name: "ハチロク・バラード",
    description:
      "6/8拍子2小節をライドの3連うねりと4拍目のスネアで支えるバラードビート。",
    timeSignature: "6/8",
    stepCount: 12,
    stepsPerBeat: 3,
    defaultBpm: 68,
    defaultSwing: 0,
    swingSubdivision: "none",
    tracks: buildTracks(12, {
      ride: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      hihatOpen: [11],
      snare: [3, 9],
      kick: [0, 5, 6, 8],
    }),
  },
  {
    id: "jazz-swing",
    category: "swing",
    categoryLabel: "スウィング",
    name: "ジャズスウィング",
    description:
      "ライドのレガートと2・4拍のハイハットにコンピングのスネアを添えたジャズスウィング。",
    timeSignature: "4/4",
    stepCount: 12,
    stepsPerBeat: 3,
    defaultBpm: 128,
    defaultSwing: 0,
    swingSubdivision: "none",
    tracks: buildTracks(12, {
      ride: [0, 3, 5, 6, 9, 11],
      hihatClosed: [3, 9],
      snare: [8, 11],
      kick: [0, 6],
    }),
  },
  {
    id: "blues-shuffle",
    category: "swing",
    categoryLabel: "スウィング",
    name: "ブルースシャッフル",
    description:
      "3連符の1・3拍目を刻むハネたハイハットと2・4拍スネアによる王道シャッフル。",
    timeSignature: "4/4",
    stepCount: 12,
    stepsPerBeat: 3,
    defaultBpm: 110,
    defaultSwing: 0,
    swingSubdivision: "none",
    tracks: buildTracks(12, {
      hihatClosed: [0, 2, 3, 5, 6, 8, 9, 11],
      snare: [3, 9],
      kick: [0, 6, 11],
    }),
  },
];

export function cloneTracks(tracks: RhythmTracks): RhythmTracks {
  return {
    ride: [...tracks.ride],
    hihatOpen: [...tracks.hihatOpen],
    hihatClosed: [...tracks.hihatClosed],
    snare: [...tracks.snare],
    kick: [...tracks.kick],
  };
}

export function clearTracks(stepCount: 12 | 16): RhythmTracks {
  return buildTracks(stepCount, {});
}

export function toggleTrackCell(
  tracks: RhythmTracks,
  voice: DrumVoiceId,
  stepIndex: number,
): RhythmTracks {
  if (!Number.isInteger(stepIndex)) {
    return tracks;
  }

  const currentRow = tracks[voice];
  const currentValue = currentRow[stepIndex];
  if (currentValue === undefined) {
    return tracks;
  }

  const nextRow = [...currentRow];
  nextRow[stepIndex] = !currentValue;

  return {
    ...tracks,
    [voice]: nextRow,
  };
}

export function getVoicesAtStep(
  tracks: RhythmTracks,
  stepIndex: number,
): readonly DrumVoiceId[] {
  if (!Number.isInteger(stepIndex) || stepIndex < 0) {
    return [];
  }

  const active: DrumVoiceId[] = [];
  for (const voice of DRUM_VOICE_IDS) {
    if (tracks[voice][stepIndex] === true) {
      active.push(voice);
    }
  }
  return active;
}

export function getStepSubdivisionLabel(
  pattern: Pick<RhythmPattern, "timeSignature" | "stepsPerBeat">,
  stepIndex: number,
): string {
  const safeIndex = Number.isFinite(stepIndex)
    ? Math.max(0, Math.trunc(stepIndex))
    : 0;

  if (pattern.timeSignature === "6/8") {
    return String((safeIndex % 6) + 1);
  }

  const beatNumber = Math.floor(safeIndex / pattern.stepsPerBeat) + 1;
  const offset = safeIndex % pattern.stepsPerBeat;

  if (offset === 0) {
    return String(beatNumber);
  }

  if (pattern.stepsPerBeat === 3) {
    return offset === 1 ? "t" : "a";
  }

  switch (offset) {
    case 1:
      return "e";
    case 2:
      return "&";
    default:
      return "a";
  }
}

export function patternStepDurationSec(
  pattern: Pick<RhythmPattern, "stepsPerBeat" | "swingSubdivision">,
  bpm: number,
  stepIndex: number,
  swingPercent: number,
): number {
  if (!Number.isFinite(bpm) || bpm <= 0) {
    throw new RangeError(
      `BPM must be a positive finite number, received: ${bpm}`,
    );
  }

  const baseStepSec = 60 / bpm / pattern.stepsPerBeat;
  switch (pattern.swingSubdivision) {
    case "none":
      return baseStepSec;
    case "8th":
      return swingStepDurationSec(baseStepSec, stepIndex, swingPercent, 2);
    case "16th":
      return swingStepDurationSec(baseStepSec, stepIndex, swingPercent, 1);
    default: {
      const _exhaustive: never = pattern.swingSubdivision;
      return _exhaustive;
    }
  }
}
