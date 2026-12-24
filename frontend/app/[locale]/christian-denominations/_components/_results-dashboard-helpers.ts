import {
  filterFamiliesByActive,
  formatMembers,
  type CoordsMap,
  type RankedFamily,
} from "../_helpers";
import type { DenominationMatch } from "../_types";
import type {
  ResultSelection,
  ResultsTabId,
  RunnerUpItem,
} from "./_sections/_panelTypes";
export const RESULTS_TAB_IDS: ResultsTabId[] = ["matches", "fingerprint", "compass", "labels", "share"];
export const RESULTS_TABS: { id: ResultsTabId; label: string }[] = [
  { id: "matches", label: "Matches" },
  { id: "fingerprint", label: "Fingerprint" },
  { id: "compass", label: "Compass" },
  { id: "labels", label: "Labels" },
  { id: "share", label: "Share" },
];
export const RUNNER_UP_PAGE_SIZE = 9;
export function subscribeToLocation(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  return () => window.removeEventListener("popstate", onChange);
}
export function resolveResultsTab(tabParam: string): ResultsTabId {
  return RESULTS_TAB_IDS.includes(tabParam as ResultsTabId)
    ? (tabParam as ResultsTabId)
    : "matches";
}
export function resolveFamilyMatches(
  activeOnly: boolean,
  familyMatches: RankedFamily[],
  allCoordinates: CoordsMap,
): RankedFamily[] {
  return activeOnly ? filterFamiliesByActive(familyMatches, allCoordinates) : familyMatches;
}
export function enrichResults(
  results: DenominationMatch[],
  allCoordinates: CoordsMap,
  activeOnly: boolean,
): DenominationMatch[] {
  const enriched = results.map((d) => {
    const coord = allCoordinates.get(d.id);
    return {
      ...d,
      isActive: d.isActive ?? coord?.isActive,
      estMembers: d.estMembers ?? coord?.estMembers,
    };
  });
  return activeOnly ? enriched.filter((d) => d.isActive !== false) : enriched;
}
export function pickSelection(
  displayFamilies: boolean,
  familyMatchesFiltered: RankedFamily[],
  listResults: DenominationMatch[],
): ResultSelection | null {
  if (displayFamilies) {
    const fam = familyMatchesFiltered[0];
    if (!fam) return null;
    return {
      key: fam.family,
      kind: "family",
      name: fam.family,
      score: fam.matchPercentage ?? 0,
      description: fam.description || "No description available for this family.",
      founded: fam.founded || undefined,
      origin: fam.origin || undefined,
      members: fam.members ? String(fam.members) : undefined,
      closestDenom: fam.topDenomination
        ? {
            name: fam.topDenomination.name,
            matchPercentage: fam.topDenomination.matchPercentage ?? 0,
          }
        : null,
      membersInFamily: (fam.allDenominations ?? []).map((denom) => ({
        name: denom.name,
        matchPercentage: denom.matchPercentage ?? 0,
      })),
    };
  }
  const denom = listResults[0];
  if (!denom) return null;
  return {
    key: denom.id,
    kind: "denomination",
    name: denom.name,
    score: denom.matchPercentage ?? 0,
    description: denom.description || "No description available for this tradition.",
    family: denom.family,
    founded: denom.foundedyear || undefined,
    origin: denom.regionorigin || undefined,
    members: denom.estMembers ? `~${formatMembers(denom.estMembers)} members` : undefined,
    isActive: denom.isActive,
    dimCoords: denom.dimCoords,
  };
}
export function buildRunnerUps(
  displayFamilies: boolean,
  familyMatchesFiltered: RankedFamily[],
  listResults: DenominationMatch[],
  showAll: boolean,
): RunnerUpItem[] {
  if (displayFamilies) {
    const rest = familyMatchesFiltered.slice(1);
    const shown = showAll ? rest : rest.slice(0, RUNNER_UP_PAGE_SIZE);
    return shown.map((fam, index: number) => ({
      key: fam.family,
      kind: "family",
      family: fam.family,
      rank: index + 2,
      name: fam.family,
      sublabel: fam.topDenomination?.name
        ? `Closest: ${fam.topDenomination.name}`
        : undefined,
      score: fam.matchPercentage ?? 0,
      description: fam.description,
      founded: fam.founded || undefined,
      origin: fam.origin || undefined,
      members: fam.members ? String(fam.members) : undefined,
    }));
  }
  const rest = listResults.slice(1);
  const shown = showAll ? rest : rest.slice(0, RUNNER_UP_PAGE_SIZE);
  return shown.map((denom, index: number) => ({
    key: denom.id,
    kind: "denomination",
    family: denom.family,
    rank: index + 2,
    name: denom.name,
    sublabel: denom.family,
    score: denom.matchPercentage ?? 0,
    description: denom.description,
    founded: denom.foundedyear || undefined,
    origin: denom.regionorigin || undefined,
    members: denom.estMembers ? `~${formatMembers(denom.estMembers)} members` : undefined,
    isActive: denom.isActive,
    dimCoords: denom.dimCoords,
  }));
}
