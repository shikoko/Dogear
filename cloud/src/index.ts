// Dogear's cloud copy: your notes, for an AI that can't reach your computer. It runs in your own Cloudflare account, where
// Dogear puts it (src-tauri/copy). An AI comes in at /mcp once you've let it in, and Dogear itself at /dogear.
import { WorkerEntrypoint } from "cloudflare:workers";
import OAuthProvider from "@cloudflare/workers-oauth-provider";
import type { Box } from "./box";
import { consent } from "./consent";
import { type Env, isRight, Refused } from "./env";

export { Box } from "./box";

const DAY = 24 * 60 * 60;

/** There's only one: everything in it is yours. */
const box = (env: Env): DurableObjectStub<Box> => env.BOX.get(env.BOX.idFromName("notes"));

const said = (problem: string, status: number) => Response.json({ problem }, { status });

/** The Model Context Protocol, one message in each request. There's nothing to listen to, so only POST means something. */
class Tools extends WorkerEntrypoint<Env, { by?: string }> {
  async fetch(request: Request) {
    if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
    const message: unknown = await request.json().catch(() => undefined);
    if (typeof message !== "object" || message === null || Array.isArray(message)) {
      const error = { code: -32600, message: "Send one JSON-RPC message." };
      return Response.json({ jsonrpc: "2.0", id: null, error }, { status: 400 });
    }
    const answer = await box(this.env).ask(message, this.ctx.props.by ?? "");
    return answer === null ? new Response(null, { status: 202 }) : Response.json(answer);
  }
}

/** What Dogear asks for. The name in the address is the name of what it wants done. */
async function dogear(request: Request, env: Env, what: string): Promise<Response> {
  const token = request.headers.get("Authorization")?.replace(/^Bearer /, "") ?? "";
  if (!(await isRight(token, env.DOGEAR_HASH))) return said("This isn't the Dogear that made the cloud copy.", 401);
  if (request.method !== "POST") return new Response(null, { status: 405 });
  const asked = await request.json<never>();
  const there = box(env);
  switch (what) {
    case "news":
      return Response.json(await there.news());
    case "have":
      return Response.json(await there.have());
    case "room":
      return Response.json(await there.room(asked));
    case "sent":
      return Response.json(await there.sent(asked));
    case "change":
      return Response.json(await there.change(asked));
    case "empty":
      return Response.json(await there.empty());
    default:
      return said("There's no such thing here. Dogear may be newer than its cloud copy.", 404);
  }
}

const everythingElse = {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === "/authorize") return consent(request, env);
    if (pathname.startsWith("/dogear/")) {
      return dogear(request, env, pathname.slice("/dogear/".length)).catch((problem: unknown) => {
        // The kind of error is lost on the way from the cloud copy.
        const refused = problem instanceof Error && (problem instanceof Refused || problem.name === "Refused");
        if (!refused) console.error(problem);
        return refused ? said(problem.message, 409) : said("Something went wrong in the cloud copy.", 500);
      });
    }
    return new Response("Nothing to see here.", { status: 404 });
  },
};

let provider: OAuthProvider<Env> | undefined;

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext) {
    provider ??= new OAuthProvider<Env>({
      apiRoute: "/mcp",
      apiHandler: Tools,
      defaultHandler: everythingElse,
      authorizeEndpoint: "/authorize",
      tokenEndpoint: "/token",
      clientRegistrationEndpoint: "/register",
      clientIdMetadataDocumentEnabled: true,
      resourceMetadata: { resource: `${env.ADDRESS}/mcp`, authorization_servers: [env.ADDRESS], resource_name: "Dogear" },
      // An AI that's used stays signed in.
      refreshTokenIdleTTL: 180 * DAY,
    });
    return provider.fetch(request, env, ctx);
  },
};
