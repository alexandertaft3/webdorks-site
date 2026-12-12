// Site-wide "pause animations" preference (WCAG 2.2.2).
// The control is a real checkbox (#motion-pause) so CSS can pause the CSS-only effects with
// :root:has(#motion-pause:checked) even without JS. JS adds persistence and tells the React islands.
const KEY = "wd-motion-paused";
const EVENT = "wd:motionchange";

const box = () => document.getElementById("motion-pause") as HTMLInputElement | null;

export const isMotionPaused = (): boolean => Boolean(box()?.checked);

const announce = (paused: boolean) => document.dispatchEvent(new CustomEvent<boolean>(EVENT, { detail: paused }));

const persist = (paused: boolean) => {
  try {
    if (paused) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {
    // Storage unavailable (private mode, blocked): the preference just won't persist.
  }
};

export function onMotionChange(cb: (paused: boolean) => void): () => void {
  const handler = (e: Event) => cb((e as CustomEvent<boolean>).detail);
  document.addEventListener(EVENT, handler);
  return () => document.removeEventListener(EVENT, handler);
}

/** Wire the checkbox: restore the saved preference and broadcast every change. */
export function initMotionToggle(): void {
  const input = box();
  if (!input) return;
  let saved = false;
  try {
    saved = localStorage.getItem(KEY) === "1";
  } catch {
    saved = false;
  }
  if (saved && !input.checked) {
    input.checked = true;
    announce(true);
  }
  input.addEventListener("change", () => {
    persist(input.checked);
    announce(input.checked);
  });
}
