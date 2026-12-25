// The page where you let an AI in, with the code from Dogear's settings.
import { AuthorizationError, CimdFetchError, type ConsentDescription } from "@cloudflare/workers-oauth-provider";
import { type Env, isRight } from "./env";

const escape = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

const STYLE = `
  :root { color-scheme: dark; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #000; color: #e8e8e8;
         font: 16px/1.5 system-ui, sans-serif; }
  main { max-width: 26rem; padding: 2rem; }
  h1 { font-size: 1.4rem; line-height: 1.3; margin: 0 0 1rem; }
  label { display: block; margin: 1.5rem 0 .4rem; }
  input { width: 100%; box-sizing: border-box; padding: .7rem; font: 1rem ui-monospace, monospace; background: #161616;
          color: inherit; border: 1px solid #555; }
  button { margin: 1.2rem .6rem 0 0; padding: .6rem 1.2rem; font: inherit; border: 1px solid #555; background: #222;
           color: inherit; cursor: pointer; }
  button[value=allow] { background: #ffd23f; border-color: #ffd23f; color: #000; }
  .wrong { color: #ff8f7a; }
`;

const page = (title: string, body: string) =>
  `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">` +
  `<title>${title}</title><style>${STYLE}</style><main><h1>${title}</h1>${body}</main></html>`;

function question(about: ConsentDescription, handle: string, wrong: boolean): string {
  const who = escape(about.clientName);
  const from = about.clientDomain
    ? `It's from <b>${escape(about.clientDomain)}</b>.`
    : "It says itself that this is its name.";
  const local = about.redirectIsLoopback ? "<p>It's a program on this computer. Go on only if you just started this there.</p>" : "";
  return page(
    `Let ${who} read your Dogear notes?`,
    `<p>It sees the notes, pictures, videos and test plans in the cloud copy. It can answer them and send you test plans.
     It can't mark a note as fixed.</p>
     <p>${from} You go back to <b>${escape(about.redirectHost)}</b> after this.</p>${local}
     <form method="post">
       <input type="hidden" name="handle" value="${escape(handle)}">
       <label for="code">The code from Dogear's settings, under Cloud copy</label>
       <input id="code" name="code" autocomplete="off" spellcheck="false" autofocus>
       ${wrong ? '<p class="wrong" role="alert">That code isn\'t right. Copy it again in Dogear.</p>' : ""}
       <button name="answer" value="allow">Let it in</button><button name="answer" value="deny">Don't</button>
     </form>`,
  );
}

const shown = (html: string, headers = new Headers(), status = 200) => {
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  return new Response(html, { status, headers });
};

const goTo = (address: string, headers = new Headers()) => {
  headers.set("Location", address);
  return new Response(null, { status: 302, headers });
};

/** However it was typed or pasted. */
const plain = (code: unknown) => String(code ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

async function ask(request: Request, env: Env, wrong = false): Promise<Response> {
  const wanted = await env.OAUTH_PROVIDER.parseAuthRequest(request);
  const about = await env.OAUTH_PROVIDER.describeConsent(wanted);
  const { handle, headers } = await env.OAUTH_PROVIDER.beginConsent(wanted);
  return shown(question(about, handle, wrong), headers, wrong ? 403 : 200);
}

async function answered(request: Request, env: Env): Promise<Response> {
  const form = await request.clone().formData();
  const handle = String(form.get("handle"));
  if (form.get("answer") !== "allow") {
    const denied = await env.OAUTH_PROVIDER.denyConsent(request, handle);
    return goTo(denied.headers.get("Location") ?? "/", denied.headers);
  }
  // The same question again: the address still has it.
  if (!(await isRight(plain(form.get("code")), env.CODE_HASH))) return ask(new Request(request.url), env, true);
  const approved = await env.OAUTH_PROVIDER.approveConsent(request, handle);
  const { clientName } = await env.OAUTH_PROVIDER.describeConsent(approved.request);
  const { redirectTo } = await env.OAUTH_PROVIDER.completeAuthorization({
    request: approved.request,
    userId: "you",
    metadata: { by: clientName },
    scope: approved.request.scope,
    props: { by: clientName },
  });
  return goTo(redirectTo, approved.headers);
}

export async function consent(request: Request, env: Env): Promise<Response> {
  try {
    if (request.method === "GET") return await ask(request, env);
    if (request.method === "POST") return await answered(request, env);
    return new Response(null, { status: 405 });
  } catch (problem) {
    if (problem instanceof AuthorizationError && problem.redirectTo) return goTo(problem.redirectTo);
    if (problem instanceof AuthorizationError || problem instanceof CimdFetchError) {
      return shown(page("That didn't work", "<p>Start again from Claude, or from where you came.</p>"), undefined, 400);
    }
    throw problem;
  }
}
