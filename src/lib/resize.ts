/** The longest to wait for each step, so that the page always shows again. */
const LONGEST = 300;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const soon = (what: Promise<unknown>) => Promise.race([what, wait(LONGEST)]);
const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
/** The first frame draws what changed, and by the second it's on the screen. */
const drawn = () => soon(frame().then(frame));

/** Every picture on the page can be shown straight away. One that's broken isn't waited for. */
const pictures = () => soon(Promise.allSettled([...document.querySelectorAll("img")].map(async (picture) => picture.decode())));

/**
 * Resizes the window, then lays the page out for its new size, and waits until that's drawn. The page has to be hidden
 * from before this until after it: Windows shows the page's last picture in the new window for a moment, and pictures
 * that are new on the page take a moment to appear.
 */
export async function resizeHidden(resize: () => Promise<void>, layOut: () => void): Promise<void> {
  await drawn();
  let stop = () => {};
  const resized = new Promise<void>((resolve) => {
    const onResize = () => resolve();
    window.addEventListener("resize", onResize);
    stop = () => window.removeEventListener("resize", onResize);
  });
  try {
    await resize();
    await soon(resized);
  } finally {
    stop();
  }
  layOut();
  await soon(frame());
  await pictures();
  await drawn();
}
