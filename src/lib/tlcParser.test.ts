import { describe, expect, it } from "vitest";
import { stepDurationSec } from "./drumSynth";
import {
  DEFAULT_TLC_PHRASE,
  MIN_LIMB_COUNT,
  PHRASE_LENGTH,
  PRESET_PHRASES,
  formatTlcPhrase,
  isLimb,
  parseTlcPhrase,
  validatePhrase,
  type ConstraintCheck,
  type ConstraintId,
  type Limb,
} from "./tlcParser";

function findCheck(
  checks: readonly ConstraintCheck[],
  id: ConstraintId,
): ConstraintCheck {
  const match = checks.find((check) => check.id === id);
  if (match === undefined) {
    throw new Error(`Expected constraint check "${id}" to exist`);
  }
  return match;
}

describe("isLimb", () => {
  it("accepts only K, R, and L", () => {
    expect(isLimb("K")).toBe(true);
    expect(isLimb("R")).toBe(true);
    expect(isLimb("L")).toBe(true);
    expect(isLimb("k")).toBe(false);
    expect(isLimb("X")).toBe(false);
    expect(isLimb("")).toBe(false);
  });
});

describe("parseTlcPhrase", () => {
  it("parses a single-line bare tuple", () => {
    const result = parseTlcPhrase(
      '<< "K", "R", "L", "R", "L", "R", "K", "K", "R", "L", "K", "R", "L", "R", "K", "L" >>',
    );
    expect(result).toEqual({
      ok: true,
      steps: [
        "K",
        "R",
        "L",
        "R",
        "L",
        "R",
        "K",
        "K",
        "R",
        "L",
        "K",
        "R",
        "L",
        "R",
        "K",
        "L",
      ],
    });
  });

  it("parses a multi-line tuple with arbitrary surrounding whitespace", () => {
    const result = parseTlcPhrase(`
      <<
        "K", "R", "L", "R",
        "L",   "R",
        "K", "K"
      >>
    `);
    expect(result).toEqual({
      ok: true,
      steps: ["K", "R", "L", "R", "L", "R", "K", "K"],
    });
  });

  it("extracts the last tuple from a multi-state TLC Error-Trace", () => {
    const trace = `
Error: Invariant NotSolved is violated.
The behavior up to this point is:
State 1: <Initial predicate>
/\\ phrase = <<>>

State 2: <Loop line 39, col 9 to line 46, col 47 of module LinearDrumming>
/\\ phrase = << "K", "R" >>

State 17: <Loop line 39, col 9 to line 46, col 47 of module LinearDrumming>
/\\ phrase = << "K", "L", "R", "K",
               "R", "L", "L", "K",
               "R", "K", "L", "R",
               "L", "L", "K", "R" >>
17 states generated, 17 distinct states found, 0 states left on queue.
    `;
    const result = parseTlcPhrase(trace);
    expect(result).toEqual({
      ok: true,
      steps: [
        "K",
        "L",
        "R",
        "K",
        "R",
        "L",
        "L",
        "K",
        "R",
        "K",
        "L",
        "R",
        "L",
        "L",
        "K",
        "R",
      ],
    });
  });

  it("returns empty error for blank or whitespace-only input", () => {
    const emptyResult = parseTlcPhrase("");
    expect(emptyResult.ok).toBe(false);
    if (!emptyResult.ok) {
      expect(emptyResult.error.kind).toBe("empty");
    }

    const whitespaceResult = parseTlcPhrase("   \n\t  ");
    expect(whitespaceResult.ok).toBe(false);
    if (!whitespaceResult.ok) {
      expect(whitespaceResult.error.kind).toBe("empty");
    }
  });

  it.each([
    ["missing brackets", '"K", "R", "L"'],
    ["missing closing bracket", '<< "K", "R", "L"'],
    ["missing opening bracket", '"K", "R", "L" >>'],
    ["empty tuple", "<<>>"],
    ["whitespace-only tuple", "<<   \n  >>"],
    ["trailing comma", '<< "K", "R", >>'],
    ["leading comma", '<< , "K", "R" >>'],
    ["double comma", '<< "K", , "R" >>'],
    ["missing comma between quoted tokens", '<< "K" "R", "L" >>'],
    ["missing comma adjacent quotes", '<< "K""R" >>'],
  ])("returns malformed_syntax for %s", (_label, input) => {
    const result = parseTlcPhrase(input);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("malformed_syntax");
    }
  });

  it("returns invalid_token with position for unknown symbol", () => {
    const result = parseTlcPhrase('<< "K", "R", "X", "L" >>');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("invalid_token");
      if (result.error.kind === "invalid_token") {
        expect(result.error.token).toBe('"X"');
        expect(result.error.position).toBe(2);
      }
    }
  });

  it("returns invalid_token with position for unquoted limb", () => {
    const result = parseTlcPhrase('<< "K", R, "L" >>');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("invalid_token");
      if (result.error.kind === "invalid_token") {
        expect(result.error.token).toBe("R");
        expect(result.error.position).toBe(1);
      }
    }
  });

  it("rejects lowercase limb symbols as invalid_token", () => {
    const result = parseTlcPhrase('<< "k", "R" >>');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.kind).toBe("invalid_token");
      if (result.error.kind === "invalid_token") {
        expect(result.error.token).toBe('"k"');
        expect(result.error.position).toBe(0);
      }
    }
  });
});

