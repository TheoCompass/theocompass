'use client';
import { useState, useEffect, useMemo } from 'react';
import { ScatterChart, Scatter, XAxis, YAxis, ZAxis, CartesianGrid, ResponsiveContainer, ReferenceArea, ReferenceLine } from 'recharts';
import type { RankedFamily } from './_helpers';
import type { DenominationMatch } from './_types';
import type { CoordinateRow } from '../../../lib/api-types';
import { quickCoordinateRows, type FamilyMetaMap } from '../../../lib/compass-data';
import { AXIS_OPTIONS, CustomDot, isCompassPoint, type CompassPoint } from './_components/_compass-chart-geometry';
import { buildCompassChartData } from './_components/_compass-chart-data';
import { CompassChartHeader, CompassList } from './_components/_compass-chart-controls';
import { CompassDetailCard } from './_components/_compass-chart-detail';
import { CompassLegend } from './_components/_compass-chart-legend';
export const DEFAULT_X_AXIS = 'theol_cons_lib_avg';
export const DEFAULT_Y_AXIS = 'liturg_spont_avg';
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
    coordinateRows: CoordinateRow[] | null;
    familyMeta: FamilyMetaMap;
    embedded?: boolean;
    xAxis?: string;
    yAxis?: string;
    onSetXAxis?: (key: string) => void;
    onSetYAxis?: (key: string) => void;
}
export default function CompassChart({ userCoords, userTolerance, userCertainty = 50, isExport = false, selectedMode = 'quick', familyMatches = [], hideInactive = false, embedded = false, coordinateRows, familyMeta, xAxis: xAxisProp, yAxis: yAxisProp, onSetXAxis, onSetYAxis }: CompassProps) {
    const rawMapData = useMemo(() => quickCoordinateRows(coordinateRows ?? []), [coordinateRows]);
    const loading = coordinateRows === null;
    const [viewMode, setViewMode] = useState<'families' | 'denominations'>('denominations');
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
    const compact = isMobile && !isExport;
    useEffect(() => {
        const check = () => setIsMobile(window.innerWidth < 640);
        check();
        window.addEventListener('resize', check);
        return () => window.removeEventListener('resize', check);
    }, []);
    const changeViewMode = (next: 'families' | 'denominations') => {
        if (next === viewMode) return;
        setViewMode(next);
        setHoveredNode(null);
        setLockedNode(null);
        setSelectedFamilies([]);
    };
    const chartData = useMemo(() => buildCompassChartData({
        rawMapData, viewMode, userCoords, userTolerance, userCertainty, selectedFamilies, hideInactive,
    }), [rawMapData, viewMode, userCoords, userTolerance, userCertainty, selectedFamilies, hideInactive]);
    const xObj = AXIS_OPTIONS.find(o => o.key === xAxis);
    const yObj = AXIS_OPTIONS.find(o => o.key === yAxis);
    const xReversed = !xObj?.invert;
    const yReversed = !yObj?.invert;
    const rawX = xAxis.replace('_avg', '');
    const rawY = yAxis.replace('_avg', '');
    const topFamily = familyMatches?.[0];
    const listPoints = [...chartData].filter((point) => !point.isUser).sort((left, right) => left.name.localeCompare(right.name));
    const familyXBounds = topFamily?.coordinates?.[rawX];
    const familyYBounds = topFamily?.coordinates?.[rawY];
    const hasFamilyBounds = selectedMode === 'quick' && Boolean(familyXBounds && familyYBounds);
    const toggleLegendFilter = (familyName: string) => {
        if (viewMode !== 'denominations') return;
        setSelectedFamilies(prev => prev.includes(familyName) ? prev.filter(f => f !== familyName) : [...prev, familyName]);
    };
    if (loading) {
        return (
            <div
                role="status"
                aria-live="polite"
                className={`editorial-panel p-4 md:p-6 ${embedded || isExport ? "" : "mt-8"}`}
            >
                <div className="flex items-start justify-between gap-4">
                    <div className="space-y-2.5">
                        <div className="skeleton-bar h-7 w-48 max-w-full" />
                        <div className="skeleton-bar h-2.5 w-32 max-w-full" />
                    </div>
                    <div className="skeleton-bar h-11 w-36 max-w-[40%]" />
                </div>
                <div className="mt-6 skeleton-block h-[18rem] w-full sm:h-[22rem] md:h-[26rem]" />
                <span className="sr-only">Loading Theological Landscape...</span>
            </div>
        );
    }
    if (rawMapData.length === 0) {
        return (
            <div
                role="alert"
                className={`editorial-panel p-6 md:p-10 ${embedded || isExport ? "" : "mt-8"}`}
            >
                <p className="meta editorial-kicker text-ink-muted">Compass unavailable</p>
                <p className="mt-4 max-w-[52ch] text-body leading-relaxed text-ink-soft">
                    Could not load the theological landscape. Please check your connection and try again.
                </p>
            </div>
        );
    }
    return (
        <div className={`editorial-panel ${isExport ? "p-6" : "p-4 md:p-6"} ${embedded ? "" : "mt-8"}`}>
            <CompassChartHeader
                embedded={embedded} isExport={isExport} viewMode={viewMode} onChangeViewMode={changeViewMode}
                isMobile={isMobile} showList={showList} onToggleList={() => setShowList((open) => !open)}
                yAxis={yAxis} xAxis={xAxis} yObj={yObj} xObj={xObj} onSetYAxis={setYAxis} onSetXAxis={setXAxis}
            />
            {isMobile && showList && !isExport ? (
                <CompassList
                    listPoints={listPoints} viewMode={viewMode} lockedNode={lockedNode} onLock={setLockedNode}
                    xObj={xObj} yObj={yObj} xAxis={xAxis} yAxis={yAxis}
                />
            ) : (
                <div className={isExport
                    ? 'well chart-grid relative w-full overflow-hidden'
                    : 'chart-grid relative mx-auto h-[18rem] w-full max-w-[54rem] overflow-hidden border-y border-rule bg-paper sm:h-[22rem] md:h-[26rem]'}>
                    <ResponsiveContainer width="100%" height={isExport ? 440 : '100%'}>
                        <ScatterChart
                            margin={compact ? { top: 14, right: 8, bottom: 14, left: 8 } : { top: 22, right: 16, bottom: 16, left: 16 }}
                            onClick={() => { if (lockedNode) setLockedNode(null); }}
                        >
                            <CartesianGrid strokeDasharray="2 4" stroke="#d7e3e0" />
                            <XAxis type="number" dataKey={xAxis} domain={[0, 100]} reversed={xReversed} hide />
                            <YAxis type="number" dataKey={yAxis} domain={[0, 100]} reversed={yReversed} hide />
                            <ZAxis type="number" dataKey="z" range={[60, 400]} />
                            {hasFamilyBounds && familyXBounds && familyYBounds && (
                                <ReferenceArea
                                    x1={familyXBounds.min} x2={familyXBounds.max} y1={familyYBounds.min} y2={familyYBounds.max}
                                    fillOpacity={0.10} fill="#457b9d" stroke="#457b9d" strokeOpacity={0.3} strokeDasharray="3 3"
                                />
                            )}
                            <ReferenceLine x={50} stroke="#b6c9cb" strokeWidth={1.5} strokeDasharray="4 4" />
                            <ReferenceLine y={50} stroke="#b6c9cb" strokeWidth={1.5} strokeDasharray="4 4" />
                            <Scatter
                                data={chartData}
                                shape={(props) => <CustomDot {...props} activeNodeName={activeNode?.name} isMobile={compact} viewMode={viewMode} />}
                                isAnimationActive={false}
                                onMouseEnter={(data) => { if (isCompassPoint(data?.payload)) setHoveredNode(data.payload); }}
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
            {!isExport && (
                <CompassDetailCard
                    activeNode={activeNode} lockedNode={lockedNode} familyMetaMap={familyMeta}
                    xAxis={xAxis} yAxis={yAxis} onClose={() => setLockedNode(null)}
                />
            )}
            <CompassLegend
                viewMode={viewMode} isExport={isExport} expandedGroups={expandedGroups} setExpandedGroups={setExpandedGroups}
                selectedFamilies={selectedFamilies} onToggleLegendFilter={toggleLegendFilter}
            />
        </div>
    );
}
