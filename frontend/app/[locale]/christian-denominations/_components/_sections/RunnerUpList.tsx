"use client";
import { ArrowRight, ChevronDown, GitCompareArrows } from "lucide-react";
import { Button } from "../../../_components/_Button";
import { Heading } from "../../../_components/_Heading";
import { MatchMeter } from "../_MatchMeter";
import { MetaRow } from "../_MetaRow";
import { RunnerUpItem } from "./_panelTypes";
import { formatMatchScore } from "../../_helpers";
export function RunnerUpList({
  items,
  total,
  expandedKey,
  onToggle,
  showAll,
  onShowAll,
  compareDenomId,
  onCompare,
  onOpenFingerprint,
  listLabel,
  pageSize,
  onOpenRecord,
}: {
  items: RunnerUpItem[];
  total: number;
  expandedKey: string | null;
  onToggle: (key: string) => void;
  showAll: boolean;
  onShowAll: () => void;
  compareDenomId: string | null;
  onCompare: (id: string | null) => void;
  onOpenFingerprint: () => void;
  listLabel: string;
  pageSize: number;
  onOpenRecord: (href: string, label: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <section className="mt-12" aria-labelledby="runner-ups-heading">
      {/* The fingerprint's group card. The heading is inside the frame so no
          row's tint can reach its top corners, and `pb-2` keeps 8px of white
          under the last row — which is what makes an `overflow-hidden` on the
          card unnecessary and keeps every row's focus ring whole. */}
      <div className="card shadow-plate">
        {/* h3, not h2: this list is a sub-block of the match above it, and the
            other four tabs' panels are h2 at 28px. Same level with an 11px
            caption was the one place the outline and the picture disagreed. */}
        <Heading
          level={3}
          size="label"
          id="runner-ups-heading"
          className="flex items-baseline justify-between gap-3 border-b border-rule px-3.5 py-2.5"
        >
          <span>Other close {listLabel}</span>
          <span className="num">{total} ranked</span>
        </Heading>

        <ul className="pb-2">
          {items.map((item, index) => {
            const isOpen = expandedKey === item.key;
            const bodyId = `runner-up-${item.key}`;
            const isCompared = compareDenomId === item.key;
            const isFrontRunner = item.rank <= 3;
            const stagger = Math.min(index, 8) * 40;
            return (
              <li
                key={item.key}
                className={`deck-row transition-colors ${
                  isOpen ? "bg-cerulean-100/70" : "hover:bg-cerulean-100/70"
                } animate-fade-in`}
                style={{ animationDelay: `${stagger}ms` }}
              >
                {/* The row owns the ground and the edge: one tint for hover and
                    for open, and the `.deck-row` falloff from the row above —
                    the pair the fingerprint's rows already use. The `group` went
                    with the band; nothing here reads `group-*`. */}
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={isOpen ? bodyId : undefined}
                  onClick={() => onToggle(item.key)}
                  className="block w-full px-3.5 py-2.5 text-left"
                >
                  <span className="flex items-center gap-2">
                    <span className="meta num w-4 shrink-0 text-right">
                      {String(item.rank).padStart(2, "0")}
                    </span>

                    <span className="min-w-0 flex-1">
                      <span
                        className={`block truncate text-control leading-tight ${
                          isFrontRunner
                            ? "font-semibold text-ink"
                            : "font-medium text-ink-soft"
                        }`}
                      >
                        {item.name}
                      </span>
                      <span className="text-meta block truncate text-ink-muted leading-tight">
                        {item.sublabel}
                        {item.isActive === false ? " / historical" : ""}
                      </span>
                    </span>

                    <span className="num shrink-0 text-control font-semibold text-ink">
                      {formatMatchScore(item.score)}
                      <span className="text-ink-muted">%</span>
                    </span>

                    <ChevronDown
                      aria-hidden="true"
                      className={`h-4 w-4 shrink-0 text-ink-muted transition-transform ${
                        isOpen ? "rotate-180" : ""
                      }`}
                      strokeWidth={1.75}
                    />
                  </span>

                  {/* Same bar under every rank. Scanning down the list, the bar
                      lengths say "these three are effectively tied" before any
                      number is read. It starts on the row's own padding edge and
                      runs the row's width, the way the fingerprint's rail does:
                      the indent it carried was a second left edge, and the
                      opened body was a third. */}
                  <span className="mt-1.5 block">
                    <MatchMeter
                      score={item.score}
                      showNumber={false}
                      size="sm"
                      delay={stagger + 80}
                    />
                  </span>
                </button>

                {/* No top rule, no top padding and no second ground: the row's
                    `py-2.5` is the 10px between the bar and the first sentence,
                    and the row's tint is the surface. This is the fingerprint's
                    opened body, class for class. */}
                {isOpen && (
                  <div id={bodyId} className="px-3.5 pb-4">
                    <p className="max-w-[65ch] text-body leading-relaxed text-ink-soft">
                      {item.description || "No description available for this tradition."}
                    </p>

                    <MetaRow
                      className="mt-2"
                      items={[
                        item.founded ? `Founded ${item.founded}` : null,
                        item.origin ? `Origin ${item.origin}` : null,
                        item.members ?? null,
                      ]}
                    />

                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        icon={ArrowRight}
                        iconPosition="end"
                        elevated={false}
                        onClick={() =>
                          onOpenRecord(
                            item.kind === "family"
                              ? `/denominations?family=${encodeURIComponent(item.family ?? item.name)}&from=results`
                              : `/denominations/${encodeURIComponent(item.key)}?from=results`,
                            item.name,
                          )
                        }
                      >
                        {item.kind === "family" ? "Browse this family" : "View its beliefs"}
                      </Button>
                      {item.dimCoords && (
                        <Button
                          variant="secondary"
                          size="sm"
                          icon={GitCompareArrows}
                          onClick={() => {
                            onCompare(isCompared ? null : item.key);
                            onOpenFingerprint();
                          }}
                        >
                          {isCompared ? "Stop comparing" : "Compare"}
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      {total - 1 > items.length && !showAll && (
        <button
          type="button"
          onClick={onShowAll}
          className="mt-3 inline-flex min-h-[44px] items-center text-control font-medium text-accent-deep underline decoration-accent underline-offset-4 transition-colors hover:decoration-accent-deep"
        >
          Show all {total} {listLabel}
        </button>
      )}
      {showAll && total - 1 > pageSize && (
        <button
          type="button"
          onClick={onShowAll}
          className="mt-3 inline-flex min-h-[44px] items-center text-control font-medium text-accent-deep underline decoration-accent underline-offset-4 transition-colors hover:decoration-accent-deep"
        >
          Show fewer
        </button>
      )}
    </section>
  );
}
