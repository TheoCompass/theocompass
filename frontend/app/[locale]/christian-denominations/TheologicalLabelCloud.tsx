"use client";
import { useState, useMemo } from "react";
import type { Label } from "../../../lib/api-types";
import { CERTAINTY_TEXT, categoryTints } from "../../../lib/palette";
import {
  QUIZ_CATEGORY_LABELS,
  QUIZ_CATEGORY_SHORT_LABELS,
  TIER_DESCRIPTIONS,
  TIER_LABELS,
  tierPlate,
  tierWeight,
} from "./_constants";
import { CertaintyMeter } from "./_components/_CertaintyMeter";
import { TierNumeral } from "./_components/_TierNumeral";

export type { Label } from "../../../lib/api-types";

/**
 * Reads the text out of either shape, without an `any` cast at every call site:
 * hand it the label field, the whole label object, or the doubly wrapped
 * `{ label: { label } }` that the API sometimes sends.
 */
export function labelText(value: Label | Label["label"] | null | undefined): string {
  if (!value) return "";
  if (typeof value === "string") return value;
  return labelText(value.label);
}

/**
 * One entry per distinct label text.
 *
 * A multi-select answer contributes one label per ticked option, and the same
 * label text also sits on options in several different questions, so the
 * payload can legitimately carry the same belief more than once. The dearest
 * instance wins: highest certainty first, then whichever one carries a
 * description.
 *
 * The results footer counts through this too, so the number it prints matches
 * the list it is counting.
 */
export function uniqueLabels(userLabels: Label[] | null | undefined): Label[] {
  if (!userLabels || userLabels.length === 0) return [];

  const map = new Map<string, Label>();
  for (const labelObj of userLabels) {
    const labelKey = labelText(labelObj.label);

    if (!labelKey) continue;

    const existing = map.get(labelKey);
    const shouldReplace =
      !existing ||
      labelObj.certainty > existing.certainty ||
      (labelObj.certainty === existing.certainty && Boolean(labelObj.desc) && !existing.desc);

    if (shouldReplace) map.set(labelKey, labelObj);
  }

  return Array.from(map.values());
}

/**
 * The cloud is always hosted: `LabelsPanel` is its only caller and every result
 * is a results tab. There used to be an `embedded` flag for a standalone
 * rendering, which dropped the outer card and printed its own h2 — the one
 * caller passed it every time, so that branch printed nothing and was deleted
 * rather than left as a second, unreachable layout.
 */
interface TheologicalLabelCloudProps {
  userLabels: Label[];
  className?: string;
}

type ViewMode = "importance" | "category";

// Three facts per belief, one channel each:
//   which topic   -> the chip's BORDER, in that topic's `cat-*` hue. The topic's
//                    WORD is deliberately not on the chip: a tier card holds a
//                    dozen beliefs from five or six topics, so the same
//                    caps group name repeated down every line while the
//                    border beside it already said the same thing. It is
//                    written once, where it belongs - the topic view's group
//                    header, the filter row (which doubles as the key to the
//                    hues, in the same order) and the row that opens under a
//                    clicked chip. The chip's accessible name carries it too, as
//                    a reader who cannot see the hue has no other way to hear it.
//   how essential -> the tier's own WORD, on a quiet pill on the chip, plus a
//                    1/5 - 5/5 numeral in the heading that owns the group
//   how sure      -> HOW MANY of three ticks are filled
//
// Depth is not a fourth channel - it is what the chip is. A belief chip is the
// one thing in this panel you can pick up and open, so it stands on a plate
// (`shadow-plate`) and the open one lifts (`shadow-lift`), the relation
// `_ChoiceCard` has to the question card it sits in. The fade follows a choice
// and never the pointer: nothing recedes until a chip is opened, and then every
// other chip drops to 80%, the measured floor `_ChoiceCard` uses, where
// `text-ink` on a 7% tint still clears AA with room to spare (6.3:1). One thing
// on a chip would not survive that fade: the tier pill's `ink-soft` on its
// `muted-soft` ground lands at 4.13:1, under AA, so a quiet chip re-inks the pill
// to `ink` (6.0:1). The chip recedes; its words do not. Pointing at a chip
// used to recede the whole cloud to 40% as a preview, which dimmed the belief a
// reader was reading in order to advertise a state they had not chosen.
//
// Only the topic may be a hue, and only because a hue suits an unordered set.
// Essentiality was colour-coded four times and reverted four times: five hues had
// no order; a monotone navy ramp was ordered but unreadable at 3px, where its
// steps sit 13 L* apart and blur into one another. A word is ordinal by
// definition, needs no legend, and cannot be mistaken for a topic.
const TOLERANCE_TEXT = TIER_LABELS;
const TOLERANCE_DESCRIPTIONS = TIER_DESCRIPTIONS;



