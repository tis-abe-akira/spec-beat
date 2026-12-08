import { DRUM_VOICE_IDS, type DrumVoiceId } from "./drumSynth";
import type { RhythmStyleCategory, RhythmTracks } from "./rhythmPatterns";

export const VOICE_CODES = ["RD", "OH", "CH", "SN", "BD"] as const;
export type VoiceCode = (typeof VOICE_CODES)[number];

export const VOICE_CODE_TO_ID: Readonly<Record<VoiceCode, DrumVoiceId>> = {
  RD: "ride",
  OH: "hihatOpen",
  CH: "hihatClosed",
  SN: "snare",
  BD: "kick",
};

export const VOICE_ID_TO_CODE: Readonly<Record<DrumVoiceId, VoiceCode>> = {
  ride: "RD",
  hihatOpen: "OH",
  hihatClosed: "CH",
  snare: "SN",
  kick: "BD",
};

export type RhythmParseError =
  | { readonly kind: "empty"; readonly message: string }
  | { readonly kind: "malformed_syntax"; readonly message: string }
  | {
      readonly kind: "invalid_token";
      readonly token: string;
      readonly step: number;
      readonly message: string;
    };

export type RhythmParseResult =
  | {
      readonly ok: true;
      readonly stepCount: number;
      readonly steps: readonly (readonly DrumVoiceId[])[];
      readonly tracks: RhythmTracks;
    }
  | { readonly ok: false; readonly error: RhythmParseError };

export type RhythmConstraintId =
  | "step_count"
  | "max_two_upper"
  | "hihat_exclusive"
  | "no_triple_kick"
  | "downbeat_kick"
  | "backbeat_anchor"
  | "style_groove";

export interface RhythmConstraintCheck {
  readonly id: RhythmConstraintId;
  readonly category: "physical" | "style";
  readonly label: string;
  readonly passed: boolean;
  readonly detail: string;
  readonly violatingSteps: readonly number[];
}

export interface RhythmValidationReport {
  readonly isValid: boolean;
  readonly checks: readonly RhythmConstraintCheck[];
  readonly counts: Readonly<Record<DrumVoiceId, number>>;
  readonly violatingSteps: ReadonlySet<number>;
}

const QUOTED_TOKEN_PATTERN = /^"([^"]*)"$/;
const MISSING_COMMA_PATTERN = /^"[^"]*"(?:\s*"[^"]*")+$/;
const QUOTED_WITH_TRAILING_TOKEN_PATTERN = /^"[^"]*"\s+\S/;
const WHITESPACE_PATTERN = /\s/;

const UPPER_BODY_VOICES = [
  "ride",
  "hihatOpen",
  "hihatClosed",
  "snare",
] as const satisfies readonly DrumVoiceId[];

const CYMBAL_VOICES = [
  "ride",
  "hihatOpen",
  "hihatClosed",
] as const satisfies readonly DrumVoiceId[];

interface StyleSpec {
  readonly expectedSteps: 12 | 16;
  readonly downbeatKickSteps: readonly number[];
  readonly backbeatSteps: readonly number[];
  readonly backbeatAllowsClosedHat: boolean;
  readonly pulseSteps: readonly number[];
  readonly minKick: number;
  readonly minSnare: number;
  readonly minOddActive: number | null;
}

const STYLE_SPECS: Readonly<Record<RhythmStyleCategory, StyleSpec>> = {
  "8beat": {
    expectedSteps: 16,
    downbeatKickSteps: [0],
    backbeatSteps: [4, 12],
    backbeatAllowsClosedHat: false,
    pulseSteps: [0, 2, 4, 6, 8, 10, 12, 14],
    minKick: 3,
    minSnare: 2,
    minOddActive: null,
  },
  "16beat": {
    expectedSteps: 16,
    downbeatKickSteps: [0],
    backbeatSteps: [4, 12],
    backbeatAllowsClosedHat: false,
    pulseSteps: [0, 2, 4, 6, 8, 10, 12, 14],
    minKick: 3,
    minSnare: 3,
    minOddActive: 4,
  },
  six_eight: {
    expectedSteps: 12,
    downbeatKickSteps: [0, 6],
    backbeatSteps: [3, 9],
    backbeatAllowsClosedHat: false,
    pulseSteps: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    minKick: 3,
    minSnare: 2,
    minOddActive: null,
  },
  swing: {
    expectedSteps: 12,
    downbeatKickSteps: [0],
    backbeatSteps: [3, 9],
    backbeatAllowsClosedHat: true,
    pulseSteps: [0, 3, 5, 6, 9, 11],
    minKick: 2,
    minSnare: 2,
    minOddActive: null,
  },
};

