export const LIMBS = ["K", "R", "L"] as const;
export type Limb = (typeof LIMBS)[number];
export const PHRASE_LENGTH = 16;
export const MIN_LIMB_COUNT = 4;

export type ParseError =
  | { readonly kind: "empty"; readonly message: string }
  | { readonly kind: "malformed_syntax"; readonly message: string }
  | {
      readonly kind: "invalid_token";
      readonly token: string;
      readonly position: number;
      readonly message: string;
    };

export type ParseResult =
  | { readonly ok: true; readonly steps: readonly Limb[] }
  | { readonly ok: false; readonly error: ParseError };

export type ConstraintId =
  | "length_16"
  | "beat1_kick"
  | "backbeat_no_kick"
  | "no_triple_hit"
  | "min_limb_counts";

export interface ConstraintCheck {
  readonly id: ConstraintId;
  readonly label: string;
  readonly passed: boolean;
  readonly detail: string;
  readonly violatingSteps: readonly number[];
}

export interface ValidationReport {
  readonly isValid: boolean;
  readonly checks: readonly ConstraintCheck[];
  readonly counts: Readonly<Record<Limb, number>>;
  readonly violatingSteps: ReadonlySet<number>;
}

export interface PresetPhrase {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly tlcText: string;
}

const QUOTED_TOKEN_PATTERN = /^"([^"]*)"$/;
const MISSING_COMMA_PATTERN = /^"[^"]*"(?:\s*"[^"]*")+$/;
const QUOTED_WITH_TRAILING_TOKEN_PATTERN = /^"[^"]*"\s+\S/;
const BACKBEAT_INDICES = [4, 12] as const;

export function isLimb(value: string): value is Limb {
  return value === "K" || value === "R" || value === "L";
}

export function parseTlcPhrase(input: string): ParseResult {
  const trimmed = input.trim();
  if (trimmed.length === 0) {
    return {
      ok: false,
      error: {
        kind: "empty",
        message: "TLC出力またはタプルを入力してください。",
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
        message: 'タプルが空です。<< "K", "R", "L", ... >> の形式で入力してください。',
      },
    };
  }

  const rawTokens = body.split(",");
  const steps: Limb[] = [];

  for (let i = 0; i < rawTokens.length; i += 1) {
    const rawToken = rawTokens[i];
    if (rawToken === undefined) {
      continue;
    }

    const token = rawToken.trim();
    if (token.length === 0) {
      return {
        ok: false,
        error: {
          kind: "malformed_syntax",
          message: `${i + 1}番目の要素が空です。不要なカンマを確認してください。`,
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
          message: `${i + 1}番目の要素 (${token}) でカンマが不足しています。`,
        },
      };
    }

    const quotedMatch = QUOTED_TOKEN_PATTERN.exec(token);
    const inner = quotedMatch?.[1];
    if (inner === undefined || !isLimb(inner)) {
      return {
        ok: false,
        error: {
          kind: "invalid_token",
          token,
          position: i,
          message: `${i + 1}番目のトークン ${token} は無効です。"K", "R", "L" のいずれかを指定してください。`,
        },
      };
    }

    steps.push(inner);
  }

  return { ok: true, steps };
}

export function formatTlcPhrase(steps: readonly Limb[]): string {
  if (steps.length === 0) {
    return "<<>>";
  }
  return `<< ${steps.map((step) => `"${step}"`).join(", ")} >>`;
}

interface ConstraintContext {
  readonly steps: readonly Limb[];
  readonly counts: Readonly<Record<Limb, number>>;
}

interface ConstraintRule {
  readonly id: ConstraintId;
  readonly label: string;
  readonly evaluate: (ctx: ConstraintContext) => {
    readonly passed: boolean;
    readonly detail: string;
    readonly violatingSteps: readonly number[];
  };
}

