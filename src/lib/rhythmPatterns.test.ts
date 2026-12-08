import { describe, expect, it } from "vitest";
import { DRUM_VOICE_IDS, swingStepDurationSec } from "./drumSynth";
import {
  RHYTHM_PATTERNS,
  RHYTHM_TRACKS,
  buildTracks,
  clearTracks,
  cloneTracks,
  getStepSubdivisionLabel,
  getVoicesAtStep,
  patternStepDurationSec,
  toggleTrackCell,
  type RhythmStyleCategory,
} from "./rhythmPatterns";

function findPattern(id: string) {
  const match = RHYTHM_PATTERNS.find((pattern) => pattern.id === id);
  if (match === undefined) {
    throw new Error(`Expected preset "${id}" to exist`);
  }
  return match;
}

describe("RHYTHM_TRACKS", () => {
  it("lists every drum voice in drum-score order matching DRUM_VOICE_IDS", () => {
    expect(RHYTHM_TRACKS.map((track) => track.id)).toEqual([...DRUM_VOICE_IDS]);
    expect(RHYTHM_TRACKS).toEqual([
      { id: "ride", shortCode: "RD", label: "Ride" },
      { id: "hihatOpen", shortCode: "OH", label: "Open HH" },
      { id: "hihatClosed", shortCode: "CH", label: "Closed HH" },
      { id: "snare", shortCode: "SN", label: "Snare" },
      { id: "kick", shortCode: "BD", label: "Kick" },
    ]);
  });
});

describe("RHYTHM_PATTERNS", () => {
  it("has unique preset IDs and covers all four style categories", () => {
    const ids = RHYTHM_PATTERNS.map((pattern) => pattern.id);
    expect(new Set(ids).size).toBe(RHYTHM_PATTERNS.length);
    expect(ids).toEqual([
      "classic-8beat",
      "funk-16beat",
      "ballad-6-8",
      "jazz-swing",
      "blues-shuffle",
    ]);

    const categories = new Set<RhythmStyleCategory>(
      RHYTHM_PATTERNS.map((pattern) => pattern.category),
    );
    expect(categories).toEqual(
      new Set<RhythmStyleCategory>(["8beat", "16beat", "six_eight", "swing"]),
    );
  });

  it("ensures every preset has consistent track lengths, polyphony, and musical BPM defaults", () => {
    for (const pattern of RHYTHM_PATTERNS) {
      expect(pattern.name.length).toBeGreaterThan(0);
      expect(pattern.categoryLabel.length).toBeGreaterThan(0);
      expect(pattern.description.length).toBeGreaterThan(0);
      expect(pattern.defaultBpm).toBeGreaterThanOrEqual(50);
      expect(pattern.defaultBpm).toBeLessThanOrEqual(160);
      expect(pattern.defaultSwing).toBeGreaterThanOrEqual(0);
      expect(pattern.defaultSwing).toBeLessThanOrEqual(100);
      if (pattern.swingSubdivision === "none") {
        expect(pattern.defaultSwing).toBe(0);
      }

      for (const voice of DRUM_VOICE_IDS) {
        expect(pattern.tracks[voice]).toHaveLength(pattern.stepCount);
      }

      let maxSimultaneousVoices = 0;
      for (let step = 0; step < pattern.stepCount; step += 1) {
        const voices = getVoicesAtStep(pattern.tracks, step);
        maxSimultaneousVoices = Math.max(maxSimultaneousVoices, voices.length);
      }
      expect(maxSimultaneousVoices).toBeGreaterThanOrEqual(2);
    }
  });

  it("encodes polyphonic hits on key musical beats for presets", () => {
    const classic8 = findPattern("classic-8beat");
    const jazzSwing = findPattern("jazz-swing");
    const ballad68 = findPattern("ballad-6-8");

    expect(getVoicesAtStep(classic8.tracks, 0)).toEqual([
      "hihatClosed",
      "kick",
    ]);
    expect(getVoicesAtStep(classic8.tracks, 4)).toEqual([
      "hihatClosed",
      "snare",
    ]);
    expect(getVoicesAtStep(classic8.tracks, 14)).toEqual(["hihatOpen"]);

    expect(getVoicesAtStep(jazzSwing.tracks, 3)).toEqual([
      "ride",
      "hihatClosed",
    ]);
    expect(getVoicesAtStep(jazzSwing.tracks, 11)).toEqual(["ride", "snare"]);

    expect(getVoicesAtStep(ballad68.tracks, 3)).toEqual(["ride", "snare"]);
    expect(getVoicesAtStep(ballad68.tracks, 11)).toEqual(["hihatOpen"]);
  });
});

