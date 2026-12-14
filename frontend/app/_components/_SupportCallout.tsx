import { Coffee, ExternalLink } from "lucide-react";
import { ButtonLink } from "./_Button";
import { cx } from "./_cx";
import { Heading } from "./_Heading";
import { Section } from "./_Section";

const KOFI_URL = "https://ko-fi.com/oroq";

/**
 * Reader support, shown where someone has just helped the project (a feedback
 * form) or where they are deciding whether to come back (the landing page).
 */
export function SupportCallout({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  if (compact) {
    return (
      <aside
        aria-label="Support TheoCompass"
        className={cx(
          "flex items-start gap-2.5 rounded-card border border-punch-300 bg-punch-soft px-3 py-2.5",
          className,
        )}
      >
        <Coffee
          aria-hidden="true"
          className="mt-0.5 h-4 w-4 shrink-0 text-punch-ink"
          strokeWidth={1.75}
        />
        <p className="text-meta leading-relaxed text-ink-soft">
          Found this useful? You can{" "}
          <a
            href={KOFI_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Support TheoCompass on Ko-fi (opens in a new tab)"
            className="font-semibold text-punch-ink underline decoration-punch-300 underline-offset-2 hover:decoration-punch-ink"
          >
            support TheoCompass on Ko-fi
          </a>
          .
        </p>
      </aside>
    );
  }

  return (
    <Section id="support" labelledBy="support-heading" className={className}>
      <div className="card flex flex-col gap-5 p-5 md:flex-row md:items-center md:justify-between md:p-7">
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-card bg-punch-soft text-punch-ink"
          >
            <Coffee className="h-5 w-5" strokeWidth={1.75} />
          </span>
          <div>
            <Heading id="support-heading" level={2} size="sub">
              Help keep TheoCompass going
            </Heading>
            <p className="mt-1.5 max-w-[60ch] text-control leading-relaxed text-ink-soft">
              The research, writing, and code behind TheoCompass take dozens of hours each
              month. If it has helped you, you can help cover those costs and keep it
              independent.
            </p>
          </div>
        </div>
        <ButtonLink
          href={KOFI_URL}
          target="_blank"
          rel="noopener noreferrer"
          icon={Coffee}
          className="shrink-0"
          aria-label="Support TheoCompass on Ko-fi (opens in a new tab)"
        >
          Support on Ko-fi
          <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
        </ButtonLink>
      </div>
    </Section>
  );
}
