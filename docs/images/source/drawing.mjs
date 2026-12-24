// The picture of drawing on a note's picture, in the note box made large.
import { LAMP, LAMP_MARKS, noteBox } from "./made-up.mjs";

export async function drawing(open, pictures) {
  const box = { ...noteBox, picture: pictures.light, strip: pictures.lightFrames, video: true };
  const page = await open("/?window=note", 440, 212, { box });
  await page.getByRole("button", { name: "Draw on the picture" }).click();
  // The app makes the window this large, for a picture of this shape.
  await page.setViewportSize({ width: 960, height: 672 });
  const canvas = page.getByTestId("canvas");
  await canvas.waitFor();
  const { x, y, width, height } = await canvas.boundingBox();
  const spot = ([across, down]) => [x + across * width, y + down * height];
  for (const { shape, from, to } of LAMP_MARKS) {
    await page.getByRole("button", { name: shape, exact: false }).click();
    await page.mouse.move(...spot(from));
    await page.mouse.down();
    await page.mouse.move(...spot(to), { steps: 4 });
    await page.mouse.up();
  }
  await page.getByRole("textbox").fill(LAMP);
  return page;
}