describe("validatePhrase", () => {
  const validPhrase: readonly Limb[] = [
    "K",
    "R",
    "L",
    "R",
    "L",
    "R",
    "K",
    "K",
    "R",
    "L",
    "K",
    "R",
    "L",
    "R",
    "K",
    "L",
  ];

  it("passes all 5 constraints for a valid 16-step linear phrase", () => {
    const report = validatePhrase(validPhrase);

    expect(report.isValid).toBe(true);
    expect(report.checks).toHaveLength(5);
    expect(report.checks.every((check) => check.passed)).toBe(true);
    expect(report.counts).toEqual({ K: 5, R: 6, L: 5 });
    expect(report.violatingSteps.size).toBe(0);
    expect(findCheck(report.checks, "min_limb_counts").detail).toBe(
      `K: 5 / R: 6 / L: 5 (各${MIN_LIMB_COUNT}回以上)`,
    );
  });

  it("checks length_16 at boundaries 15, 16, and 17", () => {
    const len15 = validatePhrase(validPhrase.slice(0, PHRASE_LENGTH - 1));
    expect(len15.isValid).toBe(false);
    expect(findCheck(len15.checks, "length_16").passed).toBe(false);

    const len16 = validatePhrase(validPhrase);
    expect(findCheck(len16.checks, "length_16").passed).toBe(true);

    const len17 = validatePhrase([...validPhrase, "R"]);
    expect(len17.isValid).toBe(false);
    expect(findCheck(len17.checks, "length_16").passed).toBe(false);
  });

  it("checks beat1_kick for non-K start and empty input", () => {
    const nonKickStart: Limb[] = [...validPhrase];
    nonKickStart[0] = "R";
    const report = validatePhrase(nonKickStart);
    const check = findCheck(report.checks, "beat1_kick");

    expect(report.isValid).toBe(false);
    expect(check.passed).toBe(false);
    expect(check.violatingSteps).toEqual([0]);
    expect(report.violatingSteps.has(0)).toBe(true);

    const emptyReport = validatePhrase([]);
    const emptyCheck = findCheck(emptyReport.checks, "beat1_kick");
    expect(emptyCheck.passed).toBe(false);
    expect(emptyCheck.violatingSteps).toEqual([]);
  });

  it("checks backbeat_no_kick at indices 4 and 12 and handles short phrases cleanly", () => {
    const kickOn4: Limb[] = [...validPhrase];
    kickOn4[4] = "K";
    const report4 = validatePhrase(kickOn4);
    expect(findCheck(report4.checks, "backbeat_no_kick").passed).toBe(false);
    expect(findCheck(report4.checks, "backbeat_no_kick").violatingSteps).toEqual([
      4,
    ]);

    const kickOn12: Limb[] = [...validPhrase];
    kickOn12[12] = "K";
    const report12 = validatePhrase(kickOn12);
    expect(findCheck(report12.checks, "backbeat_no_kick").passed).toBe(false);
    expect(
      findCheck(report12.checks, "backbeat_no_kick").violatingSteps,
    ).toEqual([12]);

    const kickOnBoth: Limb[] = [...validPhrase];
    kickOnBoth[4] = "K";
    kickOnBoth[12] = "K";
    const reportBoth = validatePhrase(kickOnBoth);
    expect(findCheck(reportBoth.checks, "backbeat_no_kick").passed).toBe(false);
    expect(
      findCheck(reportBoth.checks, "backbeat_no_kick").violatingSteps,
    ).toEqual([4, 12]);
    expect([...reportBoth.violatingSteps]).toContain(4);
    expect([...reportBoth.violatingSteps]).toContain(12);

    const shortNoKick = validatePhrase(["K", "R", "L", "R", "L", "R", "K", "L"]);
    const shortCheck = findCheck(shortNoKick.checks, "backbeat_no_kick");
    expect(shortCheck.passed).toBe(false);
    expect(shortCheck.violatingSteps).toEqual([]);

    const shortWithKickOn4 = validatePhrase([
      "K",
      "R",
      "L",
      "R",
      "K",
      "R",
      "K",
      "L",
    ]);
    const shortKickCheck = findCheck(
      shortWithKickOn4.checks,
      "backbeat_no_kick",
    );
    expect(shortKickCheck.passed).toBe(false);
    expect(shortKickCheck.violatingSteps).toEqual([4]);
  });

  it("checks no_triple_hit for doubles (pass), triples, quadruples, and multiple runs", () => {
    const doubleHits: readonly Limb[] = [
      "K",
      "K",
      "R",
      "R",
      "L",
      "L",
      "K",
      "K",
      "R",
      "R",
      "L",
      "L",
      "R",
      "R",
      "K",
      "L",
    ];
    expect(
      findCheck(validatePhrase(doubleHits).checks, "no_triple_hit").passed,
    ).toBe(true);

    const quadrupleAndTriple: readonly Limb[] = [
      "K",
      "R",
      "R",
      "R",
      "R",
      "L",
      "K",
      "K",
      "R",
      "L",
      "K",
      "R",
      "L",
      "L",
      "L",
      "K",
    ];
    const report = validatePhrase(quadrupleAndTriple);
    const check = findCheck(report.checks, "no_triple_hit");
    expect(report.isValid).toBe(false);
    expect(check.passed).toBe(false);
    expect(check.violatingSteps).toEqual([1, 2, 3, 4, 12, 13, 14]);
    expect([...report.violatingSteps].sort((a, b) => a - b)).toEqual([
      1, 2, 3, 4, 12, 13, 14,
    ]);
  });

  it("checks min_limb_counts at boundary counts 4 (pass) and 3 (fail)", () => {
    const exactFourEach: readonly Limb[] = [
      "K",
      "R",
      "L",
      "R",
      "L",
      "R",
      "K",
      "L",
      "R",
      "K",
      "R",
      "R",
      "L",
      "R",
      "K",
      "R",
    ];
    const passReport = validatePhrase(exactFourEach);
    const passCheck = findCheck(passReport.checks, "min_limb_counts");
    expect(passReport.counts).toEqual({ K: 4, R: 8, L: 4 });
    expect(passCheck.passed).toBe(true);
    expect(passCheck.detail).toBe("K: 4 / R: 8 / L: 4 (各4回以上)");

    const onlyThreeKicks: readonly Limb[] = [
      "K",
      "R",
      "L",
      "R",
      "L",
      "R",
      "K",
      "L",
      "R",
      "L",
      "R",
      "R",
      "L",
      "R",
      "K",
      "R",
    ];
    const failReport = validatePhrase(onlyThreeKicks);
    const failCheck = findCheck(failReport.checks, "min_limb_counts");
    expect(failReport.isValid).toBe(false);
    expect(failReport.counts).toEqual({ K: 3, R: 8, L: 5 });
    expect(failCheck.passed).toBe(false);
    expect(failCheck.detail).toBe("K: 3 / R: 8 / L: 5 (各4回以上)");
  });

  it("aggregates violatingSteps across multiple failing constraints", () => {
    const multiViolation: readonly Limb[] = [
      "R",
      "R",
      "R",
      "L",
      "K",
      "L",
      "R",
      "K",
      "R",
      "L",
      "K",
      "R",
      "K",
      "L",
      "R",
      "L",
    ];
    const report = validatePhrase(multiViolation);
    expect(report.isValid).toBe(false);
    expect([...report.violatingSteps].sort((a, b) => a - b)).toEqual([
      0, 1, 2, 4, 12,
    ]);
  });
});

