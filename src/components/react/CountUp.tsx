import { useEffect, useRef } from "react";
import { animate } from "motion";

/**
 * Counts up to `to` when scrolled into view (React Bits "Count Up" style).
 * The server renders the final value, so no-JS visitors and crawlers see the real number;
 * the animated digits are aria-hidden and the final value is exposed as screen-reader text.
 */
type Props = { to: number; suffix?: string; duration?: number; className?: string };

export default function CountUp({ to, suffix = "", duration = 1.6, className = "" }: Props) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let controls: { stop: () => void } | undefined;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        io.disconnect();
        controls = animate(0, to, {
          duration,
          ease: [0.16, 1, 0.3, 1],
          onUpdate: (v) => {
            el.textContent = `${Math.round(v)}${suffix}`;
          },
        });
      },
      { threshold: 0.6 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      controls?.stop();
    };
  }, [to, suffix, duration]);

  return (
    <span className={className}>
      <span ref={ref} aria-hidden="true" className="tabular-nums">
        {to}
        {suffix}
      </span>
      <span className="sr-only">
        {to}
        {suffix}
      </span>
    </span>
  );
}
