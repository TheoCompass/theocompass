export type ResultsTabId =
  | "matches"
  | "fingerprint"
  | "compass"
  | "labels"
  | "share";
export interface RunnerUpItem {
  key: string;
  kind: "denomination" | "family";
  family?: string;
  rank: number;
  name: string;
  sublabel?: string;
  score: number;
  description?: string;
  founded?: string;
  origin?: string;
  members?: string;
  isActive?: boolean;
  dimCoords?: Record<string, number>;
}
export interface ResultSelection {
  key: string;
  kind: "family" | "denomination";
  name: string;
  score: number;
  description: string;
  family?: string;
  founded?: string;
  origin?: string;
  members?: string | null;
  isActive?: boolean;
  dimCoords?: Record<string, number>;
  closestDenom?: { name: string; matchPercentage: number } | null;
  membersInFamily?: { name: string; matchPercentage: number }[];
}
