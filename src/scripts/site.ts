// The one bundled page script: spotlight cards, the motion toggle, mascot tilt and mobile-menu behaviour.
import "./spotlight";
import "./tilt";
import { initMotionToggle } from "./motion";

initMotionToggle();

// Mobile menu (<details>): works without JS; with JS it also closes after a link is chosen,
// on Escape (returning focus to the toggle), and on a click outside the menu.
const menu = document.querySelector<HTMLDetailsElement>("details.menu");
if (menu) {
  const summary = menu.querySelector("summary");
  menu.addEventListener("click", (e) => {
    if (e.target instanceof Element && e.target.closest("a")) menu.open = false;
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && menu.open) {
      menu.open = false;
      summary?.focus();
    }
  });
  document.addEventListener("click", (e) => {
    if (menu.open && e.target instanceof Node && !menu.contains(e.target)) menu.open = false;
  });
}
