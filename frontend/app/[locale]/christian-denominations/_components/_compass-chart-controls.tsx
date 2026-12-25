import { Heading } from '../../_components/_Heading';
import {
    AXIS_OPTIONS,
    FamilyShapeGlyph,
    familyShapeIndex,
    getFamilyColor,
    type AxisOption,
    type CompassPoint,
} from './_compass-chart-geometry';
interface CompassChartHeaderProps {
    embedded: boolean;
    isExport: boolean;
    viewMode: 'families' | 'denominations';
    onChangeViewMode: (next: 'families' | 'denominations') => void;
    isMobile: boolean;
    showList: boolean;
    onToggleList: () => void;
    yAxis: string;
    xAxis: string;
    yObj?: AxisOption;
    xObj?: AxisOption;
    onSetYAxis: (key: string) => void;
    onSetXAxis: (key: string) => void;
}
export function CompassChartHeader({
    embedded,
    isExport,
    viewMode,
    onChangeViewMode,
    isMobile,
    showList,
    onToggleList,
    yAxis,
    xAxis,
    yObj,
    xObj,
    onSetYAxis,
    onSetXAxis,
}: CompassChartHeaderProps) {
    return (
        <div className={`flex justify-between gap-4 border-b border-rule pb-5 ${isExport ? "flex-row items-center" : "mb-5 flex-col items-start md:flex-row md:items-center"}`}>
            <div>
                {/* The panel owns the title when embedded. */}
                <div className={`flex flex-wrap items-center gap-2 md:gap-4${embedded ? "" : " mb-2"}`}>
                    {!embedded && (
                        <Heading level={3} size="heading" className="text-ink">Theological compass</Heading>
                    )}
                    {!isExport && (
                        <div className="flex overflow-hidden rounded-card border border-rule-strong">
                            <button
                                onClick={() => onChangeViewMode('families')}
                                aria-pressed={viewMode === 'families'}
                                className={`min-h-[44px] px-3 py-2 text-control font-medium transition-colors ${viewMode === 'families' ? 'bg-cerulean-900 text-white' : 'text-ink-muted hover:bg-cerulean-50 hover:text-ink'}`}
                            >
                                Families
                            </button>
                            <button
                                onClick={() => onChangeViewMode('denominations')}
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
                            onClick={onToggleList}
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
                        <select className="field min-h-[44px] w-full bg-paper px-2 py-1.5 text-control text-ink md:w-80" value={yAxis} onChange={(e) => onSetYAxis(e.target.value)}>
                            {AXIS_OPTIONS.map(opt => <option key={opt.key} value={opt.key}>{opt.label}</option>)}
                        </select>
                    </label>
                    <label className="flex flex-col items-start gap-1 md:flex-row md:items-center md:gap-2">
                        <span className="meta whitespace-nowrap md:w-12 md:shrink-0">X-axis</span>
                        <select className="field min-h-[44px] w-full bg-paper px-2 py-1.5 text-control text-ink md:w-80" value={xAxis} onChange={(e) => onSetXAxis(e.target.value)}>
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
    );
}
interface CompassListProps {
    listPoints: CompassPoint[];
    viewMode: 'families' | 'denominations';
    lockedNode: CompassPoint | null;
    onLock: (point: CompassPoint) => void;
    xObj?: AxisOption;
    yObj?: AxisOption;
    xAxis: string;
    yAxis: string;
}
export function CompassList({
    listPoints,
    viewMode,
    lockedNode,
    onLock,
    xObj,
    yObj,
    xAxis,
    yAxis,
}: CompassListProps) {
    return (
        <div className="mx-auto w-full max-w-[54rem] rounded-t-card border border-rule bg-paper-raised">
            <p className="meta border-b border-rule px-3 py-2">
                {listPoints.length} {viewMode === 'families' ? 'families' : 'traditions'} · sorted by name
            </p>
            <ul className="max-h-[18rem] overflow-y-auto">
                {listPoints.map((point) => (
                    <li key={point.id} className="border-b border-rule last:border-b-0">
                        <button
                            type="button"
                            onClick={() => onLock(point)}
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
    );
}