const CATEGORY_SORT_ORDER = [
  "GOD", "CHR", "SCR", "SAL", "SAC", "WOR", "ESC", "ETH", "MET", "GEN"
];

const IMPORTANCE_ORDER = [0, 1, 2, 3, 4];

/**
 * The two ways to re-shelve the same beliefs.
 *
 * A switch, not tabs: the panel below holds the identical list, so there is no
 * second panel to swap in and nothing for `aria-controls` to point at.
 * `aria-pressed` is the whole state; the chosen segment is the plate.
 */
const VIEW_MODES: { id: ViewMode; label: string }[] = [
  { id: "importance", label: "By importance" },
  { id: "category", label: "By topic" },
];


export default function TheologicalLabelCloud({ userLabels, className = "" }: TheologicalLabelCloudProps) {
  const [viewMode, setViewMode] = useState<ViewMode>("importance");
  const [hoveredLabel, setHoveredLabel] = useState<string | null>(null);
  const [expandedLabel, setExpandedLabel] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeCategories, setActiveCategories] = useState<Set<string>>(new Set());

  // Unique beliefs by label text. The shared helper also feeds the results
  // footer, so that count and this list can never disagree.
  const labelMap = useMemo(() => {
    const map = new Map<string, Label>();
    for (const labelObj of uniqueLabels(userLabels)) {
      map.set(labelText(labelObj.label), labelObj);
    }
    return map;
  }, [userLabels]);

  // All labels as array, filtered by search & category
  const filteredLabels = useMemo(() => {
    const all = Array.from(labelMap.values());
    
    return all.filter(labelObj => {
      const text = labelText(labelObj.label);
      
      // Search filter
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        const matchesSearch = text.toLowerCase().includes(q) || 
          (labelObj.desc && labelObj.desc.toLowerCase().includes(q));
        if (!matchesSearch) return false;
      }

      // Category filter (only when not empty)
      if (activeCategories.size > 0) {
        if (!activeCategories.has(labelObj.category || "GEN")) return false;
      }

      return true;
    });
  }, [labelMap, searchQuery, activeCategories]);

  // Importance mode groups - include ALL tiers (empty ones too) for the card layout
  const allImportanceGroups = useMemo(() => {
    return IMPORTANCE_ORDER.map(tol => ({
      tolerance: tol,
      title: TOLERANCE_TEXT[tol],
      labels: filteredLabels
        .filter(l => l.tolerance === tol)
        .sort((a, b) => (b.certainty - a.certainty) || labelText(a.label).localeCompare(labelText(b.label)))
    }));
  }, [filteredLabels]);

  // Category mode groups
  const categoryGroups = useMemo(() => {
    const groups: Record<string, Label[]> = {};
    filteredLabels.forEach(labelObj => {
      const catKey = labelObj.category || "GEN";
      if (!groups[catKey]) groups[catKey] = [];
      groups[catKey].push(labelObj);
    });

    return Object.entries(groups)
      .map(([cat, labels]) => ({
        id: cat,
        title: QUIZ_CATEGORY_LABELS[cat] || cat,
        shortTitle: QUIZ_CATEGORY_SHORT_LABELS[cat] || cat,
        // Tier first, so the tier pills cluster into runs. That makes the word
        // do the grouping job inside a topic without adding five sub-headers to
        // a list that may only hold eight beliefs.
        labels: labels.sort((a, b) => 
          ((a.tolerance ?? 2) - (b.tolerance ?? 2)) ||
          (b.certainty - a.certainty) || 
          labelText(a.label).localeCompare(labelText(b.label))
        )
      }))
      .sort((a, b) => {
        const indexA = CATEGORY_SORT_ORDER.indexOf(a.id);
        const indexB = CATEGORY_SORT_ORDER.indexOf(b.id);
        return (indexA === -1 ? 999 : indexA) - (indexB === -1 ? 999 : indexB);
      });
  }, [filteredLabels]);

  // Accordion state: the groups the reader has CLOSED. Everything opens by
  // default - the panel exists to show every belief, and five clicks to reveal
  // five shelves made the default view an empty index. Storing the collapsed
  // set rather than the expanded one is also what makes that safe: an expanded
  // set has to be seeded with group names that do not exist yet whenever labels
  // arrive after mount or a search reveals a group the first snapshot lacked,
  // and every one of those groups would start closed. "Open unless closed"
  // needs no seeding and survives all three cases.
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => new Set());

  const toggleGroup = (title: string) => {
    setCollapsedGroups(prev => {
      const next = new Set(prev);
      if (next.has(title)) next.delete(title);
      else next.add(title);
      return next;
    });
  };

  // Available categories for chips (derived from all labels, not just filtered)
  const availableCategories = useMemo(() => {
    const cats = new Set<string>();
    labelMap.forEach(labelObj => cats.add(labelObj.category || "GEN"));
    return Array.from(cats).sort((a, b) => {
      const indexA = CATEGORY_SORT_ORDER.indexOf(a);
      const indexB = CATEGORY_SORT_ORDER.indexOf(b);
      return (indexA === -1 ? 999 : indexA) - (indexB === -1 ? 999 : indexB);
    });
  }, [labelMap]);

  const toggleCategoryFilter = (cat: string) => {
    setActiveCategories(prev => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });
  };

  const clearAllFilters = () => {
    setSearchQuery("");
    setActiveCategories(new Set());
  };

  const hasActiveFilters = searchQuery.length > 0 || activeCategories.size > 0;

  const toggleExpandedLabel = (labelKey: string) => {
    setExpandedLabel(prev => prev === labelKey ? null : labelKey);
  };

  const totalLabels = labelMap.size;

  // Hook order: the empty-state guard has to sit AFTER every useMemo. Returning
  // early above them made the hook count differ between the first render (no
  // labels yet) and the next one (labels arrived), which React treats as an
  // error rather than a no-op.
  if (!userLabels || userLabels.length === 0) return null;

  // One belief: its name, its certainty as a tick count, and - only when the
  // surrounding heading does not already say it - its tier as a word.
  //
  // That rule is why the importance view shows no tier pill: it sits inside a
  // card headed "[1/5] Core Dogma", so twelve chips each repeating "Core Dogma"
  // would be twelve lines of noise. The topic view interleaves tiers under a
  // topic heading, so there the chip names its tier and the heading names the
  // topic.
  //
  // The topic word is off the chip in both views, by the same rule read the
  // other way: whatever the container already says once, the chip does not
  // repeat. The border keeps the topic's hue - it is the one thing a chip in a
  // tier card has no other way to say - and that hue is spelled out in the
  // filter row above, in the topic view's group header, in the row below this
  // chip when it opens, and in the chip's own accessible name.
  const renderLabelPill = (
    labelObj: Label,
    keyPrefix: string,
    idx: number,
    showTier = true,
  ) => {
    const actualLabelText = labelText(labelObj.label);
    const tolerance = Math.max(0, Math.min(4, labelObj.tolerance ?? 2));
    const certainty = Math.max(0, Math.min(3, labelObj.certainty ?? 0));
    const isExpandedLabel = expandedLabel === actualLabelText;
    const isHoveredLabel = hoveredLabel === actualLabelText;
    /** A different belief is open, so this chip stands back. */
    const isQuiet = Boolean(expandedLabel) && !isExpandedLabel;
    const certaintyWord = CERTAINTY_TEXT[certainty];
    const tierName = TOLERANCE_TEXT[tolerance];
    const categoryName =
      QUIZ_CATEGORY_SHORT_LABELS[labelObj.category] || labelObj.category || "General";
    const tints = categoryTints(labelObj.category);

    return (
      <div
        key={`${keyPrefix}-${idx}-${actualLabelText}`}
        className={isExpandedLabel ? "w-full" : ""}
      >
        <button
          type="button"
          onClick={() => toggleExpandedLabel(actualLabelText)}
          onMouseEnter={() => setHoveredLabel(actualLabelText)}
          onMouseLeave={() => setHoveredLabel(null)}
          aria-expanded={isExpandedLabel}
          aria-label={`${actualLabelText}. ${[categoryName, certaintyWord, tierName]
            .filter(Boolean)
            .join(", ")}.`}
          className={`lift inline-flex min-h-[44px] max-w-full flex-wrap items-center gap-x-2 gap-y-1 rounded-card border-2 px-2 py-1 text-left text-control font-medium leading-tight text-ink motion-reduce:transition-none md:min-h-0 ${
            isExpandedLabel ? "shadow-lift" : "shadow-plate"
          } ${isQuiet ? "opacity-80" : "opacity-100"}`}
          style={{
            borderColor: tints.hue,
            backgroundColor: isHoveredLabel || isExpandedLabel ? tints.hoverWash : tints.wash,
          }}
        >
          <span className="min-w-0">{actualLabelText}</span>
          {showTier && (
            <span
              className={`shrink-0 rounded-card bg-muted-soft px-1.5 py-0.5 text-meta font-semibold leading-none ${
                isQuiet ? "text-ink" : "text-ink-soft"
              }`}
            >
              {tierName}
            </span>
          )}
          <CertaintyMeter value={certainty} className="ml-auto" />
        </button>

        {/* Full-row inspector: the chip wraps onto its own line, so on a phone
            the description gets the whole width instead of a 24rem sliver. It
            inherits the chip's topic hue so the panel reads as that chip opened
            rather than as a second, unrelated box. */}
        {isExpandedLabel && (
          <div
            className="mt-1.5 animate-fade-in overflow-hidden rounded-card border"
            style={{ borderColor: tints.hue, backgroundColor: tints.wash }}
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-rule px-3 py-2">
              <span className="flex items-center gap-1.5 text-meta font-semibold text-ink">
                <CertaintyMeter value={certainty} size="sm" />
                {certaintyWord}
              </span>
              <span className="flex items-center gap-1.5 text-meta text-ink-soft">
                <span className="num rounded-card bg-ink px-1 py-0.5 text-meta font-semibold leading-none text-paper">
                  {tolerance + 1}/5
                </span>
                {tierName}
              </span>
              <span className="flex items-center gap-1.5 text-meta text-ink-muted">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: tints.hue }}
                />
                {categoryName}
              </span>
            </div>
            <div className="space-y-1 px-3 py-2">
              <p className="text-meta leading-snug text-ink-muted">
                {TOLERANCE_DESCRIPTIONS[tolerance]}
              </p>
              {labelObj.desc ? (
                <p className="text-body leading-relaxed text-ink-soft">{labelObj.desc}</p>
              ) : (
                <p className="text-body text-ink-muted">No additional context available.</p>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className={`space-y-4 ${className}`}>
      {/* ─── HEADER: Title + View Toggle + Legend ─── */}
      <div className="card shadow-plate p-4 md:p-6 sm:p-8 space-y-4">
        {/* Title Row */}
        <div className="flex flex-col sm:flex-row gap-4 justify-between items-start sm:items-center">
          <div>
            {/* The h2 belongs to `LabelsPanel`: the cloud only ever renders
                inside a results tab, and printing a title here too gave one tab
                the same heading twice, in two casings. */}
            <p className="text-body text-ink-muted">
              {totalLabels} beliefs, ranked from core dogma to personal preference.
            </p>
          </div>
          
          {/* One track, one plate. The chosen segment stands on `shadow-plate` and
              the other sits flat in the same `muted-soft` track: the relation a
              slider thumb has to its groove, and the reason this is no longer a
              solid navy segment - accent is this card's own ink, so a filled
              block outranked every belief chip underneath it. Both segments
              carry `rounded-card`, so the fill follows the track's corner
              instead of cutting it square, and the chosen one is the darkest
              type on the row (`ink` against `ink-muted`), the same pair the
              section tabs use. */}
          <div
            role="group"
            aria-label="Group labels by"
            className="flex shrink-0 gap-1 rounded-card border border-rule bg-muted-soft p-1"
          >
            {VIEW_MODES.map((mode) => {
              const isActive = mode.id === viewMode;
              return (
                <button
                  key={mode.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setViewMode(mode.id)}
                  className={`min-h-[44px] rounded-card px-3 py-1.5 text-control font-medium transition ${
                    isActive
                      ? "bg-paper-raised text-ink shadow-plate"
                      : "text-ink-muted hover:bg-paper-raised/70 hover:text-ink"
                  }`}
                >
                  {mode.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Search & Filter Bar -- only worth the space once there are enough
            labels to scan by eye; a quick run usually lands under a dozen. */}
        {totalLabels > 12 && (
          <div className="space-y-2 md:space-y-3">
            <div className="relative">
              <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search labels…"
                className="field w-full bg-paper py-2 pl-9 pr-11 text-control text-ink placeholder:text-ink-muted"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear label search"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-0 top-1/2 inline-flex h-[44px] w-[44px] -translate-y-1/2 items-center justify-center rounded-card text-ink-muted hover:text-ink-soft"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              )}
            </div>

            {/* Category Filter Chips */}
            {availableCategories.length > 1 && (
              <div className="flex flex-wrap gap-1.5 items-center">
                <span className="meta mr-1 shrink-0">Filter:</span>
                {availableCategories.map(cat => {
                  const isActive = activeCategories.has(cat);
                  const tints = categoryTints(cat);
                  const count = Array.from(labelMap.values())
                    .filter(l => (l.category || "GEN") === cat).length;
                  // Same border hue as the chips below, so this row doubles as the
                  // key to them: reading "Scripture · 4" in teal is how a reader
                  // learns what a teal border means. Selection is the wash and the
                  // tick, never the accent — accent-cerulean is too close to the
                  // "God & Christ" periwinkle to stand for "this button is on".
                  return (
                    <button
                      key={cat}
                      onClick={() => toggleCategoryFilter(cat)}
                      aria-pressed={isActive}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-card border-2 px-2 py-0.5 text-meta font-medium text-ink transition-colors md:min-h-0"
                      style={{
                        borderColor: tints.hue,
                        backgroundColor: isActive ? tints.hoverWash : tints.wash,
                      }}
                    >
                      {isActive && (
                        <svg
                          aria-hidden="true"
                          viewBox="0 0 12 12"
                          className="h-2.5 w-2.5 shrink-0"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth={2}
                        >
                          <path strokeLinecap="round" strokeLinejoin="round" d="M2 6.5 4.5 9 10 3" />
                        </svg>
                      )}
                      {QUIZ_CATEGORY_SHORT_LABELS[cat] || cat}
                      <span className="num opacity-60">{count}</span>
                    </button>
                  );
                })}
                {hasActiveFilters && (
                  <button
                    onClick={clearAllFilters}
                    className="inline-flex min-h-[44px] items-center rounded-card border border-punch-300 px-2.5 py-1 text-control font-medium text-punch-ink transition-colors hover:bg-punch-soft"
                  >
                    Clear all
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-meta text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          <CertaintyMeter value={3} />
          Bars show how sure the answer was: no bars = Not sure, 1 = Leaning, 2 = Pretty sure, 3 = Certain.
        </span>
      </p>

      {/* ─── LABEL CLOUD ─── */}
      <div key={viewMode} className="animate-fade-in space-y-2 md:space-y-3">
        {viewMode === "importance" ? (
          allImportanceGroups.every((group) => group.labels.length === 0) ? (
            <div className="card shadow-plate p-8 text-center sm:p-12">
              <p className="text-ink-muted font-medium">No labels match your current filters.</p>
              {hasActiveFilters && (
                <button onClick={clearAllFilters} className="mt-2 inline-flex min-h-[44px] items-center text-control text-accent hover:text-accent font-medium">
                  Clear all filters
                </button>
              )}
            </div>
          ) : (
            /* ─── IMPORTANCE VIEW: Persistent Tier Cards ─── */
            <div className="space-y-2 md:space-y-3">
              {allImportanceGroups.filter((group) => group.labels.length > 0).map((group) => {
                return (
                  <div
                    key={group.tolerance}
                    className={`overflow-hidden rounded-card border border-rule ${tierPlate(group.tolerance)} ${tierWeight(group.tolerance).rail}`}
                  >
                    {/* Deliberately not `shadow-plate`, alone in this panel: the
                        ground *is* this card's plate. `TIER_PLATE` builds it as one
                        blue mixed into white in four even steps so the five cards
                        read as one scale rather than five panels, and a shadow under
                        each would deliver exactly the five panels that ramp exists to
                        avoid - while saying nothing under `plate-1`, whose ground is
                        already the darkest ink in the card. Depth here would be a
                        sixth value in a five-value ramp. */}
                    {/* Card Header — the tier's place in the scale (1/5 … 5/5)
                        and its meaning, on every width. The rank is spoken three
                        times here, all three in value and never in hue: the
                        ground (plate-1 … plate-5, a blue that runs from the
                        card's own ink blue down to paper white), the margin
                        rail (4px, 2px, or the card's own hairline) and the
                        numeral block (filled 11px, filled 10px, outlined 10px).
                        Three channels, two granularities, one direction - see
                        `TIER_PLATE` for why the ground is allowed five steps
                        while the rail keeps three.

                        The strip is a 75% white veil over that ground rather
                        than a colour of its own, so it is the body, bleached:
                        it stays lighter than the body on every step and holds
                        this 11px line at 4.88:1 or better without the ramp
                        being re-audited each time it moves. On the `5/5` card
                        the ground is already white, so the veil changes
                        nothing and the hairline below does the dividing. */}
                    <div className="border-b border-rule bg-white/75 px-3 py-2.5 sm:px-5 sm:py-3">
                      <div className="flex items-center gap-2">
                        <TierNumeral tolerance={group.tolerance} />
                        <span className="text-control font-semibold text-ink">{group.title}</span>
                        <span className="num ml-auto text-meta text-ink-muted">
                          {group.labels.length} {group.labels.length === 1 ? "label" : "labels"}
                        </span>
                      </div>
                      <p className="mt-0.5 text-meta leading-snug text-ink-muted">
                        {TOLERANCE_DESCRIPTIONS[group.tolerance]}
                      </p>
                    </div>

                    {/* Card Body */}
                    <div className="px-3 py-3 sm:px-5 sm:py-4">
                      <div className="flex flex-wrap gap-2">
                        {group.labels.map((labelObj, idx) =>
                          // No tier word and no topic word: the card heading owns
                          // the tier, the border owns the topic.
                          renderLabelPill(labelObj, `imp-${group.tolerance}`, idx, false)
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : categoryGroups.length === 0 ? (
          <div className="card shadow-plate p-8 text-center sm:p-12">
            <p className="text-ink-muted font-medium">No labels match your current filters.</p>
            {hasActiveFilters && (
              <button onClick={clearAllFilters} className="mt-2 inline-flex min-h-[44px] items-center text-control text-accent hover:text-accent font-medium">
                Clear all filters
              </button>
            )}
          </div>
        ) : (
          /* ─── CATEGORY VIEW (Accordion) ─── */
          <div className="space-y-2">
            {categoryGroups.map((group) => {
              const isExpanded = !collapsedGroups.has(group.title);
              return (
                <div key={group.id} className="card shadow-plate overflow-hidden">
                  {/* Accordion Header */}
                  <button
                    onClick={() => toggleGroup(group.title)}
                    aria-expanded={isExpanded}
                    className="flex w-full items-center justify-between px-3 py-2.5 text-left transition-colors hover:bg-paper sm:px-5 sm:py-3.5"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: categoryTints(group.id).hue }}
                      />
                      <span className="font-semibold text-ink">{group.shortTitle}</span>
                      <span className="rounded-card bg-muted-soft px-2 py-0.5 text-meta font-medium text-ink-muted">
                        {group.labels.length}
                      </span>
                    </div>
                    <svg
                      className={`w-4 h-4 text-ink-muted transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`}
                      fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                    </svg>
                  </button>

                  {/* Accordion Content */}
                  <div className={`transition-all duration-300 ease-in-out overflow-hidden ${
                    isExpanded ? 'max-h-[2000px] opacity-100' : 'max-h-0 opacity-0'
                  }`}>
                    <div className="px-3 pb-3 pt-1 sm:px-5 sm:pb-4">
                      <div className="flex flex-wrap gap-2">
                        {group.labels.map((labelObj, idx) =>
                          // Tier word on: the accordion header above already
                          // names the topic, so the chip spends its line on the
                          // rank instead of repeating the group name.
                          renderLabelPill(labelObj, `cat-${group.id}`, idx)
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Result summary */}
        <div className="text-center text-meta text-ink-muted pt-1">
          Showing {filteredLabels.length} of {totalLabels} labels
          {hasActiveFilters && ` (filtered)`}
        </div>
      </div>
    </div>
  );
}
