import { Link } from "../../../i18n/navigation";
import { KeyRound } from "lucide-react";

/**
 * The maintainer's way in, quiet enough that a reader does not mistake it for a
 * destination.
 *
 * It sits in the masthead rather than the footer because the footer is below the
 * fold on a long directory: the one person who needs this link should not have
 * to scroll a hundred traditions to find it. On a phone it is the key alone,
 * which keeps the header row inside 375px; the word appears from `sm` up.
 */
export function ModeratorLink() {
  return (
    <Link
      href="/admin"
      aria-label="Moderator access"
      /* 44px hit area; on phones the key is the whole label, so the negative
         margin keeps its footprint in the row unchanged. */
      className="-mx-1.5 flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-card px-2 py-1.5 text-control text-ink-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cerulean-900 sm:mx-0"
    >
      <KeyRound aria-hidden className="h-4 w-4 shrink-0 sm:hidden" />
      <span className="hidden sm:inline">Moderator</span>
    </Link>
  );
}
