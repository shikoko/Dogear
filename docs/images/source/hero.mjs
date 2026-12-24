// The picture at the top of the readme: Dogear's name, and the note box over the made-up game.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BENCH, noteBox } from "./made-up.mjs";

const STYLE = `
.hero { position: relative; width: 1280px; height: 560px; overflow: hidden; border-radius: 18px; background: radial-gradient(900px 620px at 78% 40%, #1c2136, #0a0c11 72%); }
.words { position: absolute; left: 60px; top: 104px; width: 420px; }
.name { display: flex; align-items: center; gap: 10px; }
.name img { width: 78px; margin-left: -10px; }
.words h1 { margin: 44px 0 16px; font: 600 38px/1.18 var(--font); letter-spacing: -0.01em; }
.words p { margin: 0; font-size: 19px; line-height: 1.5; color: var(--text-secondary); }
.game { position: absolute; left: 532px; top: 52px; width: 900px; height: 562px; object-fit: cover; object-position: 0 0; border-radius: 10px; box-shadow: 0 24px 80px #000a, 0 0 0 1px #ffffff1a; }
iframe { position: absolute; left: 552px; top: 318px; width: 440px; height: 212px; scale: 0.92; transform-origin: 0 0; border: 0; color-scheme: dark; filter: drop-shadow(0 12px 28px #000a); }`;

export async function hero(open, pictures, root) {
  const notebook = await open("/", 1100, 740);
  const wordmark = await notebook.locator(".wordmark").evaluate((it) => it.outerHTML);
  await notebook.context().close();

  const box = { ...noteBox, picture: pictures.bench, strip: pictures.benchFrames, video: true };
  const page = await open("/stage", 1280, 560, { box });
  await page.addStyleTag({ content: STYLE });
  const icon = `data:image/svg+xml;base64,${readFileSync(join(root, "src-tauri/icons/app-icon.svg")).toString("base64")}`;
  await page.evaluate(
    ([wordmark, icon, game]) => {
      document.body.innerHTML = `<div class="hero"><img class="game" src="${game}"><iframe src="/?window=note"></iframe>
        <div class="words"><div class="name"><img src="${icon}">${wordmark}</div>
        <h1>Mark what's wrong in any app, the moment you see it</h1>
        <p>Press a shortcut, type what's wrong, and carry on. Claude gets your words, a picture and the last seconds of video.</p></div></div>`;
      const name = document.querySelector(".wordmark");
      const [width, height] = [name.width.baseVal.value, name.height.baseVal.value];
      name.setAttribute("width", 296);
      name.setAttribute("height", (296 * height) / width);
    },
    [wordmark, icon, pictures.bench],
  );
  await page.frameLocator("iframe").getByRole("textbox").fill(BENCH);
  return page;
}
