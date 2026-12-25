// @vitest-environment node
// The server as Cloudflare runs it (npm run cloud:build builds it), with an AI on one side and Dogear on the other.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { answerPage, letIn, start, type Started } from "./server";

const built = existsSync(fileURLToPath(new URL("../dist/server.js", import.meta.url)));
const NOTE = "Town/2026-12-24 184210 the-door-is-stuck";
const words = (status: string) => JSON.stringify({ text: "The door is stuck", status, picture: "picture.png" });

interface News {
  revision: number;
  done: { number: number; did: Record<string, unknown> }[];
  asked: { by: string } | null;
}
type Room = { key: string; link: string }[] | null;
type Changed = { revision?: number; behind?: boolean };

describe.skipIf(!built)("the cloud copy's server", () => {
  let server: Started;
  let ai: Awaited<ReturnType<typeof letIn>>;
  beforeAll(async () => {
    server = await start();
    ai = await letIn(server);
  }, 30_000);
  afterAll(() => server.stop());

  /** Sends files and words, as Dogear does. */
  async function send(files: Record<string, string>, texts: Record<string, string>, after = 0): Promise<Changed> {
    const all = Object.entries(files);
    const rooms = await server.dogear<Room>("room", { sizes: all.map(([, bytes]) => bytes.length) });
    const set: object[] = Object.entries(texts).map(([path, text]) => ({ path, text, stamp: "one" }));
    for (const [at, [path, bytes]] of all.entries()) {
      const room = rooms![at];
      expect((await fetch(room.link, { method: "PUT", body: bytes })).status).toBe(200);
      set.push({ path, key: room.key, stamp: "one" });
    }
    return server.dogear<Changed>("change", { after, set, gone: [] });
  }

  it("lets nobody in without the code", async () => {
    const nobody = await server.ask("/mcp", { method: "POST", body: "{}" });
    expect(nobody.status).toBe(401);
    expect(nobody.headers.get("WWW-Authenticate")).toContain("resource_metadata=");
    const { html, answered } = await answerPage(server, "ABCD-EFGH-JKLM-NPQR-STUX");
    expect(html).toContain("Let Claude &#60;b&#62; read your Dogear notes?");
    expect(html).toContain("<b>claude.ai</b>");
    expect(answered.status).toBe(403);
    expect(await answered.text()).toContain("That code isn't right");
    const denied = await answerPage(server, "", "deny");
    expect(denied.answered.headers.get("Location")).toContain("error=access_denied");
    const headers = { Authorization: "Bearer no" };
    expect((await server.ask("/dogear/news", { method: "POST", headers, body: "{}" })).status).toBe(401);
  });

  it("starts as any other server for an AI", async () => {
    const params = { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "claude", version: "1" } };
    const started = (await (await ai.say({ jsonrpc: "2.0", id: 1, method: "initialize", params })).json()) as object;
    expect(started).toMatchObject({ result: { protocolVersion: "2025-11-25", serverInfo: { name: "dogear" } } });
    expect((await ai.say({ jsonrpc: "2.0", method: "notifications/initialized" })).status).toBe(202);
    expect((await ai.say([])).status).toBe(400);
  });

  it("gives an AI the notes Dogear sent, and tells Dogear what it did", async () => {
    const sent = await send(
      { [`${NOTE}/picture.png`]: "a large picture", [`${NOTE}/picture.png.small.jpg`]: "a small one" },
      { [`${NOTE}/note.json`]: words("new") },
    );
    expect(sent.revision).toBeGreaterThan(0);
    const three = ["picture.png", "picture.png.small.jpg", "note.json"].map((name) => [`${NOTE}/${name}`, "one"]);
    expect(await server.dogear("have")).toEqual(Object.fromEntries(three));
    expect((await ai.call("list_notes", {})).text).toContain("The door is stuck");
    expect((await ai.call("read_note", { note: NOTE })).text).toContain("Files for `get_files`: picture.png");
    const [, shown] = (await ai.call("see_pictures", { note: NOTE })).content;
    expect(Buffer.from(shown.data, "base64").toString()).toBe("a small one");
    const link = /https?:\S+/.exec((await ai.call("get_files", { note: NOTE })).text)?.[0] ?? "";
    expect(await (await fetch(link)).text()).toBe("a large picture");
    expect((await fetch(link.replace("dogear-files/dogear", "dogear-files/other"))).status).toBe(403);

    const news = await server.dogear<News>("news");
    expect(news.done.map(({ did }) => did.did)).toEqual(["read"]);
    expect(news.asked?.by).toBe("Claude <b>");
    // Dogear has to know about that before it changes anything.
    expect(await send({}, { [`${NOTE}/note.json`]: words("new") })).toEqual({ behind: true });
    const { revision } = await send({}, { [`${NOTE}/note.json`]: words("claude") }, news.done[0].number);
    expect(await server.dogear<News>("news")).toMatchObject({ revision, done: [] });
  });

  it("takes a fix with its picture, and Dogear can have the picture", async () => {
    const bytes = Buffer.from("\x89PNG\r\n\x1a\n and more", "latin1");
    const { text } = await ai.call("send_files", { files: [{ name: "after.png", size: bytes.length }] });
    const [, name, link] = /as `([^`]+)`: .* "([^"]+)"/.exec(text) ?? [];
    const fixed = { notes: [{ note: NOTE, fix: "Moved the bench", after_picture: name }], branch: "fix/door" };
    expect((await ai.call("ready_to_check", fixed)).text).toContain(`"${name}" hasn't come yet`);
    expect((await fetch(link, { method: "PUT", body: Buffer.concat([bytes, bytes]) })).status).toBe(403);
    expect((await fetch(link, { method: "PUT", body: bytes })).status).toBe(200);
    expect((await ai.call("ready_to_check", fixed)).text).toContain("now under Check this");
    expect((await ai.call("list_notes", { show: "to_check" })).text).toContain("the-door-is-stuck");

    const { done } = await server.dogear<News>("news");
    const ready = { did: "ready", project: "Town", answer: { picture: name, branch: "fix/door" } };
    expect(done.at(-1)?.did).toMatchObject(ready);
    const there = await server.dogear<{ link: string }>("sent", { name });
    expect(Buffer.from(await (await fetch(there.link)).arrayBuffer())).toEqual(bytes);
    // Dogear has it now, and says so without sending it back.
    const set = [{ path: `${NOTE}/fix.png`, stamp: "mine" }];
    await server.dogear("change", { after: done.at(-1)?.number, set, gone: [] });
    expect(await server.dogear("have")).toMatchObject({ [`${NOTE}/fix.png`]: "mine" });
    expect(await server.dogear("sent", { name: "something-else.png" })).toBeNull();
  });

  it("keeps a test plan that an AI sends", async () => {
    const plan = "# Rain\nBranch: rain\n\n- Look up\n";
    expect((await ai.call("send_plan", { project: "Town", plan })).text).toContain("It's in Dogear as `rain`");
    expect((await ai.call("read_results", { project: "Town" })).text).toContain("Steps: not yet (1 step).");
    const { done } = await server.dogear<News>("news");
    expect(done.map(({ did }) => did.did)).toEqual(["plan", "told"]);
    expect(done[0].did.text).toBe(plan);
    expect(await server.dogear("have")).toHaveProperty("Town/plans/rain.md");
    await server.dogear("change", { after: done.at(-1)?.number, set: [], gone: [] });
  });

  it("changes one step of a plan, and tells Dogear only that", async () => {
    const change = (changes: object[]) => ai.call("change_plan", { project: "Town", plan: "rain", changes });
    const { worked, text } = await change([{ action: "remove", id: "sideways" }]);
    expect([worked, text]).toEqual([false, expect.stringContaining("The steps in the plan:\n- Steps: [id: look up]")]);
    const added = { action: "add", after: "look up", step: "- Look down [id: down]" };
    expect((await change([added])).text).toContain("It has 2 steps now");
    const { done } = await server.dogear<News>("news");
    expect(done.map(({ did }) => did)).toEqual([{ did: "changed", project: "Town", plan: "rain", changes: [added] }]);
    const results = await ai.call("read_results", { project: "Town", without_text: true });
    expect(results.text).toContain("[id: look up] [id: down]");
    await server.dogear("change", { after: done[0].number + 1, set: [], gone: [] });
  });

  it("promises no more than 9 GB in all", async () => {
    const GB = 1_000_000_000;
    const fits = async (...sizes: number[]) => (await server.dogear<Room>("room", { sizes })) !== null;
    expect([await fits(5 * GB, 3.95 * GB), await fits(5, 0.2 * GB), await fits(5)]).toEqual([true, false, true]);
    const files = [1, 2].map((number) => ({ name: `${number}.mp4`, size: 49_000_000 }));
    const { worked, text } = await ai.call("send_files", { files });
    expect([worked, text]).toEqual([false, expect.stringContaining("full")]);
  });

  it("forgets what Dogear says is gone, and everything at the end", async () => {
    const count = async () => (await (await server.files()).list()).objects.length;
    await server.dogear("change", { after: 99, set: [], gone: [`${NOTE}/picture.png`, `${NOTE}/note.json`] });
    expect((await ai.call("list_notes", {})).text).toContain("no notes to do");
    await expect.poll(count, { timeout: 5000 }).toBe(2);
    expect(await server.dogear("empty")).toEqual({ left: false });
    expect(await count()).toBe(0);
    expect(await server.dogear("news")).toMatchObject({ revision: 0, used: 0, done: [] });
  });
});
