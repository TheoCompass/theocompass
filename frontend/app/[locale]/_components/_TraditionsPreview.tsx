"use client";

import { Link } from "../../../i18n/navigation";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { fetchPublicFamilies, type PublicFamily } from "../../../lib/public-api";
import { Section } from "./_Section";
import { SectionIntro } from "./_Heading";
import { AsyncError, AsyncLoading, SkeletonBlock, useAsyncResource } from "./_AsyncState";

/**
 * The traditions, by family, on the landing page.
 *
 * A server fetch would have made `/` dynamic: the page is static today and a
 * build in a checkout with no worker must still succeed. So this is one
 * anonymous request after mount, like the collective stats strip — no polling.
 * A skeleton reserves the grid, a failure shows one line with Retry and still
 * keeps the link to the full directory, which is the useful thing to click.
 */
/** Compact membership figure, e.g. 1.3B, for a line that already has a count. */
function membersLabel(value: number): string {
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1).replace(/\.0$/, "")}B`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (value >= 1_000) return `${Math.round(value / 1_000)}K`;
  return String(value);
}

export function TraditionsPreview() {
  const { status, data, retry } = useAsyncResource(fetchPublicFamilies);
  const families: PublicFamily[] | null = data;

  // Membership is the only cross-family popularity figure the data carries;
  // the API already orders by it, and this keeps the order true if it stops.
  const shown = [...(families ?? [])]
    .filter((family) => family.family !== "" && family.count > 0)
    .sort(
      (a, b) =>
        (b.approx_members ?? -1) - (a.approx_members ?? -1) ||
        b.count - a.count ||
        a.family.localeCompare(b.family),
    )
    .slice(0, 8);

  return (
    <Section id="traditions">
      <SectionIntro
        eyebrow="The traditions"
        title="Discover traditions"
        lede="Eight families to start with, from across the Christian story."
      />

      {status === "loading" && (
        <AsyncLoading label="Loading the traditions" className="mt-6">
          <ul className="grid gap-3 sm:grid-cols-2">
            {Array.from({ length: 8 }, (_, index) => (
              <li
                key={index}
                className="card flex items-start justify-between gap-3 p-4 shadow-plate"
              >
                <span className="min-w-0 flex-1">
                  <SkeletonBlock className="h-4 w-1/2" />
                  <SkeletonBlock className="mt-2 h-3 w-2/3" />
                </span>
                <SkeletonBlock className="h-4 w-4" />
              </li>
            ))}
          </ul>
        </AsyncLoading>
      )}

      {status === "ready" && shown.length > 0 && (
        <ul className="mt-6 grid gap-3 sm:grid-cols-2">
          {shown.map((family) => (
            <li key={family.family}>
              <Link
                href={`/denominations?family=${encodeURIComponent(family.family)}`}
                className="card lift group flex h-full items-start justify-between gap-3 p-4 shadow-plate hover:bg-paper"
              >
                <span className="min-w-0">
                  <span className="block text-control font-medium break-words text-ink">
                    {family.family}
                  </span>
                  <span className="num mt-0.5 block text-meta text-ink-muted">
                    {family.approx_members !== null && (
                      <span title={family.approx_members.toLocaleString("en")}>
                        ≈ {membersLabel(family.approx_members)} members ·{" "}
                      </span>
                    )}
                    {family.count} {family.count === 1 ? "tradition" : "traditions"}
                  </span>
                </span>
                <ArrowUpRight
                  aria-hidden
                  className="h-4 w-4 shrink-0 text-ink-muted transition-colors group-hover:text-ink"
                  strokeWidth={1.75}
                />
              </Link>
            </li>
          ))}
        </ul>
      )}

      {status === "ready" && shown.length === 0 && (
        <p className="meta mt-6" role="status">
          No traditions are listed yet.
        </p>
      )}

      {status === "error" && (
        <AsyncError
          className="mt-6"
          message="The family list is not reachable right now."
          onRetry={retry}
        />
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Link
          href="/denominations"
          className="inline-flex min-h-[44px] items-center gap-1.5 text-control font-medium text-cerulean-900 underline decoration-cerulean-300 underline-offset-2 transition-colors hover:decoration-cerulean-900"
        >
          Browse all traditions
          <ArrowRight aria-hidden className="h-4 w-4" />
        </Link>
      </div>
    </Section>
  );
}
