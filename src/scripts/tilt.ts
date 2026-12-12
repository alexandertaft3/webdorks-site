// Gentle 3D tilt toward the pointer for [data-tilt] elements (React Bits "Tilted Card" style).
// Fine pointers only, and never when the user prefers reduced motion or has paused animations.
// Angles go into --rx / --ry via CSSOM (CSP allows that); global.css applies the transform.
import { isMotionPaused, onMotionChange } from "./motion";

const MAX_DEG = 10;
const fine = window.matchMedia("(pointer: fine)").matches;
const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");

const reset = (el: HTMLElement) => {
  el.style.removeProperty("--rx");
  el.style.removeProperty("--ry");
};

if (fine) {
  const els = Array.from(document.querySelectorAll<HTMLElement>("[data-tilt]"));
  const allowed = () => !reduce.matches && !isMotionPaused();

  for (const el of els) {
    el.addEventListener("pointermove", (e) => {
      if (!allowed()) return;
      const r = el.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width - 0.5;
      const py = (e.clientY - r.top) / r.height - 0.5;
      el.style.setProperty("--ry", `${(px * 2 * MAX_DEG).toFixed(2)}deg`);
      el.style.setProperty("--rx", `${(-py * 2 * MAX_DEG).toFixed(2)}deg`);
    });
    el.addEventListener("pointerleave", () => reset(el));
  }

  onMotionChange(() => {
    if (!allowed()) els.forEach(reset);
  });
}
