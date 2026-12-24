export const AXIS_LABELS: Record<
  string,
  {
    left: string;
    right: string;
    desc: string;
    poles?: { left: string; right: string };
    meta?: boolean;
    invert?: boolean;
  }
> = {
  theolconslib: {
    left: "Progressive",
    right: "Orthodox",
    desc: "How scripture and doctrine are treated",
    poles: {
      left: "Scripture is read alongside modern scholarship and experience, and doctrine may be revised in light of them.",
      right: "Scripture and the historic creeds are received as settled authority; doctrine is preserved, not rewritten.",
    },
  },
  socialconslib: {
    left: "Liberal",
    right: "Conservative",
    desc: "Stance on ethics, gender, and society",
    poles: {
      left: "Ethics centre on justice, inclusion, and personal autonomy.",
      right: "Ethics centre on traditional sexual and family norms, treated as binding teaching.",
    },
  },
  counterpromodern: {
    left: "Accommodating",
    right: "Counter-Cultural",
    desc: "Relationship to secular culture",
    poles: {
      left: "The church should restate its faith in the culture's language and forms.",
      right: "The church should stand against secular culture's assumptions rather than adapt to them.",
    },
  },
  supernat: {
    left: "Naturalistic",
    right: "Supernatural",
    desc: "Expectation of miracles and spiritual forces",
    poles: {
      left: "God works through ordinary natural processes; miracle accounts are read as symbol or history.",
      right: "Miracles, healing, and spiritual forces are expected to be active today.",
    },
  },
  cultsepeng: {
    left: "Engaged",
    right: "Separatist",
    desc: "Approach to worldly institutions and politics",
    poles: {
      left: "Christians should work inside political and social institutions to shape them.",
      right: "Christians should keep their distance from worldly institutions, politics included.",
    },
  },
  clericegal: {
    left: "Congregational",
    right: "Hierarchical",
    desc: "Where church authority sits",
    poles: {
      left: "Final authority sits with the congregation or the individual believer.",
      right: "Authority flows through an ordered chain of bishops or elders.",
    },
  },
  divhumagency: {
    left: "Human Agency",
    right: "Divine Sovereignty",
    desc: "Who decides salvation",
    poles: {
      left: "Grace can be resisted; the person's response decides whether salvation takes effect.",
      right: "God's choice is decisive; salvation is God's work from start to finish.",
    },
  },
  communindiv: {
    left: "Individualist",
    right: "Communitarian",
    desc: "Focus of faith and church life",
    poles: {
      left: "Faith is primarily the individual's own relationship with God.",
      right: "Faith is lived in a covenant community that shapes the believer.",
    },
  },
  liturgspont: {
    left: "Spontaneous",
    right: "Liturgical",
    desc: "Style and structure of worship",
    poles: {
      left: "Worship is informal and led in the moment, with little fixed order.",
      right: "Worship follows a fixed historic order, set prayers, and a calendar.",
    },
  },
  sacramfunct: {
    left: "Functional/Symbolic",
    right: "Sacramental",
    desc: "What Baptism and Communion do",
    poles: {
      left: "Baptism and Communion are signs of a grace received elsewhere.",
      right: "Baptism and Communion convey the grace they signify.",
    },
  },
  literalcrit: {
    left: "Critical",
    right: "Literal",
    desc: "How the Bible is read",
    poles: {
      left: "Scripture is read with attention to genre, historical setting, and its human authors.",
      right: "Scripture's factual claims are read as plainly true as written.",
    },
  },
  intellectexper: {
    left: "Experiential",
    right: "Intellectual",
    desc: "How God is known",
    poles: {
      left: "God is known primarily through experience, feeling, and encounter.",
      right: "God is known primarily through doctrine, study, and reasoned teaching.",
    },
  },
  tolerance: {
    left: "Accepting",
    right: "Dogmatic",
    desc: "Openness to other Christian traditions",
    poles: {
      left: "Other Christian traditions are valid expressions of the faith.",
      right: "Only this tradition's position is the faithful one.",
    },
    meta: true,
  },
  certainty: {
    left: "Unsure",
    right: "Certain",
    desc: "How firmly you hold your beliefs",
    poles: {
      left: "Your answers are held provisionally, open to being wrong.",
      right: "Your answers are held with confidence.",
    },
    meta: true,
    invert: true,
  },
};
export type FingerprintCategory = { axes: string[]; label: string; desc: string };
export const FINGERPRINT_CATEGORIES: Record<string, FingerprintCategory> = {
  Theology: {
    axes: ["theolconslib", "supernat", "literalcrit", "divhumagency"] as string[],
    label: "Theology",
    desc: "Core beliefs about God, scripture, and salvation",
  },
  Practice: {
    axes: ["liturgspont", "sacramfunct", "intellectexper"] as string[],
    label: "Practice",
    desc: "Worship style, sacraments, and spiritual life",
  },
  Posture: {
    axes: ["socialconslib", "counterpromodern", "cultsepeng", "clericegal", "communindiv"] as string[],
    label: "Posture",
    desc: "Social ethics, culture, and church governance",
  },
  Conviction: {
    axes: ["tolerance", "certainty"] as string[],
    label: "Conviction",
    desc: "How beliefs are held: openness to others, and confidence in one's own",
  },
};
export const FINGERPRINT_COLUMNS: {
  key: string;
  data: FingerprintCategory;
  index: number;
}[][] = (() => {
  const entries = Object.entries(FINGERPRINT_CATEGORIES).map(([key, data], index) => ({
    key,
    data,
    index,
  }));
  const total = entries.reduce((count, entry) => count + entry.data.axes.length, 0);
  let running = 0;
  let split = entries.length;
  let closest = Number.POSITIVE_INFINITY;
  entries.forEach((entry, index) => {
    running += entry.data.axes.length;
    const distance = Math.abs(running - total / 2);
    if (distance < closest) {
      closest = distance;
      split = index + 1;
    }
  });
  return [entries.slice(0, split), entries.slice(split)].filter((column) => column.length > 0);
})();
export const FINGERPRINT_AXIS_COUNT = Object.values(FINGERPRINT_CATEGORIES).reduce(
  (total, category) => total + category.axes.length,
  0,
);
export const QUIZ_CATEGORY_LABELS: Record<string, string> = {
  GOD: "The Nature of God, Christ, & the Holy Spirit",
  CHR: "The Church: Its Nature and Structure",
  SCR: "Scripture and Authority",
  SAL: "Humanity, Sin, and Salvation",
  SAC: "Sacraments and Rites",
  WOR: "Worship and Spiritual Life",
  ESC: "The Last Things (Eschatology)",
  ETH: "Christian Ethics and Life in the World",
  MET: "Overarching Theological Approaches",
  GEN: "General",
};
export const QUIZ_CATEGORY_SHORT_LABELS: Record<string, string> = {
  GOD: "God & Christ",
  CHR: "Church",
  SCR: "Scripture",
  SAL: "Salvation",
  SAC: "Sacraments",
  WOR: "Worship",
  ESC: "Eschatology",
  ETH: "Ethics",
  MET: "Approaches",
  GEN: "General",
};
export const QUIZ_CATEGORY_COLORS: Record<
  string,
  { text: string; dot: string; border: string; bg: string; badge: string }