const CONSTRAINT_RULES: readonly ConstraintRule[] = [
  {
    id: "length_16",
    label: "16ステップ構成",
    evaluate: ({ steps }) => {
      const passed = steps.length === PHRASE_LENGTH;
      return {
        passed,
        detail: `${steps.length} / ${PHRASE_LENGTH} ステップ`,
        violatingSteps: [],
      };
    },
  },
  {
    id: "beat1_kick",
    label: "1拍目 (Step 1) は Kick",
    evaluate: ({ steps }) => {
      const first = steps[0];
      if (first === undefined) {
        return {
          passed: false,
          detail: "Step 1 が存在しません",
          violatingSteps: [],
        };
      }
      const passed = first === "K";
      return {
        passed,
        detail: passed ? 'Step 1 = "K"' : `Step 1 = "${first}" ("K" が必要)`,
        violatingSteps: passed ? [] : [0],
      };
    },
  },
  {
    id: "backbeat_no_kick",
    label: "2・4拍目 (Step 5, 13) に Kick 禁止",
    evaluate: ({ steps }) => {
      const violatingSteps: number[] = [];
      let hasMissingBackbeat = false;

      for (const index of BACKBEAT_INDICES) {
        const limb = steps[index];
        if (limb === undefined) {
          hasMissingBackbeat = true;
        } else if (limb === "K") {
          violatingSteps.push(index);
        }
      }

      const passed = !hasMissingBackbeat && violatingSteps.length === 0;
      const step5 = steps[4];
      const step13 = steps[12];
      const step5Label = step5 === undefined ? "不足" : `"${step5}"`;
      const step13Label = step13 === undefined ? "不足" : `"${step13}"`;
      const detail = `Step 5 = ${step5Label} / Step 13 = ${step13Label}`;

      return {
        passed,
        detail,
        violatingSteps,
      };
    },
  },
  {
    id: "no_triple_hit",
    label: "同一リムの3連打禁止",
    evaluate: ({ steps }) => {
      const violatingSet = new Set<number>();

      for (let i = 2; i < steps.length; i += 1) {
        const current = steps[i];
        if (
          current !== undefined &&
          current === steps[i - 1] &&
          current === steps[i - 2]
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
          : `違反ステップ: ${violatingSteps.map((index) => index + 1).join(", ")}`,
        violatingSteps,
      };
    },
  },
  {
    id: "min_limb_counts",
    label: "K / R / L 各4回以上",
    evaluate: ({ counts }) => {
      const passed = LIMBS.every((limb) => counts[limb] >= MIN_LIMB_COUNT);
      return {
        passed,
        detail: `K: ${counts.K} / R: ${counts.R} / L: ${counts.L} (各${MIN_LIMB_COUNT}回以上)`,
        violatingSteps: [],
      };
    },
  },
];

function countLimbs(steps: readonly Limb[]): Record<Limb, number> {
  const counts: Record<Limb, number> = { K: 0, R: 0, L: 0 };
  for (const step of steps) {
    counts[step] += 1;
  }
  return counts;
}

export function validatePhrase(steps: readonly Limb[]): ValidationReport {
  const counts = countLimbs(steps);
  const ctx: ConstraintContext = { steps, counts };
  const violatingSteps = new Set<number>();

  const checks: ConstraintCheck[] = CONSTRAINT_RULES.map((rule) => {
    const result = rule.evaluate(ctx);
    for (const index of result.violatingSteps) {
      violatingSteps.add(index);
    }
    return {
      id: rule.id,
      label: rule.label,
      passed: result.passed,
      detail: result.detail,
      violatingSteps: result.violatingSteps,
    };
  });

  return {
    isValid: checks.every((check) => check.passed),
    checks,
    counts,
    violatingSteps,
  };
}

export const PRESET_PHRASES: readonly [PresetPhrase, ...PresetPhrase[]] = [
  {
    id: "linear-groove-a",
    name: "Linear Groove A",
    description: "定番のリニア16ビート。裏拍のダブルキックが推進力を生む基本パターン。",
    tlcText:
      '<< "K", "R", "L", "R", "L", "R", "K", "K", "R", "L", "K", "R", "L", "R", "K", "L" >>',
  },
  {
    id: "double-stroke-drive",
    name: "Double-Stroke Drive",
    description: "RR / LL / KK のダブルストロークを織り交ぜたドライブ感のあるフレーズ。",
    tlcText:
      '<< "K", "R", "R", "L", "L", "K", "R", "L", "K", "K", "R", "R", "L", "K", "R", "L" >>',
  },
  {
    id: "syncopated-pocket",
    name: "Syncopated Pocket",
    description: "2拍目をハイハットで抜くシンコペーションと左手ゴーストノートが特徴。",
    tlcText:
      '<< "K", "L", "R", "K", "R", "L", "L", "K", "R", "K", "L", "R", "L", "L", "K", "R" >>',
  },
];

export const DEFAULT_TLC_PHRASE: string = PRESET_PHRASES[0].tlcText;
