import {
  CERULEAN,
  GROUP_BASE,
  PALETTE,
  PUNCH,
  familyColor,
} from "./palette";
export const FAMILY_GROUPS: { category: string; families: string[] }[] = [
  {
    category: "Apostolic & Patristic",
    families: [
      "Apostolic & Pre-Nicene Christianity",
      "Early Jewish Christianity",
      "Ancient Gnostic Sects",
      "Early Nontrinitarian Movements",
      "Early Schismatic, Rigorist & Ascetic Movements",
      "Dualist Churches (Marcionite-Cathar Lineage)",
      "Nicene & Imperial Church (325-451)",
    ],
  },
  {
    category: "Eastern Christianity",
    families: [
      "Eastern Orthodox Churches",
      "Oriental Orthodox Churches",
      "Church of the East (Assyrian)",
      "Eastern Catholic Churches",
      "Mar Thoma Syrian Church",
    ],
  },
  {
    category: "Roman Catholicism & Western Medieval",
    families: [
      "Roman Catholic Church (Latin Rite)",
      "Traditionalist Catholic Movements",
      "Celtic Christianity (Historic)",
      "Independent Catholic & Orthodox Churches",
      "Proto-Reformation & Medieval Dissenters",
    ],
  },
  {
    category: "Reformation & Protestant",
    families: [
      "Russian Spiritual Christian & Sectarian Movements",
      "Lutheranism",
      "Reformed & Presbyterian Churches",
      "Anglicanism",
      "Anabaptism",
      "Baptist Churches",
      "Quakerism (Religious Society of Friends)",
      "Methodism & Wesleyan-Holiness",
    ],
  },
  {
    category: "Modern Renewal & Restorationist",
    families: [
      "Pentecostalism & Charismatic Churches",
      "Oneness Pentecostalism",
      "Restorationist (Stone-Campbell)",
      "Plymouth Brethren",
      "Seventh-day Adventism",
      "Latter-day Saints (Mormonism)",
      "Modern Evangelical & Independent Churches",
      "Progressive & Post-Evangelical Movements",
    ],
  },
  {
    category: "New Religious & Esoteric Movements",
    families: [
      "Jehovah's Witnesses",
      "Christadelphians",
      "Christian Science",
      "Swedenborgianism (New Church)",
      "Christian-Derived New Religious Movements",
      "Israelite Identity Movements",
      "Modern Esoteric & New Thought Movements",
      "Messianic Judaism",
      "Shakers (United Society of Believers)",
    ],
  },
  {
    category: "Independent & Global Movements",
    families: [
      "African Independent Churches",
      "New Apostolic Church",
      "Spiritual Baptists (Shouter Baptists)",
      "Unitarianism & Universalism",
      "Three-Self Patriotic Movement",
    ],
  },
];
export const GROUP_COLORS: Record<string, string> = {
  "Apostolic & Patristic": GROUP_BASE["Apostolic & Patristic"],
  "Eastern Christianity": GROUP_BASE["Eastern Christianity"],
  "Roman Catholicism & Western Medieval": GROUP_BASE["Roman Catholicism & Western Medieval"],
  "Reformation & Protestant": GROUP_BASE["Reformation & Protestant"],
  "Modern Renewal & Restorationist": GROUP_BASE["Modern Renewal & Restorationist"],
  "New Religious & Esoteric Movements": GROUP_BASE["New Religious & Esoteric Movements"],
  "Independent & Global Movements": GROUP_BASE["Independent & Global Movements"],
};
function buildFamilyColors(): Record<string, string> {
  const colors: Record<string, string> = {};
  FAMILY_GROUPS.forEach((group) => {
    group.families.forEach((family, index) => {
      colors[family] = familyColor(group.category, index);
    });
  });
  return colors;
}
export const FAMILY_COLORS: Record<string, string> = buildFamilyColors();
export const FAMILY_TO_GROUP: Record<string, string> = Object.fromEntries(
  FAMILY_GROUPS.flatMap((group) =>
    group.families.map((family) => [family, group.category])
  )
);
export const USER_MARKER_COLOR = PALETTE.punch;
export const USER_MARKER_RING = PALETTE.navy;
export const CHART_GRID_COLOR = CERULEAN[200];
export const CHART_AXIS_COLOR = CERULEAN[800];
export const CHART_REFERENCE_COLOR = PUNCH[700];
