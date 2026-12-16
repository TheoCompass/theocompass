"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, Lock, MessageSquare, RotateCcw } from "lucide-react";
import { Link } from "../../../../i18n/navigation";
import { fetchRoadmap, updateRoadmapTask } from "../../../../lib/api";
import { isCodeRefused } from "../../../../lib/http";
import { D1_LIMIT_HEADING, d1LimitMessage, isD1LimitError } from "../../../../lib/d1-limit";
import { forgetModCode, readModCode } from "../../../../lib/mod-code";
import {
  ROADMAP_MILESTONES,
  ROADMAP_STATUS_META,
  ROADMAP_STATUS_ORDER,
  percentOf,
  withTaskStatus,
  type RoadmapData,
  type RoadmapStatus,
} from "../../../../lib/roadmap";
import { PhaseCard, StatusBar } from "./_PhaseCard";
import { SectionIntro } from "../../_components/_Heading";
import { Container } from "../../_components/_Container";
import { SiteHeader } from "../../_components/_SiteHeader";
import { SiteFooter } from "../../_components/_SiteFooter";
import { Button, ButtonLink } from "../../_components/_Button";
import { FilterPills } from "../../_components/_FilterPills";

/**
 * The roadmap page's one client component.
 *
 * It fetches `GET /api/roadmap` on mount rather than rendering on the server,
 * because the page is also the editor: a moderator changes a status in place and
 * every count on the page has to move with it. Everything below the header is
 * the same data — the summary, the filters, the phase cards and their tasks are
 * all derived from one `RoadmapData`, so they cannot disagree.
 */

type Filter = "all" | RoadmapStatus;

