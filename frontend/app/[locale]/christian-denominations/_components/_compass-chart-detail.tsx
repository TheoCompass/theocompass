import type { FamilyMetaMap } from '../../../../lib/compass-data';
import type { CompassPoint } from './_compass-chart-geometry';
interface CompassDetailCardProps {
    activeNode: CompassPoint | null;
    lockedNode: CompassPoint | null;
    familyMetaMap: FamilyMetaMap;
    xAxis: string;
    yAxis: string;
    onClose: () => void;
}
export function CompassDetailCard({
    activeNode,
    lockedNode,
    familyMetaMap,
    xAxis,
    yAxis,
    onClose,
}: CompassDetailCardProps) {
    return (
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
                                <span className="ml-1.5 align-middle meta">pinned</span>
                            )}
                        </p>
                        {lockedNode && (
                            <button
                                type="button"
                                onClick={onClose}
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
    );
}
