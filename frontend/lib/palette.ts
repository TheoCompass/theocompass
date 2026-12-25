export const PALETTE = {
  punch: "#e63946",
  honeydew: "#f1faee",
  frosted: "#a8dadc",
  cerulean: "#457b9d",
  navy: "#1d3557",
} as const;
export const SURFACE = {
  paper: "#f1faee",
  raised: "#ffffff",
  muted: "#e6efec",
  rule: "#d7e3e0",
  ruleStrong: "#b6c9cb",
} as const;
export const INK = {
  base: "#1d3557",
  soft: "#3c5570",
  muted: "#556a7e",
} as const;
export const CERULEAN = {
  50: "#f2f8f7",
  100: "#e0eeed",
  200: "#c6e2e0",
  300: "#a8dadc",
  400: "#7fb3bd",
  500: "#5d95a8",
  600: "#457b9d",
  800: "#2c5175",
  900: "#1d3557",
} as const;
export const PUNCH = {
  50: "#fdeced",
  100: "#fad2d5",
  300: "#f08a92",
  500: "#e63946",
  700: "#c1121f",
  900: "#8c0d17",
} as const;
export const TIER_STEPS = [
  { min: 90, hex: "#2f7a76", label: "Near perfect", range: "90+" },
  { min: 75, hex: "#1f7a5f", label: "Strong", range: "75-89" },
  { min: 60, hex: CERULEAN[600], label: "Overlap", range: "60-74" },
  { min: 40, hex: "#7d5ba6", label: "Moderate", range: "40-59" },
  { min: 0, hex: INK.muted, label: "Light", range: "0-39" },
] as const;
function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}
function rgbToHex(r: number, g: number, b: number): string {
  const part = (value: number) =>
    Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, "0");
  return `#${part(r)}${part(g)}${part(b)}`;
}
export function mixHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  return rgbToHex(ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t);
}
export function tintHex(hex: string, t: number): string {
  return mixHex(hex, SURFACE.raised, t);
}
export function shadeHex(hex: string, t: number): string {
  return mixHex(hex, PALETTE.navy, t);
}
export const GROUP_BASE: Record<string, string> = {
  "Apostolic & Patristic": "#c8963e",               /* ochre      */
  "Eastern Christianity": "#8e7ab5",                /* violet     */
  "Roman Catholicism & Western Medieval": "#b56576", /* rose      */
  "Reformation & Protestant": "#5b7fb5",            /* periwinkle */
  "Modern Renewal & Restorationist": "#cf7a45",     /* coral      */
  "New Religious & Esoteric Movements": "#4f9d9b",  /* teal       */
  "Independent & Global Movements": "#6b9a58",      /* green      */
};
export const FALLBACK_GROUP_BASE = "#556a7e";
export const HUE_BASE: Record<string, string> = {
  GOD: "#5b7fb5",
  CHR: "#b56576",
  SCR: "#4f9d9b",
  SAL: "#8e7ab5",
  SAC: "#c8963e",
  WOR: "#6b9a58",
  ESC: "#7c5f9e",
  ETH: "#cf7a45",
  MET: "#556a7e",
  GEN: "#556a7e",
};
const HUE_WASH = 0.93;
const HUE_WASH_HOVER = 0.85;
export function categoryTints(category: string | undefined): {
  hue: string;
  wash: string;
  hoverWash: string;
} {
  const hue = (category && HUE_BASE[category]) || HUE_BASE.GEN;
  return {
    hue,
    wash: tintHex(hue, HUE_WASH),
    hoverWash: tintHex(hue, HUE_WASH_HOVER),
  };
}
export const CERTAINTY_TEXT = ["Not Sure", "Leaning", "Pretty Sure", "Certain"] as const;
export const CERTAINTY_SLOTS = 3;
export const CERTAINTY_MARK = CERULEAN[600];
const FAMILY_VARIATION = [0, -0.14, 0.12, -0.22, 0.2, 0.08, -0.32, 0.3, -0.06];
export function familyColor(group: string | null, index: number): string {
  const base = (group && GROUP_BASE[group]) || FALLBACK_GROUP_BASE;
  const amount = FAMILY_VARIATION[index % FAMILY_VARIATION.length];
  return amount < 0 ? shadeHex(base, -amount) : tintHex(base, amount);
}
