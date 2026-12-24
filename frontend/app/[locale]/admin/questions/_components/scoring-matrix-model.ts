import type { ReactNode } from "react";
import {
  AXIS_DISPLAY_NAMES,
  AXIS_KEYS,
  AXIS_NA_SENTINEL,
  isAxisNA,
} from "../../../../../../shared/rules/index.js";
import type { ScoringAxes, ScoringVector } from "../_api";
export const SCORING_PRECOMPUTE_NOTE =
  "These scores feed every denomination's match. Saved edits take effect after the match data is rebuilt.";
const DISPLAY_NAMES = AXIS_DISPLAY_NAMES as unknown as Record<string, string>;
export const MATRIX_AXES = AXIS_KEYS.map((canonical) => {
  const key = canonical.toLowerCase();
  return { canonical, key, label: DISPLAY_NAMES[key] ?? canonical };
});
export interface AxisDraft {
  value: string;
  na: boolean;
}
export type AxisDrafts = Record<string, AxisDraft>;
export type MatrixDrafts = Record<string, AxisDrafts>;
export const EMPTY_DRAFT: AxisDraft = { value: "", na: false };
export function draftsFromAxes(axes: Record<string, unknown>, blank = ""): AxisDrafts {
  const drafts: AxisDrafts = {};
  for (const axis of MATRIX_AXES) {
    const raw = axes[axis.canonical];
    drafts[axis.canonical] =
      raw === undefined
        ? { value: blank, na: false }
        : isAxisNA(raw)
          ? { value: "", na: true }
          : { value: String(raw), na: false };
  }
  return drafts;
}
export function draftsFrom(vector: ScoringVector | null): AxisDrafts {
  return vector === null
    ? draftsFromAxes({}, "0")
    : draftsFromAxes(vector as Record<string, unknown>);
}
export function axesFrom(drafts: AxisDrafts): ScoringAxes {
  const axes: ScoringAxes = {};
  for (const axis of MATRIX_AXES) {
    const draft = drafts[axis.canonical] ?? EMPTY_DRAFT;
    axes[axis.canonical] = draft.na ? AXIS_NA_SENTINEL : draft.value.trim();
  }
  return axes;
}
export interface MatrixOption {
  key: string;
  id: string;
  answer_text: string;
  scoring: ScoringVector | null;
}
export function draftsFromOptions(options: MatrixOption[]): MatrixDrafts {
  const drafts: MatrixDrafts = {};
  for (const option of options) {
    drafts[option.key] = draftsFrom(option.scoring);
  }
  return drafts;
}
export interface MatrixRowModel {
  key: string;
  label: string;
  lead: ReactNode;
  draft: AxisDrafts;
  disabled: boolean;
}
