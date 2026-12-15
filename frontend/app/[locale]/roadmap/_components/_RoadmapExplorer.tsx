"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Link } from "../../../../i18n/navigation";
import { fetchRoadmap, updateRoadmapTask } from "../../../../lib/api";
import { isCodeRefused } from "../../../../lib/http";
import { D1_LIMIT_HEADING, d1LimitMessage, isD1LimitError } from "../../../../lib/d1-limit";
import { forgetModCode, readModCode, rememberModCode } from "../../../../lib/mod-code";
import {
  ROADMAP_MILESTONES,
  ROADMAP_STATUS_META,
  ROADMAP_STATUS_ORDER,
  percentOf,
  startedOf,
  withTaskStatus,
  type RoadmapData,
  type RoadmapStatus,
} from "../../../../lib/roadmap";
import { ModUnlockDialog } from "./_ModUnlockDialog";
import { PhaseCard, StatusBar } from "./_PhaseCard";
import { RoadmapActions } from "./_RoadmapActions";
import { SectionIntro } from "../../_components/_Heading";
import { Container } from "../../_components/_Container";
import { SiteHeader } from "../../_components/_SiteHeader";
import { SiteFooter } from "../../_components/_SiteFooter";
import { Button, buttonClasses } from "../../_components/_Button";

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
  const started = startedOf(byStatus);

  const options: Array<{ value: Filter; label: string; count: number }> = [
    { value: "all", label: "All", count: totals.tasks },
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
          <p className="meta">{t("status_implemented_live")}</p>
          <p className="num mt-1 text-heading font-semibold leading-none text-ink">
            {live}
            <span className="text-body text-ink-muted">/{totals.tasks}</span>
          </p>
        </div>
        <p className="text-meta text-ink-muted">
          {t.rich("summary_of_plan", {
            percent: percentOf(live, totals.tasks),
            started,
            num: (chunks) => <span className="num font-semibold text-ink">{chunks}</span>,
          })}
        </p>
      </div>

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

      <div className="mt-4 flex flex-wrap gap-1.5 border-t border-rule pt-3">
        {options.map((option) => {
          const active = filter === option.value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => onFilterChange(option.value)}
              className={buttonClasses({
                variant: active ? "primary" : "secondary",
                size: "sm",
                className: "meta font-semibold",
              })}
            >
              {option.value !== "all" && (
                <span
                  className={`h-1 w-1 shrink-0 rounded-full ${ROADMAP_STATUS_META[option.value].dot}`}
                  aria-hidden="true"
                />
              )}
              {option.label}
              <span
                className={`num font-semibold ${active ? "text-white" : "text-ink-muted"}`}
              >
                {option.count}
              </span>
            </button>
          );
        })}
      </div>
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
  const [filter, setFilter] = useState<Filter>("all");
  const [modCode, setModCode] = useState<string | null>(null);
  const [unlockOpen, setUnlockOpen] = useState(false);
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

  const applyCode = useCallback((code: string) => {
    setModCode(code);
    setNotice(null);
    rememberModCode(code);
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
      <SiteHeader
        width="reading"
        section={chrome("nav_roadmap")}
        current="/roadmap"
        nav={false}
        actions={
          <RoadmapActions
            unlocked={Boolean(modCode)}
            onLock={lock}
            onUnlock={() => setUnlockOpen(true)}
          />
        }
      />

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
            <Summary data={data} filter={filter} onFilterChange={setFilter} />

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
                  onClick={() => setFilter("all")}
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

      <ModUnlockDialog
        open={unlockOpen}
        onClose={() => setUnlockOpen(false)}
        onUnlocked={applyCode}
      />
    </div>
  );
}
