"use client";

import { useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { ArrowUpRight, Search, X } from "lucide-react";
import { Link } from "../../../i18n/navigation";
import {
  changelogTypeMeta,
  groupByMonth,
  type ChangelogEntry,
  type ChangelogMonth,
} from "../../../lib/changelog";
import { formatBuildDate } from "../../../lib/site";
import { Heading } from "../_components/_Heading";
import { Button } from "../_components/_Button";

/** Which catalog key carries the human label for a conventional-commit type. */
const TYPE_KEY: Record<string, string> = {
  feat: "type_added",
  fix: "type_fixed",
  perf: "type_faster",
  docs: "type_docs",
  refactor: "type_refactor",
  merge: "type_merged",
  chore: "type_housekeeping",
  ci: "type_housekeeping",
  build: "type_housekeeping",
};

type Kind = "all" | "added" | "fixed" | "changed";
const KINDS: Array<{ value: Kind; key: string }> = [
  { value: "all", key: "filter_all" },
  { value: "added", key: "filter_added" },
  { value: "fixed", key: "filter_fixed" },
  { value: "changed", key: "filter_changed" },
];

const PAGE_SIZE = 30;

function kindOf(entry: ChangelogEntry): Exclude<Kind, "all"> {
  if (entry.type === "feat") return "added";
  if (entry.type === "fix") return "fixed";
  return "changed";
}

function subscribeToUrl(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  return () => window.removeEventListener("popstate", onChange);
}

function readParams() {
  return new URLSearchParams(window.location.search).toString();
}

function writeParam(key: string, value: string) {
  const url = new URL(window.location.href);
  if (value === "") url.searchParams.delete(key);
  else url.searchParams.set(key, value);
  window.history.replaceState(window.history.state, "", url.toString());
  window.dispatchEvent(new Event("popstate"));
}

/** The commit type as a chip, in the roadmap's visual language. */
function TypeChip({ type }: { type: string }) {
  const t = useTranslations("changelog");
  const meta = changelogTypeMeta(type);
  return (
    <span className={`meta inline-flex items-center px-1.5 py-0.5 font-semibold ${meta.chip}`}>
      {t(TYPE_KEY[type] ?? "type_change")}
    </span>
  );
}

/** One commit. The subject is an h3 so the heading tree reaches each change. */
function CommitEntry({ entry }: { entry: ChangelogEntry }) {
  const t = useTranslations("changelog");
  const [open, setOpen] = useState(false);
  const long = entry.lead.length > 150;

  return (
    <li id={entry.short} className="scroll-mt-24 border-t border-rule py-4">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <TypeChip type={entry.type} />
        {entry.scope && <span className="text-micro text-ink-muted">{entry.scope}</span>}
        <time dateTime={entry.date} className="num ml-auto shrink-0 text-micro text-ink-muted">
          {formatBuildDate(entry.date.slice(0, 10))}
        </time>
      </div>

      <h3 className="mt-1.5 text-body font-semibold leading-snug text-ink">{entry.subject}</h3>

      {entry.lead && (
        <>
          <p className={`mt-1 text-body leading-relaxed text-ink-soft ${long && !open ? "line-clamp-2" : ""}`}>
            {entry.lead}
          </p>
          {long && (
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpen((value) => !value)}
              className="mt-1 inline-flex min-h-[44px] items-center text-control font-medium text-cerulean-900 underline decoration-cerulean-900/30 underline-offset-2 hover:decoration-cerulean-900"
            >
              {open ? t("show_less") : t("show_more")}
            </button>
          )}
        </>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        {entry.tasks.map((task) => (
          <Link
            key={task.id}
            href={`/roadmap#${task.id}`}
            title={task.name}
            aria-label={`Task ${task.label}: ${task.name} on the roadmap`}
            className="meta inline-flex min-h-[44px] items-center rounded-card border border-rule px-1.5 py-[0.05rem] text-ink-soft transition-colors hover:bg-muted-soft hover:text-ink"
          >
            {t("task_link", { label: task.label })}
          </Link>
        ))}

        <a
          href={`#${entry.short}`}
          aria-label={`Permalink to ${entry.subject}, commit ${entry.short}`}
          className="num inline-flex min-h-[44px] items-center text-micro text-ink-muted transition-colors hover:text-ink"
        >
          #{entry.short}
        </a>

        <a
          href={entry.url}
          target="_blank"
          rel="noopener noreferrer"
          className="ml-auto inline-flex min-h-[44px] items-center gap-1 text-micro text-ink-muted transition-colors hover:text-ink"
        >
          {t("commit")}
          <ArrowUpRight aria-hidden="true" className="h-3 w-3" strokeWidth={1.75} />
        </a>
      </div>
    </li>
  );
}

function MonthSection({ month, total }: { month: ChangelogMonth; total: number }) {
  const t = useTranslations("changelog");
  return (
    <section id={month.key} className="scroll-mt-24">
      <div className="sticky top-[calc(3.5rem+1px)] z-10 -mx-5 flex items-baseline justify-between gap-3 border-b border-rule bg-paper/95 px-5 py-2 backdrop-blur-md md:-mx-8 md:px-8 lg:-mx-10 lg:px-10">
        <Heading level={2}>{month.label}</Heading>
        <span className="meta">{t("change_count", { count: total })}</span>
      </div>
      <ol>
        {month.entries.map((entry) => (
          <CommitEntry key={entry.sha} entry={entry} />
        ))}
      </ol>
    </section>
  );
}

export function ChangelogBrowser({
  entries,
  housekeeping,
}: {
  entries: ChangelogEntry[];
  housekeeping: ChangelogEntry[];
}) {
  const t = useTranslations("changelog");
  const queryString = useSyncExternalStore(subscribeToUrl, readParams, () => "");
  const params = new URLSearchParams(queryString);
  const rawQuery = params.get("q") ?? "";
  const query = rawQuery.trim().toLowerCase();
  const rawKind = params.get("type");
  const kind: Kind = rawKind === "added" || rawKind === "fixed" || rawKind === "changed" ? rawKind : "all";
  const [limit, setLimit] = useState(PAGE_SIZE);

  const filtered = entries.filter((entry) => {
    if (kind !== "all" && kindOf(entry) !== kind) return false;
    if (query === "") return true;
    const haystack = [entry.subject, entry.lead, entry.scope ?? "", entry.short, entry.type]
      .join(" ")
      .toLowerCase();
    return haystack.includes(query);
  });

  const shown = filtered.slice(0, limit);
  const months = groupByMonth(shown);
  const monthTotals = new Map(groupByMonth(filtered).map((month) => [month.key, month.entries.length]));
  const hasFilters = query !== "" || kind !== "all";
  const updateSearch = (value: string) => {
    writeParam("q", value);
    setLimit(PAGE_SIZE);
  };
  const updateKind = (value: Kind) => {
    writeParam("type", value === "all" ? "" : value);
    setLimit(PAGE_SIZE);
  };
  const clearFilters = () => {
    writeParam("q", "");
    const url = new URL(window.location.href);
    url.searchParams.delete("type");
    window.history.replaceState(window.history.state, "", url.toString());
    window.dispatchEvent(new Event("popstate"));
    setLimit(PAGE_SIZE);
  };

  return (
    <>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <label className="min-w-[16rem] flex-1">
          <span className="meta mb-1 block">Search changes</span>
          <span className="relative block">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <input
              type="text"
              role="searchbox"
              inputMode="search"
              value={rawQuery}
              onChange={(event) => updateSearch(event.target.value)}
              placeholder="Search changes…"
              className="field w-full bg-paper-raised py-2 pl-9 pr-9 text-control text-ink placeholder:text-ink-muted"
            />
            {rawQuery !== "" && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => updateSearch("")}
                className="absolute right-1 top-1/2 inline-flex h-[44px] w-[44px] -translate-y-1/2 items-center justify-center rounded-card text-ink-muted hover:text-ink"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            )}
          </span>
        </label>

        <div role="group" aria-label="Filter by kind of change" className="flex flex-wrap items-center gap-1.5">
          {KINDS.map((option) => {
            const active = kind === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => updateKind(option.value)}
                className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-card border border-rule px-3 text-control font-medium transition-colors ${
                  active ? "bg-ink text-paper" : "bg-paper-raised text-ink-soft hover:text-ink"
                }`}
              >
                {t(option.key)}
              </button>
            );
          })}
        </div>
      </div>

      <p role="status" aria-live="polite" className="mt-2 text-meta text-ink-muted">
        {hasFilters
          ? t("filtered_count", { shown: filtered.length, total: entries.length })
          : t("total_count", { count: entries.length })}
      </p>

      {months.length > 1 && (
        <nav aria-label={t("jump_to_month")} className="mt-4">
          <p className="meta">{t("jump_to_month")}</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {months.map((month) => (
              <a
                key={month.key}
                href={`#${month.key}`}
                className="inline-flex min-h-[44px] items-center rounded-card border border-rule bg-paper-raised px-3 text-control text-ink-soft transition-colors hover:border-rule-strong hover:text-ink"
              >
                {month.label}
              </a>
            ))}
          </div>
        </nav>
      )}

      {months.length > 0 ? (
        <div className="mt-2">
          {months.map((month) => (
            <MonthSection key={month.key} month={month} total={monthTotals.get(month.key) ?? month.entries.length} />
          ))}
        </div>
      ) : (
        <div className="mt-8 rounded-card border border-rule bg-paper-raised p-5">
          <p className="text-body text-ink-soft">{t("no_matches")}</p>
          <Button variant="secondary" size="sm" onClick={clearFilters} className="mt-3">
            {t("clear_filters")}
          </Button>
        </div>
      )}

      {filtered.length > shown.length && (
        <div className="mt-4 flex justify-center">
          <Button variant="secondary" onClick={() => setLimit((value) => value + PAGE_SIZE)}>
            {t("load_more", { count: Math.min(PAGE_SIZE, filtered.length - shown.length) })}
          </Button>
        </div>
      )}

      {housekeeping.length > 0 && (
        <details className="mt-10 border-t border-rule pt-4">
          <summary className="meta inline-flex min-h-[44px] cursor-pointer select-none items-center transition-colors hover:text-ink">
            {t("housekeeping", { count: housekeeping.length })}
          </summary>
          <p className="mt-2 max-w-[54ch] text-body leading-relaxed text-ink-soft">
            {t("housekeeping_note")}
          </p>
          <ol className="mt-3">
            {housekeeping.map((entry) => (
              <CommitEntry key={entry.sha} entry={entry} />
            ))}
          </ol>
        </details>
      )}
    </>
  );
}
