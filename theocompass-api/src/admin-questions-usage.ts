import { splitMultiSelect } from "../../shared/rules/answers.js";
import { preview } from "../../shared/rules/text.js";
import {
  hasSelectionIds,
  idsAnswerText,
  loadSelections,
  rowOptionIds,
  type SelectionRow,
} from "./selected-options";
import type { OptionWithScoring, RuleFinding } from "./admin-questions-types";
export function selectionParts(raw: string, optionTexts: string[]): string[] {
  if (raw === "") return [];
  const parts = splitMultiSelect(raw, optionTexts);
  return parts === null ? [raw] : parts;
}
export async function optionUsageErrors(
  db: D1Database,
  questionId: string,
  existing: OptionWithScoring[],
  removed: OptionWithScoring[],
  skipBlankText: boolean,
): Promise<RuleFinding[]> {
  const withIds = await hasSelectionIds(db);
  const allSelections = await loadSelections(db, withIds);
  const selections = allSelections.filter((selection) => selection.question_id === questionId);
  const oldTexts = existing.map((option) => option.answer_text ?? "").filter((text) => text !== "");
  const optionRefs = existing.map((option) => ({ id: option.id, answer_text: option.answer_text }));
  const errors: RuleFinding[] = [];
  for (const option of removed) {
    const answerText = option.answer_text ?? "";
    if (skipBlankText && answerText === "") continue;
    const owners = selections
      .filter((selection) => {
        if (rowOptionIds(selection, optionRefs).includes(option.id)) return true;
        return selectionParts(String(selection.answer_text ?? ""), oldTexts).includes(answerText);
      })
      .map((selection) => selection.denomination_id);
    if (owners.length === 0) continue;
    errors.push({
      row: existing.indexOf(option) + 2,
      column: "answer_options",
      rule: "answer_option_in_use",
      message: `answer option ${preview(answerText)} is selected by ${owners.length} denomination answer(s): ${owners.join(", ")}; reassign those answers before removing it`,
    });
  }
  return errors;
}
export function collectSelectionRewrites(
  selections: SelectionRow[],
  existing: OptionWithScoring[],
  renames: Map<string, string>,
): Array<{ before: string; after: string; denom: string }> {
  const oldTexts = existing.map((option) => option.answer_text ?? "").filter((text) => text !== "");
  const oldOptionRefs = existing.map((option) => ({ id: option.id, answer_text: option.answer_text }));
  const newOptionRefs = existing.map((option) => {
    const oldText = option.answer_text ?? "";
    const renamed = renames.get(oldText);
    return { id: option.id, answer_text: renamed ?? option.answer_text };
  });
  const rewrites = new Map<string, { before: string; after: string; denom: string }>();
  for (const selection of selections) {
    const raw = String(selection.answer_text ?? "");
    if (raw === "") continue;
    const ids = rowOptionIds(selection, oldOptionRefs);
    if (ids.length > 0) {
      const after = idsAnswerText(ids, newOptionRefs);
      if (after !== "" && after !== raw) {
        rewrites.set(`${selection.denomination_id}\u0000${raw}`, {
          before: raw,
          after,
          denom: selection.denomination_id,
        });
      }
      continue;
    }
    const parts = selectionParts(raw, oldTexts);
    let changed = false;
    const next = parts.map((part) => {
      const replacement = renames.get(part);
      if (replacement === undefined) return part;
      changed = true;
      return replacement;
    });
    if (changed) {
      rewrites.set(`${selection.denomination_id}\u0000${raw}`, {
        before: raw,
        after: next.join(", "),
        denom: selection.denomination_id,
      });
    }
  }
  return [...rewrites.values()];
}
