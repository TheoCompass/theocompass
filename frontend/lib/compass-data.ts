import type { CoordinateRow, FamilyMetaRow } from "./api-types.ts";
export interface FamilyMeta {
  century: string;
  region: string;
  members: string;
  desc: string;
}
export type FamilyMetaMap = Record<string, FamilyMeta>;
export interface CoordinateEntry {
  name: string;
  family: string;
  dimCoords: Record<string, number>;
  isActive?: boolean;
  estMembers?: number | null;
}
export type CoordinateMap = Map<string, CoordinateEntry>;
export function normalizeAxisKey(dbKey: string): string {
  return dbKey.replace(/_avg$/, "").replace(/_/g, "");
}
export function quickCoordinateRows(rows: readonly CoordinateRow[]): CoordinateRow[] {
  return rows.filter((row) => row.mode === "quick");
}
export function buildCoordinateMap(
  rows: readonly CoordinateRow[],
  axes: Readonly<Record<string, unknown>>
): CoordinateMap {
  const map: CoordinateMap = new Map();
  for (const row of rows) {
    if (row.mode !== "quick") continue;
    const denomId = row.denomination_id;
    if (map.has(denomId)) continue;
    const dimCoords: Record<string, number> = {};
    for (const key of Object.keys(row)) {
      if (key.endsWith("_avg")) {
        const shortKey = normalizeAxisKey(key);
        if (axes[shortKey]) {
          dimCoords[shortKey] = row[key] as number;
        }
      }
      if (key === "tolerance_score") {
        dimCoords["tolerance"] = row[key] as number;
      }
      if (key === "certainty_score") {
        dimCoords["certainty"] = row[key] as number;
      }
    }
    map.set(denomId, {
      name: row.name || denomId,
      family: row.family || "",
      dimCoords,
      isActive: row.is_active === 1 || row.is_active === true,
      estMembers: row.est_members_global ?? null,
    });
  }
  return map;
}
export function buildFamilyMetaMap(rows: readonly FamilyMetaRow[]): FamilyMetaMap {
  const map: FamilyMetaMap = {};
  for (const row of rows) {
    map[row.family_name] = {
      century: row.century || "",
      region: row.region_origin || "",
      members: row.approx_members || "",
      desc: row.description || "",
    };
  }
  return map;
}
