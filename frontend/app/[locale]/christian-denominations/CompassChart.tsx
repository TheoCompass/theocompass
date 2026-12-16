'use client';
import { useState, useEffect, useMemo } from 'react';
import { ScatterChart, Scatter, XAxis, YAxis, ZAxis, CartesianGrid, ResponsiveContainer, ReferenceArea, ReferenceLine } from 'recharts';
import { FAMILY_COLORS, FAMILY_GROUPS, GROUP_COLORS, FAMILY_TO_GROUP, USER_MARKER_COLOR, USER_MARKER_RING } from '../../../lib/taxonomy';
import { INK } from '../../../lib/palette';
import { Heading } from '../_components/_Heading';
import type { RankedFamily } from './_helpers';
import type { DenominationMatch } from './_types';
import type { CoordinateRow } from '../../../lib/api-types';
import { quickCoordinateRows, type FamilyMetaMap } from '../../../lib/compass-data';

const AXIS_OPTIONS = [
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

/**
 * The pair the compass opens on when nobody has chosen one.
 *
 * Exported because the results page owns the selection (so the exported report
 * can be printed with the same axes as the chart on screen) and still needs to
 * know what "untouched" means.
 */
export const DEFAULT_X_AXIS = 'theol_cons_lib_avg';
export const DEFAULT_Y_AXIS = 'liturg_spont_avg';

/** A point plotted on the compass: a tradition, a family average, or the user. */
interface CompassPoint {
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

/** A deduplicated tradition while its duplicate rows are being averaged. */
interface AccumulatedPoint extends CompassPoint {
    sums: Record<string, number>;
    count: number;
}

/** A family centroid while its members are being aggregated. */
interface FamilyAccumulator extends CompassPoint {
    isFamily: true;
    count: number;
    sums: Record<string, number>;
    values: Record<string, number[]>;
}

interface CustomDotProps {
    cx?: number;
    cy?: number;
    payload?: unknown;
    activeNodeName?: string;
    isMobile?: boolean;
    viewMode?: 'families' | 'denominations';
}

const isCompassPoint = (value: unknown): value is CompassPoint =>
    typeof value === 'object' &&
    value !== null &&
    'id' in value && typeof value.id === 'string' &&
    'name' in value && typeof value.name === 'string';

// Transitional shim: maps old D1 family_name values → new taxonomy keys
// Remove this after the Beta D1 re-seed in Phase 2
const LEGACY_FAMILY_NAME_MAP: Record<string, string> = {
    'radical reformation & anabaptist': 'anabaptist',
    'eastern & regional catholicism':   'anti-sacerdotal primitivist',
    'independent sacramental & autocephalous': 'independent/liberal catholicism',
};

const getFamilyKey = (family: string): string | null => {
    if (!family) return null;
    const normalize = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
    const normalizedInput = normalize(family);

    // Check legacy name shim first (transitional — remove after D1 re-seed)
    const legacyKey = LEGACY_FAMILY_NAME_MAP[family.toLowerCase().trim()];
    if (legacyKey) {
        const resolvedKey = Object.keys(FAMILY_COLORS).find(
            k => normalize(k) === normalize(legacyKey)
        );
        if (resolvedKey) return resolvedKey;
    }

    const key = Object.keys(FAMILY_COLORS).find(k => normalize(k) === normalizedInput);
    if (key) return key;

    const fallbackKey = Object.keys(FAMILY_COLORS).find(k => normalizedInput.includes(normalize(k.split(' ')[0])));
    return fallbackKey ?? null;
};

const getFamilyColor = (family: string, viewMode?: 'families' | 'denominations') => {
    const key = getFamilyKey(family);
    if (!key) return '#556a7e';
    if (viewMode === 'families') {
        const group = FAMILY_TO_GROUP[key];
        return group ? (GROUP_COLORS[group] || '#556a7e') : '#556a7e';
    }
    return FAMILY_COLORS[key] || '#556a7e';
};

/**
 * Shape is the second channel next to hue, so the seven family groups remain
 * distinguishable when colour alone is hard to tell apart: circle, square,
 * triangle, diamond, pentagon, hexagon, cross.
 */
const familyShapeIndex = (family: string, viewMode?: 'families' | 'denominations'): number => {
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

function FamilyShapeGlyph({ shape, color, size = 12 }: { shape: number; color: string; size?: number }) {
    return (
        <svg width={size} height={size} viewBox="0 0 12 12" aria-hidden="true" className="shrink-0">
            <CompassMark shape={shape} cx={6} cy={6} r={4.6} fill={color} stroke="none" strokeWidth={0} opacity={1} />
        </svg>
    );
}

const CustomDot = (props: CustomDotProps) => {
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

    // The user is the only Punch Red mark on the chart, ringed in navy so it
    // stays legible even where a Charismatic family is also red.
    const fill = isUser ? USER_MARKER_COLOR : getFamilyColor(payload.family, viewMode);
    const stroke = isUser ? USER_MARKER_RING : (isActive ? INK.base : '#ffffff');
    const strokeWidth = isUser ? 2.5 : (isActive ? 2 : 1);
    const opacity = isUser ? 1 : (isActive ? 1 : 0.75);

    // Every plotted mark is clickable — a tradition dot pins the same reading a
    // family dot does — so the whole chart takes the hand.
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

/**
 * There is no hover tooltip any more.
 *
 * It used to be a 300px panel floating over the plot: on a phone that was most
 * of the chart, and on a desktop it hid the node you were trying to look at.
 * Every node's details now land in one detail card under the plot — hovering
 * previews it, tapping pins it — so the same information arrives at every
 * screen size, in the same place, without covering the data.
 */

interface CompassProps {
    userCoords: Record<string, number>;
    userTolerance: number;
    userCertainty?: number;
    isExport?: boolean;
    selectedMode?: string | null;
    familyMatches?: RankedFamily[];
    displayFamilies?: boolean;
    matches?: DenominationMatch[];
    showRings?: boolean;
    showTrails?: boolean;
    onToggleRings?: () => void;
    onToggleTrails?: () => void;
    hideInactive?: boolean;
    /**
     * The landscape, loaded once by the results page. `null` means the one
     * shared request has not settled yet; an empty list means it failed, which
     * is the same pair of states this chart used to own itself. Every chart
     * instance (live compass, hidden export card) reads from these props, so
     * the page makes one `/api/coordinates` and one `/api/families` request
     * no matter how many copies mount or which tab is open.
     */
    coordinateRows: CoordinateRow[] | null;
    familyMeta: FamilyMetaMap;
    /** When true the component drops its own outer card (the panel supplies it). */
    embedded?: boolean;
    /**
     * The axis pair, owned by the caller when supplied.
     *
     * The exported report draws a second, off-screen copy of this chart from the
     * same inputs. Left to its own state that copy opened on the default pair
     * (Theology x Worship) no matter which axes the reader had picked, so the PNG
     * and the screen disagreed. Lifting the selection to the results page keeps
     * the two in step -- and, as a bonus, keeps it across tab switches, which
     * unmount this component.
     */
    xAxis?: string;
    yAxis?: string;
    onSetXAxis?: (key: string) => void;
    onSetYAxis?: (key: string) => void;
}

export default function CompassChart({ userCoords, userTolerance, userCertainty = 50, isExport = false, selectedMode = 'quick', familyMatches = [], hideInactive = false, embedded = false, coordinateRows, familyMeta, xAxis: xAxisProp, yAxis: yAxisProp, onSetXAxis, onSetYAxis }: CompassProps) {
    const familyMetaMap = familyMeta;
    const rawMapData = useMemo(() => quickCoordinateRows(coordinateRows ?? []), [coordinateRows]);
    const loading = coordinateRows === null;
    const [viewMode, setViewMode] = useState<'families' | 'denominations'>('denominations');
    
    // Uncontrolled fallback: only used when no caller supplies the axes.
    const [fallbackXAxis, setFallbackXAxis] = useState(DEFAULT_X_AXIS);
    const [fallbackYAxis, setFallbackYAxis] = useState(DEFAULT_Y_AXIS);
    const xAxis = xAxisProp ?? fallbackXAxis;
    const yAxis = yAxisProp ?? fallbackYAxis;
    const setXAxis = onSetXAxis ?? setFallbackXAxis;
    const setYAxis = onSetYAxis ?? setFallbackYAxis;

    const [hoveredNode, setHoveredNode] = useState<CompassPoint | null>(null);
    const [lockedNode, setLockedNode] = useState<CompassPoint | null>(null);
    const activeNode = lockedNode || hoveredNode;

    const [selectedFamilies, setSelectedFamilies] = useState<string[]>([]);
    const [expandedGroups, setExpandedGroups] = useState<string[]>([]);
    const [isMobile, setIsMobile] = useState(false);
    const [showList, setShowList] = useState(false);

    /**
     * Phone spacing and shrunken dots are for the live chart only.
     *
     * The export frame is 960px wide whatever device lays it out, so a phone
     * capture was drawing the small-plot version of a wide plot: dots at 65% and
     * a 14px margin around a 440px-tall chart, inside the PNG. The `sm:`
     * variants on the pole labels below make the same mistake - a breakpoint is
     * the viewport, not the frame - so those take the wide-screen value outright
     * when `isExport`. The card's own `md:` padding, the header's `md:` row and
     * the axis pills' `md:w-auto` were the same bug and are fixed the same way,
     * which is also what keeps the captured frame's height equal to the height
     * the panel laid out: the crop used to be taken from the page.
     */
    const compact = isMobile && !isExport;

    useEffect(() => {
        const check = () => setIsMobile(window.innerWidth < 640);
        check();
        window.addEventListener('resize', check);
        return () => window.removeEventListener('resize', check);
    }, []);

    // Switching between families and traditions clears the incidental chart
    // state (hover, pinned node, selected groups) in the same event that
    // switches the mode, instead of in an effect after a wasted render.
    const changeViewMode = (next: 'families' | 'denominations') => {
        if (next === viewMode) return;
        setViewMode(next);
        setHoveredNode(null);
        setLockedNode(null);
        setSelectedFamilies([]);
    };

    const chartData = useMemo(() => {
        if (!rawMapData.length) return [];

        // Step 1: Format raw API rows
        // Use denomination_id as the canonical identity key, name is display-only
        const formattedData: CompassPoint[] = rawMapData.map((coordRow) => ({
            ...coordRow,
            // FIXED: use denomination_id as the unique key, not name
            id:     coordRow.denomination_id,
            name:   coordRow.name ?? coordRow.denomination_id,
            family: coordRow.family ?? 'Unknown',
            origin: coordRow.region_origin ?? coordRow.origin ?? '',
            year:   coordRow.founded_year  ?? coordRow.year   ?? '',
            isUser: false,
        }));

        // Step 2: Deduplicate by denomination_id (not name)
        // API should return 1 row per denom for the requested mode, but guard anyway
        const mergedMap = new Map<string, AccumulatedPoint>();
        formattedData.forEach((item) => {
            const key = item.id; // FIXED: was item.name
            const existing = mergedMap.get(key);
            if (existing) {
                // If duplicates exist, average their axis values
                existing.count += 1; // FIXED: count once per duplicate row, not per axis
                AXIS_OPTIONS.forEach(axis => {
                    if (item[axis.key] !== undefined && item[axis.key] !== null) {
                        existing.sums[axis.key] = (existing.sums[axis.key] ?? 0) + Number(item[axis.key]);
                    }
                });
            } else {
                const initialSums: Record<string, number> = {};
                AXIS_OPTIONS.forEach(axis => {
                    if (item[axis.key] !== undefined && item[axis.key] !== null) {
                        initialSums[axis.key] = Number(item[axis.key]);
                    }
                });
                mergedMap.set(key, { ...item, sums: initialSums, count: 1 });
            }
        });

        const cleanData = Array.from(mergedMap.values()).map((item) => {
            const averagedItem: CompassPoint = { ...item };
            AXIS_OPTIONS.forEach(axis => {
                if (item.sums[axis.key] !== undefined) {
                    averagedItem[axis.key] = item.sums[axis.key] / item.count;
                }
            });
            delete averagedItem.sums;
            delete averagedItem.count;
            averagedItem.z = 100;
            return averagedItem;
        });

        // 0.5 Filter: optionally hide inactive / historical traditions from the map
        const visibleData = hideInactive
            ? cleanData.filter((d) => d.is_active === 1 || d.is_active === true)
            : cleanData;

        if (process.env.NODE_ENV === 'development') {
            console.log(`[TheoCompass] cleanData: ${cleanData.length} denominations across ${new Set(cleanData.map((d) => d.family)).size} families`);
        }

        // Step 3: Build family centroids OR use individual dots
        let finalBackgroundData: CompassPoint[] = visibleData;

        if (viewMode === 'families') {
            const familyGroups = new Map<string, FamilyAccumulator>();

            visibleData.forEach((item) => {
                const fam = item.family ?? 'Unknown';
                let group = familyGroups.get(fam);
                if (!group) {
                    group = {
                        ...item,
                        name: fam,
                        isFamily: true,
                        count: 0,
                        sums: {},
                        values: {},
                    };
                    familyGroups.set(fam, group);
                }
                group.count += 1;
                AXIS_OPTIONS.forEach(opt => {
                    if (item[opt.key] !== undefined && item[opt.key] !== null) {
                        const val = Number(item[opt.key]);
                        group.sums[opt.key] = (group.sums[opt.key] ?? 0) + val;
                        if (!group.values[opt.key]) group.values[opt.key] = [];
                        group.values[opt.key].push(val);
                    }
                });
            });

            finalBackgroundData = Array.from(familyGroups.values()).map((group) => {
                const averaged: CompassPoint = { ...group };
                AXIS_OPTIONS.forEach(opt => {
                    if (group.sums[opt.key] !== undefined) {
                        averaged[opt.key] = group.sums[opt.key] / group.count;
                        const vals = group.values[opt.key];
                        averaged[`${opt.key}Min`] = Math.min(...vals);
                        averaged[`${opt.key}Max`] = Math.max(...vals);
                    }
                });
                delete averaged.sums;
                delete averaged.values;
                averaged.z = 150;
                return averaged;
            });
        }

        // Step 4: Add user point
        // Map from chart's underscore-separated keys (e.g. "theol_cons_lib") to API underscore-stripped keys (e.g. "theolconslib")
        const CHART_KEY_TO_API_KEY: Record<string, string> = {
            'theol_cons_lib':     'theolconslib',
            'social_cons_lib':    'socialconslib',
            'counter_pro_modern': 'counterpromodern',
            'super_nat':          'supernat',
            'cult_sep_eng':       'cultsepeng',
            'cleric_egal':        'clericegal',
            'div_hum_agency':     'divhumagency',
            'commun_indiv':       'communindiv',
            'liturg_spont':       'liturgspont',
            'sacram_funct':       'sacramfunct',
            'literal_crit':       'literalcrit',
            'intellect_exper':    'intellectexper',
        };
        const userPoint: CompassPoint = {
            id: 'USER',
            name: 'You Are Here',
            family: 'Your Profile',
            isUser: true,
            z: 200,
            ...AXIS_OPTIONS.reduce((acc, opt) => {
                // Meta-axes (tolerance/certainty) are served as separate scalars and
                // are not part of userCoords.
                const metaAxisValues: Record<string, number> = {
                    tolerance_score: userTolerance,
                    certainty_score: userCertainty,
                };
                if (opt.key in metaAxisValues) {
                    acc[opt.key] = metaAxisValues[opt.key];
                    return acc;
                }
                const chartKey = opt.key.replace(/_avg$/, '');
                // Try chart key directly first, then the API underscore-stripped version
                const value = userCoords[chartKey] ?? userCoords[CHART_KEY_TO_API_KEY[chartKey]] ?? 50;
                acc[opt.key] = value;
                return acc;
            }, {} as Record<string, number>),
        };

        const compiledData = [...finalBackgroundData, userPoint];

        // Step 5: Apply family filter in denominations mode
        if (viewMode === 'denominations' && selectedFamilies.length > 0) {
            return compiledData.filter(d => d.isUser || selectedFamilies.includes(getFamilyKey(d.family) || ''));
        }
        return compiledData;

    }, [rawMapData, viewMode, userCoords, userTolerance, userCertainty, selectedFamilies, hideInactive]);

    const xObj = AXIS_OPTIONS.find(o => o.key === xAxis);
    const yObj = AXIS_OPTIONS.find(o => o.key === yAxis);

    // Every axis is reversed so that a high value plots on the left, which is where
    // minLabel is drawn (e.g. Theol 95 = Unitarian = "Progressive" on the left).
    // Certainty is the exception: its affirmative pole ("Certain") is a HIGH value,
    // so reversing it would strand the dots opposite their label. Axes flagged
    // `invert` therefore plot unreversed, putting "Certain" and its dots on the right.
    const xReversed = !xObj?.invert;
    const yReversed = !yObj?.invert;

    const rawX = xAxis.replace('_avg', '');
    const rawY = yAxis.replace('_avg', '');
    const topFamily = familyMatches?.[0];
    const listPoints = [...chartData]
        .filter((point) => !point.isUser)
        .sort((left, right) => left.name.localeCompare(right.name));

    const familyXBounds = topFamily?.coordinates?.[rawX];
    const familyYBounds = topFamily?.coordinates?.[rawY];
    const hasFamilyBounds = selectedMode === 'quick' && Boolean(familyXBounds && familyYBounds);
    // The box is context, not a selection: it used to disappear the moment a
    // family was hovered (which is also what made an orange square flicker on
    // top of the plot). It stays put now.
    const showDefaultBounds = Boolean(hasFamilyBounds);

    const toggleLegendFilter = (familyName: string) => {
        if (viewMode !== 'denominations') return;
        setSelectedFamilies(prev => 
            prev.includes(familyName) ? prev.filter(f => f !== familyName) : [...prev, familyName]
        );
    };

    if (loading) {
        return <div className="p-10 text-center text-ink-muted animate-pulse">Loading Theological Landscape...</div>;
    }

    // Guard: if the coordinates API returned no rows, show an explicit message
    // instead of a blank chart (e.g. stale local D1 / API error).
    if (rawMapData.length === 0) {
        return (
            <div className="p-10 text-center text-ink-muted">
                Could not load the theological landscape. Please check your connection and try again.
            </div>
        );
    }

    return (
        <div className={`card ${isExport ? "p-6" : "p-4 md:p-6"} ${embedded ? "" : "mt-8"}`}>
            <div className={`flex justify-between mb-6 gap-4 border-b border-rule pb-6 ${isExport ? "flex-row items-center" : "flex-col md:flex-row items-start md:items-center"}`}>
                <div>
                    {/* The panel owns the title when embedded: `CompassPanel`
                        already prints an h2 with these exact words, so the
                        chart's own h3 reproduced it 24px lower at the same
                        28px size. Standalone (and in the export card) the
                        chart still names itself. */}
                    <div className={`flex flex-wrap items-center gap-2 md:gap-4${embedded ? "" : " mb-2"}`}>
                        {!embedded && (
                            <Heading level={3} size="heading" className="text-ink">Theological compass</Heading>
                        )}
                        {!isExport && (
                            <div className="flex overflow-hidden rounded-card border border-rule-strong">
                                <button 
                                    onClick={() => changeViewMode('families')}
                                    aria-pressed={viewMode === 'families'}
                                    className={`min-h-[44px] px-3 py-2 text-control font-medium transition-colors ${viewMode === 'families' ? 'bg-cerulean-900 text-white' : 'text-ink-muted hover:bg-cerulean-50 hover:text-ink'}`}
                                >
                                    Families
                                </button>
                                <button 
                                    onClick={() => changeViewMode('denominations')}
                                    aria-pressed={viewMode === 'denominations'}
                                    className={`min-h-[44px] px-3 py-2 text-control font-medium transition-colors ${viewMode === 'denominations' ? 'bg-cerulean-900 text-white' : 'text-ink-muted hover:bg-cerulean-50 hover:text-ink'}`}
                                >
                                    Traditions
                                </button>
                            </div>
                        )}
                        {!isExport && isMobile && (
                            <button
                                type="button"
                                onClick={() => setShowList((open) => !open)}
                                aria-pressed={showList}
                                className={`min-h-[44px] rounded-card border px-3 py-2 text-control font-medium transition-colors ${showList ? 'border-cerulean-900 bg-cerulean-900 text-white' : 'border-rule-strong text-ink-muted hover:bg-cerulean-50 hover:text-ink'}`}
                            >
                                {showList ? 'View chart' : 'View as list'}
                            </button>
                        )}
                    </div>
                </div>

                {!isExport ? (
                    <div className="flex w-full flex-col gap-2 md:w-auto">
                        <label className="flex flex-col items-start gap-1 md:flex-row md:items-center md:gap-2">
                            <span className="meta whitespace-nowrap md:w-12 md:shrink-0">Y-axis</span>
                            <select className="field w-full bg-paper-raised px-2 py-1.5 text-control text-ink md:w-64" value={yAxis} onChange={(e) => setYAxis(e.target.value)}>
                                {AXIS_OPTIONS.map(opt => <option key={opt.key} value={opt.key}>{opt.label}</option>)}
                            </select>
                        </label>
                        <label className="flex flex-col items-start gap-1 md:flex-row md:items-center md:gap-2">
                            <span className="meta whitespace-nowrap md:w-12 md:shrink-0">X-axis</span>
                            <select className="field w-full bg-paper-raised px-2 py-1.5 text-control text-ink md:w-64" value={xAxis} onChange={(e) => setXAxis(e.target.value)}>
                                {AXIS_OPTIONS.map(opt => <option key={opt.key} value={opt.key}>{opt.label}</option>)}
                            </select>
                        </label>
                    </div>
                ) : (
                    <div className="flex w-auto flex-col gap-2">
                        <div className="flex items-center justify-between gap-3">
                            <span className="meta w-14 shrink-0">Y-axis</span>
                            <span className="card max-w-[280px] truncate px-3 py-2 text-control font-semibold text-ink">
                                {yObj?.label || 'Loading...'}
                            </span>
                        </div>
                        <div className="flex items-center justify-between gap-3">
                            <span className="meta w-14 shrink-0">X-axis</span>
                            <span className="card max-w-[280px] truncate px-3 py-2 text-control font-semibold text-ink">
                                {xObj?.label || 'Loading...'}
                            </span>
                        </div>
                    </div>
                )}
            </div>

            {isMobile && showList && !isExport ? (
                <div className="mx-auto w-full max-w-[54rem] rounded-t-card border border-rule bg-paper-raised">
                    <p className="meta border-b border-rule px-3 py-2">
                        {listPoints.length} {viewMode === 'families' ? 'families' : 'traditions'} · sorted by name
                    </p>
                    <ul className="max-h-[18rem] overflow-y-auto">
                        {listPoints.map((point) => (
                            <li key={point.id} className="border-b border-rule last:border-b-0">
                                <button
                                    type="button"
                                    onClick={() => setLockedNode(point)}
                                    className={`flex min-h-[44px] w-full items-center gap-2.5 px-3 py-2 text-left transition-colors hover:bg-muted-soft ${lockedNode?.id === point.id ? 'bg-cerulean-50' : ''}`}
                                >
                                    <FamilyShapeGlyph
                                        shape={familyShapeIndex(point.family, viewMode)}
                                        color={getFamilyColor(point.family, viewMode)}
                                    />
                                    <span className="min-w-0 flex-1 break-words text-control font-medium text-ink">
                                        {point.name}
                                    </span>
                                    <span className="num shrink-0 text-meta text-ink-muted" aria-label={`${xObj?.label} ${Number(point[xAxis] ?? 0).toFixed(0)}, ${yObj?.label} ${Number(point[yAxis] ?? 0).toFixed(0)}`}>
                                        X {Number(point[xAxis] ?? 0).toFixed(0)} · Y {Number(point[yAxis] ?? 0).toFixed(0)}
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ul>
                </div>
            ) : (
            <div className={isExport
                ? 'well chart-grid relative w-full overflow-hidden'
                : 'chart-grid relative mx-auto h-[18rem] w-full max-w-[54rem] overflow-hidden rounded-t-card border border-rule bg-paper sm:h-[22rem] md:h-[26rem]'}>
                {/* Adaptive, not square. A fixed square wasted the width of a wide
                    panel and forced a tall, thin window on a phone; the height
                    now steps with the breakpoint. The detail card below is given
                    the identical max-width, so the two always line up. */}
                <ResponsiveContainer width="100%" height={isExport ? 440 : '100%'}>
                    <ScatterChart 
                        margin={compact ? { top: 14, right: 8, bottom: 14, left: 8 } : { top: 22, right: 16, bottom: 16, left: 16 }}
                        onClick={() => {
                            if (lockedNode) setLockedNode(null);
                        }}
                    >
                        <CartesianGrid strokeDasharray="2 4" stroke="#d7e3e0" />
                        <XAxis type="number" dataKey={xAxis} domain={[0, 100]} reversed={xReversed} hide />
                        <YAxis type="number" dataKey={yAxis} domain={[0, 100]} reversed={yReversed} hide />
                        <ZAxis type="number" dataKey="z" range={[60, 400]} />
                        {showDefaultBounds && familyXBounds && familyYBounds && (
                            <ReferenceArea 
                                x1={familyXBounds.min} x2={familyXBounds.max}
                                y1={familyYBounds.min} y2={familyYBounds.max}
                                fillOpacity={0.10} fill="#457b9d" stroke="#457b9d" strokeOpacity={0.3} strokeDasharray="3 3"
                            />
                        )}

                        <ReferenceLine x={50} stroke="#b6c9cb" strokeWidth={1.5} strokeDasharray="4 4" />
                        <ReferenceLine y={50} stroke="#b6c9cb" strokeWidth={1.5} strokeDasharray="4 4" />
                        
                        <Scatter 
                            data={chartData} 
                            shape={(props) => <CustomDot {...props} activeNodeName={activeNode?.name} isMobile={compact} viewMode={viewMode} />} 
                            isAnimationActive={false}
                            onMouseEnter={(data) => {
                                if (isCompassPoint(data?.payload)) setHoveredNode(data.payload);
                            }}
                            onMouseLeave={() => setHoveredNode(null)}
                            onClick={(data, index, event) => {
                                event.stopPropagation();
                                if (isCompassPoint(data?.payload)) {
                                    setLockedNode(lockedNode?.name === data.payload.name ? null : data.payload);
                                }
                            }}
                        />
                    </ScatterChart>
                </ResponsiveContainer>

                <div className={`absolute caps text-micro font-semibold text-ink-muted bg-paper-raised/70 pointer-events-none ${isExport ? 'bottom-1 left-2 px-1' : 'bottom-0.5 left-1 px-0.5 sm:bottom-1 sm:left-2 sm:px-1'}`}>{xObj?.minLabel}</div>
                <div className={`absolute caps text-micro font-semibold text-ink-muted bg-paper-raised/70 pointer-events-none ${isExport ? 'bottom-1 right-2 px-1' : 'bottom-0.5 right-1 px-0.5 sm:bottom-1 sm:right-2 sm:px-1'}`}>{xObj?.maxLabel}</div>
                <div className={`absolute top-1/4 left-2 -translate-x-1/2 -translate-y-1/2 -rotate-90 whitespace-nowrap caps text-micro font-semibold text-ink-muted bg-paper-raised/70 pointer-events-none ${isExport ? 'px-1' : 'px-0.5 sm:px-1'}`}>{yObj?.maxLabel}</div>
                <div className={`absolute top-3/4 left-2 -translate-x-1/2 -translate-y-1/2 -rotate-90 whitespace-nowrap caps text-micro font-semibold text-ink-muted bg-paper-raised/70 pointer-events-none ${isExport ? 'px-1' : 'px-0.5 sm:px-1'}`}>{yObj?.minLabel}</div>
            </div>
            )}

            {/* One card, every screen size, and always exactly as wide as the
                plot above it. Touch has no hover, and a floating panel covered
                the plot on a desktop; hovering previews here and tapping pins
                it. The height is a floor, not a cap: a long tradition
                description used to be clamped to three lines on a phone. */}
            {!isExport && (
                <div
                    key={activeNode?.name ?? 'empty'}
                    className="mx-auto min-h-[5.5rem] w-full max-w-[54rem] animate-fade-in rounded-b-card border-x border-b border-rule bg-paper-raised p-3 sm:min-h-[7rem] sm:p-3.5"
                >
                    {activeNode ? (
                        <>
                            <div className="flex items-start justify-between gap-2">
                                <p className="min-w-0 break-words text-control font-semibold leading-tight text-ink">
                                    {activeNode.name}
                                    {lockedNode && (
                                        <span className="ml-1.5 align-middle meta">
                                            pinned
                                        </span>
                                    )}
                                </p>
                                {lockedNode && (
                                    <button
                                        type="button"
                                        onClick={() => setLockedNode(null)}
                                        aria-label="Close details"
                                        className="shrink-0 rounded-card border border-rule px-2 py-1 text-control text-ink-muted"
                                    >
                                        Close
                                    </button>
                                )}
                            </div>
                            <p className="mt-0.5 text-meta text-ink-muted">
                                {activeNode.isUser
                                    ? 'Your calculated position'
                                    : activeNode.isFamily
                                    ? `Family average of ${activeNode.count} traditions`
                                    : `${activeNode.family} family`}
                            </p>
                            {(activeNode.isFamily ? familyMetaMap[activeNode.name]?.desc : activeNode.description) && (
                                <p className="mt-1.5 break-words text-body leading-relaxed text-ink-soft">
                                    {activeNode.isFamily ? familyMetaMap[activeNode.name]?.desc : activeNode.description}
                                </p>
                            )}
                            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-rule pt-2 text-meta text-ink-muted">
                                <span>{Number(activeNode[xAxis] ?? 0).toFixed(0)} / {Number(activeNode[yAxis] ?? 0).toFixed(0)}</span>
                                {(activeNode.isFamily ? familyMetaMap[activeNode.name]?.region : activeNode.origin) && (
                                    <span>{activeNode.isFamily ? familyMetaMap[activeNode.name]?.region : activeNode.origin}</span>
                                )}
                                {(activeNode.isFamily ? familyMetaMap[activeNode.name]?.century : activeNode.year) && (
                                    <span>{activeNode.isFamily ? familyMetaMap[activeNode.name]?.century : activeNode.year}</span>
                                )}
                            </div>
                        </>
                    ) : (
                        <p className="text-meta leading-relaxed text-ink-muted">
                            Tap a tradition to see its details.
                        </p>
                    )}
                </div>
            )}

            <div className="mt-8 border-t border-rule pt-6">
                
                <div className="mb-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5">
                    <span className="flex items-center gap-1.5 text-meta font-semibold text-ink">
                        <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full border-2 border-ink bg-punch" />
                        You
                    </span>
                </div>

                {viewMode === 'families' || isExport ? (
                    <div className="flex items-center justify-center gap-x-5 gap-y-2 flex-wrap max-w-2xl mx-auto">
                        {FAMILY_GROUPS.map((group, groupIndex) => {
                            const groupColor = GROUP_COLORS[group.category] || '#556a7e';
                            return (
                                <span key={group.category} className="flex items-center gap-1.5 text-meta font-medium text-ink-soft whitespace-nowrap">
                                    <FamilyShapeGlyph shape={groupIndex} color={groupColor} />
                                    {group.category}
                                </span>
                            );
                        })}
                    </div>
                ) : (
                    <div className="mx-auto max-w-2xl space-y-1">
                        {FAMILY_GROUPS.map((group, groupIndex) => {
                            const groupKey = group.category;
                            const groupColor = GROUP_COLORS[group.category] || '#556a7e';
                            const isExpanded = expandedGroups.includes(groupKey) || isExport;
                            const allFamiliesSelected = selectedFamilies.length === 0 || group.families.some(f => selectedFamilies.includes(f));
                            
                            return (
                                <div key={groupKey} className="overflow-hidden card">
                                    <button
                                        aria-expanded={isExpanded}
                                        onClick={() => {
                                            if (!isExport) {
                                                setExpandedGroups(prev => prev.includes(groupKey) ? prev.filter(g => g !== groupKey) : [...prev, groupKey]);
                                            }
                                        }}
                                        className={`flex min-h-[44px] w-full items-center justify-between px-2.5 py-2 text-control font-semibold transition-colors ${allFamiliesSelected ? 'text-ink hover:bg-muted-soft' : 'text-ink-muted'} `}
                                    >
                                        <span className="flex items-center gap-2">
                                            <svg className={`w-3 h-3 transition-transform ${isExpanded ? 'rotate-90' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" />
                                            </svg>
                                            <FamilyShapeGlyph shape={groupIndex} color={groupColor} />
                                            {group.category}
                                            <span className="text-meta text-ink-muted font-normal ml-2">{group.families.length} traditions</span>
                                        </span>
                                    </button>
                                    
                                    {isExpanded && (
                                        <div className="px-3 pb-2.5 pt-1 flex flex-wrap gap-x-3 gap-y-1.5 text-meta bg-paper/50 border-t border-rule">
                                            {group.families.map(famName => {
                                                const famKey = getFamilyKey(famName) || famName;
                                                const color = getFamilyColor(famName);
                                                const isSelected = selectedFamilies.length === 0 || selectedFamilies.includes(famKey);
                                                
                                                return (
                                                    <button
                                                        type="button"
                                                        key={famName}
                                                        onClick={() => toggleLegendFilter(famKey)}
                                                        aria-pressed={selectedFamilies.includes(famKey)}
                                                        className={`inline-flex min-h-[44px] items-center gap-1.5 font-medium whitespace-nowrap transition-opacity duration-200 hover:opacity-80 ${isSelected ? 'opacity-100' : 'opacity-30'}`}
                                                    >
                                                        <FamilyShapeGlyph shape={familyShapeIndex(famName)} color={color} />
                                                        {famName.replace(' / ', '/')}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}