export function isVoiceCode(value: string): value is VoiceCode {
  return (
    value === "RD" ||
    value === "OH" ||
    value === "CH" ||
    value === "SN" ||
    value === "BD"
  );
}

function skipWhitespace(text: string, startIndex: number): number {
  let index = startIndex;
  while (index < text.length) {
    const ch = text[index];
    if (ch === undefined || !WHITESPACE_PATTERN.test(ch)) {
      break;
    }
    index += 1;
  }
  return index;
}

type SetScanResult =
  | { readonly ok: true; readonly setBodies: readonly string[] }
  | { readonly ok: false; readonly error: RhythmParseError };

function scanTupleSets(body: string): SetScanResult {
  const setBodies: string[] = [];
  let index = 0;
  let expecting: "set" | "comma_or_end" = "set";

  while (index < body.length) {
    index = skipWhitespace(body, index);
    if (index >= body.length) {
      break;
    }

    const ch = body[index];
    if (expecting === "set") {
      if (ch !== "{") {
        return {
          ok: false,
          error: {
            kind: "malformed_syntax",
            message: `${setBodies.length + 1}番目のステップは "{ ... }" 形式の集合で指定してください。`,
          },
        };
      }

      let cursor = index + 1;
      let closeIndex = -1;
      while (cursor < body.length) {
        const innerChar = body[cursor];
        if (innerChar === "{") {
          return {
            ok: false,
            error: {
              kind: "malformed_syntax",
              message: `${setBodies.length + 1}番目のステップ内で "{" がネストされています。`,
            },
          };
        }
        if (innerChar === "}") {
          closeIndex = cursor;
          break;
        }
        cursor += 1;
      }

      if (closeIndex === -1) {
        return {
          ok: false,
          error: {
            kind: "malformed_syntax",
            message: `${setBodies.length + 1}番目のステップの閉じ括弧 "}" が見つかりません。`,
          },
        };
      }

      setBodies.push(body.slice(index + 1, closeIndex));
      index = closeIndex + 1;
      expecting = "comma_or_end";
    } else {
      if (ch !== ",") {
        return {
          ok: false,
          error: {
            kind: "malformed_syntax",
            message: `${setBodies.length}番目のステップの後にカンマ "," が必要です。`,
          },
        };
      }
      index += 1;
      expecting = "set";
    }
  }

  if (expecting === "set") {
    return {
      ok: false,
      error: {
        kind: "malformed_syntax",
        message: "末尾に不要なカンマがあります。",
      },
    };
  }

  return { ok: true, setBodies };
}

type StepVoicesParseResult =
  | { readonly ok: true; readonly voices: readonly DrumVoiceId[] }
  | { readonly ok: false; readonly error: RhythmParseError };

function parseStepSetBody(
  rawSetBody: string,
  stepIndex: number,
): StepVoicesParseResult {
  const trimmed = rawSetBody.trim();
  if (trimmed.length === 0) {
    return { ok: true, voices: [] };
  }

  const rawTokens = trimmed.split(",");
  const voiceSet = new Set<DrumVoiceId>();

  for (const rawToken of rawTokens) {
    const token = rawToken.trim();
    if (token.length === 0) {
      return {
        ok: false,
        error: {
          kind: "malformed_syntax",
          message: `Step ${stepIndex + 1} の集合内に空要素があります。不要なカンマを確認してください。`,
        },
      };
    }

    if (
      MISSING_COMMA_PATTERN.test(token) ||
      QUOTED_WITH_TRAILING_TOKEN_PATTERN.test(token)
    ) {
      return {
        ok: false,
        error: {
          kind: "malformed_syntax",
          message: `Step ${stepIndex + 1} の要素 (${token}) でカンマが不足しています。`,
        },
      };
    }

    const quotedMatch = QUOTED_TOKEN_PATTERN.exec(token);
    const inner = quotedMatch?.[1];
    if (inner === undefined || !isVoiceCode(inner)) {
      return {
        ok: false,
        error: {
          kind: "invalid_token",
          token,
          step: stepIndex,
          message: `Step ${stepIndex + 1} のトークン ${token} は無効です。"RD", "OH", "CH", "SN", "BD" のいずれかを指定してください。`,
        },
      };
    }

    voiceSet.add(VOICE_CODE_TO_ID[inner]);
  }

  const orderedVoices = DRUM_VOICE_IDS.filter((voice) => voiceSet.has(voice));
  return { ok: true, voices: orderedVoices };
}

