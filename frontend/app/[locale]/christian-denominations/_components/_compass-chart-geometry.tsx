import {
    FAMILY_COLORS,
    FAMILY_GROUPS,
    GROUP_COLORS,
    FAMILY_TO_GROUP,
    USER_MARKER_COLOR,
    USER_MARKER_RING,
} from '../../../../lib/taxonomy';
import { INK } from '../../../../lib/palette';
export interface AxisOption {
    key: string;
    label: string;
    minLabel: string;
    maxLabel: string;
    invert?: boolean;
}
export const AXIS_OPTIONS: AxisOption[] = [
    { key: 'theol_cons_lib_avg', label: 'Theology: Progressive ↔ Orthodox', minLabel: 'Progressive', maxLabel: 'Orthodox' },
    { key: 'social_cons_lib_avg', label: 'Society: Liberal ↔ Conservative', minLabel: 'Liberal', maxLabel: 'Conservative' },
    { key: 'counter_pro_modern_avg', label: 'Culture: Accommodating ↔ Counter-Cultural', minLabel: 'Accommodating', maxLabel: 'Counter-Cultural' },
    { key: 'super_nat_avg', label: 'Worldview: Naturalistic ↔ Supernatural', minLabel: 'Naturalistic', maxLabel: 'Supernatural' },
    { key: 'cult_sep_eng_avg', label: 'Politics: Engaged ↔ Separatist', minLabel: 'Engaged', maxLabel: 'Separatist' },
    { key: 'cleric_egal_avg', label: 'Polity: Congregational ↔ Hierarchical', minLabel: 'Congregational', maxLabel: 'Hierarchical' },
    { key: 'div_hum_agency_avg', label: 'Salvation: Human Agency ↔ Divine Sovereignty', minLabel: 'Human Agency', maxLabel: 'Sovereignty' },
    { key: 'commun_indiv_avg', label: 'Focus: Individualist ↔ Communitarian', minLabel: 'Individualist', maxLabel: 'Communitarian' },
    { key: 'liturg_spont_avg', label: 'Worship: Spontaneous ↔ Liturgical', minLabel: 'Spontaneous', maxLabel: 'Liturgical' },
    { key: 'sacram_funct_avg', label: 'Sacraments: Symbolic ↔ Sacramental', minLabel: 'Symbolic', maxLabel: 'Sacramental' },
    { key: 'literal_crit_avg', label: 'Scripture: Critical ↔ Literal', minLabel: 'Critical', maxLabel: 'Literal' },
    { key: 'intellect_exper_avg', label: 'Practice: Experiential ↔ Intellectual', minLabel: 'Experiential', maxLabel: 'Intellectual' },
    { key: 'tolerance_score', label: 'Posture: Accepting ↔ Dogmatic', minLabel: 'Accepting', maxLabel: 'Dogmatic' },
    { key: 'certainty_score', label: 'Conviction: Unsure ↔ Certain', minLabel: 'Unsure', maxLabel: 'Certain', invert: true },
];
export interface CompassPoint {
    id: string;
    name: string;
    family: string;
    origin?: string | null;
    year?: string | number | null;
    description?: string | null;
    isUser: boolean;
    isFamily?: boolean;
    count?: number;
    is_active?: number | boolean | null;
    z?: number;
    [axis: string]: unknown;
}
export interface CustomDotProps {
    cx?: number;
    cy?: number;
    payload?: unknown;
    activeNodeName?: string;
    isMobile?: boolean;
    viewMode?: 'families' | 'denominations';
}
export const isCompassPoint = (value: unknown): value is CompassPoint =>
    typeof value === 'object' &&
    value !== null &&
    'id' in value && typeof value.id === 'string' &&
    'name' in value && typeof value.name === 'string';
const LEGACY_FAMILY_NAME_MAP: Record<string, string> = {
    'radical reformation & anabaptist': 'anabaptist',
    'eastern & regional catholicism': 'anti-sacerdotal primitivist',
    'independent sacramental & autocephalous': 'independent/liberal catholicism',
};
export const getFamilyKey = (family: string): string | null => {
    if (!family) return null;
    const normalize = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
    const normalizedInput = normalize(family);
    const legacyKey = LEGACY_FAMILY_NAME_MAP[family.toLowerCase().trim()];
    if (legacyKey) {
        const resolvedKey = Object.keys(FAMILY_COLORS).find(k => normalize(k) === normalize(legacyKey));
        if (resolvedKey) return resolvedKey;
    }
    const key = Object.keys(FAMILY_COLORS).find(k => normalize(k) === normalizedInput);
    if (key) return key;
    return Object.keys(FAMILY_COLORS)
        .find(k => normalizedInput.includes(normalize(k.split(' ')[0]))) ?? null;
};
export const getFamilyColor = (family: string, viewMode?: 'families' | 'denominations') => {
    const key = getFamilyKey(family);
    if (!key) return '#556a7e';
    if (viewMode === 'families') {
        const group = FAMILY_TO_GROUP[key];
        return group ? (GROUP_COLORS[group] || '#556a7e') : '#556a7e';
    }
    return FAMILY_COLORS[key] || '#556a7e';
};
export const familyShapeIndex = (family: string, viewMode?: 'families' | 'denominations'): number => {
    const key = getFamilyKey(family);
    const group =
        viewMode === 'families' && key
            ? FAMILY_TO_GROUP[key]
            : key && FAMILY_TO_GROUP[key]
              ? FAMILY_TO_GROUP[key]
              : GROUP_COLORS[family] !== undefined
                ? family
                : undefined;
    const index = group ? FAMILY_GROUPS.findIndex((entry) => entry.category === group) : -1;
    return index >= 0 ? index : 0;
};
const polygonPoints = (count: number, cx: number, cy: number, r: number, start = -90) =>
    Array.from({ length: count }, (_, i) => {
        const angle = ((start + (360 / count) * i) * Math.PI) / 180;
        return `${cx + r * Math.cos(angle)},${cy + r * Math.sin(angle)}`;
    }).join(' ');
