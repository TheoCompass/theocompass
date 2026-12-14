"use client";

import { useSyncExternalStore } from "react";

/**
 * Where the moderator code lives for the rest of the tab.
 *
 * One key for both moderator surfaces -- roadmap status editing and the feedback
 * queue -- because unlocking one should not make the other ask again, and a
 * reload should not make either ask again.
 *
 * `sessionStorage`, not `localStorage`: the code is a speed bump, not an account,
 * so it should not outlive the tab. Every access is wrapped because private mode
 * and blocked storage throw on read, and a moderator page that crashes for want
 * of a stored code would be worse than one that simply asks for it.
 */

const MOD_CODE_KEY = "theocompass_mod_code";

const listeners = new Set<() => void>();

/**
 * Fallback for tabs where sessionStorage throws on write: the code still
 * works for this page view (see the note on rememberModCode). `undefined`
 * means "nothing written this page view; read sessionStorage instead".
 */
let memoryCode: string | null | undefined;

function emitChange(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function serverSnapshot(): null {
  return null;
}

export function readModCode(): string | null {
  if (memoryCode !== undefined) return memoryCode;
  try {
    return window.sessionStorage.getItem(MOD_CODE_KEY);
  } catch {
    return null;
  }
}

export function rememberModCode(code: string): void {
  memoryCode = code;
  try {
    window.sessionStorage.setItem(MOD_CODE_KEY, code);
  } catch {
    /* the in-memory code still works for this page view */
  }
  emitChange();
}

export function forgetModCode(): void {
  memoryCode = null;
  try {
    window.sessionStorage.removeItem(MOD_CODE_KEY);
  } catch {
    /* nothing to clean up */
  }
  emitChange();
}

/**
 * Reactive view of the stored code. It returns `null` during SSR and the
 * hydration pass so the server HTML stays valid, then switches to the stored
 * value. Unlocking or locking anywhere in the tab re-renders every reader.
 */
export function useModCode(): string | null {
  return useSyncExternalStore(subscribe, readModCode, serverSnapshot);
}
