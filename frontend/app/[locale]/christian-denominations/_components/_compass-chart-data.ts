import type { CoordinateRow } from '../../../../lib/api-types';
import { AXIS_OPTIONS, getFamilyKey, type CompassPoint } from './_compass-chart-geometry';
interface AccumulatedPoint extends CompassPoint {
    sums: Record<string, number>;
    count: number;
}
interface FamilyAccumulator extends CompassPoint {
    isFamily: true;
    count: number;
    sums: Record<string, number>;
    values: Record<string, number[]>;
}
const CHART_KEY_TO_API_KEY: Record<string, string> = {
    'theol_cons_lib': 'theolconslib',
    'social_cons_lib': 'socialconslib',
    'counter_pro_modern': 'counterpromodern',
    'super_nat': 'supernat',
    'cult_sep_eng': 'cultsepeng',
    'cleric_egal': 'clericegal',
    'div_hum_agency': 'divhumagency',
    'commun_indiv': 'communindiv',
    'liturg_spont': 'liturgspont',
    'sacram_funct': 'sacramfunct',
    'literal_crit': 'literalcrit',
    'intellect_exper': 'intellectexper',
};
export interface CompassDataInput {
    rawMapData: CoordinateRow[];
    viewMode: 'families' | 'denominations';
    userCoords: Record<string, number>;
    userTolerance: number;
    userCertainty: number;
    selectedFamilies: string[];
    hideInactive: boolean;
}
export function buildCompassChartData({
    rawMapData,
    viewMode,
    userCoords,
    userTolerance,
    userCertainty,
    selectedFamilies,
    hideInactive,
}: CompassDataInput): CompassPoint[] {
    if (!rawMapData.length) return [];
    const formattedData: CompassPoint[] = rawMapData.map((coordRow) => ({
        ...coordRow,
        id: coordRow.denomination_id,
        name: coordRow.name ?? coordRow.denomination_id,
        family: coordRow.family ?? 'Unknown',
        origin: coordRow.region_origin ?? coordRow.origin ?? '',
        year: coordRow.founded_year ?? coordRow.year ?? '',
        isUser: false,
    }));
    const mergedMap = new Map<string, AccumulatedPoint>();
    formattedData.forEach((item) => {
        const existing = mergedMap.get(item.id);
        if (existing) {
            existing.count += 1;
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
            mergedMap.set(item.id, { ...item, sums: initialSums, count: 1 });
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
    const visibleData = hideInactive
        ? cleanData.filter((d) => d.is_active === 1 || d.is_active === true)
        : cleanData;
    if (process.env.NODE_ENV === 'development') {
        console.log(`[TheoCompass] cleanData: ${cleanData.length} denominations across ${new Set(cleanData.map((d) => d.family)).size} families`);
    }
    let finalBackgroundData: CompassPoint[] = visibleData;
    if (viewMode === 'families') {
        const familyGroups = new Map<string, FamilyAccumulator>();
        visibleData.forEach((item) => {
            const fam = item.family ?? 'Unknown';
            let group = familyGroups.get(fam);
            if (!group) {
                group = { ...item, name: fam, isFamily: true, count: 0, sums: {}, values: {} };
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
    const userPoint: CompassPoint = {
        id: 'USER',
        name: 'You Are Here',
        family: 'Your Profile',
        isUser: true,
        z: 200,
        ...AXIS_OPTIONS.reduce((acc, opt) => {
            const metaAxisValues: Record<string, number> = {
                tolerance_score: userTolerance,
                certainty_score: userCertainty,
            };
            if (opt.key in metaAxisValues) {
                acc[opt.key] = metaAxisValues[opt.key];
                return acc;
            }
            const chartKey = opt.key.replace(/_avg$/, '');
            acc[opt.key] = userCoords[chartKey] ?? userCoords[CHART_KEY_TO_API_KEY[chartKey]] ?? 50;
            return acc;
        }, {} as Record<string, number>),
    };
    const compiledData = [...finalBackgroundData, userPoint];
    if (viewMode === 'denominations' && selectedFamilies.length > 0) {
        return compiledData.filter(d => d.isUser || selectedFamilies.includes(getFamilyKey(d.family) || ''));
    }
    return compiledData;
}
