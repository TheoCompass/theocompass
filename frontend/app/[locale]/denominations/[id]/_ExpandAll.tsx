"use client";
import { Button } from "../../_components/_Button";
export function ExpandAll() {
  const setAll = (open: boolean) => {
    document
      .querySelectorAll<HTMLDetailsElement>("details[data-stance-group]")
      .forEach((element) => {
        element.open = open;
      });
  };
  return (
    <div className="flex items-center gap-1">
      <Button variant="ghost" size="sm" onClick={() => setAll(true)}>
        Expand all
      </Button>
      <Button variant="ghost" size="sm" onClick={() => setAll(false)}>
        Collapse all
      </Button>
    </div>
  );
}
