/**
 * R does what the next command's button does. You have to see the whole command first, so if it isn't on the screen, this
 * only goes there.
 */
export function runIfSeen(run: () => void) {
  const next = document.querySelector("[data-next-to-run]");
  if (!next) return;
  if (isInView(next)) run();
  else next.scrollIntoView({ block: "center" });
}

/** All of it is on the screen, and nothing it's in cuts any of it off. */
function isInView(element: Element): boolean {
  const box = element.getBoundingClientRect();
  const edges = [{ top: 0, bottom: window.innerHeight }];
  for (let around = element.parentElement; around; around = around.parentElement) {
    if (getComputedStyle(around).overflowY !== "visible") edges.push(around.getBoundingClientRect());
  }
  // Half a pixel is lost at some screen scales.
  return edges.every(({ top, bottom }) => box.top >= top - 1 && box.bottom <= bottom + 1);
}
