// One shared listener drives every .spotlight card: it sets --x / --y on the card under the
// pointer (via CSSOM, which CSP allows), and global.css paints a radial glow at that point.
const fine = window.matchMedia("(pointer: fine)").matches;

if (fine) {
  document.addEventListener(
    "pointermove",
    (e) => {
      const target = e.target instanceof Element ? e.target.closest<HTMLElement>(".spotlight") : null;
      if (!target) return;
      const r = target.getBoundingClientRect();
      target.style.setProperty("--x", `${e.clientX - r.left}px`);
      target.style.setProperty("--y", `${e.clientY - r.top}px`);
    },
    { passive: true },
  );
}
