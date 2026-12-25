// A stand-in for what Dogear asks of Cloudflare to set its server up, with an account that's empty. A server that's put
// there really runs, on this computer.
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Started, start } from "./server.ts";

export const KEY = "a-key-from-cloudflare";
export const ACCOUNT = "0123456789abcdef0123456789abcdef";
/** Its real address is `https://<name>.<the account's name>.workers.dev`. */
const SERVER = /^\/(dogear-[a-z0-9]+)\.[^/]+(\/.*)$/;
const PARTS = /^(r2\/buckets|storage\/kv\/namespaces|workers\/subdomain|workers\/scripts)(?:\/([^/]+))?(?:\/(.+))?$/;

interface Metadata {
  main_module: string;
  compatibility_date: string;
  compatibility_flags: string[];
  bindings: { type: string; name: string; text?: string; class_name?: string; bucket_name?: string; namespace_id?: string }[];
  migrations?: unknown;
}

class No extends Error {
  readonly status: number;
  readonly code: number;

  constructor(status: number, code: number, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** What a server is given. One it inherits stays what it was. */
type Binding = Metadata["bindings"][number];

export async function cloudflare() {
  /** What the servers keep, which is still there when one is replaced. */
  const kept = mkdtempSync(join(tmpdir(), "dogear-cloud-"));
  /** What's in the account. `fail` is a part of an address that doesn't work. */
  const account = { buckets: [] as string[], signIns: [] as string[], servers: [] as string[], subdomain: "", fail: "" };
  let running: Started | undefined;
  let metadata: Metadata | undefined;

  async function answer(method: string, path: string, body: Buffer, type: string): Promise<unknown> {
    const json = () => JSON.parse(body.toString()) as Record<string, string>;
    const its = path.split("?")[0].replace(`/accounts/${ACCOUNT}/`, "");
    const [, kind, name = "", more = ""] = PARTS.exec(its) ?? [];
    if (account.fail && path.includes(account.fail)) throw new No(400, 1, "Something went wrong");
    if (path === "/user/tokens/verify") return { id: "the-key-id", status: "active" };
    if (path === "/accounts") return [{ id: ACCOUNT, name: "Someone" }];
    switch (`${method} ${kind}${more && `/${more}`}`) {
      case "GET r2/buckets":
        return { buckets: account.buckets.map((it) => ({ name: it })) };
      case "POST r2/buckets":
        account.buckets.push(json().name);
        return {};
      case "DELETE r2/buckets":
        if (!account.buckets.includes(name)) throw new No(404, 10006, "The specified bucket does not exist.");
        account.buckets = account.buckets.filter((it) => it !== name);
        return {};
      case "POST storage/kv/namespaces":
        account.signIns.push("kv-1");
        return { id: "kv-1", title: json().title };
      case "DELETE storage/kv/namespaces":
        if (!account.signIns.includes(name)) throw new No(404, 10013, "namespace not found");
        account.signIns = account.signIns.filter((it) => it !== name);
        return null;
      case "GET workers/subdomain":
        if (!account.subdomain) throw new No(404, 10007, "You do not have a workers.dev subdomain.");
        return { subdomain: account.subdomain };
      case "PUT workers/subdomain":
        account.subdomain = json().subdomain;
        return { subdomain: account.subdomain };
      case "PUT workers/scripts": {
        const form = await new Response(new Uint8Array(body), { headers: { "Content-Type": type } }).formData();
        const part = async (it: string) => new Uint8Array(await (form.get(it) as unknown as Blob).arrayBuffer());
        const about = JSON.parse(form.get("metadata") as string) as Metadata;
        const again = account.servers.includes(name);
        if (again === Boolean(about.migrations)) throw new No(400, 10079, "Cannot apply migrations");
        const handedOn = (it: Binding) => metadata?.bindings.find(({ name }) => name === it.name);
        const missing = about.bindings.find((it) => it.type === "inherit" && !(again && handedOn(it)));
        if (missing && path.endsWith("?bindings_inherit=strict")) throw new No(400, 10057, `Cannot inherit ${missing.name}`);
        about.bindings = about.bindings.flatMap((it) => (it.type === "inherit" ? (handedOn(it) ?? []) : it));
        metadata = about;
        const env = about.bindings.flatMap((it) => (it.text === undefined ? [] : [[it.name, it.text]]));
        await running?.stop();
        running = await start({
          server: Buffer.from(await part(about.main_module)).toString(),
          tools: await part("./dogear.wasm"),
          // Its real address has no path in it, and signing in needs that.
          env: { ...(Object.fromEntries(env) as Record<string, string>), ADDRESS: `https://${name}.${account.subdomain}.workers.dev` },
          kept: join(kept, name),
        });
        if (!again) account.servers.push(name);
        return { id: name };
      }
      case "GET workers/scripts/settings":
        if (!account.servers.includes(name)) throw new No(404, 10007, "This Worker does not exist on your account.");
        return { bindings: metadata?.bindings.map((it) => (it.type === "secret_text" ? { ...it, text: undefined } : it)) };
      case "GET workers/scripts/subdomain":
        if (!account.servers.includes(name)) throw new No(404, 10007, "This Worker does not exist on your account.");
        return { enabled: true };
      case "POST workers/scripts/subdomain":
        return json();
      case "DELETE workers/scripts":
        if (!account.servers.includes(name)) throw new No(404, 10007, "This Worker does not exist on your account.");
        account.servers = account.servers.filter((it) => it !== name);
        await running?.stop();
        running = undefined;
        return null;
      default:
        throw new No(404, 7003, `No route for ${method} ${path}`);
    }
  }

  const api = createServer(async (request, response) => {
    const parts: Buffer[] = [];
    for await (const part of request) parts.push(part as Buffer);
    const [, name, path] = SERVER.exec(request.url ?? "") ?? [];
    if (name) {
      if (!running || !account.servers.includes(name)) return void response.writeHead(404).end("error code: 1042");
      const headers = { Authorization: request.headers.authorization ?? "", "Content-Type": "application/json" };
      const said = await fetch(running.address + path, { method: request.method, headers, body: Buffer.concat(parts) });
      return void response.writeHead(said.status, { "Content-Type": "application/json" }).end(await said.text());
    }
    let status = 200;
    let said: object;
    try {
      if (request.headers.authorization !== `Bearer ${KEY}`) throw new No(401, 1000, "Invalid API Token");
      const type = request.headers["content-type"] ?? "";
      said = { success: true, errors: [], result: await answer(request.method ?? "", request.url ?? "", Buffer.concat(parts), type) };
    } catch (problem) {
      const no = problem instanceof No ? problem : new No(400, 0, String(problem));
      status = no.status;
      said = { success: false, errors: [{ code: no.code, message: no.message }], result: null };
    }
    response.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(said));
  });
  await new Promise<void>((ready) => api.listen(0, "127.0.0.1", ready));
  return {
    api: `http://127.0.0.1:${(api.address() as AddressInfo).port}`,
    account,
    /** As if the server there had been given something else, or not at all. */
    given(name: string, text?: string) {
      if (!metadata) return;
      const others = metadata.bindings.filter((it) => it.name !== name);
      metadata.bindings = text === undefined ? others : [...others, { type: "plain_text", name, text }];
    },
    state: () => ({ ...account, address: running?.address ?? "", metadata }),
    stop: async () => {
      await running?.stop();
      api.close();
      rmSync(kept, { recursive: true, force: true });
    },
  };
}
