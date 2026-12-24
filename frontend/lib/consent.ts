"use client";
import { useSyncExternalStore } from "react";
export const CONSENT_COOKIE = "theocompass-consent";
export const CONSENT_CHANGE_EVENT = "theocompass:consent-change";
export type ConsentState = "granted" | "denied" | "unset";
export function consentFromCookieHeader(cookieHeader: string): ConsentState {
  for (const part of cookieHeader.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const name = part.slice(0, eq).trim();
    if (name !== CONSENT_COOKIE) continue;
    let value = part.slice(eq + 1).trim();
    try {
      value = decodeURIComponent(value);
    } catch {
      return "unset";
    }
    if (value === "true") return "granted";
    if (value === "false") return "denied";
    return "unset";
  }
  return "unset";
}
export function readConsent(): ConsentState {
  if (typeof document === "undefined") return "unset";
  return consentFromCookieHeader(document.cookie);
}
export function notifyConsentChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(CONSENT_CHANGE_EVENT));
  }
}
function subscribeToConsent(onStoreChange: () => void): () => void {
  window.addEventListener(CONSENT_CHANGE_EVENT, onStoreChange);
  window.addEventListener("focus", onStoreChange);
  return () => {
    window.removeEventListener(CONSENT_CHANGE_EVENT, onStoreChange);
    window.removeEventListener("focus", onStoreChange);
  };
}
export function useConsent(): ConsentState {
  return useSyncExternalStore(subscribeToConsent, readConsent, () => "unset");
}
