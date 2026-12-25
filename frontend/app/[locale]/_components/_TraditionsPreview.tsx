"use client";
import { Link } from "../../../i18n/navigation";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { fetchPublicFamilies, type PublicFamily } from "../../../lib/public-api";
import { Section } from "./_Section";
import { Heading, SectionIntro } from "./_Heading";
import { AsyncError, AsyncLoading, SkeletonBlock, useAsyncResource } from "./_AsyncState";
function membersLabel(value: number): string {
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1).replace(/\.0$/, "")}B`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (value >= 1_000) return `${Math.round(value / 1_000)}K`;
  return String(value);
}
export function TraditionsPreview() {
  const { status, data, retry } = useAsyncResource(fetchPublicFamilies);
  const families: PublicFamily[] | null = data;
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
    <Section id="traditions" width="reading">
      <SectionIntro
        className="editorial-head"
        eyebrow="The traditions"
        title="Discover traditions"
        lede="Eight families to start with, from across the Christian story."
      />

      {status === "loading" && (
        <AsyncLoading label="Loading the traditions" className="mt-7">
          <ul className="grid border-b border-rule md:grid-cols-2 md:gap-x-10">
            {Array.from({ length: 8 }, (_, index) => (
              <li
                key={index}
                className="flex items-center gap-3 border-t border-rule px-2 py-6"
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
        <ul className="mt-7 grid border-b border-rule md:grid-cols-2 md:gap-x-10">
          {shown.map((family, index) => (
            <li key={family.family}>
              <Link
                href={`/denominations?family=${encodeURIComponent(family.family)}`}
                className="catalog-row group grid grid-cols-[2.75rem_minmax(0,1fr)_auto] items-baseline gap-3 border-t border-rule px-2 py-4 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-cerulean-600 md:py-5"
              >
                <span className="editorial-folio num text-heading" aria-hidden="true">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="min-w-0">
                  <Heading level={3} size="sub" className="text-ink break-words">
                    {family.family}
                  </Heading>
                  <span className="num mt-1.5 block text-meta text-ink-muted">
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
                  className="h-4 w-4 shrink-0 self-center text-ink-muted transition-colors group-hover:text-cerulean-700"
                  strokeWidth={1.75}
                />
              </Link>
            </li>
          ))}
        </ul>
      )}

      {status === "ready" && shown.length === 0 && (
        <p className="meta mt-7 border-t border-rule pt-6" role="status">
          No traditions are listed yet.
        </p>
      )}

      {status === "error" && (
        <AsyncError
          className="mt-7"
          message="The family list is not reachable right now."
          onRetry={retry}
        />
      )}

      <div className="mt-5 flex flex-wrap items-center gap-3">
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
