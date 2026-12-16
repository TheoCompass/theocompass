/**
 * In-page jump links for the long moderator editors.
 *
 * The editors are several screens tall; these plain anchors let an operator
 * reach each section without hunting. They are not sticky, so they never cover
 * a field or compete with the sticky moderator header.
 */
export function EditorJumpNav({
  items,
  label = "On this page",
}: {
  items: { href: string; label: string }[];
  label?: string;
}) {
  return (
    <nav aria-label={label} className="mt-5 flex flex-wrap items-center gap-1.5">
      {items.map((item) => (
        <a
          key={item.href}
          href={item.href}
          className="inline-flex min-h-[44px] items-center rounded-card border border-rule bg-paper-raised px-3 text-control text-ink-soft transition-colors hover:border-rule-strong hover:text-ink"
        >
          {item.label}
        </a>
      ))}
    </nav>
  );
}
