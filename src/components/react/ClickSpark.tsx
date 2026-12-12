import { useEffect, useRef, type ReactNode } from "react";

/**
 * Draws a short burst of sparks where the user clicks inside the wrapper
 * (React Bits "Click Spark" style). Decorative canvas, skipped for reduced motion.
 */
type Props = { children?: ReactNode; color?: string; count?: number; className?: string };

type Spark = { x: number; y: number; angle: number; start: number };

export default function ClickSpark({ children, color = "#c6f432", count = 10, className = "" }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    canvas.className = "pointer-events-none absolute -inset-16 h-[calc(100%+8rem)] w-[calc(100%+8rem)]";
    wrap.appendChild(canvas);
    const ctx = canvas.getContext("2d");
    if (!ctx) return () => canvas.remove();

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const fit = () => {
      canvas.width = canvas.clientWidth * dpr;
      canvas.height = canvas.clientHeight * dpr;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(canvas);

    let sparks: Spark[] = [];
    let raf = 0;
    const duration = 450;
    const radius = 26;
    const length = 12;

    const frame = (now: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      sparks = sparks.filter((s) => now - s.start < duration);
      for (const s of sparks) {
        const p = (now - s.start) / duration;
        const eased = 1 - (1 - p) * (1 - p);
        const dist = eased * radius;
        const len = length * (1 - eased);
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(s.x + dist * Math.cos(s.angle), s.y + dist * Math.sin(s.angle));
        ctx.lineTo(s.x + (dist + len) * Math.cos(s.angle), s.y + (dist + len) * Math.sin(s.angle));
        ctx.stroke();
      }
      raf = sparks.length ? requestAnimationFrame(frame) : 0;
    };

    const onClick = (e: MouseEvent) => {
      const r = canvas.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      const now = performance.now();
      for (let i = 0; i < count; i++) sparks.push({ x, y, angle: (2 * Math.PI * i) / count, start: now });
      if (!raf) raf = requestAnimationFrame(frame);
    };
    wrap.addEventListener("click", onClick);

    return () => {
      cancelAnimationFrame(raf);
      wrap.removeEventListener("click", onClick);
      ro.disconnect();
      canvas.remove();
    };
  }, [color, count]);

  return (
    <div ref={wrapRef} className={`relative inline-block ${className}`}>
      {children}
    </div>
  );
}