function buildTracksFromSteps(
  steps: readonly (readonly DrumVoiceId[])[],
): RhythmTracks {
  const length = steps.length;
  const rows: Record<DrumVoiceId, boolean[]> = {
    ride: Array.from<boolean>({ length }).fill(false),
    hihatOpen: Array.from<boolean>({ length }).fill(false),
    hihatClosed: Array.from<boolean>({ length }).fill(false),
    snare: Array.from<boolean>({ length }).fill(false),
    kick: Array.from<boolean>({ length }).fill(false),
  };

  for (let i = 0; i < length; i += 1) {
    const stepVoices = steps[i];
    if (stepVoices === undefined) {
      continue;
    }
    for (const voice of stepVoices) {
      rows[voice][i] = true;
    }
  }

  return rows;
}

export function parseRhythmTlcPattern(input: string): RhythmParseResult {
  const trimmed = input.trim();
  if (trimmed.length === 0) {
    return {
      ok: false,
      error: {
        kind: "empty",
        message: "TLC出力またはリズムタプルを入力してください。",
      },
    };
  }

  const lastOpen = trimmed.lastIndexOf("<<");
  if (lastOpen === -1) {
    return {
      ok: false,
      error: {
        kind: "malformed_syntax",
        message: 'タプル区切り "<< ... >>" が見つかりません。',
      },
    };
  }

  const closeIndex = trimmed.indexOf(">>", lastOpen + 2);
  if (closeIndex === -1) {
    return {
      ok: false,
      error: {
        kind: "malformed_syntax",
        message: 'タプルの閉じ記号 ">>" が見つかりません。',
      },
    };
  }

  const body = trimmed.slice(lastOpen + 2, closeIndex).trim();
  if (body.length === 0) {
    return {
      ok: false,
      error: {
        kind: "malformed_syntax",
        message:
          'タプルが空です。<< {"CH", "BD"}, {}, ... >> の形式で入力してください。',
      },
    };
  }

  const scanResult = scanTupleSets(body);
  if (!scanResult.ok) {
    return scanResult;
  }

  const steps: (readonly DrumVoiceId[])[] = [];
  for (let i = 0; i < scanResult.setBodies.length; i += 1) {
    const rawSetBody = scanResult.setBodies[i];
    if (rawSetBody === undefined) {
      continue;
    }
    const parsedStep = parseStepSetBody(rawSetBody, i);
    if (!parsedStep.ok) {
      return parsedStep;
    }
    steps.push(parsedStep.voices);
  }

  return {
    ok: true,
    stepCount: steps.length,
    steps,
    tracks: buildTracksFromSteps(steps),
  };
}

export function formatRhythmTlcPattern(
  tracks: RhythmTracks,
  stepCount: number,
): string {
  const safeCount = Number.isFinite(stepCount)
    ? Math.max(0, Math.trunc(stepCount))
    : 0;
  if (safeCount === 0) {
    return "<<>>";
  }

  const formattedSteps: string[] = [];
  for (let i = 0; i < safeCount; i += 1) {
    const codes: string[] = [];
    for (const voice of DRUM_VOICE_IDS) {
      if (tracks[voice][i] === true) {
        codes.push(`"${VOICE_ID_TO_CODE[voice]}"`);
      }
    }
    formattedSteps.push(codes.length === 0 ? "{}" : `{${codes.join(", ")}}`);
  }

  return `<< ${formattedSteps.join(", ")} >>`;
}

interface RhythmConstraintContext {
  readonly tracks: RhythmTracks;
  readonly stepCount: number;
  readonly spec: StyleSpec;
  readonly counts: Readonly<Record<DrumVoiceId, number>>;
}

interface RhythmConstraintRule {
  readonly id: RhythmConstraintId;
  readonly category: "physical" | "style";
  readonly label: string;
  readonly evaluate: (ctx: RhythmConstraintContext) => {
    readonly passed: boolean;
    readonly detail: string;
    readonly violatingSteps: readonly number[];
  };
}

