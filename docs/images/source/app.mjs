// Dogear's own pages in a browser, with a stand-in for the part that's written in Rust.
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("../../../", import.meta.url));
const dist = join(root, "dist");
const TYPES = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".woff2": "font/woff2" };

/** Serves the built app at /, and at /stage an empty page with its colours and fonts, to put its windows on. */
export async function serve() {
  if (!existsSync(join(dist, "index.html"))) throw new Error("Build the app first: npm run build");
  const styles = readFileSync(join(dist, "index.html"), "utf8").match(/<link rel="stylesheet"[^>]*>/g).join("");
  const server = createServer((request, response) => {
    const path = new URL(request.url, "http://localhost").pathname;
    if (path === "/stage") {
      response.writeHead(200, { "content-type": "text/html" });
      return response.end(`<!doctype html><meta charset="utf-8">${styles}<body style="background:transparent;overflow:hidden">`);
    }
    const file = join(dist, path === "/" ? "index.html" : path);
    if (!file.startsWith(dist) || !existsSync(file)) return response.writeHead(404).end();
    response.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
    response.end(readFileSync(file));
  });
  await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
  return { address: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

/** Takes the place of Tauri. It runs in the page, so it can't use anything from this file. `?window=note` in the address
    makes it the note box. */
export function standIn({ notes, plans = [], fixed = [], overview, connection, cloudCopy = null, noteBox, pictures, frames }) {
  const label = new URLSearchParams(location.search).get("window") ?? "notebook";
  const listeners = {};
  const callbacks = new Map();
  const tell = (event, payload = null) => (listeners[event] ?? []).forEach((id) => callbacks.get(id)?.({ event, id, payload }));
  /** A sentence, as loud as its syllables. */
  const VOICE = "1123100223321021321002332101331021233100122131002331022132";

  async function invoke(command, args = {}) {
    if (command === "plugin:event|listen") {
      (listeners[args.event] ??= []).push(args.handler);
      return args.handler;
    }
    if (command === "plugin:window|is_maximized") return false;
    if (command === "overview") return overview;
    if (command === "connection") return connection;
    if (command === "cloud_copy") return structuredClone(cloudCopy);
    if (command === "notes") return structuredClone(notes);
    if (command === "fixed_notes") return structuredClone(fixed);
    if (command === "plans") return structuredClone(plans);
    if (command === "note_box") return structuredClone(noteBox);
    if (command === "app_picture") return pictures[args.exe];
    if (command === "switch_note") {
      noteBox.video = !noteBox.video;
      tell("note-box");
    }
    if (command === "listen_to_me") {
      const { number } = args;
      tell("talk", { told: "listening", number, microphone: "Microphone" });
      for (const loud of VOICE) tell("talk", { told: "loud", number, loud: loud / 3 });
    }
    const found = notes.find((it) => it.id === args.id);
    if (found && command === "given_to_claude") found.note.status = "claude";
    if (found && command === "close_note") found.note.status = "fixed";
    return null;
  }

  let last = 0;
  Object.assign(window, {
    __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => {} },
    __TAURI_INTERNALS__: {
      invoke,
      metadata: { currentWindow: { label }, currentWebview: { label, windowLabel: label } },
      transformCallback: (callback) => {
        callbacks.set(++last, callback);
        return last;
      },
      unregisterCallback: (id) => callbacks.delete(id),
      // A note's folder is /notes/<its picture>/<its picture once fixed>.
      convertFileSrc: (path) => {
        const [, , before, after] = path.split("/");
        const frame = frames.findIndex((name) => path.endsWith(name));
        if (frame >= 0) return (pictures[`${before}Frames`] ?? pictures.benchFrames)[frame];
        if (path.endsWith("marked.png")) return pictures[`${before}Marked`];
        return pictures[path.endsWith("fix.png") ? after : before] ?? "";
      },
    },
  });
}
