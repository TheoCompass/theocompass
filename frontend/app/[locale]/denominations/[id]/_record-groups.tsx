import { ChevronDown } from "lucide-react";
import type { PublicDenomination } from "../_api";
import { ExpandAll } from "./_ExpandAll";
import { countLabel, type StanceGroup } from "./_record-data";
import { StanceRow } from "./_record-stance-row";
export function StanceGroups({ denomination, groups, view }: {
  denomination: PublicDenomination;
  groups: StanceGroup[];
  view: "importance" | "topic";
}) {
  const stances = denomination.stances ?? [];
  const denominationName = denomination.name === "" ? denomination.id : denomination.name;
  return (
    <div className="min-w-0">
      {groups.length > 0 && (
        <div className="-mx-5 flex gap-1.5 overflow-x-auto px-5 pb-2 lg:hidden">
          {groups.map((group) => (
            <a
              key={group.id}
              href={`#${group.id}`}
              className="inline-flex min-h-[44px] shrink-0 items-center rounded-card border border-rule bg-paper-raised px-2.5 py-1.5 text-control text-ink-soft transition-colors hover:text-ink"
            >
              {group.label}{" "}
              <span className="num text-meta text-ink-muted">{group.count}</span>
            </a>
          ))}
        </div>
      )}
      <section aria-label="Where they stand">
        {stances.length === 0 ? (
          <div className="well p-4">
            <p className="text-body leading-relaxed text-ink-soft">No answers have been recorded for this tradition yet.</p>
          </div>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="meta">
                {view === "importance" ? "Core dogma first. The first band is open." : "Grouped by topic, each group in importance order."}
              </p>
              <ExpandAll />
            </div>
            <div className="space-y-3">
              {groups.map((group, index) => (
                <details key={group.id} id={group.id} data-stance-group open={index === 0} className="group scroll-mt-24 rounded-card border border-rule bg-paper-raised">
                  <summary className="flex cursor-pointer list-none items-start gap-3 p-4 [&::-webkit-details-marker]:hidden">
                    <span aria-hidden className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${group.dot}`} />
                    <span className="min-w-0 flex-1">
                      <span role="heading" aria-level={2} className="block text-body font-semibold leading-snug text-ink">{group.label}</span>
                      {group.description !== "" && (
                        <span className="mt-0.5 block text-meta leading-relaxed text-ink-muted">{group.description}</span>
                      )}
                    </span>
                    <span className="num shrink-0 text-meta text-ink-muted">{countLabel(group.count, "answer", "answers")}</span>
                    <ChevronDown aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted transition-transform group-open:rotate-180" strokeWidth={1.75} />
                  </summary>
                  <ul className="space-y-3 rounded-b-card border-t border-rule bg-muted-soft p-3 sm:p-4">
                    {group.stances.map((stance) => (
                      <StanceRow
                        key={stance.question_id}
                        stance={stance}
                        showCategory={view === "importance"}
                        denominationId={denomination.id}
                        denominationName={denominationName}
                      />
                    ))}
                  </ul>
                </details>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
