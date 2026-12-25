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
      <div className="editorial-panel overflow-hidden">
        <Heading
          level={3}
          size="sub"
          id="runner-ups-heading"
          className="flex items-baseline justify-between gap-3 border-b border-rule px-5 py-4 sm:px-6"
        >
          <span>Other close {listLabel}</span>
          <span className="meta num font-normal text-ink-muted">{total} ranked</span>
        </Heading>

        <ul>
          {items.map((item, index) => {
            const isOpen = expandedKey === item.key;
            const bodyId = `runner-up-${item.key}`;
            const isCompared = compareDenomId === item.key;
            const isFrontRunner = item.rank <= 3;
            const stagger = Math.min(index, 8) * 40;
            return (
              <li
                key={item.key}
                className={`border-t border-rule transition-colors first:border-t-0 ${
                  isOpen ? "bg-cerulean-50" : "hover:bg-cerulean-50"
                } animate-fade-in`}
                style={{ animationDelay: `${stagger}ms` }}
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={isOpen ? bodyId : undefined}
                  onClick={() => onToggle(item.key)}
                  className="block w-full px-5 py-4 text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-cerulean-600 sm:px-6"
                >
                  <span className="flex items-center gap-3">
                    <span className="editorial-folio w-5 shrink-0 text-control">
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

                  <span className="mt-1.5 block">
                    <MatchMeter
                      score={item.score}
                      showNumber={false}
                      size="sm"
                      delay={stagger + 80}
                    />
                  </span>
                </button>

                {isOpen && (
                  <div id={bodyId} className="px-5 pb-5 sm:px-6">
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
                        className="min-h-[44px]"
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
                          className="min-h-[44px]"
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
