import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { isMotionPaused, onMotionChange } from "../../scripts/motion";

/**
 * Cycles through words with a spring + blur transition (React Bits "Rotating Text" style).
 * Visual only: the page carries the full phrase in screen-reader text, so this is aria-hidden.
 * Rendered with client:only, so it never emits server-side style attributes (keeps CSP strict).
 */
type Props = { words: string[]; interval?: number; className?: string };

export default function RotatingText({ words, interval = 2400, className = "" }: Props) {
  const [index, setIndex] = useState(0);
  const reduce = useReducedMotion();
  const [paused, setPaused] = useState(isMotionPaused);

  useEffect(() => onMotionChange(setPaused), []);

  useEffect(() => {
    if (reduce || paused || words.length < 2) return;
    const id = window.setInterval(() => setIndex((i) => (i + 1) % words.length), interval);
    return () => window.clearInterval(id);
  }, [reduce, paused, words.length, interval]);

  return (
    <span aria-hidden="true" className={`relative inline-flex overflow-hidden align-bottom ${className}`}>
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={index}
          className="inline-block whitespace-nowrap"
          initial={{ y: "100%", opacity: 0, filter: "blur(8px)" }}
          animate={{ y: "0%", opacity: 1, filter: "blur(0px)" }}
          exit={{ y: "-100%", opacity: 0, filter: "blur(8px)" }}
          transition={{ type: "spring", damping: 26, stiffness: 320 }}
        >
          {words[index]}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