describe("formatTlcPhrase", () => {
  it("formats a limb sequence as a TLA+ tuple and round-trips through parseTlcPhrase", () => {
    const steps: readonly Limb[] = ["K", "R", "L", "K"];
    const formatted = formatTlcPhrase(steps);
    expect(formatted).toBe('<< "K", "R", "L", "K" >>');
    expect(parseTlcPhrase(formatted)).toEqual({ ok: true, steps });
  });

  it("formats an empty sequence as <<>>", () => {
    expect(formatTlcPhrase([])).toBe("<<>>");
  });
});

describe("PRESET_PHRASES and DEFAULT_TLC_PHRASE", () => {
  it("provides 3 presets that all parse and pass every TLA+ constraint", () => {
    expect(PRESET_PHRASES).toHaveLength(3);
    expect(DEFAULT_TLC_PHRASE).toBe(PRESET_PHRASES[0].tlcText);

    const ids = new Set(PRESET_PHRASES.map((preset) => preset.id));
    expect(ids.size).toBe(3);

    for (const preset of PRESET_PHRASES) {
      const parsed = parseTlcPhrase(preset.tlcText);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        const report = validatePhrase(parsed.steps);
        expect(report.isValid).toBe(true);
        expect(report.violatingSteps.size).toBe(0);
        expect(formatTlcPhrase(parsed.steps)).toBe(preset.tlcText);
      }
    }
  });
});

describe("stepDurationSec", () => {
  it("computes the 16th-note duration in seconds for positive BPM values", () => {
    expect(stepDurationSec(120)).toBeCloseTo(0.125, 10);
    expect(stepDurationSec(60)).toBeCloseTo(0.25, 10);
    expect(stepDurationSec(150)).toBeCloseTo(0.1, 10);
  });

  it("throws RangeError for non-positive or non-finite BPM values", () => {
    expect(() => stepDurationSec(0)).toThrow(RangeError);
    expect(() => stepDurationSec(-120)).toThrow(RangeError);
    expect(() => stepDurationSec(Number.NaN)).toThrow(RangeError);
    expect(() => stepDurationSec(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});
