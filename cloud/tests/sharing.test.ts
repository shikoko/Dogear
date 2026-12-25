// @vitest-environment node
// What becomes of a file that an AI sent, and what it's told about each. The server is the one from server.test.ts.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mp4 } from "./mp4";
import { letIn, start, type Started } from "./server";

const built = existsSync(fileURLToPath(new URL("../dist/server.js", import.meta.url)));

describe.skipIf(!built)("pictures and videos that an AI sends to the cloud copy", () => {
  let server: Started;
  let ai: Awaited<ReturnType<typeof letIn>>;
  const note = (number: number) => `Town/2026-12-24 19000${number} number-${number}`;
  const ready = (named: Record<number, string>) => {
    const notes = Object.entries(named).map(([at, name]) => ({ note: note(Number(at)), fix: "Fixed", after_video: name }));
    return ai.call("ready_to_check", { notes });
  };
  const used = async () => (await server.dogear<{ used: number }>("news")).used;
  /** The video that a note has now. */
  async function video(number: number): Promise<Buffer | undefined> {
    const { text } = await ai.call("get_files", { note: note(number), files: ["fix.mp4"] });
    const link = /https?:\S+/.exec(text)?.[0];
    const file = link && (await fetch(link));
    return file && file.ok ? Buffer.from(await file.arrayBuffer()) : undefined;
  }
  /** Sends videos as an AI does, and gives their names there. */
  async function put(...videos: Buffer[]): Promise<string[]> {
    const files = videos.map((bytes, at) => ({ name: `well ${at}.mp4`, size: bytes.length }));
    const { text } = await ai.call("send_files", { files });
    const links = [...text.matchAll(/as `([^`]+)`: .* "([^"]+)"/g)];
    const sent = links.map(([, , link], at) => fetch(link, { method: "PUT", body: new Uint8Array(videos[at]) }));
    expect((await Promise.all(sent)).every(({ ok }) => ok)).toBe(true);
    return links.map(([, name]) => name);
  }

  beforeAll(async () => {
    server = await start();
    ai = await letIn(server);
    const text = JSON.stringify({ text: "The well is dry", status: "claude", picture: "picture.png" });
    const set = [0, 1, 2, 3, 4].map((at) => ({ path: `${note(at)}/note.json`, text, stamp: "one" }));
    await server.dogear("change", { after: 0, set, gone: [] });
  }, 30_000);
  afterAll(() => server.stop());

  it("gives it to all of them, now and later, and counts it once", async () => {
    const before = await used();
    const bytes = mp4({ size: 200_000 });
    const [name] = await put(bytes);
    expect(name).toMatch(/^\w+-0-well-0\.mp4$/);
    expect((await ready({ 0: name, 1: name, 2: name })).text).toContain("3 notes are now under Check this");
    expect((await ready({ 3: name })).worked).toBe(true);
    // The same call again, and twice at once.
    expect((await Promise.all([1, 2].map(() => ready({ 0: name, 1: name })))).every(({ worked }) => worked)).toBe(true);
    for (const at of [0, 1, 2, 3]) expect(await video(at)).toEqual(bytes);
    expect((await used()) - before).toBe(bytes.length);

    const forget = async (...numbers: number[]) => {
      const { done } = await server.dogear<{ done: { number: number }[] }>("news");
      const gone = numbers.map((at) => `${note(at)}/fix.mp4`);
      await server.dogear("change", { after: done.at(-1)?.number ?? 0, set: [], gone });
    };
    const there = async () => (await (await server.files()).list({ prefix: "sent/" })).objects.some(({ key }) => key.endsWith(name));
    await forget(0);
    await new Promise((later) => setTimeout(later, 1500));
    expect([await video(0), await video(1)]).toEqual([undefined, bytes]);
    expect((await used()) - before).toBe(bytes.length);
    await forget(1, 2, 3);
    expect(await used()).toBe(before);
    await expect.poll(there, { timeout: 5000 }).toBe(false);
    expect((await ready({ 0: name })).text).toContain("There's no file called");
  });

  it("lets notes change what they have", async () => {
    const [one, other] = [mp4({ size: 3000 }), mp4({ size: 4000 })];
    const [first, second] = await put(one, other);
    expect((await ready({ 0: first })).worked).toBe(true);
    expect((await ready({ 0: second, 1: first })).worked).toBe(true);
    expect([await video(0), await video(1)]).toEqual([other, one]);
  });

  it("saves what's right in a call, however large its videos are", async () => {
    const [one, two, three, wrong] = await put(
      ...[1, 2, 3].map(() => mp4({ size: 21_000_000 })),
      mp4({ size: 1000, codec: "hvc1" }),
    );
    const { worked, text } = await ready({ 0: one, 1: two, 2: three, 3: wrong, 4: "well.mp4" });
    expect(worked).toBe(true);
    expect(text).toContain("2 of the 5 notes aren't saved.");
    expect(text).toContain(`number-3\`: Dogear can't play "${wrong}": its video isn't H.264`);
    expect(text).toContain('number-4`: There\'s no file called "well.mp4" here.');
    expect(text).toContain("3 notes are now under Check this");
    const many = Object.fromEntries(Array.from({ length: 301 }, (_, at) => [at, `${at}.mp4`]));
    expect((await ready(many)).text).toContain("300 pictures and videos");
  });
});
