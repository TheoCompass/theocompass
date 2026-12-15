/**
 * How many denominations the quiz covers, as the reader sees it.
 *
 * The figure is on the landing hero, in the beta card, in the facts row, and in
 * the page title and description - four places that had it typed by hand, so a
 * taxonomy change could leave three of them advertising a number the quiz no
 * longer has. `230+` rather than a count because it is a floor, not a census.
 */
export const DENOMINATION_COUNT = "230+";

/**
 * The landing page's title and description, shared by the layout default and the
 * landing page's OpenGraph block so the two cannot say different things.
 *
 * `siteDescription` takes the axis count because that constant lives next to the
 * quiz, and `lib/` must not import from `app/` to find it.
 */
export const SITE_TITLE = `TheoCompass | Open Beta — Match Your Beliefs to ${DENOMINATION_COUNT} Christian Denominations`;

export function siteDescription(axisCount: number): string {
  return `Discover your theological alignment. Take the quiz, match your beliefs against ${DENOMINATION_COUNT} Christian denominations across ${axisCount} dimensions, and find exactly where you stand in the Christian landscape.`;
}

/**
 * The site's own destinations, in one place.
 *
 * The landing page, `/roadmap` and `/changelog` each carried their own list, and
 * the three disagreed: the landing page linked "The quiz" at an anchor that only
 * existed on the landing page, the roadmap linked back to `/`, and the changelog
 * linked to the roadmap but not to the quiz. One list, and a link can only be
 * wrong for every page at once.
 *
 * The quiz is not in this list: the masthead already carries its "Start the
 * quiz" call to action right beside these links, so a second link to the same
 * page only competed with it.
 */
export const SITE_NAV = [
  { href: "/denominations", label: "Denominations" },
  { href: "/roadmap", label: "Roadmap" },
  { href: "/changelog", label: "Changelog" },
] as const;

/** The community, linked wherever there is room for a fourth item. */
export const COMMUNITY = {
  href: "https://www.reddit.com/r/TheoCompass",
  label: "Community",
} as const;

/**
 * The build's identity, in one place.
 *
 * The version was spelled twice and differently - "v2.0 open beta" on the
 * landing page, "Open beta" in the quiz header - and the downloadable cards
 * carried neither, so a file saved in March and one saved in June looked
 * identical. One constant, four surfaces.
 *
 * `APP_VERSION` changes when the quiz changes; `APP_STAGE` when the project
 * does. The images print both, because a PNG outlives the tab it came from and
 * there is no other way to tell which build produced it.
 */
export const APP_VERSION = "v2.0";
export const APP_STAGE = "Open beta";


/**
 * The day this build shipped, ISO `YYYY-MM-DD`. Bump it with `APP_VERSION`.
 *
 * The landing page and the downloadable cards both print it, so a reader can
 * see the correction cadence the project claims instead of trusting a slogan
 * ("updated weekly"), and no two surfaces can date the same build differently.
 * It is deliberately a fact in the source, not a fetch: the changelog
 * (`app/changelog`) dates commits, not this constant, so the two cannot
 * disagree — and a date that goes stale shows up in review rather than hiding
 * inside prose. A bump of the quiz without a bump here is the bug this
 * constant makes visible.
 */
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

/**
 * "21 Nov 2026", formatted by hand rather than through `Intl`.
 *
 * These strings are rendered during the static build and again on hydration; a
 * locale- or ICU-dependent formatter can disagree between the two and trigger a
 * hydration mismatch. Three lookups cannot.
 */
export function formatBuildDate(iso: string = APP_UPDATED): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const [, year, month, day] = match;
  const label = MONTHS[Number(month) - 1];
  if (!label) return iso;
  return `${Number(day)} ${label} ${year}`;
}

/**
 * "November 2026" — the changelog's month headings.
 *
 * Same reason as `formatBuildDate`: a heading built with `toLocaleDateString`
 * would differ between the build and the client and re-render on hydration.
 * It reads the first seven characters of the ISO date, so it never constructs
 * a `Date` and never sees a timezone at all.
 */
export function formatMonthYear(iso: string): string {
  const match = /^(\d{4})-(\d{2})/.exec(iso);
  if (!match) return iso;
  const [, year, month] = match;
  const label = MONTHS_LONG[Number(month) - 1];
  if (!label) return iso;
  return `${label} ${year}`;
}