function formatStepNumbers(indices: readonly number[]): string {
  return indices.map((index) => index + 1).join(", ");
}

function hasCymbalAtStep(tracks: RhythmTracks, stepIndex: number): boolean {
  return CYMBAL_VOICES.some((voice) => tracks[voice][stepIndex] === true);
}

function hasAnyVoiceAtStep(tracks: RhythmTracks, stepIndex: number): boolean {
  return DRUM_VOICE_IDS.some((voice) => tracks[voice][stepIndex] === true);
}

function countVoices(
  tracks: RhythmTracks,
  stepCount: number,
): Record<DrumVoiceId, number> {
  const counts: Record<DrumVoiceId, number> = {
    ride: 0,
    hihatOpen: 0,
    hihatClosed: 0,
    snare: 0,
    kick: 0,
  };

  for (const voice of DRUM_VOICE_IDS) {
    const row = tracks[voice];
    let total = 0;
    for (let i = 0; i < stepCount; i += 1) {
      if (row[i] === true) {
        total += 1;
      }
    }
    counts[voice] = total;
  }

  return counts;
}

const RHYTHM_CONSTRAINT_RULES: readonly RhythmConstraintRule[] = [
  {
    id: "step_count",
    category: "style",
    label: "ステップ数",
    evaluate: ({ stepCount, spec }) => ({
      passed: stepCount === spec.expectedSteps,
      detail: `${stepCount} / ${spec.expectedSteps} ステップ`,
      violatingSteps: [],
    }),
  },
  {
    id: "max_two_upper",
    category: "physical",
    label: "上肢同時打撃は2音まで",
    evaluate: ({ tracks, stepCount }) => {
      const violatingSteps: number[] = [];
      for (let i = 0; i < stepCount; i += 1) {
        let upperCount = 0;
        for (const voice of UPPER_BODY_VOICES) {
          if (tracks[voice][i] === true) {
            upperCount += 1;
          }
        }
        if (upperCount > 2) {
          violatingSteps.push(i);
        }
      }

      const passed = violatingSteps.length === 0;
      return {
        passed,
        detail: passed
          ? "全ステップ2音以内"
          : `違反ステップ: ${formatStepNumbers(violatingSteps)}`,
        violatingSteps,
      };
    },
  },
  {
    id: "hihat_exclusive",
    category: "physical",
    label: "OH / CH 同時発音禁止",
    evaluate: ({ tracks, stepCount }) => {
      const violatingSteps: number[] = [];
      for (let i = 0; i < stepCount; i += 1) {
        if (tracks.hihatOpen[i] === true && tracks.hihatClosed[i] === true) {
          violatingSteps.push(i);
        }
      }

      const passed = violatingSteps.length === 0;
      return {
        passed,
        detail: passed
          ? "OH / CH 排他OK"
          : `違反ステップ: ${formatStepNumbers(violatingSteps)}`,
        violatingSteps,
      };
    },
  },
  {
    id: "no_triple_kick",
    category: "physical",
    label: "BD 3連打禁止",
    evaluate: ({ tracks, stepCount }) => {
      const violatingSet = new Set<number>();
      for (let i = 2; i < stepCount; i += 1) {
        if (
          tracks.kick[i - 2] === true &&
          tracks.kick[i - 1] === true &&
          tracks.kick[i] === true
        ) {
          violatingSet.add(i - 2);
          violatingSet.add(i - 1);
          violatingSet.add(i);
        }
      }

      const violatingSteps = [...violatingSet].sort((a, b) => a - b);
      const passed = violatingSteps.length === 0;
      return {
        passed,
        detail: passed
          ? "3連打なし"
          : `違反ステップ: ${formatStepNumbers(violatingSteps)}`,
        violatingSteps,
      };
    },
  },
  {
    id: "downbeat_kick",
    category: "style",
    label: "ダウンビート BD",
    evaluate: ({ tracks, stepCount, spec }) => {
      const violatingSteps: number[] = [];
      let hasMissingStep = false;

      for (const requiredStep of spec.downbeatKickSteps) {
        if (requiredStep >= stepCount) {
          hasMissingStep = true;
        } else if (tracks.kick[requiredStep] !== true) {
          violatingSteps.push(requiredStep);
        }
      }

      const passed = !hasMissingStep && violatingSteps.length === 0;
      const requiredLabels = formatStepNumbers(spec.downbeatKickSteps);
      return {
        passed,
        detail: passed
          ? `Step ${requiredLabels} に BD あり`
          : `Step ${requiredLabels} に BD が必要`,
        violatingSteps,
      };
    },
  },
  {
    id: "backbeat_anchor",
    category: "style",
    label: "バックビートアンカー",
    evaluate: ({ tracks, stepCount, spec }) => {
      const violatingSteps: number[] = [];
      let hasMissingStep = false;

      for (const requiredStep of spec.backbeatSteps) {
        if (requiredStep >= stepCount) {
          hasMissingStep = true;
          continue;
        }
        const hasAnchor =
          tracks.snare[requiredStep] === true ||
          (spec.backbeatAllowsClosedHat &&
            tracks.hihatClosed[requiredStep] === true);
        if (!hasAnchor) {
          violatingSteps.push(requiredStep);
        }
      }

      const passed = !hasMissingStep && violatingSteps.length === 0;
      const requiredLabels = formatStepNumbers(spec.backbeatSteps);
      const voiceLabel = spec.backbeatAllowsClosedHat ? "SN / CH" : "SN";
      return {
        passed,
        detail: passed
          ? `Step ${requiredLabels} に ${voiceLabel} あり`
          : `Step ${requiredLabels} に ${voiceLabel} が必要`,
        violatingSteps,
      };
    },
  },
  {
    id: "style_groove",
    category: "style",
    label: "スタイルグルーヴ",
    evaluate: ({ tracks, stepCount, spec, counts }) => {
      const violatingSteps: number[] = [];
      let hasMissingPulseStep = false;

      for (const pulseStep of spec.pulseSteps) {
        if (pulseStep >= stepCount) {
          hasMissingPulseStep = true;
        } else if (!hasCymbalAtStep(tracks, pulseStep)) {
          violatingSteps.push(pulseStep);
        }
      }

      let oddActiveCount = 0;
      if (spec.minOddActive !== null) {
        for (let i = 1; i < stepCount; i += 2) {
          if (hasAnyVoiceAtStep(tracks, i)) {
            oddActiveCount += 1;
          }
        }
      }

      const pulsePassed = !hasMissingPulseStep && violatingSteps.length === 0;
      const kickPassed = counts.kick >= spec.minKick;
      const snarePassed = counts.snare >= spec.minSnare;
      const oddPassed =
        spec.minOddActive === null || oddActiveCount >= spec.minOddActive;
      const passed = pulsePassed && kickPassed && snarePassed && oddPassed;

      const summaryParts = [
        `BD: ${counts.kick}/${spec.minKick}+`,
        `SN: ${counts.snare}/${spec.minSnare}+`,
      ];
      if (spec.minOddActive !== null) {
        summaryParts.push(`裏拍: ${oddActiveCount}/${spec.minOddActive}+`);
      }
      if (!pulsePassed) {
        summaryParts.push(
          violatingSteps.length > 0
            ? `パルス不足: Step ${formatStepNumbers(violatingSteps)}`
            : "パルスステップ不足",
        );
      }

      return {
        passed,
        detail: summaryParts.join(" / "),
        violatingSteps,
      };
    },
  },
];

export function validateRhythmTracks(
  tracks: RhythmTracks,
  stepCount: number,
  style: RhythmStyleCategory,
): RhythmValidationReport {
  const safeStepCount = Number.isFinite(stepCount)
    ? Math.max(0, Math.trunc(stepCount))
    : 0;
  const counts = countVoices(tracks, safeStepCount);
  const ctx: RhythmConstraintContext = {
    tracks,
    stepCount: safeStepCount,
    spec: STYLE_SPECS[style],
    counts,
  };
  const violatingSteps = new Set<number>();

  const checks: RhythmConstraintCheck[] = RHYTHM_CONSTRAINT_RULES.map(
    (rule) => {
      const result = rule.evaluate(ctx);
      for (const index of result.violatingSteps) {
        violatingSteps.add(index);
      }
      return {
        id: rule.id,
        category: rule.category,
        label: rule.label,
        passed: result.passed,
        detail: result.detail,
        violatingSteps: result.violatingSteps,
      };
    },
  );

  return {
    isValid: checks.every((check) => check.passed),
    checks,
    counts,
    violatingSteps,
  };
}
