import type { ReactNode } from "react";

/**
 * The filter panel wrapped in the one card recipe.
 *
 * It used to be a client-side disclosure that started closed on phones, which
 * made every filter after the first two unreachable without JavaScript. It is
 * now plain server markup: always in the page and always open. A small heading
 * marks the panel on phones, where it sits between the family list and the
 * results.
 */
export function FilterDisclosure({ children }: { children: ReactNode }) {
  return (
    <div className="well p-3 md:p-4">
      <p className="meta md:hidden">Filters</p>
      <div className="mt-3">{children}</div>
    </div>
  );
}
