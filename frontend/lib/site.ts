export const DENOMINATION_COUNT = "230+";
export const SITE_TITLE = `TheoCompass | Open Beta — Match Your Beliefs to ${DENOMINATION_COUNT} Christian Denominations`;
export function siteDescription(axisCount: number): string {
  return `Discover your theological alignment. Take the quiz, match your beliefs against ${DENOMINATION_COUNT} Christian denominations across ${axisCount} dimensions, and find exactly where you stand in the Christian landscape.`;
}
export const SITE_NAV = [
  { href: "/denominations", label: "Denominations" },
  { href: "/roadmap", label: "Roadmap" },
  { href: "/changelog", label: "Changelog" },
] as const;
export const COMMUNITY = {
  href: "https://www.reddit.com/r/TheoCompass",
  label: "Community",
} as const;
export const APP_VERSION = "v2.0";
export const APP_STAGE = "Open beta";
export const APP_UPDATED = "2026-11-21";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
export function formatBuildDate(iso: string = APP_UPDATED): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const [, year, month, day] = match;
  const label = MONTHS[Number(month) - 1];
  if (!label) return iso;
  return `${Number(day)} ${label} ${year}`;
}
export function formatMonthYear(iso: string): string {
  const match = /^(\d{4})-(\d{2})/.exec(iso);
  if (!match) return iso;
  const [, year, month] = match;
  const label = MONTHS_LONG[Number(month) - 1];
  if (!label) return iso;
  return `${label} ${year}`;
}
