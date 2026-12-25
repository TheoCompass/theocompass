export const ROADMAP_STATUS_ORDER = [
  "not_started",
  "in_progress",
  "implemented_local",
  "implemented_live",
] as const;
export type RoadmapStatus = (typeof ROADMAP_STATUS_ORDER)[number];
export interface RoadmapTask {
  id: string;
  displayId: string;
  index: number;
  sheetId: string | null;
  name: string;
  description: string;
  type: string | null;
  role: string | null;
  status: RoadmapStatus;
  updatedAt: string | null;
}
export interface RoadmapPhase {
  index: number;
  title: string;
  label: string;
  goal: string;
  counts: Record<RoadmapStatus, number>;
  tasks: RoadmapTask[];
}
export interface RoadmapData {
  totals: { tasks: number; byStatus: Record<RoadmapStatus, number> };
  phases: RoadmapPhase[];
}
export interface RoadmapStatusMeta {
  label: string;
  chip: string;
  dot: string;
  bar: string;
}
export const ROADMAP_STATUS_META: Record<RoadmapStatus, RoadmapStatusMeta> = {
  not_started: {
    label: "Not started",
    chip: "bg-muted-soft text-ink-muted",
    dot: "bg-rule-strong",
    bar: "bg-rule-strong",
  },
  in_progress: {
    label: "In progress",
    chip: "bg-cerulean-50 text-cerulean-800",
    dot: "bg-cerulean-600",
    bar: "bg-cerulean-600",
  },
  implemented_local: {
    label: "Implemented locally",
    chip: "bg-tier-1-soft text-ink-soft",
    dot: "bg-tier-1",
    bar: "bg-tier-1",
  },
  implemented_live: {
    label: "Implemented live",
    chip: "bg-punch-50 text-punch-ink",
    dot: "bg-punch-ink",
    bar: "bg-punch-ink",
  },
};
export type MilestoneState = "live" | "next" | "later";
export interface RoadmapMilestone {
  key: string;
  label: string;
  blurb: string;
  phases: number[];
  state: MilestoneState;
  highlights: string[];
}
export const MILESTONE_STATE_LABEL: Record<MilestoneState, string> = {
  live: "Open beta",
  next: "Next",
  later: "Planned",
};
export const ROADMAP_MILESTONES: RoadmapMilestone[] = [
  {
    key: "beta",
    label: "Beta",
    blurb:
      "Open to everyone today: the quick quiz, scored across the whole database.",
    phases: [0],
    state: "live",
    highlights: [
      "30-question quiz",
      "230+ denominations",
      "30 denomination families",
      "14 axes, certainty included",
      "Multiple choice answers, including “none of the above”",
      "Report an issue from inside a question",
    ],
  },
  {
    key: "launch",
    label: "Official launch",
    blurb:
      "The standard experience finished and wrapped for Android: a longer quiz, a results layer that measures doctrine rather than resemblance, and the app on Google Play.",
    phases: [1, 2, 3, 4, 5, 6],
    state: "next",
    highlights: [
      "Standard Mode: 60 questions",
      "Creedal alignment and historical timelines",
      "The Museum, label glossary and methodology",
      "Accounts, saved results and progress over time",
      "Premium analytics: heatmaps, Venn, dendrogram",
      "Android app on Google Play",
    ],
  },
  {
    key: "extensions",
    label: "Extensions",
    blurb:
      "For students and the theologically obsessed: more depth, more confessions, more tools.",
    phases: [7, 8],
    state: "later",
    highlights: [
      "Deep Dive Mode: 125 questions",
      "More creeds and confessions scored, not only Nicene and Apostles’",
      "Steelman pages and a tier-list maker",
      "Side-by-side denomination comparison",
      "A rotatable 3D cube of theological space",
    ],
  },
];
export function milestonePhaseRange(milestone: RoadmapMilestone): string {
  const phases = [...milestone.phases].sort((a, b) => a - b);
  if (phases.length === 0) return "";
  if (phases.length === 1) return `Phase ${phases[0]}`;
  return `Phases ${phases[0]}–${phases[phases.length - 1]}`;
}
export function percentOf(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 100);
}
export function formatDay(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso.includes("T") ? iso : `${iso.replace(" ", "T")}Z`);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
export function countStatuses(tasks: RoadmapTask[]): Record<RoadmapStatus, number> {
  const counts: Record<RoadmapStatus, number> = {
    not_started: 0,
    in_progress: 0,
    implemented_local: 0,
    implemented_live: 0,
  };
  for (const task of tasks) counts[task.status] += 1;
  return counts;
}
export function withTaskStatus(
  data: RoadmapData,
  taskId: string,
  status: RoadmapStatus
): RoadmapData {
  let changed = false;
  const phases = data.phases.map((phase) => {
    const index = phase.tasks.findIndex((task) => task.id === taskId);
    if (index === -1) return phase;
    const tasks = phase.tasks.map((task, i) => (i === index ? { ...task, status } : task));
    if (tasks[index].status === phase.tasks[index].status) return phase;
    changed = true;
    return { ...phase, tasks, counts: countStatuses(tasks) };
  });
  if (!changed) return data;
  return {
    totals: {
      tasks: data.totals.tasks,
      byStatus: countStatuses(phases.flatMap((phase) => phase.tasks)),
    },
    phases,
  };
}
