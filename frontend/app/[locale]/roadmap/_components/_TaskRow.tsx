"use client";
import { useTranslations } from "next-intl";
import { Link } from "../../../../i18n/navigation";
import {
  ROADMAP_STATUS_META,
  ROADMAP_STATUS_ORDER,
  type RoadmapStatus,
  type RoadmapTask,
} from "../../../../lib/roadmap";
import { LATEST_BY_TASK } from "../../../../lib/changelog-tasks.generated";
import { formatBuildDate } from "../../../../lib/site";
export function StatusChip({ status }: { status: RoadmapStatus }) {
  const t = useTranslations("roadmap");
  const meta = ROADMAP_STATUS_META[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-1.5 py-0.5 meta font-semibold ${meta.chip}`}
    >
      <span className={`h-1 w-1 shrink-0 rounded-full ${meta.dot}`} aria-hidden="true" />
      {t(`status_${status}`)}
    </span>
  );
}
export function TaskRow({
  task,
  editable,
  saving,
  onChange,
}: {
  task: RoadmapTask;
  editable: boolean;
  saving: boolean;
  onChange: (status: RoadmapStatus) => void;
}) {
  const t = useTranslations("roadmap");
  const latest = LATEST_BY_TASK[task.id];
  return (
    <li
      id={task.id}
      className={`flex scroll-mt-24 flex-wrap items-start gap-x-3 gap-y-2 py-3 transition-opacity ${
        saving ? "opacity-60" : ""
      }`}
    >
      <span className="num mt-0.5 shrink-0 text-micro text-ink-muted">{task.displayId}</span>

      <div className="min-w-[13rem] flex-1">
        <p className="text-body font-semibold leading-snug text-ink">{task.name}</p>
        {task.description && (
          <p className="mt-0.5 text-body leading-relaxed text-ink-soft">{task.description}</p>
        )}

        {latest && (
          <p className="mt-1 text-meta leading-snug text-ink-muted">
            <span className="meta">{t("task_latest")}</span>{" "}
            <Link
              href={`/changelog#${latest.short}`}
              className="underline decoration-rule-strong underline-offset-2 transition-colors hover:text-ink"
            >
              {latest.subject}
            </Link>
            <span className="num"> &middot; {formatBuildDate(latest.date.slice(0, 10))}</span>
          </p>
        )}

        {(task.type || task.role) && (
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
            {task.type && (
              <span className="meta rounded-card border border-rule px-1.5 py-[0.05rem]">{task.type}</span>
            )}
            {task.role && (
              <span className="text-meta leading-snug text-ink-muted">
                <span className="meta">{t("task_verify")}</span> {task.role}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="ml-auto shrink-0">
        {editable ? (
          <label className="block">
            <span className="sr-only">{t("task_status_of", { name: task.name })}</span>
            <select
              value={task.status}
              disabled={saving}
              onChange={(event) => onChange(event.target.value as RoadmapStatus)}
              className="field num rounded-card border border-rule-strong bg-paper-raised px-1.5 py-1 meta text-ink transition-colors hover:bg-muted-soft disabled:cursor-wait"
            >
              {ROADMAP_STATUS_ORDER.map((status) => (
                <option key={status} value={status}>
                  {t(`status_${status}`)}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <StatusChip status={task.status} />
        )}
      </div>
    </li>
  );
}
