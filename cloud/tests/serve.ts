// The server and a stand-in for Cloudflare, for the tests of the part that copies (src-tauri/copy/tests). It says where
// they are, and then takes one thing a line to do as an AI: {"tool": …, "with": …}, or {"fail": …} for Cloudflare.
import { createInterface } from "node:readline";
import { cloudflare, KEY } from "./cloudflare.ts";
import { DOGEAR, letIn, start } from "./server.ts";

const say = (what: unknown) => console.log(JSON.stringify(what));

const [server, account] = [await start(), await cloudflare()];
const ai = await letIn(server);
say({ address: server.address, secret: DOGEAR, api: account.api, key: KEY });
for await (const line of createInterface({ input: process.stdin })) {
  const asked = JSON.parse(line) as { tool?: string; with?: unknown; fail?: string };
  if (asked.fail !== undefined) account.account.fail = asked.fail;
  say(asked.tool ? await ai.call(asked.tool, asked.with) : account.state());
}
await Promise.all([server.stop(), account.stop()]);
