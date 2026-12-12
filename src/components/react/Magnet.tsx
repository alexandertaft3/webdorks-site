import { useEffect, useRef, type ReactNode } from "react";
import { animate } from "motion";

/**
 * Pulls its child toward the pointer when the pointer is near (React Bits "Magnet" style).
 * Only on fine pointers and when motion is allowed. Transforms are applied through JS
 * (CSSOM), so the server-rendered HTML carries no style attribute.
 */
type Props = { children?: ReactNode; strength?: number; padding?: number; className?: string };

export default function Magnet({ children, strength = 0.35, padding = 60, className = "" }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fine = window.matchMedia("(pointer: fine)").matches;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!fine || reduce) return;

    const spring = { type: "spring", stiffness: 260, damping: 18, mass: 0.6 } as const;
    let active = false;

    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const near =
        e.clientX > r.left - padding &&
        e.clientX < r.right + padding &&
        e.clientY > r.top - padding &&
        e.clientY < r.bottom + padding;
      if (near) {
        active = true;
        animate(el, { x: (e.clientX - cx) * strength, y: (e.clientY - cy) * strength }, spring);
      } else if (active) {
        active = false;
        animate(el, { x: 0, y: 0 }, spring);
      }
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [strength, padding]);

  return (
    <div ref={ref} className={`inline-block will-change-transform ${className}`}>
      {children}
    </div>
  );
}
