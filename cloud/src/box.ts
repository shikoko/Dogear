// The cloud copy itself. There's one, and it does one thing at a time, so nothing is changed from two sides at once.
//
// The notes on your computer are the real ones. Dogear sends them here, and what an AI does here is kept as a list, which
// Dogear does again with the real notes. Until it has, it can't change anything here.
import { DurableObject } from "cloudflare:workers";
import { type Env, random, Refused } from "./env";
import { FOR_AN_AI, FOR_DOGEAR, KEPT, toDownload, toSend } from "./links";
import { Counter, MOST } from "./room";
import { look, type Pieces } from "./sent";
import { type Change, newKey, Shelf } from "./shelf";
import { type Reply, run, type Wanted } from "./tools";

const SENT = "sent/";
/** Cloudflare lets a server ask its storage for 1,000 things in one call, and a video takes up to three. */
const MOST_AT_ONCE = 300;
/** An hour more than Dogear's links work, for a file that's still on its way then. */
const LATE = 60 * 60;

export interface News {
  /** Changes with everything that's changed here. */
  revision: number;
  /** What an AI did that Dogear hasn't, the oldest first. Each has a number. */
  done: { number: number; did: unknown }[];
  used: number;
  most: number;
  /** Which AI was here last, and when. */
  asked: { by: string; at: string } | null;
  version: string;
}

interface Message {
  jsonrpc?: string;
  id?: unknown;
  method?: string;
  params?: { name?: string; arguments?: { notes?: { after_picture?: unknown; after_video?: unknown }[] } };
}

