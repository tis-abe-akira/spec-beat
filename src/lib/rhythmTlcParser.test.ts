import { describe, expect, it } from "vitest";
import { DRUM_VOICE_IDS } from "./drumSynth";
import {
  RHYTHM_PATTERNS,
  buildTracks,
  clearTracks,
  toggleTrackCell,
} from "./rhythmPatterns";
import {
  VOICE_CODES,
  VOICE_CODE_TO_ID,
  VOICE_ID_TO_CODE,
  formatRhythmTlcPattern,
  isVoiceCode,
  parseRhythmTlcPattern,
  validateRhythmTracks,
  type RhythmConstraintCheck,
  type RhythmConstraintId,
} from "./rhythmTlcParser";

function findCheck(
  checks: readonly RhythmConstraintCheck[],
  id: RhythmConstraintId,
): RhythmConstraintCheck {
  const match = checks.find((check) => check.id === id);
  if (match === undefined) {
    throw new Error(`Expected constraint check "${id}" to exist`);
  }
  return match;
}

function findPattern(id: string) {
  const match = RHYTHM_PATTERNS.find((pattern) => pattern.id === id);
  if (match === undefined) {
    throw new Error(`Expected preset "${id}" to exist`);
  }
  return match;
}

describe("voice codes and isVoiceCode", () => {
  it("accepts only RD, OH, CH, SN, and BD", () => {
    for (const code of VOICE_CODES) {
      expect(isVoiceCode(code)).toBe(true);
    }

    expect(isVoiceCode("bd")).toBe(false);
    expect(isVoiceCode("ch")).toBe(false);
    expect(isVoiceCode("K")).toBe(false);
    expect(isVoiceCode("XX")).toBe(false);
    expect(isVoiceCode("")).toBe(false);
    expect(isVoiceCode(" BD ")).toBe(false);
  });

  it("maps bijectively between VoiceCode and DrumVoiceId in DRUM_VOICE_IDS order", () => {
    expect(VOICE_CODES.map((code) => VOICE_CODE_TO_ID[code])).toEqual([
      ...DRUM_VOICE_IDS,
    ]);
    for (const voice of DRUM_VOICE_IDS) {
      const code = VOICE_ID_TO_CODE[voice];
      expect(VOICE_CODE_TO_ID[code]).toBe(voice);
    }
  });
});