function CompassMark({
    shape, cx, cy, r, fill, stroke, strokeWidth, opacity,
}: {
    shape: number; cx: number; cy: number; r: number; fill: string;
    stroke: string; strokeWidth: number; opacity: number;
}) {
    const common = {
        fill, stroke, strokeWidth, fillOpacity: opacity,
        style: { transition: 'fill-opacity 0.2s ease' },
    };
    switch (shape) {
        case 1:
            return <rect x={cx - r * 0.92} y={cy - r * 0.92} width={r * 1.84} height={r * 1.84} rx={0.8} {...common} />;
        case 2:
            return <polygon points={polygonPoints(3, cx, cy, r)} {...common} />;
        case 3:
            return <polygon points={polygonPoints(4, cx, cy, r * 1.15)} {...common} />;
        case 4:
            return <polygon points={polygonPoints(5, cx, cy, r * 1.05)} {...common} />;
        case 5:
            return <polygon points={polygonPoints(6, cx, cy, r * 1.05, -60)} {...common} />;
        case 6: {
            const arm = r * 0.36;
            return (
                <polygon
                    points={`${cx - arm},${cy - r} ${cx + arm},${cy - r} ${cx + arm},${cy - arm} ${cx + r},${cy - arm} ${cx + r},${cy + arm} ${cx + arm},${cy + arm} ${cx + arm},${cy + r} ${cx - arm},${cy + r} ${cx - arm},${cy + arm} ${cx - r},${cy + arm} ${cx - r},${cy - arm} ${cx - arm},${cy - arm}`}
                    {...common}
                />
            );
        }
        default:
            return <circle cx={cx} cy={cy} r={r} {...common} />;
    }
}
export function FamilyShapeGlyph({ shape, color, size = 12 }: { shape: number; color: string; size?: number }) {
    return (
        <svg width={size} height={size} viewBox="0 0 12 12" aria-hidden="true" className="shrink-0">
            <CompassMark shape={shape} cx={6} cy={6} r={4.6} fill={color} stroke="none" strokeWidth={0} opacity={1} />
        </svg>
    );
}
export const CustomDot = (props: CustomDotProps) => {
    const { cx, cy, payload, activeNodeName, isMobile, viewMode } = props;
    if (!cx || !cy) return null;
    if (!isCompassPoint(payload)) return null;
    const isUser = payload.isUser;
    const isActive = activeNodeName === payload.name;
    const scale = isMobile ? 0.65 : 1;
    let r = 5 * scale;
    if (isUser) r = (isActive ? 10 : 8) * scale;
    else if (payload.isFamily) r = (isActive ? 9 : 7) * scale;
    else r = (isActive ? 7 : 5) * scale;
    const fill = isUser ? USER_MARKER_COLOR : getFamilyColor(payload.family, viewMode);
    const stroke = isUser ? USER_MARKER_RING : (isActive ? INK.base : '#ffffff');
    const strokeWidth = isUser ? 2.5 : (isActive ? 2 : 1);
    const opacity = isUser ? 1 : (isActive ? 1 : 0.75);
    return (
        <g style={{ cursor: 'pointer' }}>
            <title>{isUser ? "You" : payload.isFamily ? `${payload.name} family` : payload.name}</title>
            {isUser && (
                <circle
                    cx={cx} cy={cy} r={r + 4}
                    className="halo-breathe"
                    fill="none" stroke={USER_MARKER_COLOR} strokeWidth={1.5} opacity={0.35}
                />
            )}
            {isUser ? (
                <circle
                    cx={cx} cy={cy} r={r}
                    fill={fill} stroke={stroke} strokeWidth={strokeWidth} fillOpacity={opacity}
                    style={{ transition: 'fill-opacity 0.2s ease' }}
                />
            ) : (
                <CompassMark
                    shape={familyShapeIndex(payload.family, viewMode)}
                    cx={cx} cy={cy} r={r} fill={fill} stroke={stroke} strokeWidth={strokeWidth} opacity={opacity}
                />
            )}
        </g>
    );
};