describe("track manipulation helpers", () => {
  it("clearTracks creates silent rows of the requested step count", () => {
    for (const stepCount of [12, 16] as const) {
      const tracks = clearTracks(stepCount);
      for (const voice of DRUM_VOICE_IDS) {
        expect(tracks[voice]).toHaveLength(stepCount);
        expect(tracks[voice].every((active) => !active)).toBe(true);
      }
      for (let step = 0; step < stepCount; step += 1) {
        expect(getVoicesAtStep(tracks, step)).toEqual([]);
      }
    }
  });

  it("cloneTracks creates independent copies of every voice row", () => {
    const source = RHYTHM_PATTERNS[0].tracks;
    const cloned = cloneTracks(source);

    expect(cloned).toEqual(source);
    expect(cloned).not.toBe(source);
    for (const voice of DRUM_VOICE_IDS) {
      expect(cloned[voice]).not.toBe(source[voice]);
    }
  });

  it("toggleTrackCell flips a single cell immutably without altering the original or other voices", () => {
    const initial = clearTracks(16);
    const turnedOn = toggleTrackCell(initial, "snare", 4);

    expect(initial.snare[4]).toBe(false);
    expect(turnedOn.snare[4]).toBe(true);
    expect(turnedOn.kick).toBe(initial.kick);
    expect(turnedOn.snare).not.toBe(initial.snare);

    const turnedOff = toggleTrackCell(turnedOn, "snare", 4);
    expect(turnedOn.snare[4]).toBe(true);
    expect(turnedOff.snare[4]).toBe(false);
  });

  it("toggleTrackCell leaves tracks unchanged for out-of-range or non-integer step indices", () => {
    const initial = RHYTHM_PATTERNS[0].tracks;

    expect(toggleTrackCell(initial, "kick", -1)).toBe(initial);
    expect(toggleTrackCell(initial, "kick", 16)).toBe(initial);
    expect(toggleTrackCell(initial, "kick", 1.5)).toBe(initial);
    expect(toggleTrackCell(initial, "kick", Number.NaN)).toBe(initial);
  });

  it("getVoicesAtStep preserves DRUM_VOICE_IDS order for polyphonic steps and handles invalid indices", () => {
    const tracks = buildTracks(16, {
      kick: [0, 3],
      snare: [0],
      hihatClosed: [0, 3],
      hihatOpen: [0],
      ride: [0],
    });

    expect(getVoicesAtStep(tracks, 0)).toEqual([...DRUM_VOICE_IDS]);
    expect(getVoicesAtStep(tracks, 3)).toEqual(["hihatClosed", "kick"]);
    expect(getVoicesAtStep(tracks, 1)).toEqual([]);
    expect(getVoicesAtStep(tracks, -1)).toEqual([]);
    expect(getVoicesAtStep(tracks, 16)).toEqual([]);
    expect(getVoicesAtStep(tracks, 0.5)).toEqual([]);
  });
});

describe("getStepSubdivisionLabel", () => {
  it("formats 4/4 16th-note subdivisions across 16 steps", () => {
    const labels = Array.from({ length: 16 }, (_, step) =>
      getStepSubdivisionLabel({ timeSignature: "4/4", stepsPerBeat: 4 }, step),
    );
    expect(labels).toEqual([
      "1",
      "e",
      "&",
      "a",
      "2",
      "e",
      "&",
      "a",
      "3",
      "e",
      "&",
      "a",
      "4",
      "e",
      "&",
      "a",
    ]);
  });

  it("formats 4/4 triplet subdivisions across 12 steps", () => {
    const labels = Array.from({ length: 12 }, (_, step) =>
      getStepSubdivisionLabel({ timeSignature: "4/4", stepsPerBeat: 3 }, step),
    );
    expect(labels).toEqual([
      "1",
      "t",
      "a",
      "2",
      "t",
      "a",
      "3",
      "t",
      "a",
      "4",
      "t",
      "a",
    ]);
  });

  it("formats 6/8 subdivisions cycling 1 through 6 per bar across 12 steps", () => {
    const labels = Array.from({ length: 12 }, (_, step) =>
      getStepSubdivisionLabel({ timeSignature: "6/8", stepsPerBeat: 3 }, step),
    );
    expect(labels).toEqual([
      "1",
      "2",
      "3",
      "4",
      "5",
      "6",
      "1",
      "2",
      "3",
      "4",
      "5",
      "6",
    ]);
  });
  it("safely handles non-finite step indices", () => {
    expect(
      getStepSubdivisionLabel(
        { timeSignature: "4/4", stepsPerBeat: 4 },
        Number.NaN,
      ),
    ).toBe("1");
    expect(
      getStepSubdivisionLabel(
        { timeSignature: "6/8", stepsPerBeat: 3 },
        Number.POSITIVE_INFINITY,
      ),
    ).toBe("1");
  });
});