describe("parseRhythmTlcPattern", () => {
  it("parses a single-line tuple with empty and multi-voice sets", () => {
    const result = parseRhythmTlcPattern(
      '<< {"CH", "BD"}, {}, {"CH"}, {"SN", "CH"} >>',
    );

    expect(result).toEqual({
      ok: true,
      stepCount: 4,
      steps: [
        ["hihatClosed", "kick"],
        [],
        ["hihatClosed"],
        ["hihatClosed", "snare"],
      ],
      tracks: {
        ride: [false, false, false, false],
        hihatOpen: [false, false, false, false],
        hihatClosed: [true, false, true, true],
        snare: [false, false, false, true],
        kick: [true, false, false, false],
      },
    });
  });

  it("deduplicates repeated voices and normalizes voice order to DRUM_VOICE_IDS", () => {
    const result = parseRhythmTlcPattern(
      '<< {"BD", "SN", "RD", "BD", "OH"}, {   } >>',
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.stepCount).toBe(2);
      expect(result.steps).toEqual([
        ["ride", "hihatOpen", "snare", "kick"],
        [],
      ]);
      expect(result.tracks.ride).toEqual([true, false]);
      expect(result.tracks.hihatOpen).toEqual([true, false]);
      expect(result.tracks.hihatClosed).toEqual([false, false]);
      expect(result.tracks.snare).toEqual([true, false]);
      expect(result.tracks.kick).toEqual([true, false]);
    }
  });

  it("parses a multi-line wrapped tuple with arbitrary whitespace", () => {
    const result = parseRhythmTlcPattern(`
      <<
        {"RD", "BD"}, {}, {"RD"},
        {"RD", "SN"},   {},   {"RD", "BD"}
      >>
    `);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.stepCount).toBe(6);
      expect(result.steps).toEqual([
        ["ride", "kick"],
        [],
        ["ride"],
        ["ride", "snare"],
        [],
        ["ride", "kick"],
      ]);
    }
  });

  it("extracts the final tuple from a full multi-state TLC Error-Trace for RhythmBox", () => {
    const trace = `
Error: Invariant NotSolved is violated.
The behavior up to this point is:
State 1: <Initial predicate>
/\\ pattern = <<>>

State 2: <Step line 42, col 5 to line 48, col 39 of module RhythmBox>
/\\ pattern = << {"CH", "BD"}, {} >>

State 17: <Step line 42, col 5 to line 48, col 39 of module RhythmBox>
/\\ pattern = << {"CH", "BD"}, {}, {"CH"}, {},
                {"CH", "SN"}, {}, {"CH", "BD"}, {},
                {"CH", "BD"}, {}, {"CH", "BD"}, {},
                {"CH", "SN"}, {}, {"OH"}, {} >>
17 states generated, 17 distinct states found, 0 states left on queue.
    `;

    const result = parseRhythmTlcPattern(trace);
    const classic8 = findPattern("classic-8beat");

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.stepCount).toBe(16);
      expect(result.tracks).toEqual(classic8.tracks);
      const report = validateRhythmTracks(
        result.tracks,
        result.stepCount,
        "8beat",
      );
      expect(report.isValid).toBe(true);
    }
  });

  it("returns empty error for blank or whitespace-only input", () => {
    for (const blank of ["", "   ", "\n\t  "]) {
      const result = parseRhythmTlcPattern(blank);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.kind).toBe("empty");
      }
    }
  });

  it.each([
    ["missing brackets", '{"CH"}, {"BD"}'],
    ["missing closing bracket", '<< {"CH"}, {"BD"}'],
    ["missing opening bracket", '{"CH"}, {"BD"} >>'],
    ["empty tuple", "<<>>"],
    ["whitespace-only tuple", "<<   \n  >>"],
    ["unclosed brace", '<< {"CH", "BD" >>'],
    ["nested brace at start", '<< {{"CH"}} >>'],
    ["nested brace inside set", '<< {"CH", {"BD"}} >>'],
    ["unmatched closing brace", '<< {"CH"}} >>'],
    ["missing comma between sets", '<< {"CH"} {"BD"} >>'],
    ["missing comma between empty sets", "<< {}{} >>"],
    ["trailing comma outside sets", '<< {"CH"}, >>'],
    ["leading comma outside sets", '<< , {"CH"} >>'],
    ["double comma outside sets", '<< {"CH"}, , {"BD"} >>'],
    ["trailing comma inside set", '<< {"CH",} >>'],
    ["leading comma inside set", '<< {, "CH"} >>'],
    ["double comma inside set", '<< {"CH", , "BD"} >>'],
    ["bare comma inside set", "<< {,} >>"],
    ["missing comma inside set", '<< {"CH" "BD"} >>'],
    ["adjacent quotes inside set", '<< {"CH""BD"} >>'],
    ["quoted token followed by unquoted token", '<< {"CH" BD} >>'],
    ["non-set token outside braces", '<< "BD" >>'],
    ["non-set token after valid set", '<< {"CH"}, "BD" >>'],
  ])("returns malformed_syntax for %s", (_label, input) => {
    const result = parseRhythmTlcPattern(input);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("malformed_syntax");
    }
  });

  it("returns invalid_token with exact step and token for unknown voice code", () => {
    const result = parseRhythmTlcPattern('<< {"CH"}, {}, {"CH", "XX"} >>');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("invalid_token");
      if (result.error.kind === "invalid_token") {
        expect(result.error.token).toBe('"XX"');
        expect(result.error.step).toBe(2);
      }
    }
  });

  it("returns invalid_token with exact step and token for unquoted voice code", () => {
    const result = parseRhythmTlcPattern('<< {"CH"}, {BD} >>');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("invalid_token");
      if (result.error.kind === "invalid_token") {
        expect(result.error.token).toBe("BD");
        expect(result.error.step).toBe(1);
      }
    }
  });

  it("returns invalid_token with exact step and token for lowercase voice code", () => {
    const result = parseRhythmTlcPattern('<< {"bd"}, {"CH"} >>');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("invalid_token");
      if (result.error.kind === "invalid_token") {
        expect(result.error.token).toBe('"bd"');
        expect(result.error.step).toBe(0);
      }
    }
  });
});

