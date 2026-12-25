// Dogear's own code (src-tauri/cloud), which answers an AI's message as it would on your computer. It sees the notes as
// files in a folder, so they're put in one that's only in memory, and what it changed is read back from there.
import { ConsoleStdout, Directory, File, type Inode, OpenFile, PreopenDirectory, WASI } from "@bjorn3/browser_wasi_shim";
import dogear from "./dogear.wasm";
import type { Pieces } from "./sent";

export interface Kept {
  text: string;
  /** When it was changed, in milliseconds. */
  at: number;
}

export type Wanted = { put: "link" | "picture"; path: string } | { put: "room"; name: string; size: number };

export interface Reply {
  answer: unknown;
  wanted: Wanted[];
  done: unknown[];
}

export interface Question {
  message: unknown;
  code: string;
  fresh: string;
  files: Record<string, number>;
  coming: Record<string, number>;
}

export interface Ran {
  reply: Reply;
  /** The files with words that are new or different, by their path. */
  texts: Map<string, string>;
  /** The files an AI had sent that are in a note now: the path there, and the name it was sent as. */
  taken: Map<string, string>;
}

/** The library's files have no time, and Dogear asks which plan is the newest. One that's made here is never asked about. */
class Dated extends File {
  constructor(data: Uint8Array, readonly at: number) {
    super(data);
  }

  stat() {
    const about = super.stat();
    about.mtim = BigInt(this.at) * 1_000_000n;
    return about;
  }
}

/** One that an AI sent. */
class Sent extends Dated {
  constructor(pieces: Pieces) {
    super(new Uint8Array(), Date.now());
    // The library only asks how long it is, and for slices of it. Dogear never writes in one.
    this.data = pieces as unknown as Uint8Array;
  }
}

/** Puts something in the folder, making the folders it's in. */
function put(root: Directory, path: string, inode: Inode) {
  const parts = path.split("/");
  const name = parts.pop() ?? "";
  let folder = root;
  for (const part of parts) {
    let next = folder.contents.get(part);
    if (!(next instanceof Directory)) folder.contents.set(part, (next = new Directory(new Map())));
    folder = next as Directory;
  }
  folder.contents.set(name, inode);
}

function* filesIn(folder: Directory, path = ""): Generator<[string, File]> {
  for (const [name, inode] of folder.contents) {
    if (inode instanceof Directory) yield* filesIn(inode, `${path}${name}/`);
    else if (inode instanceof File) yield [path + name, inode];
  }
}

/** Dogear writes a note's page and how to write a plan for AIs that read the files. Here nobody can. */
const isKept = (path: string) => /(^|\/)note\.json$|\/plans\/[^/]+\.(md|json)$/.test(path) && !path.endsWith("/how-to-write-one.md");

export function run(texts: Map<string, Kept>, sent: Map<string, Pieces>, question: Question): Ran {
  const notes = new Directory(new Map());
  const uploads = new Directory(new Map());
  for (const [path, { text, at }] of texts) put(notes, path, new Dated(new TextEncoder().encode(text), at));
  for (const [name, pieces] of sent) put(uploads, name, new Sent(pieces));
  const names = new Map([...uploads.contents].map(([name, file]) => [file, name]));

  let said = "";
  let problem = "";
  const [out, err] = [new TextDecoder(), new TextDecoder()];
  const wasi = new WASI([], [], [
    new OpenFile(new File(new TextEncoder().encode(JSON.stringify(question)))),
    new ConsoleStdout((bytes) => void (said += out.decode(bytes, { stream: true }))),
    new ConsoleStdout((bytes) => void (problem += err.decode(bytes, { stream: true }))),
    new PreopenDirectory("/", new Map([["notes", notes], ["sent", uploads]])),
    // Or it writes the notes' names in Cloudflare's log.
  ], { debug: false });
  const program = new WebAssembly.Instance(dogear, { wasi_snapshot_preview1: wasi.wasiImport });
  const ended = wasi.start(program as Parameters<typeof wasi.start>[0]);
  if (ended !== 0) throw new Error(`Dogear's tools stopped (${ended}): ${problem}`);

  const ran: Ran = { reply: JSON.parse(said) as Reply, texts: new Map(), taken: new Map() };
  for (const [path, file] of filesIn(notes)) {
    const name = names.get(file);
    if (name !== undefined) ran.taken.set(path, name);
    else if (isKept(path)) {
      const text = new TextDecoder().decode(file.data);
      if (texts.get(path)?.text !== text) ran.texts.set(path, text);
    }
  }
  return ran;
}
