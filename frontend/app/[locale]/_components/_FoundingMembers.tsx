"use client";

import { Check } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState, type FormEvent } from "react";
import { joinFoundingMembers } from "../../../lib/api";
import { Button, cx } from "./_Button";
import { SHELL_GUTTERS, WIDTHS } from "./_Container";
import { Heading, SectionIntro } from "./_Heading";
import { Section } from "./_Section";

/**
 * The founding-member email capture, rendered on the landing page and, for
 * readers who finish the quiz, at the end of the results.
 *
 * The promise is deliberately narrow: early access to the full version and
 * half off the lifetime plan at launch. No price, no date, no account. Success
 * replaces the form (a duplicate address is a success on the API); a failed
 * request keeps the address in the field so a retry costs nothing.
 */
export type FoundingMembersVariant = "home" | "results";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function looksLikeEmail(value: string): boolean {
  return value.length > 0 && value.length <= 254 && EMAIL_PATTERN.test(value);
}

export function FoundingMembers({ variant }: { variant: FoundingMembersVariant }) {
  const t = useTranslations("founding_members");
  const locale = useLocale();
  const headingId = useId();
  const inputId = useId();
  const errorId = useId();

  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<"invalid" | "failed" | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const trimmed = email.trim();
    if (!looksLikeEmail(trimmed)) {
      setError("invalid");
      return;
    }
    setError(null);
    setSubmitting(true);
    const ok = await joinFoundingMembers({
      email: trimmed,
      source: variant,
      locale,
      website,
    });
    setSubmitting(false);
    if (ok) {
      setSuccess(true);
      return;
    }
    setError("failed");
  }

  const body = (
    <div className="grid gap-6 md:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] md:items-center md:gap-10">
      <SectionIntro
        id={headingId}
        eyebrow={t("eyebrow")}
        title={t("title")}
        lede={t("lede")}
      />
      <div className="min-w-0">
        {success ? (
          <div
            role="status"
            className="rounded-card border border-cerulean-200 bg-cerulean-50 p-4 md:p-5"
          >
            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-cerulean-600 text-white"
              >
                <Check className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <Heading level={3} size="sub" className="text-ink">
                  {t("success_title")}
                </Heading>
                <p className="mt-1 text-body leading-relaxed text-ink-soft">
                  {t("success_body")}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate>
            <label htmlFor={inputId} className="meta mb-1 block">
              {t("email_label")}
            </label>
            <input
              id={inputId}
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              required
              maxLength={254}
              placeholder={t("email_placeholder")}
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                if (error) setError(null);
              }}
              aria-invalid={error === "invalid" || undefined}
              aria-describedby={error ? errorId : undefined}
              disabled={submitting}
              className="field w-full bg-paper-raised px-3 py-2 text-control text-ink placeholder:text-ink-muted disabled:opacity-60"
            />
            {/* Honeypot: people never see it, bots that fill every field do. */}
            <div aria-hidden="true" className="sr-only">
              <label>
                Website
                <input
                  type="text"
                  name="website"
                  tabIndex={-1}
                  autoComplete="off"
                  value={website}
                  onChange={(event) => setWebsite(event.target.value)}
                />
              </label>
            </div>
            {error && (
              <p id={errorId} role="alert" className="mt-2 text-meta text-punch-ink">
                {error === "invalid" ? t("error_invalid") : t("error_failed")}
              </p>
            )}
            <Button
              type="submit"
              variant="primary"
              size="md"
              loading={submitting}
              disabled={submitting}
              elevated={false}
              className="mt-3 w-full"
            >
              {submitting ? t("submitting") : t("submit")}
            </Button>
            <p className="mt-3 text-meta leading-relaxed text-ink-muted">{t("privacy")}</p>
          </form>
        )}
      </div>
    </div>
  );

  if (variant === "results") {
    return (
      <div className={cx("mx-auto w-full", WIDTHS.page, SHELL_GUTTERS)}>
        <section
          id="founding-members"
          aria-labelledby={headingId}
          className="card mx-auto mt-8 max-w-[64rem] p-5 md:p-7"
        >
          {body}
        </section>
      </div>
    );
  }

  return (
    <Section id="founding-members" labelledBy={headingId}>
      <div className="card shadow-plate p-5 md:p-8">{body}</div>
    </Section>
  );
}
