import type { KeyboardEvent } from "react";
const RADIO_KEYS = new Set(["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft", "Home", "End"]);
export function nextRadioFromKey(
  event: KeyboardEvent<HTMLElement>,
): HTMLButtonElement | null {
  if (!RADIO_KEYS.has(event.key)) return null;
  const target = event.target;
  if (!(target instanceof HTMLElement)) return null;
  const radio = target.closest<HTMLButtonElement>('[role="radio"]');
  if (!radio) return null;
  const radios = Array.from(
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]'),
  );
  const current = radios.indexOf(radio);
  if (current < 0 || radios.length === 0) return null;
  event.preventDefault();
  let next = current;
  if (event.key === "ArrowDown" || event.key === "ArrowRight") {
    next = (current + 1) % radios.length;
  } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
    next = (current - 1 + radios.length) % radios.length;
  } else if (event.key === "Home") {
    next = 0;
  } else if (event.key === "End") {
    next = radios.length - 1;
  }
  return radios[next] ?? null;
}
