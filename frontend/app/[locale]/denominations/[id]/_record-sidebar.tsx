import { Link } from "../../../../i18n/navigation";
import type { PublicDenomination } from "../_api";
import { Citation } from "./_Citation";
import { RECORD_FIELD_LABELS, otherRecordSources, type StanceGroup } from "./_record-data";
export function RecordSidebar({ denomination, groups, fromResults }: {
  denomination: PublicDenomination;
  groups: StanceGroup[];
  fromResults: boolean;
}) {
  const recordSources = denomination.record_sources ?? {};
  const familyHref = denomination.family ? `/denominations?family=${encodeURIComponent(denomination.family)}${fromResults ? "&from=results" : ""}` : "/denominations";
  return (
    <aside>
      <div className="card p-4 shadow-plate lg:sticky lg:top-20">
        <p className="meta caps">The record</p>
        <dl className="mt-2 space-y-2 text-control">
          <div>
            <dt className="meta">Family</dt>
            <dd className="mt-0.5">
              <Link href={familyHref} className="inline-flex min-h-[44px] items-center text-ink-soft transition-colors hover:text-ink">
                {denomination.family === "" ? "Not recorded" : denomination.family}
              </Link>
              <div>
                <Citation sources={recordSources.family} label="Citation for family" />
              </div>
            </dd>
          </div>
          <div>
            <dt className="meta">Region</dt>
            <dd className="mt-0.5 text-ink-soft">
              {denomination.region_origin ?? "Not recorded"}
              <div>
                <Citation sources={recordSources.region_origin} label="Citation for region" />
              </div>
            </dd>
          </div>
          {denomination.founded_year !== null && denomination.founded_year !== "" && (
            <div>
              <dt className="meta">Founded</dt>
              <dd className="mt-0.5 text-ink-soft">
                {denomination.founded_year}
                <div>
                  <Citation sources={recordSources.founded_year} label="Citation for founded year" />
                </div>
              </dd>
            </div>
          )}
          <div>
            <dt className="meta">Status</dt>
            <dd className="mt-0.5 text-ink-soft">
              {denomination.is_active === 0 ? "Historic" : "Active"}
              <div>
                <Citation sources={recordSources.is_active} label="Citation for status" />
              </div>
            </dd>
          </div>
          {otherRecordSources(recordSources).map(([field, list]) => (
            <div key={field === "" ? "record" : field}>
              <dt className="meta">{field === "" ? "Record sources" : RECORD_FIELD_LABELS[field] ?? field}</dt>
              <dd className="mt-0.5 text-ink-soft">
                <Citation sources={list} label={field === "" ? "Citation for record" : `Citation for ${RECORD_FIELD_LABELS[field] ?? field}`} />
              </dd>
            </div>
          ))}
        </dl>
        {groups.length > 0 && (
          <nav aria-label="Sections" className="mt-4 hidden border-t border-rule pt-3 lg:block">
            <p className="meta caps">On this page</p>
            <ul className="mt-1.5 space-y-0.5">
              {groups.map((group) => (
                <li key={group.id}>
                  <a href={`#${group.id}`} className="flex min-h-[44px] items-center justify-between gap-2 rounded-card px-1.5 py-1 text-control leading-snug text-ink-soft transition-colors hover:bg-muted-soft hover:text-ink">
                    <span className="flex min-w-0 items-start gap-1.5">
                      <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${group.dot}`} />
                      <span className="min-w-0">{group.label}</span>
                    </span>
                    <span className="num shrink-0 text-meta text-ink-muted">{group.count}</span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </div>
    </aside>
  );
}
