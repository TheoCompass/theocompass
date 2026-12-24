"use client";
import { useMemo } from "react";
import {
  FINGERPRINT_AXIS_COUNT,
  FINGERPRINT_COLUMNS,
} from "../../_constants";
import type { CoordsMap } from "../../_helpers";
import { Heading } from "../../../_components/_Heading";
import { DenominationPicker } from "../_DenominationPicker";
import { AxisRow } from "./_fingerprint-axis-row";
import {
  buildCompareChoices,
  buildCompareRows,
  summarizeCompare,
} from "./_fingerprint-helpers";
export function FingerprintPanel({
  userCoords,
  expandedAxis,
  onSetExpandedAxis,
  compareDenomId,
  onSetCompareDenomId,
  allCoordinates,
  activeOnly,
}: {
  userCoords: Record<string, number>;
  expandedAxis: string | null;
  onSetExpandedAxis: (axis: string | null) => void;
  compareDenomId: string | null;
  onSetCompareDenomId: (id: string | null) => void;
  allCoordinates: CoordsMap;
  activeOnly: boolean;
}) {
  const compareDenom =
    compareDenomId !== null ? allCoordinates.get(compareDenomId) : undefined;
  const compareAxes = useMemo(
    () => buildCompareRows(userCoords, compareDenom?.dimCoords),
    [compareDenom, userCoords]
  );
  const compareStats = useMemo(() => summarizeCompare(compareAxes), [compareAxes]);
  const compareChoices = useMemo(
    () => buildCompareChoices(allCoordinates, activeOnly),
    [allCoordinates, activeOnly]
  );
  return (
    <div className="animate-fade-in">
      <div className="border-b border-rule pb-2">
        <Heading level={2} className="text-ink">Theological fingerprint</Heading>
        <p className="mt-0.5 text-body text-ink-soft">
          Your position on {FINGERPRINT_AXIS_COUNT} axes, grouped by area. Every rail is a
          spectrum, not a grade.
        </p>
        <p className="mt-1 text-meta text-ink-muted">
          <span className="num">-100</span> at the left pole, <span className="num">+100</span>{" "}
          at the right. Open any axis for both definitions.
        </p>
      </div>

      <div className="mt-4 flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div className="w-full md:w-72">
          <DenominationPicker
            label="Compare against"
            placeholder="Search traditions…"
            clearLabel="Clear comparison"
            options={compareChoices}
            selected={
              compareDenom && compareDenomId !== null
                ? { id: compareDenomId, name: compareDenom.name }
                : null
            }
            onSelect={(choice) => onSetCompareDenomId(choice === null ? null : choice.id)}
            loading={allCoordinates.size === 0}
          />
        </div>

        {compareDenomId && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-rule pt-2 text-meta md:border-t-0 md:pt-0">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-3 w-3 rounded-full border-2 border-cerulean-900" />
              <span className="text-ink-muted">You</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rotate-45 border-2 border-cerulean-900" />
              <span className="text-ink-muted">Comparison</span>
            </span>
          </div>
        )}
      </div>

      {/* Comparison, summarised across all axes. */}
      {compareStats && compareDenom && (
        <div
          key={compareDenom.name}
          className="card shadow-plate mt-3 animate-fade-in p-2.5 sm:p-3"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <p className="text-control text-ink-soft">
              You and <strong className="font-semibold text-ink">{compareDenom.name}</strong>
            </p>
          </div>
          <div className="mt-1.5 flex h-2 gap-px" aria-hidden="true">
            {compareAxes.map((row) => (
              <span key={row.axis} className="flex-1" style={{ backgroundColor: row.hex }} />
            ))}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-meta text-ink-muted">
            <span>
              <strong className="num font-semibold text-ink">{compareStats.aligned}</strong> of{" "}
              {compareStats.total} aligned
            </span>
            <span>
              <strong className="num font-semibold text-ink">{compareStats.moderate}</strong>{" "}
              moderate
            </span>
            <span>
              <strong className="num font-semibold text-ink">{compareStats.divergent}</strong>{" "}
              diverging
            </span>
          </div>
        </div>
      )}

      <div className="mt-3 flex flex-col gap-2 md:gap-3 lg:flex-row lg:items-start">
        {FINGERPRINT_COLUMNS.map((column) => (
          <div key={column[0].key} className="flex min-w-0 flex-1 flex-col gap-2 md:gap-3">
            {column.map(({ key: catKey, data: catData, index: catIndex }) => {
              const headerId = `fingerprint-header-${catKey}`;
              return (
                <section key={catKey} aria-labelledby={headerId} className="card shadow-plate">
                  <Heading
                    level={3}
                    size="label"
                    id={headerId}
                    className="flex items-baseline justify-between gap-3 border-b border-rule px-3.5 py-2.5"
                  >
                    <span>{catData.label}</span>
                    <span className="num">{catData.axes.length} axes</span>
                  </Heading>

                  <div className="pb-2">
                    {catData.axes.map((axis, rowIndex) => (
                      <AxisRow
                        key={axis}
                        axis={axis}
                        userScore={userCoords[axis]}
                        compareScore={compareDenom?.dimCoords?.[axis]}
                        compareName={compareDenom?.name}
                        isZoomed={expandedAxis === axis}
                        delay={catIndex * 40 + rowIndex * 50}
                        onToggle={() =>
                          onSetExpandedAxis(expandedAxis === axis ? null : axis)
                        }
                      />
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