describe("formatRhythmTlcPattern", () => {
  it("formats zero steps as <<>> and orders active voices by DRUM_VOICE_IDS", () => {
    const empty = clearTracks(16);
    expect(formatRhythmTlcPattern(empty, 0)).toBe("<<>>");

    const tracks = buildTracks(12, {
      kick: [0],
      snare: [0, 2],
      ride: [0],
      hihatClosed: [2],
    });
    expect(formatRhythmTlcPattern(tracks, 3)).toBe(
      '<< {"RD", "SN", "BD"}, {}, {"CH", "SN"} >>',
    );
  });

  it("round-trips cleanly through parseRhythmTlcPattern for all 5 built-in presets", () => {
    for (const pattern of RHYTHM_PATTERNS) {
      const formatted = formatRhythmTlcPattern(
        pattern.tracks,
        pattern.stepCount,
      );
      const parsed = parseRhythmTlcPattern(formatted);

      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.stepCount).toBe(pattern.stepCount);
        expect(parsed.tracks).toEqual(pattern.tracks);
        expect(formatRhythmTlcPattern(parsed.tracks, parsed.stepCount)).toBe(
          formatted,
        );
      }
    }
  });
});

describe("validateRhythmTracks", () => {
  it("passes all 7 constraints for all 5 built-in RHYTHM_PATTERNS", () => {
    expect(RHYTHM_PATTERNS).toHaveLength(5);

    for (const pattern of RHYTHM_PATTERNS) {
      const report = validateRhythmTracks(
        pattern.tracks,
        pattern.stepCount,
        pattern.category,
      );

      expect(report.isValid).toBe(true);
      expect(report.checks).toHaveLength(7);
      expect(report.checks.every((check) => check.passed)).toBe(true);
      expect(report.violatingSteps.size).toBe(0);
    }

    const classic8 = findPattern("classic-8beat");
    const classic8Report = validateRhythmTracks(
      classic8.tracks,
      classic8.stepCount,
      classic8.category,
    );
    expect(classic8Report.counts).toEqual({
      ride: 0,
      hihatOpen: 1,
      hihatClosed: 7,
      snare: 2,
      kick: 4,
    });
  });

  it("checks step_count for 16-step and 12-step style categories", () => {
    const classic8 = findPattern("classic-8beat");
    const short8 = validateRhythmTracks(classic8.tracks, 12, "8beat");
    const stepCheck8 = findCheck(short8.checks, "step_count");
    expect(short8.isValid).toBe(false);
    expect(stepCheck8.category).toBe("style");
    expect(stepCheck8.passed).toBe(false);
    expect(stepCheck8.violatingSteps).toEqual([]);

    const swing = findPattern("jazz-swing");
    const longSwing = validateRhythmTracks(swing.tracks, 16, "swing");
    const stepCheckSwing = findCheck(longSwing.checks, "step_count");
    expect(longSwing.isValid).toBe(false);
    expect(stepCheckSwing.passed).toBe(false);
  });

  it("checks max_two_upper: rejects 3 upper voices while allowing 2 upper voices plus kick", () => {
    const classic8 = findPattern("classic-8beat");
    const twoUpperPlusKick = toggleTrackCell(classic8.tracks, "kick", 4);
    const validReport = validateRhythmTracks(twoUpperPlusKick, 16, "8beat");
    expect(findCheck(validReport.checks, "max_two_upper").passed).toBe(true);

    let threeUpper = toggleTrackCell(classic8.tracks, "ride", 4);
    threeUpper = toggleTrackCell(threeUpper, "ride", 12);
    const invalidReport = validateRhythmTracks(threeUpper, 16, "8beat");
    const check = findCheck(invalidReport.checks, "max_two_upper");

    expect(invalidReport.isValid).toBe(false);
    expect(check.category).toBe("physical");
    expect(check.passed).toBe(false);
    expect(check.violatingSteps).toEqual([4, 12]);
    expect(invalidReport.violatingSteps.has(4)).toBe(true);
    expect(invalidReport.violatingSteps.has(12)).toBe(true);
  });

  it("checks hihat_exclusive when OH and CH occur on the same step", () => {
    const classic8 = findPattern("classic-8beat");
    const bothHihat = toggleTrackCell(classic8.tracks, "hihatClosed", 14);
    const report = validateRhythmTracks(bothHihat, 16, "8beat");
    const check = findCheck(report.checks, "hihat_exclusive");

    expect(report.isValid).toBe(false);
    expect(check.category).toBe("physical");
    expect(check.passed).toBe(false);
    expect(check.violatingSteps).toEqual([14]);
    expect(report.violatingSteps.has(14)).toBe(true);
  });

  it("checks no_triple_kick for doubles (pass), triples, quadruples, and multiple runs", () => {
    const classic8 = findPattern("classic-8beat");
    const doubleKick = toggleTrackCell(classic8.tracks, "kick", 1);
    expect(
      findCheck(validateRhythmTracks(doubleKick, 16, "8beat").checks, "no_triple_kick")
        .passed,
    ).toBe(true);

    const runs = buildTracks(16, {
      hihatClosed: [0, 2, 4, 6, 8, 10, 12, 14],
      snare: [4, 12],
      kick: [0, 1, 2, 3, 10, 11, 12],
    });
    const report = validateRhythmTracks(runs, 16, "8beat");
    const check = findCheck(report.checks, "no_triple_kick");

    expect(report.isValid).toBe(false);
    expect(check.category).toBe("physical");
    expect(check.passed).toBe(false);
    expect(check.violatingSteps).toEqual([0, 1, 2, 3, 10, 11, 12]);
  });

  it("checks downbeat_kick on step 0 (and step 6 for six_eight) and ignores out-of-bounds steps in violatingSteps", () => {
    const classic8 = findPattern("classic-8beat");
    const noBeat1 = toggleTrackCell(classic8.tracks, "kick", 0);
    const report8 = validateRhythmTracks(noBeat1, 16, "8beat");
    const check8 = findCheck(report8.checks, "downbeat_kick");
    expect(report8.isValid).toBe(false);
    expect(check8.passed).toBe(false);
    expect(check8.violatingSteps).toEqual([0]);

    const ballad = findPattern("ballad-6-8");
    const missingStep6 = toggleTrackCell(ballad.tracks, "kick", 6);
    const report68 = validateRhythmTracks(missingStep6, 12, "six_eight");
    const check68 = findCheck(report68.checks, "downbeat_kick");
    expect(report68.isValid).toBe(false);
    expect(check68.passed).toBe(false);
    expect(check68.violatingSteps).toEqual([6]);

    const short68 = validateRhythmTracks(ballad.tracks, 6, "six_eight");
    const shortCheck = findCheck(short68.checks, "downbeat_kick");
    expect(shortCheck.passed).toBe(false);
    expect(shortCheck.violatingSteps).toEqual([]);
  });

  it("checks backbeat_anchor across 8beat, 16beat, six_eight, and swing (SN or CH)", () => {
    const classic8 = findPattern("classic-8beat");
    const noSnare12 = toggleTrackCell(classic8.tracks, "snare", 12);
    const report8 = validateRhythmTracks(noSnare12, 16, "8beat");
    const check8 = findCheck(report8.checks, "backbeat_anchor");
    expect(report8.isValid).toBe(false);
    expect(check8.passed).toBe(false);
    expect(check8.violatingSteps).toEqual([12]);

    const ballad = findPattern("ballad-6-8");
    const noSnare3 = toggleTrackCell(ballad.tracks, "snare", 3);
    const report68 = validateRhythmTracks(noSnare3, 12, "six_eight");
    expect(findCheck(report68.checks, "backbeat_anchor").violatingSteps).toEqual(
      [3],
    );

    const jazz = findPattern("jazz-swing");
    const missingSwingAnchor = toggleTrackCell(jazz.tracks, "hihatClosed", 3);
    const reportSwingFail = validateRhythmTracks(
      missingSwingAnchor,
      12,
      "swing",
    );
    const swingFailCheck = findCheck(reportSwingFail.checks, "backbeat_anchor");
    expect(reportSwingFail.isValid).toBe(false);
    expect(swingFailCheck.passed).toBe(false);
    expect(swingFailCheck.violatingSteps).toEqual([3]);

    const swingWithSnare = toggleTrackCell(missingSwingAnchor, "snare", 3);
    const reportSwingPass = validateRhythmTracks(swingWithSnare, 12, "swing");
    expect(findCheck(reportSwingPass.checks, "backbeat_anchor").passed).toBe(
      true,
    );
  });

  it("checks style_groove pulse skeleton and voice count minimums across all 4 styles", () => {
    const classic8 = findPattern("classic-8beat");
    const missingPulse8 = toggleTrackCell(classic8.tracks, "hihatClosed", 6);
    const pulseReport8 = validateRhythmTracks(missingPulse8, 16, "8beat");
    const pulseCheck8 = findCheck(pulseReport8.checks, "style_groove");
    expect(pulseReport8.isValid).toBe(false);
    expect(pulseCheck8.passed).toBe(false);
    expect(pulseCheck8.violatingSteps).toEqual([6]);

    let lowKick8 = toggleTrackCell(classic8.tracks, "kick", 6);
    lowKick8 = toggleTrackCell(lowKick8, "kick", 10);
    const lowKickReport8 = validateRhythmTracks(lowKick8, 16, "8beat");
    expect(findCheck(lowKickReport8.checks, "style_groove").passed).toBe(false);

    const sparse16 = buildTracks(16, {
      hihatClosed: [0, 1, 2, 4, 6, 8, 10, 12, 14],
      snare: [1, 4, 7, 12],
      kick: [0, 6, 10, 15],
    });
    const sparse16Report = validateRhythmTracks(sparse16, 16, "16beat");
    const sparse16Check = findCheck(sparse16Report.checks, "style_groove");
    expect(sparse16Report.isValid).toBe(false);
    expect(sparse16Check.passed).toBe(false);
    expect(sparse16Check.violatingSteps).toEqual([]);

    const funk16 = findPattern("funk-16beat");
    let lowSnare16 = toggleTrackCell(funk16.tracks, "snare", 7);
    lowSnare16 = toggleTrackCell(lowSnare16, "snare", 15);
    expect(
      findCheck(validateRhythmTracks(lowSnare16, 16, "16beat").checks, "style_groove")
        .passed,
    ).toBe(false);

    const ballad = findPattern("ballad-6-8");
    const missingPulse68 = toggleTrackCell(ballad.tracks, "ride", 5);
    const pulseReport68 = validateRhythmTracks(
      missingPulse68,
      12,
      "six_eight",
    );
    expect(findCheck(pulseReport68.checks, "style_groove").violatingSteps).toEqual(
      [5],
    );

    const jazz = findPattern("jazz-swing");
    const missingPulseSwing = toggleTrackCell(jazz.tracks, "ride", 5);
    const pulseReportSwing = validateRhythmTracks(
      missingPulseSwing,
      12,
      "swing",
    );
    expect(
      findCheck(pulseReportSwing.checks, "style_groove").violatingSteps,
    ).toEqual([5]);

    const lowSnareSwing = toggleTrackCell(jazz.tracks, "snare", 8);
    expect(
      findCheck(validateRhythmTracks(lowSnareSwing, 12, "swing").checks, "style_groove")
        .passed,
    ).toBe(false);
  });

  it("unions violatingSteps across multiple simultaneously failing checks", () => {
    const broken = buildTracks(16, {
      ride: [4],
      hihatOpen: [4, 14],
      hihatClosed: [0, 2, 4, 8, 10, 12, 14],
      snare: [4],
      kick: [1, 2, 3],
    });
    const report = validateRhythmTracks(broken, 16, "8beat");

    expect(report.isValid).toBe(false);
    expect([...report.violatingSteps].sort((a, b) => a - b)).toEqual([
      0, 1, 2, 3, 4, 6, 12, 14,
    ]);
  });
});
