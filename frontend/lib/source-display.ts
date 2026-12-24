export interface DisplaySource {
  citation_text: string;
  description?: string | null;
  is_inferred?: boolean | number | null;
}
export interface SourceDisplay {
  primary: string;
  secondary: string | null;
  inferred: boolean;
}
export function isInferredSource(source: DisplaySource): boolean {
  return source.is_inferred === true || source.is_inferred === 1;
}
export function sourceDisplay(source: DisplaySource): SourceDisplay {
  const inferred = isInferredSource(source);
  const citation = source.citation_text.trim();
  const description = source.description?.trim() ?? "";
  if (inferred) {
    return { primary: description !== "" ? description : citation, secondary: null, inferred };
  }
  return { primary: citation, secondary: description !== "" ? description : null, inferred };
}
