import {
  AXIS_LABELS,
  FINGERPRINT_CATEGORIES,
} from "../../_constants";
import { axisPosition, getGapStyle, type CoordsMap } from "../../_helpers";
import type { DenominationChoice } from "../_DenominationPicker";
export interface CompareAxisRow {
  axis: string;
  gap: number;
  units: number;
  hex: string;
  label: string;
  tone: string;
}
export interface CompareStats {
  total: number;
  aligned: number;
  moderate: number;
  divergent: number;
}
export function buildCompareRows(
  userCoords: Record<string, number>,
  dimCoords: Record<string, number> | undefined,
): CompareAxisRow[] {
  const rows: CompareAxisRow[] = [];
  if (!dimCoords) return rows;
  Object.values(FINGERPRINT_CATEGORIES).forEach((catData) => {
    catData.axes.forEach((axis) => {
      const mine = userCoords[axis];
      const theirs = dimCoords[axis];
      if (mine === undefined || mine === null) return;
      if (theirs === undefined || theirs === null) return;
      const invert = AXIS_LABELS[axis]?.invert === true;
      const gap = Math.round(Math.abs(mine - theirs));
      const units = Math.round(
        Math.abs(axisPosition(mine, invert).signed - axisPosition(theirs, invert).signed)
      );
      const style = getGapStyle(gap);
      rows.push({ axis, gap, units, hex: style.hex, label: style.label, tone: style.tone });
    });
  });
  return rows;
}
export function summarizeCompare(rows: CompareAxisRow[]): CompareStats | null {
  if (rows.length === 0) return null;
  const count = (tone: string) => rows.filter((row) => row.tone === tone).length;
  return {
    total: rows.length,
    aligned: count("aligned"),
    moderate: count("moderate"),
    divergent: count("divergent"),
  };
}
export function buildCompareChoices(
  allCoordinates: CoordsMap,
  activeOnly: boolean,
): DenominationChoice[] {
  const rows: DenominationChoice[] = [];
  allCoordinates.forEach((data, id) => {
    if (activeOnly && data.isActive === false) return;
    rows.push({ id, name: data.name });
  });
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}