describe("patternStepDurationSec and swingStepDurationSec", () => {
  it("preserves exact total bar duration across swing levels for both 8th and 16th swing", () => {
    const bpm = 112;
    const expectedBarSec = 4 * (60 / bpm);
    const swingPatterns = [
      { stepsPerBeat: 4 as const, swingSubdivision: "8th" as const },
      { stepsPerBeat: 4 as const, swingSubdivision: "16th" as const },
    ];

    for (const pattern of swingPatterns) {
      for (const swingPercent of [0, 25, 50, 100]) {
        let totalSec = 0;
        for (let step = 0; step < 16; step += 1) {
          totalSec += patternStepDurationSec(pattern, bpm, step, swingPercent);
        }
        expect(totalSec).toBeCloseTo(expectedBarSec, 10);
      }
    }
  });

  it("audibly shifts offbeat 8th-note onsets (steps 2, 6, 10, 14) on classic-8beat to an exact 2:1 ratio at swing = 100", () => {
    const classic8Beat = RHYTHM_PATTERNS.find((p) => p.id === "classic-8beat");
    expect(classic8Beat).toBeDefined();
    if (classic8Beat === undefined) {
      return;
    }

    const bpm = 120;
    const beatSec = 60 / bpm;
    const onsetsStraight: number[] = [];
    const onsetsSwung: number[] = [];
    let tStraight = 0;
    let tSwung = 0;

    for (let step = 0; step < 16; step += 1) {
      onsetsStraight.push(tStraight);
      onsetsSwung.push(tSwung);
      tStraight += patternStepDurationSec(classic8Beat, bpm, step, 0);
      tSwung += patternStepDurationSec(classic8Beat, bpm, step, 100);
    }

    for (const beat of [0, 1, 2, 3]) {
      const downbeatStep = beat * 4;
      const offbeatEighthStep = beat * 4 + 2;
      const downbeatTime = onsetsSwung[downbeatStep] ?? 0;
      const offbeatTime = onsetsSwung[offbeatEighthStep] ?? 0;

      expect(downbeatTime).toBeCloseTo(onsetsStraight[downbeatStep] ?? 0, 10);
      expect(offbeatTime).toBeGreaterThan(
        onsetsStraight[offbeatEighthStep] ?? 0,
      );
      expect(offbeatTime - downbeatTime).toBeCloseTo((2 / 3) * beatSec, 10);
    }
  });

  it("produces an exact 2:1 even-to-odd ratio at swing = 100 and straight steps at swing = 0 for 16th swing", () => {
    const bpm = 120;
    const pattern = { stepsPerBeat: 4 as const, swingSubdivision: "16th" as const };

    const straightEven = patternStepDurationSec(pattern, bpm, 0, 0);
    const straightOdd = patternStepDurationSec(pattern, bpm, 1, 0);
    expect(straightEven).toBeCloseTo(0.125, 10);
    expect(straightOdd).toBeCloseTo(0.125, 10);

    const swungEven = patternStepDurationSec(pattern, bpm, 0, 100);
    const swungOdd = patternStepDurationSec(pattern, bpm, 1, 100);
    expect(swungEven / swungOdd).toBeCloseTo(2, 10);

    const directEven = swingStepDurationSec(0.125, 0, 100);
    const directOdd = swingStepDurationSec(0.125, 1, 100);
    expect(directEven / directOdd).toBeCloseTo(2, 10);
    expect(directEven + directOdd).toBeCloseTo(0.25, 10);
  });

  it("clamps swing percentages outside [0, 100]", () => {
    expect(swingStepDurationSec(0.125, 0, -25)).toBeCloseTo(0.125, 10);
    expect(swingStepDurationSec(0.125, 1, -25)).toBeCloseTo(0.125, 10);

    const clampedEven = swingStepDurationSec(0.125, 0, 150);
    const clampedOdd = swingStepDurationSec(0.125, 1, 150);
    expect(clampedEven / clampedOdd).toBeCloseTo(2, 10);
  });

  it("ignores swingPercent when swingSubdivision is none (6/8 and triplet patterns)", () => {
    const bpm = 96;
    const expectedTripletStepSec = 60 / bpm / 3;
    const tripletPattern = {
      stepsPerBeat: 3 as const,
      swingSubdivision: "none" as const,
    };

    for (const swingPercent of [0, 50, 100]) {
      let totalSec = 0;
      for (let step = 0; step < 12; step += 1) {
        const dur = patternStepDurationSec(
          tripletPattern,
          bpm,
          step,
          swingPercent,
        );
        expect(dur).toBeCloseTo(expectedTripletStepSec, 10);
        totalSec += dur;
      }
      expect(totalSec).toBeCloseTo(4 * (60 / bpm), 10);
    }
  });

  it("throws RangeError for invalid BPM or invalid swingStepDurationSec inputs", () => {
    const pattern = { stepsPerBeat: 4 as const, swingSubdivision: "16th" as const };

    for (const badBpm of [0, -100, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => patternStepDurationSec(pattern, badBpm, 0, 0)).toThrow(
        RangeError,
      );
    }

    for (const badBaseStep of [0, -0.1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => swingStepDurationSec(badBaseStep, 0, 50)).toThrow(
        RangeError,
      );
    }

    for (const badSwing of [Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => swingStepDurationSec(0.125, 0, badSwing)).toThrow(
        RangeError,
      );
    }
  });
});
