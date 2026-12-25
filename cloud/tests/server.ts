// The real server on this computer, in the program Cloudflare runs it with, and a stand-in for their storage's address:
// it takes a link only if it's signed right, for the same file and size.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { AwsV4Signer } from "aws4fetch";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";

export const DOGEAR = "a-long-secret-that-only-dogear-has";
export const CODE = "ABCD-EFGH-JKLM-NPQR-STUV";
const ADDRESS = "https://dogear.example.workers.dev";
const built = (name: string) => readFileSync(fileURLToPath(new URL(`../dist/${name}`, import.meta.url)));
const hash = (text: string) => createHash("sha256").update(text).digest("hex");

async function bodyOf(request: IncomingMessage): Promise<Buffer> {
  const parts: Buffer[] = [];
  for await (const part of request) parts.push(part as Buffer);
  return Buffer.concat(parts);
}

/** What Dogear gives its server when it puts it there. */
export interface Given {
  server: string;
  tools: Uint8Array;
  env: Record<string, string>;
  /** The folder for what it keeps. Without one, that's gone when it stops. */
  kept?: string;
}

const given = (): Given => ({
  server: built("server.js").toString(),
  tools: built("dogear.wasm"),
  env: {
    ADDRESS,
    FILES_AT: "https://files.example/dogear-files",
    FILES_ID: "the-id",
    FILES_SECRET: "the-secret",
    DOGEAR_HASH: hash(DOGEAR),
    CODE_HASH: hash(CODE.replaceAll("-", "")),
    VERSION: "1.2.3",
  },
});

/** Cloudflare's address for storage. */
async function storage(env: Given["env"], bucket: () => ReturnType<Miniflare["getR2Bucket"]>): Promise<Server> {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "", `http://${request.headers.host}`);
    const names = (url.searchParams.get("X-Amz-SignedHeaders") ?? "").split(";").filter((name) => name !== "host");
    const plain = new URL(url.pathname, url);
    plain.searchParams.set("X-Amz-Expires", url.searchParams.get("X-Amz-Expires") ?? "");
    const right = await new AwsV4Signer({
      url: plain.href,
      method: request.method,
      headers: Object.fromEntries(names.map((name) => [name, String(request.headers[name])])),
      datetime: url.searchParams.get("X-Amz-Date") ?? "",
      accessKeyId: env.FILES_ID,
      secretAccessKey: env.FILES_SECRET,
      service: "s3",
      region: "auto",
      signQuery: true,
      allHeaders: true,
    }).sign();
    if (url.searchParams.get("X-Amz-Signature") !== right.url.searchParams.get("X-Amz-Signature")) {
      return void response.writeHead(403).end("SignatureDoesNotMatch");
    }
    const files = await bucket();
    const key = decodeURIComponent(url.pathname.split("/").slice(2).join("/"));
    if (request.method === "PUT") {
      await files.put(key, await bodyOf(request));
      return void response.writeHead(200).end();
    }
    const file = await files.get(key);
    if (!file) return void response.writeHead(404).end();
    response.writeHead(200).end(Buffer.from(await file.arrayBuffer()));
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  return server;
}

export async function start({ server, tools, env, kept } = given()) {
  const files = await storage(env, () => mf.getR2Bucket("FILES"));
  const bucket = new URL(env.FILES_AT).pathname;
  const options = convertV4MiniflareOptions({
    port: 0,
    resourcePersistencePath: kept,
    modules: [
      { type: "ESModule", path: "server.js", contents: server },
      { type: "CompiledWasm", path: "dogear.wasm", contents: tools },
    ],
    compatibilityDate: "2026-12-01",
    compatibilityFlags: ["global_fetch_strictly_public"],
    durableObjects: { BOX: { className: "Box", useSQLite: true } },
    r2Buckets: ["FILES"],
    kvNamespaces: ["OAUTH_KV"],
    bindings: { ...env, FILES_AT: `http://127.0.0.1:${(files.address() as AddressInfo).port}${bucket}` },
  });
  const mf: Miniflare = new Miniflare(options);
  const address = (await mf.ready).origin;
  const ask = (path: string, init?: Parameters<typeof mf.dispatchFetch>[1]) =>
    mf.dispatchFetch(env.ADDRESS + path, { redirect: "manual", ...init });

  return {
    /** On this computer. */
    address,
    ask,
    files: () => mf.getR2Bucket("FILES"),
    stop: async () => {
      await mf.dispose();
      files.close();
    },
    /** As Dogear asks. */
    async dogear<T>(what: string, body: unknown = {}): Promise<T> {
      const headers = { Authorization: `Bearer ${DOGEAR}` };
      return (await (await ask(`/dogear/${what}`, { method: "POST", headers, body: JSON.stringify(body) })).json()) as T;
    },
  };
}

export type Started = Awaited<ReturnType<typeof start>>;

const JSON_BODY = { "Content-Type": "application/json" };
const FORM = { "Content-Type": "application/x-www-form-urlencoded" };
const VERIFIER = "a-verifier-that-is-long-enough-to-be-one-0123456789";
const BACK = "https://claude.ai/api/mcp/auth_callback";

/** Opens the page to let an AI in, as Claude does, and answers it. */
export async function answerPage(server: Started, code: string, answer = "allow") {
  const about = { client_name: "Claude <b>", redirect_uris: [BACK], token_endpoint_auth_method: "none" };
  const made = await server.ask("/register", { method: "POST", headers: JSON_BODY, body: JSON.stringify(about) });
  const { client_id } = (await made.json()) as { client_id: string };
  const asked = new URLSearchParams({
    response_type: "code",
    client_id,
    redirect_uri: BACK,
    state: "s",
    code_challenge: createHash("sha256").update(VERIFIER).digest("base64url"),
    code_challenge_method: "S256",
    resource: `${ADDRESS}/mcp`,
  });
  const page = await server.ask(`/authorize?${asked}`);
  const html = await page.text();
  const handle = /name="handle" value="([^"]+)"/.exec(html)?.[1] ?? "";
  const cookie = page.headers.getSetCookie().map((it) => it.split(";")[0]).join("; ");
  const answered = await server.ask(`/authorize?${asked}`, {
    method: "POST",
    headers: { ...FORM, Cookie: cookie, Origin: ADDRESS },
    body: new URLSearchParams({ handle, code, answer }).toString(),
  });
  return { client_id, html, answered };
}

/** An AI that's been let in, and calls tools. */
export async function letIn(server: Started) {
  const { client_id, answered } = await answerPage(server, CODE.toLowerCase());
  const code = new URL(answered.headers.get("Location") ?? "").searchParams.get("code") ?? "";
  const asked = { grant_type: "authorization_code", code, client_id, redirect_uri: BACK, code_verifier: VERIFIER };
  const body = new URLSearchParams(asked).toString();
  const { access_token } = (await (await server.ask("/token", { method: "POST", headers: FORM, body })).json()) as {
    access_token: string;
  };
  const headers = { ...JSON_BODY, Authorization: `Bearer ${access_token}` };
  const say = (message: unknown) => server.ask("/mcp", { method: "POST", headers, body: JSON.stringify(message) });
  return {
    say,
    async call(name: string, args: unknown) {
      const answer = await say({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
      const { result } = (await answer.json()) as {
        result: { isError?: boolean; content: { text: string; data: string }[] };
      };
      return { worked: !result.isError, text: result.content[0].text, content: result.content };
    },
  };
}
