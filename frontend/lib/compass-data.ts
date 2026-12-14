/**
 * Pure derivations for the theological-compass landscape.
 *
 * The results page loads `/api/coordinates` (all modes) and `/api/families`
 * once, then owns both: the quiz uses the all-mode rows to enrich its saved
 * matches, while every compass chart draws only the quick-mode rows and the
 * family captions. These helpers turn the raw rows into those lookups, so the
 * rules can be pinned with `node:test` without a DOM or a fetch stub.
 */

import type { CoordinateRow, FamilyMetaRow } from "./api-types.ts";

/** The caption fields the compass shows for a family. Empty string = absent. */
export interface FamilyMeta {
  century: string;
  region: string;
  members: string;
  desc: string;
}

/** Family captions keyed by `family_name` (the chart keys nodes by family name). */
export type FamilyMetaMap = Record<string, FamilyMeta>;

/** One entry of the per-denomination coordinate lookup. */
export interface CoordinateEntry {
  name: string;
  family: string;
  dimCoords: Record<string, number>;
  isActive?: boolean;
  estMembers?: number | null;
}

/** Per-denomination compass coordinates, keyed by `denomination_id`. */
export type CoordinateMap = Map<string, CoordinateEntry>;

// --- AXIS HELPERS ---
// Map DB axis keys (with underscores) to frontend axis keys (no underscores)
// DB: theol_cons_lib_avg → frontend: theolconslib
export function normalizeAxisKey(dbKey: string): string {
  return dbKey.replace(/_avg$/, "").replace(/_/g, "");
}

/**
 * The quick-mode rows, in their original order.
 *
 * The shared request returns every mode because the quiz enriches results from
 * the whole table; a chart should draw one point per tradition, so it reads
 * only this subset.
 */
export function quickCoordinateRows(rows: readonly CoordinateRow[]): CoordinateRow[] {
  return rows.filter((row) => row.mode === "quick");
}

/**
 * Build the lookup used for enrichment and filtering, first row wins.
 *
 * Only columns ending `_avg` whose normalized key is in `axes` become
 * `dimCoords`; `tolerance_score` and `certainty_score` keep their special
 * meta-axis names. The map is intentionally quick-mode only: that is the
 * comparison set the results page has always used.
 */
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

/** Family captions keyed by `family_name`; missing fields become empty strings. */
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
