"use client";

import TheologicalLabelCloud, { Label } from "../../TheologicalLabelCloud";
import { Heading } from "../../../_components/_Heading";

export function LabelsPanel({ userLabels }: { userLabels: Label[] }) {
  return (
    <div className="animate-fade-in">
      <div className="border-b border-rule pb-2">
        <Heading level={2} className="text-ink">Theological labels</Heading>
        <p className="mt-0.5 text-body text-ink-soft">
          The beliefs behind your answers, weighted by importance — one label per
          position you affirmed.
        </p>
      </div>

      <div className="mt-4">
        <TheologicalLabelCloud userLabels={userLabels} embedded />
      </div>
    </div>
  );
}
