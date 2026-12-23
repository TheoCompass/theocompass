/**
 * What a source reference shows in a reader-facing list.
 *
 * A written source is two things: the citation (`citation_text`, linked when it
 * has an http(s) URL) and an optional short note saying what that source says
 * about this answer (`description`).
 *
 * An inferred basis has no written source: its `citation_text` states the basis
 * from the original generation, and its `description` states the same basis in
 * the review's 15–25 word wording. Both are the rationale, so only ONE is
 * shown — the description when present, `citation_text` otherwise — and the
 * caller adds the single "Inferred" badge. Showing both duplicated the
 * rationale (and the badge) on inferred rows.
 */
export interface DisplaySource {
  citation_text: string;
  description?: string | null;
  is_inferred?: boolean | number | null;
}

export interface SourceDisplay {
  /** Main line: linked citation for a written source, the rationale for an inferred one. */
  primary: string;
  /** Short note below the main line for written sources; always null for inferred sources. */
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
