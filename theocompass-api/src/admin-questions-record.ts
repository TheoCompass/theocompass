import { numberOrNull, textOrNull } from "./admin-editor-io";
import type {
  MergedOption,
  OptionWithScoring,
  QuestionFields,
  QuestionRow,
} from "./admin-questions-types";
export function modeValue(value: unknown, fallback: unknown): unknown {
  if (value === undefined) return fallback;
  if (value === true) return 1;
  if (value === false) return 0;
  if (value === null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : String(value);
}
export function buildQuestionFields(
  body: Record<string, unknown>,
  current: QuestionRow | null,
): QuestionFields {
  return {
    category_code:
      body.category_code === undefined
        ? current?.category_code ?? ""
        : textOrNull(body.category_code) ?? "",
    full_text:
      body.full_text === undefined
        ? current?.full_text ?? ""
        : String(body.full_text ?? "").trim(),
    priority_score:
      body.priority_score === undefined
        ? current?.priority_score ?? null
        : body.priority_score === ""
          ? null
          : Number.isFinite(Number(body.priority_score))
            ? Number(body.priority_score)
            : String(body.priority_score),
    include_quick: modeValue(body.include_quick, current?.include_quick ?? null),
    display_order_quick:
      body.display_order_quick === undefined
        ? current?.display_order_quick ?? null
        : numberOrNull(body.display_order_quick),
    include_standard: modeValue(body.include_standard, current?.include_standard ?? null),
    display_order_standard:
      body.display_order_standard === undefined
        ? current?.display_order_standard ?? null
        : numberOrNull(body.display_order_standard),
    include_deep: modeValue(body.include_deep, current?.include_deep ?? null),
    display_order_deep:
      body.display_order_deep === undefined
        ? current?.display_order_deep ?? null
        : numberOrNull(body.display_order_deep),
  };
}
export function storedOption(option: OptionWithScoring): MergedOption {
  return {
    id: option.id,
    answer_text: option.answer_text ?? "",
    theological_label: option.theological_label ?? "",
    description: option.description,
    scoring: option.scoring,
  };
}