function Summary({
  data,
  filter,
  onFilterChange,
}: {
  data: RoadmapData;
  filter: Filter;
  onFilterChange: (filter: Filter) => void;
}) {
  const t = useTranslations("roadmap");
  const a11y = useTranslations("a11y");
  const { totals } = data;
  const byStatus = totals.byStatus;
  const live = byStatus.implemented_live;

  const options: Array<{ value: Filter; label: string; count: number }> = [
    { value: "all", label: t("status_all"), count: totals.tasks },
    ...ROADMAP_STATUS_ORDER.map((status) => ({
      value: status,
      label: t(`status_${status}`),
      count: byStatus[status],
    })),
  ];

  return (
    <section aria-label={a11y("roadmap_summary")} className="card mt-6 p-4 md:p-5">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div>
          <p className="meta">{t("summary_live_now")}</p>
          <p className="num mt-1 text-heading font-semibold leading-none text-ink">
            {live}
            <span className="text-body text-ink-muted">/{totals.tasks}</span>
          </p>
        </div>
        <p className="text-meta text-ink-muted">
          {t.rich("summary_of_plan", {
            percent: percentOf(live, totals.tasks),
            pending: byStatus.implemented_local + byStatus.in_progress,
            num: (chunks) => <span className="num font-semibold text-ink">{chunks}</span>,
          })}
        </p>
      </div>

      <p className="mt-2 text-meta leading-relaxed text-ink-muted">{t("summary_note")}</p>

      <StatusBar counts={byStatus} total={totals.tasks} className="mt-4" />

      <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
        {ROADMAP_STATUS_ORDER.map((status) => (
          <div key={status} className="flex items-center gap-1.5">
            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${ROADMAP_STATUS_META[status].dot}`} aria-hidden="true" />
            <dt className="text-meta text-ink-muted">{t(`status_${status}`)}</dt>
            <dd className="num text-meta font-semibold text-ink">{byStatus[status]}</dd>
          </div>
        ))}
      </dl>

      <FilterPills
        ariaLabel={a11y("roadmap_status_filter")}
        className="mt-4"
        items={options.map((option) => ({
          key: option.value,
          label: option.label,
          count: option.count,
          active: filter === option.value,
          onClick: () => onFilterChange(option.value),
          dotClassName:
            option.value !== "all" ? ROADMAP_STATUS_META[option.value].dot : undefined,
        }))}
      />
    </section>
  );
}

export function RoadmapExplorer() {
  const t = useTranslations("roadmap");
  const chrome = useTranslations("site_chrome");
  const common = useTranslations("common");
  const [data, setData] = useState<RoadmapData | null>(null);
  const [loading, setLoading] = useState(true);
  /**
   * A heading and a body rather than one string: the free-tier quota outage is
   * a whole-site pause, not a broken roadmap, and it deserves to say so.
   */
  const [error, setError] = useState<{ heading: string; message: string } | null>(null);
  // Filters are links to a view of the roadmap, so they live in the URL. The
  // server snapshot is "all"; the client snapshot is the status query.
  const statusParam = useSyncExternalStore(
    (onChange) => {
      window.addEventListener("popstate", onChange);
      return () => window.removeEventListener("popstate", onChange);
    },
    () => new URLSearchParams(window.location.search).get("status") ?? "",
    () => "",
  );
  const filter: Filter =
    statusParam === "all" ||
    ROADMAP_STATUS_ORDER.includes(statusParam as RoadmapStatus)
      ? (statusParam as Filter)
      : "all";

  const changeFilter = (next: Filter) => {
    const url = new URL(window.location.href);
    if (next === "all") url.searchParams.delete("status");
    else url.searchParams.set("status", next);
    window.history.replaceState(window.history.state, "", url.toString());
    window.dispatchEvent(new Event("popstate"));
  };
  const [modCode, setModCode] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await fetchRoadmap());
    } catch (err) {
      // The API already turned a depleted allowance into a D1LimitError; saying
      // "could not load the roadmap" would blame the wrong thing entirely.
      setError(
        isD1LimitError(err)
          ? { heading: D1_LIMIT_HEADING, message: d1LimitMessage(err) }
          : {
              heading: t("error_heading"),
              message: err instanceof Error ? err.message : t("error_message"),
            }
      );
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  // sessionStorage, not localStorage: the code survives a reload but not the tab.
  // It is a speed bump for shared statuses, so it is not worth keeping longer.
  // The key lives in `lib/mod-code.ts` because the feedback queue reads the same
  // one -- unlock either page and the other stops asking.
  useEffect(() => {
    const stored = readModCode();
    if (stored) setModCode(stored);
  }, []);

  const lock = useCallback(() => {
    setModCode(null);
    setNotice(null);
    forgetModCode();
  }, []);

  const changeStatus = async (taskId: string, status: RoadmapStatus) => {
    if (!data || !modCode) return;

    const previous = data;
    setData(withTaskStatus(data, taskId, status));
    setSavingId(taskId);
    setNotice(null);

    try {
      await updateRoadmapTask(taskId, status, modCode);
    } catch (err) {
      setData(previous);
      const message = err instanceof Error ? err.message : t("save_failed");
      setNotice(message);
      if (isCodeRefused(err)) lock();
    } finally {
      setSavingId(null);
    }
  };

  const visiblePhases = data
    ? data.phases.filter((phase) =>
        filter === "all"
          ? phase.tasks.length > 0
          : phase.tasks.some((task) => task.status === filter)
      )
    : [];

  return (
    <div className="flex min-h-screen flex-col bg-paper font-sans text-ink">
      <SiteHeader section={chrome("nav_roadmap")} current="/roadmap" />

      <Container as="main" id="main-content" width="reading" className="flex-1 pb-16 pt-8 md:pt-10">
        <SectionIntro
          level={1}
          size="heading"
          eyebrow={t("eyebrow_build_plan")}
          title={t("title")}
          ledeClassName="max-w-[62ch]"
          lede={
            data
              ? t.rich("lede", {
                  tasks: data.totals.tasks,
                  phases: data.phases.length,
                  link: (chunks) => (
                    <Link
                      href="/changelog"
                      className="underline decoration-rule-strong underline-offset-2 hover:decoration-ink"
                    >
                      {chunks}
                    </Link>
                  ),
                })
              : undefined
          }
        />

        {modCode && (
          <div className="mt-5 flex flex-wrap items-center gap-2 rounded-card border border-rule bg-paper-raised px-3 py-2">
            <span className="meta inline-flex items-center gap-1.5 font-semibold text-ink-soft">
              <Lock aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
              {t("actions_editing")}
            </span>
            <Button variant="secondary" size="sm" icon={Lock} onClick={lock}>
              {t("actions_lock")}
            </Button>
            <ButtonLink variant="secondary" size="sm" icon={MessageSquare} href="/mod/feedback">
              {t("actions_feedback")}
            </ButtonLink>
          </div>
        )}

        {loading && (
          <p className="mt-8 text-body text-ink-muted" role="status">
            {t("loading")}
          </p>
        )}

        {error && !loading && (
          <div className="mt-6 rounded-card border border-punch-500/40 bg-punch-50 p-4">
            <p className="flex items-center gap-2 text-body font-semibold text-punch-ink">
              <AlertTriangle aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
              {error.heading}
            </p>
            <p className="mt-1 text-meta leading-relaxed text-ink-soft">{error.message}</p>
            <Button
              variant="secondary"
              size="sm"
              icon={RotateCcw}
              onClick={() => void load()}
              className="mt-3"
            >
              {common("try_again")}
            </Button>
          </div>
        )}
        {data && (
          <>
            <Summary data={data} filter={filter} onFilterChange={changeFilter} />

            <nav aria-label="Jump to a phase" className="-mx-5 mt-3 flex gap-2 overflow-x-auto px-5 pb-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
              {data.phases
                .filter((phase) => phase.tasks.length > 0)
                .map((phase) => (
                  <a
                    key={phase.index}
                    href={`#phase-${phase.index}`}
                    className="inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap rounded-card border border-rule bg-paper-raised px-3 text-control text-ink-soft transition-colors hover:border-rule-strong hover:text-ink"
                  >
                    <span className="num mr-1.5 font-semibold text-ink-muted">{phase.index}</span>
                    {phase.label}
                  </a>
                ))}
            </nav>

            {notice && (
              <p
                role="alert"
                className="mt-4 rounded-card border border-punch-500/40 bg-punch-50 px-3 py-2 text-meta leading-snug text-punch-ink"
              >
                {notice} {t("notice_reset")}
              </p>
            )}

            <div className="mt-6 space-y-8">
              {ROADMAP_MILESTONES.map((milestone) => {
                const cards = visiblePhases.filter((phase) =>
                  milestone.phases.includes(phase.index)
                );
                if (cards.length === 0) return null;

                const sortedPhases = [...milestone.phases].sort((a, b) => a - b);
                const rangeLabel =
                  sortedPhases.length === 0
                    ? ""
                    : sortedPhases.length === 1
                      ? t("phase_range_one", { phase: sortedPhases[0] })
                      : t("phase_range_many", {
                          from: sortedPhases[0],
                          to: sortedPhases[sortedPhases.length - 1],
                        });
                const milestoneLabel = t(`milestone_${milestone.key}`);

                return (
                  <section key={milestone.key} aria-label={milestoneLabel}>
                    <SectionIntro
                      title={milestoneLabel}
                      trailing={rangeLabel}
                      lede={t(`milestone_${milestone.key}_blurb`)}
                      className="border-b border-rule pb-2"
                    />
                    <div className="mt-4 space-y-4">
                      {cards.map((phase) => (
                        <PhaseCard
                          key={phase.index}
                          phase={phase}
                          filter={filter}
                          editable={Boolean(modCode)}
                          savingId={savingId}
                          onChange={changeStatus}
                        />
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>

            {visiblePhases.length === 0 && (
              <div className="card mt-6 p-4">
                <p className="text-body text-ink-soft">{t("empty_filter")}</p>
                <button
                  type="button"
                  onClick={() => changeFilter("all")}
                  className="mt-2 text-meta font-semibold text-cerulean-900 underline decoration-cerulean-300 underline-offset-2 hover:decoration-cerulean-900"
                >
                  {t("show_every_task")}
                </button>
              </div>
            )}

            <p className="mt-8 border-t border-rule pt-4 text-meta leading-relaxed text-ink-muted">
              {t.rich("footnote", {
                code: (chunks) => <code className="text-micro text-ink-soft">{chunks}</code>,
                mail: (chunks) => (
                  <a
                    href="mailto:theocompass.project@gmail.com"
                    className="underline decoration-rule-strong underline-offset-2 hover:text-ink"
                  >
                    {chunks}
                  </a>
                ),
                link: (chunks) => (
                  <Link
                    href="/changelog"
                    className="underline decoration-rule-strong underline-offset-2 hover:text-ink"
                  >
                    {chunks}
                  </Link>
                ),
              })}
            </p>
          </>
        )}
      </Container>

      <SiteFooter />

    </div>
  );
}
