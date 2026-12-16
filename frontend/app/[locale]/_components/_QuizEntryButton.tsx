"use client";

import type { ReactNode } from "react";
import { useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { ButtonLink, type ButtonLinkProps } from "./_Button";
import {
  FINAL_RESULTS_KEY,
  QUIZ_PROGRESS_KEY,
  savedQuizState,
} from "../christian-denominations/_storage";

function readQuizEntryState(): ReturnType<typeof savedQuizState> {
  if (typeof window === "undefined") return "not-started";
  try {
    const store = window.localStorage;
    return savedQuizState(
      store.getItem(FINAL_RESULTS_KEY),
      store.getItem(QUIZ_PROGRESS_KEY),
    );
  } catch {
    return "not-started";
  }
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

/**
 * The quiz entry CTA follows what is saved on this device: a saved result
 * points back to it, a valid partial round resumes, and only an untouched
 * browser shows the caller's start label.
 *
 * The server cannot see localStorage, so its snapshot is always "not-started"
 * to match the first client render. A saved result takes precedence over a
 * partial round, matching the quiz's own hydration order.
 */
export function QuizEntryButton({
  children,
  ...props
}: Omit<ButtonLinkProps, "href" | "children"> & { children: ReactNode }) {
  const t = useTranslations("site_chrome");
  const state = useSyncExternalStore(subscribe, readQuizEntryState, () => "not-started");

  return (
    <ButtonLink {...props} href="/christian-denominations">
      {state === "results"
        ? t("back_to_the_results")
        : state === "in-progress"
          ? t("resume_the_quiz")
          : children}
    </ButtonLink>
  );
}
