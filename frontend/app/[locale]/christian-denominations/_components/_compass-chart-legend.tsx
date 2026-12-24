import { FAMILY_GROUPS, GROUP_COLORS } from '../../../../lib/taxonomy';
import {
    FamilyShapeGlyph,
    familyShapeIndex,
    getFamilyColor,
    getFamilyKey,
} from './_compass-chart-geometry';
interface CompassLegendProps {
    viewMode: 'families' | 'denominations';
    isExport: boolean;
    expandedGroups: string[];
    setExpandedGroups: (updater: (prev: string[]) => string[]) => void;
    selectedFamilies: string[];
    onToggleLegendFilter: (familyName: string) => void;
}
export function CompassLegend({
    viewMode,
    isExport,
    expandedGroups,
    setExpandedGroups,
    selectedFamilies,
    onToggleLegendFilter,
}: CompassLegendProps) {
    return (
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
                                                    onClick={() => onToggleLegendFilter(famKey)}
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
    );
}