export class Box extends DurableObject<Env> {
  private shelf!: Shelf;
  private counter!: Counter;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.open();
  }

  private open() {
    const { sql } = this.ctx.storage;
    this.shelf = new Shelf(sql);
    this.counter = new Counter(sql);
    sql.exec("CREATE TABLE IF NOT EXISTS done (number INTEGER PRIMARY KEY AUTOINCREMENT, did TEXT)");
    sql.exec("CREATE TABLE IF NOT EXISTS about (name TEXT PRIMARY KEY, value TEXT)");
  }

  private about(name: string): string | undefined {
    return this.ctx.storage.sql.exec<{ value: string }>("SELECT value FROM about WHERE name = ?", name).toArray()[0]?.value;
  }

  private say(name: string, value: string) {
    this.ctx.storage.sql.exec("INSERT OR REPLACE INTO about VALUES (?, ?)", name, value);
  }

  private revision = () => Number(this.about("revision") ?? 0);

  private changed() {
    this.say("revision", String(this.revision() + 1));
  }

  /** An AI's message, and its answer. Null if it wants none. */
  async ask(message: Message, by: string): Promise<unknown> {
    try {
      const { sent, coming } = await this.lookAtSent(message);
      // Nothing waits from here until what changed is saved, so nothing comes in between.
      const question = { message, code: random(), fresh: random().slice(0, 12), files: this.shelf.sizes(), coming };
      const { reply, texts, taken } = run(this.shelf.texts(), sent, question);
      this.ctx.storage.transactionSync(() => {
        for (const [path, text] of texts) this.shelf.write(path, text, "cloud");
        this.shelf.share([...taken].map(([path, name]) => ({ path, key: SENT + name })), "cloud");
        for (const did of reply.done) this.ctx.storage.sql.exec("INSERT INTO done (did) VALUES (?)", JSON.stringify(did));
        if (texts.size + taken.size + reply.done.length) this.changed();
        this.say("asked", JSON.stringify({ by, at: new Date().toISOString() }));
      });
      await this.tidyLater();
      return await this.filledIn(reply, question.code);
    } catch (problem) {
      if (!(problem instanceof Refused)) throw problem;
      return { jsonrpc: "2.0", id: message.id, result: { isError: true, content: [{ type: "text", text: problem.message }] } };
    }
  }

  /**
   * The files an AI sent that it now has an answer with. For one that hasn't come, `coming` has when its link stops
   * working. Dogear's code says what's wrong with each.
   */
  private async lookAtSent(message: Message): Promise<{ sent: Map<string, Pieces>; coming: Record<string, number> }> {
    const sent = new Map<string, Pieces>();
    const coming: Record<string, number> = {};
    const notes = message.params?.name === "ready_to_check" ? message.params.arguments?.notes : [];
    const named = (Array.isArray(notes) ? notes : []).flatMap((note) => [note?.after_picture, note?.after_video]);
    const texts = named.filter((it) => typeof it === "string").map((it) => it.trim().replace(/^[`"]+|[`"]+$/g, ""));
    const names = [...new Set(texts)];
    if (names.length > MOST_AT_ONCE) {
      throw new Refused(`One call can have ${MOST_AT_ONCE} pictures and videos. Nothing is saved: give fewer notes at once.`);
    }
    await Promise.all(
      names.map(async (name) => {
        const promised = this.shelf.promised(SENT + name);
        if (!promised) return;
        const pieces = await look(promised.size, async (offset, length) => {
          this.counter.count({ reads: 1 });
          const file = await this.env.FILES.get(SENT + name, { range: { offset, length } });
          return file?.size === promised.size ? new Uint8Array(await file.arrayBuffer()) : undefined;
        });
        if (pieces) sent.set(name, pieces);
        else coming[name] = promised.until - (KEPT - FOR_AN_AI) * 1000;
      }),
    );
    return { sent, coming };
  }

  /** Puts the links and pictures where Dogear's code left a stand-in for them. */
  private async filledIn({ answer, wanted }: Reply, code: string): Promise<unknown> {
    if (!wanted.length) return answer;
    const filled = await Promise.all(wanted.map((it) => this.filling(it)));
    const text = JSON.stringify(answer).replace(new RegExp(`${code}-(\\d+)-`, "g"), (_, number: string) =>
      // Inside of text in JSON.
      JSON.stringify(filled[Number(number)]).slice(1, -1),
    );
    return JSON.parse(text);
  }

  private async filling(wanted: Wanted): Promise<string> {
    if (wanted.put === "room") {
      const key = this.shelf.promise(SENT + wanted.name, wanted.size, KEPT);
      if (!key) throw new Refused("The cloud copy is full, so nothing more can be sent. Say what changed without it, with `why_no_after`.");
      this.counter.count({ changes: 1 });
      return toSend(this.env, key, wanted.size, FOR_AN_AI);
    }
    const file = this.shelf.file(wanted.path);
    if (!file) throw new Refused("That file isn't here any more. Read the note again.");
    this.counter.count({ reads: 1 });
    if (wanted.put === "link") return toDownload(this.env, file.key, FOR_AN_AI);
    const picture = await this.env.FILES.get(file.key);
    if (!picture) throw new Refused("That picture isn't here any more. Read the note again.");
    return new Uint8Array(await picture.arrayBuffer()).toBase64();
  }

  news(): News {
    const done = [...this.ctx.storage.sql.exec<{ number: number; did: string }>("SELECT number, did FROM done ORDER BY number")];
    return {
      revision: this.revision(),
      done: done.map(({ number, did }) => ({ number, did: JSON.parse(did) })),
      used: this.shelf.used(),
      most: MOST,
      asked: JSON.parse(this.about("asked") ?? "null"),
      version: this.env.VERSION,
    };
  }

  /** What's here, for Dogear to compare. */
  have(): Record<string, string> {
    return this.shelf.stamps();
  }

  /** Links to send files to that belong together. Null if they don't all fit. */
  async room({ sizes }: { sizes: number[] }): Promise<{ key: string; link: string }[] | null> {
    if (this.shelf.used() + sizes.reduce((sum, size) => sum + size, 0) > MOST) return null;
    this.counter.count({ changes: sizes.length });
    const keys = sizes.flatMap((size) => this.shelf.promise(newKey(), size, FOR_DOGEAR + LATE) ?? []);
    await this.tidyLater();
    return Promise.all(keys.map(async (key, at) => ({ key, link: await toSend(this.env, key, sizes[at], FOR_DOGEAR) })));
  }

  /** A link to a file an AI sent, for Dogear to have it too. Null if it's gone. */
  async sent({ name }: { name: string }): Promise<{ link: string } | null> {
    const taken = this.ctx.storage.sql.exec<{ key: string }>("SELECT key FROM files WHERE key = ?", SENT + name).toArray()[0];
    if (!taken) return null;
    this.counter.count({ reads: 1 });
    return { link: await toDownload(this.env, taken.key, FOR_DOGEAR) };
  }

  /** `after` is the number of the last thing an AI did that Dogear has done too. */
  async change({ after, set, gone }: { after: number; set: Change[]; gone: string[] }): Promise<{ revision: number } | { behind: true }> {
    const keys = set.flatMap(({ key }) => key ?? []);
    this.counter.count({ reads: keys.length });
    const came = await Promise.all(keys.map(async (key) => (await this.env.FILES.head(key))?.size === this.shelf.promised(key)?.size));
    if (came.includes(false)) throw new Refused("Not all of a file came. Send it again.");
    const { sql } = this.ctx.storage;
    const revision = this.ctx.storage.transactionSync(() => {
      sql.exec("DELETE FROM done WHERE number <= ?", after);
      if (sql.exec("SELECT number FROM done LIMIT 1").toArray().length) return undefined;
      gone.forEach((path) => this.shelf.remove(path));
      set.forEach((change) => this.shelf.change(change));
      this.changed();
      return this.revision();
    });
    await this.tidyLater();
    return revision === undefined ? { behind: true } : { revision };
  }

  /** Deletes everything, before the server itself is deleted: a storage has to be empty for that. */
  async empty(): Promise<{ left: boolean }> {
    this.counter.count({ changes: 1 });
    const { objects, truncated } = await this.env.FILES.list();
    if (objects.length) await this.env.FILES.delete(objects.map(({ key }) => key));
    if (!truncated) {
      await this.ctx.storage.deleteAll();
      this.open();
    }
    return { left: truncated };
  }

  private async tidyLater() {
    const { keys, next } = this.shelf.unwanted();
    if (keys.length) await this.ctx.storage.setAlarm(Date.now() + 1000);
    else if (next && !(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(next + 1000);
  }

  async alarm() {
    const { keys } = this.shelf.unwanted();
    if (keys.length) {
      await this.env.FILES.delete(keys);
      this.shelf.deleted(keys);
    }
    await this.tidyLater();
  }
}
