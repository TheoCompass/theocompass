"use client";
import { useSyncExternalStore } from "react";
const MOD_CODE_KEY = "theocompass_mod_code";
const listeners = new Set<() => void>();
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
  }
  emitChange();
}
export function forgetModCode(): void {
  memoryCode = null;
  try {
    window.sessionStorage.removeItem(MOD_CODE_KEY);
  } catch {
  }
  emitChange();
}
export function useModCode(): string | null {
  return useSyncExternalStore(subscribe, readModCode, serverSnapshot);
}
