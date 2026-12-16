"use client";

import { Link } from "../../../../../i18n/navigation";
import { ArrowRight, ChevronDown } from "lucide-react";
import { Button } from "../../../_components/_Button";
import { Heading } from "../../../_components/_Heading";
import { getAlignmentSummary, getTierStyle } from "../../_helpers";
import { MetaRow } from "../_MetaRow";
import { MatchMeter } from "../_MatchMeter";
import { ScoreArc } from "../_ScoreArc";
import { ResultSelection } from "./_panelTypes";

/**
 * The #1 match — the only card on the page with a designed moment in it.
 *
 * Five blocks, in this order: rank/kind · name + score arc · founding facts ·
 * description · alignment summary. The 14-axis fingerprint that used to live
 * here (four bipolar tracks plus trait chips) is now ONE line with a link to
 * its own tab: the card states the outcome, the tab shows the data.
 */
export function MatchesPanel({
  selection,
  rank,
  userCoords,
  totalListed,
  listLabel,
  compareDenomId,
  onStartCompare,
  onOpenFingerprint,
  onOpenCompass,
  onOpenRecord,
}: {
  selection: ResultSelection | null;
  rank: number;
  userCoords: Record<string, number>;
  totalListed: number;
  listLabel: string;
  compareDenomId: string | null;
  onStartCompare: (id: string | null) => void;
  onOpenFingerprint: () => void;
  onOpenCompass: () => void;
  onOpenRecord: (href: string, label: string) => void;
}) {
  if (!selection) {
    return (
      <div className="card shadow-plate p-5 sm:p-6">
        <Heading level={2} className="text-ink">Nothing to show</Heading>
        <p className="mt-1.5 text-body text-ink-soft">
          No {listLabel} matched the current filter. Turn off the active-only
          filter to include historical movements.
        </p>
      </div>
    );
  }

  const tier = getTierStyle(selection.score);
  const isFamily = selection.kind === "family";
  const summary = getAlignmentSummary(selection.dimCoords, userCoords);
  const membersInFamily = selection.membersInFamily ?? [];

  return (
    /* `.card`, because there is no coloured edge left to protect: the tinted
       3px left band is gone and the tier is stated by the dot, the badge and
       the arc. `shadow-lift` is the elevation the system reserves for the #1
       match. Nothing inside it is lifted, decked or divided: the header, the
       `Details` summary and the body it opens are one plate, and the tints are
       the only thing that says where a block starts. */
    <article className="card shadow-lift animate-fade-in overflow-hidden">
      {/* The outcome, and nothing else: name, score, band. Closest match used to
          carry its own fingerprint, compass link and axes summary, which pushed
          rank 2 below the fold on a phone and made #1 look certain when the
          gap to #2 is often noise. Details live one tap down. */}
      <div className="px-4 py-4 sm:px-8 sm:py-6">
        <div className="flex items-start gap-2.5 sm:gap-4">
          {/* Desktop-only. On a phone this plate said "rank 1" a second time —
              the meta line below already closes on `#1 of {total}` — and it cost
              the name 32px of the 193px the column had at 375px. That is what
              broke the longest tradition names: `(Unprogrammed/Liberal)` is 22
              unbreakable characters, wider than 193px at `text-heading`, so its
              tail painted past the heading's box and under the `ScoreArc`'s
              ring, the arc being a later sibling. A flex item is blockified, so
              `sm:block` restores the display this span already had; nothing
              about the desktop row changes. */}
          <span className="num mt-1 hidden shrink-0 rounded-card bg-ink px-1.5 py-1 text-meta font-semibold leading-none text-paper sm:block">
            #{String(rank).padStart(2, "0")}
          </span>

          <div className="min-w-0 flex-1">
            {/* `break-words`, because this is a proper noun and gives the line
                no break opportunity of its own. The sticky bar in
                `_ResultsDashboard` renders the same string at `line-clamp-2
                break-words` after a tradition name was cut to "Independent/
                Liberal Cat…" beside the download button; the h2, which has less
                room than that bar, never got the same treatment. Breaking a word
                is the fallback we accept here — overlapping the arc is not. */}
            <Heading level={2} className="break-words">
              {selection.name}
            </Heading>

            <div className="meta mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className={`inline-flex items-center gap-1.5 ${tier.textColor}`}>
                <span
                  aria-hidden="true"
                  className="inline-block h-2 w-2 rounded-full"
                  style={{ backgroundColor: tier.hex }}
                />
                {tier.badge}
              </span>
              <span aria-hidden="true" className="hidden text-rule-strong sm:inline">
                /
              </span>
              <span>{isFamily ? "Theological family" : selection.family}</span>
              {selection.isActive === false && (
                <>
                  <span aria-hidden="true" className="hidden text-rule-strong sm:inline">
                    /
                  </span>
                  <span>Historical</span>
                </>
              )}
              <span aria-hidden="true" className="hidden text-rule-strong sm:inline">
                /
              </span>
              <span className="num">
                #1 of {totalListed}
              </span>
            </div>

            <div className="mt-2.5">
              <MatchMeter
                score={selection.score}
                showNumber={false}
                size="md"
                delay={120}
              />
            </div>
          </div>

          {/* On a phone the arc shrank out of existence; it is now rendered at a
              size that fits beside the name instead of being hidden. */}
          <ScoreArc
            score={selection.score}
            size={58}
            toneHex={tier.hex}
            className="sm:hidden"
          />
          <ScoreArc
            score={selection.score}
            size={88}
            toneHex={tier.hex}
            className="hidden sm:block"
          />
        </div>

        <p className="mt-3 text-body leading-relaxed text-ink-soft">
          {selection.description}
        </p>

        <MetaRow
          className="mt-2"
          items={[
            selection.founded ? `Founded ${selection.founded}` : null,
            selection.origin ? `Origin ${selection.origin}` : null,
            selection.members ? selection.members : null,
          ]}
        />

        <div className="mt-3">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            icon={ArrowRight}
            iconPosition="end"
            elevated={false}
            onClick={() =>
              onOpenRecord(
                isFamily
                  ? `/denominations?family=${encodeURIComponent(selection.key)}&from=results`
                  : `/denominations/${encodeURIComponent(selection.key)}?from=results`,
                selection.name,
              )
            }
          >
            {isFamily ? "Browse this family" : "View its beliefs"}
          </Button>
        </div>
      </div>

      {/* `open:` on the `<details>`, so the summary and its body are one surface
          while it is open. The body used to sit on `paper-raised` under a tinted
          summary, so the block darkened, stopped, and resumed below a hairline —
          which is the shape the fingerprint's rows lost two passes ago. The
          summary carries no `.deck-row`: that gradient is the deck's frame
          falling onto its first row, and over a body this small and tinted it
          read as a shadow lying across the word "Details" and across the
          buttons under it rather than as an edge. */}
      <details className="group transition-colors open:bg-cerulean-100/70">
        <summary className="meta flex min-h-[44px] list-none items-center justify-between gap-3 px-4 py-2.5 hover:bg-cerulean-100/70 sm:px-8">
          <span>Details</span>
          <ChevronDown
            aria-hidden="true"
            className="h-4 w-4 shrink-0 text-ink-muted transition-transform group-open:rotate-180"
            strokeWidth={1.75}
          />
        </summary>

        {/* No top padding: the summary's 10px is the gap, exactly as the
            fingerprint's opened body has none. No `.deck-row` either — the band
            it paints across the top edge landed immediately above the button
            row, where it looked like a shadow under the header rather than like
            the seam between two blocks. */}
        <div className="px-4 pb-4 sm:px-8">
          {summary.total > 0 && summary.widestAxis && summary.widestLeft && summary.widestRight && (
            <p className="text-body leading-relaxed text-ink-soft">
              Largest gap:{" "}
              <span className="text-punch-ink">
                {summary.widestLeft} to {summary.widestRight}
              </span>
            </p>
          )}

          {/* The primary gives up its plate: this card already stands on
              `shadow-lift`, and a second shadow a pixel below the first read as
              a smudge under the fill on the tinted body rather than as height.
              The fill and the 1px `:active` press still carry the control. */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              elevated={false}
              icon={ArrowRight}
              iconPosition="end"
              onClick={() => {
                if (!isFamily && compareDenomId !== selection.key) {
                  onStartCompare(selection.key);
                }
                onOpenFingerprint();
              }}
            >
              {isFamily ? "See all 14 axes" : "Compare side by side"}
            </Button>
            <Button variant="secondary" size="sm" onClick={onOpenCompass}>
              Find it on the compass
            </Button>
            <Link
              href="/denominations"
              className="inline-flex min-h-[44px] items-center text-control font-medium text-ink-muted underline decoration-rule-strong underline-offset-2 transition-colors hover:text-ink"
            >
              Browse all traditions
            </Link>
          </div>

          {/* A `meta` label over an ordinary row, not a box: the bordered
              `cerulean-50` panel inside the tinted body was a second ground, and
              it made the closest denomination look unlike the five rows under
              it, which answer the same question at more resolution. What
              separates it now is weight — `text-ink` and `font-medium`. */}
          {isFamily && selection.closestDenom && (
            <div className="mt-4">
              <div className="meta">Closest specific denomination</div>
              <ul className="mt-1.5">
                <li className="flex items-center gap-3 py-2">
                  <span className="min-w-0 flex-1 truncate text-control font-medium text-ink">
                    {selection.closestDenom.name}
                  </span>
                  <span className="w-28 shrink-0">
                    <MatchMeter
                      score={selection.closestDenom.matchPercentage}
                      size="sm"
                      delay={160}
                    />
                  </span>
                </li>
              </ul>
            </div>
          )}

          {isFamily && membersInFamily.length > 1 && (
            <div className="mt-4">
              <div className="meta">Top {Math.min(5, membersInFamily.length)} in this family</div>
              <ul className="mt-1.5">
                {membersInFamily.slice(0, 5).map((denom, index) => (
                  <li key={denom.name} className="flex items-center gap-3 py-2">
                    <span className="min-w-0 flex-1 truncate text-control text-ink-soft">
                      {denom.name}
                    </span>
                    <span className="w-28 shrink-0">
                      <MatchMeter
                        score={denom.matchPercentage}
                        size="sm"
                        delay={160 + index * 50}
                      />
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </details>
    </article>
  );
}