> = {
  GOD: { text: "text-cat-god", dot: "bg-cat-god", border: "border-l-cat-god", bg: "bg-cat-god/8", badge: "bg-cat-god/12 text-cat-god" },
  CHR: { text: "text-cat-chr", dot: "bg-cat-chr", border: "border-l-cat-chr", bg: "bg-cat-chr/8", badge: "bg-cat-chr/12 text-cat-chr" },
  SCR: { text: "text-cat-scr", dot: "bg-cat-scr", border: "border-l-cat-scr", bg: "bg-cat-scr/8", badge: "bg-cat-scr/12 text-cat-scr" },
  SAL: { text: "text-cat-sal", dot: "bg-cat-sal", border: "border-l-cat-sal", bg: "bg-cat-sal/8", badge: "bg-cat-sal/12 text-cat-sal" },
  SAC: { text: "text-cat-sac", dot: "bg-cat-sac", border: "border-l-cat-sac", bg: "bg-cat-sac/8", badge: "bg-cat-sac/12 text-cat-sac" },
  WOR: { text: "text-cat-wor", dot: "bg-cat-wor", border: "border-l-cat-wor", bg: "bg-cat-wor/8", badge: "bg-cat-wor/12 text-cat-wor" },
  ESC: { text: "text-cat-esc", dot: "bg-cat-esc", border: "border-l-cat-esc", bg: "bg-cat-esc/8", badge: "bg-cat-esc/12 text-cat-esc" },
  ETH: { text: "text-cat-eth", dot: "bg-cat-eth", border: "border-l-cat-eth", bg: "bg-cat-eth/8", badge: "bg-cat-eth/12 text-cat-eth" },
  MET: { text: "text-cat-met", dot: "bg-cat-met", border: "border-l-cat-met", bg: "bg-cat-met/8", badge: "bg-cat-met/12 text-cat-met" },
};
export const QUIZ_CATEGORY_COLORS_DEFAULT: {
  text: string;
  dot: string;
  border: string;
  bg: string;
  badge: string;
} = {
  text: "text-ink-muted",
  dot: "bg-ink-muted",
  border: "border-l-rule-strong",
  bg: "bg-paper",
  badge: "bg-muted-soft text-ink-muted",
};
import { CERTAINTY_LABELS as CANONICAL_CERTAINTY_LABELS } from "../../../../shared/rules/labels.js";
export const CERTAINTY_LABELS: string[] = [...CANONICAL_CERTAINTY_LABELS].reverse();
export const CERTAINTY_SHORT = ["Not sure", "Leaning", "Pretty sure", "Certain"];
export const TIER_LABELS = [
  "Core Dogma",
  "Primary",
  "Secondary",
  "Tertiary",
  "Non-Essential",
] as const;
export const TIER_DESCRIPTIONS = [
  "Non-negotiable beliefs central to Christian orthodoxy",
  "Doctrines that define theological traditions",
  "Important beliefs that distinguish denominations",
  "Positions debated within denominations",
  "Matters of personal conviction or preference",
] as const;
export { tierPlate, tierWeight, type TierWeight } from "./_tier-weight.ts";
export const TOLERANCE_LABELS = [
  "None Valid",
  "None Valid for Fellowship",
  "One or a Few Valid",
  "Most Valid",
  "All Valid",
];
export const TOLERANCE_SHORT = ["None", "No fellowship", "1 or a few", "Most", "All"];
export const TOLERANCE_DESCRIPTIONS = [
  "No other option is valid; this is required for the Christian faith.",
  "No other option is valid for church fellowship, but some alternatives are still Christian.",
  "One or a few other options are valid, but require theological discernment.",
  "Most other options are valid, representing faithful in-house debate.",
  "Every other option is valid; this is purely personal preference.",
];
export const MAX_MULTI_SELECT = 3;