// What's in the cloud copy: the words in the server's own database, and where each file is in the storage.
import { Refused, random } from "./env";
import { MOST } from "./room";
import type { Kept } from "./tools";

export interface Stored {
  key: string;
  size: number;
  stamp: string;
}

/** What Dogear wants changed. A path with only a stamp has the right file already. */
export interface Change {
  path: string;
  stamp: string;
  text?: string;
  key?: string;
}

export class Shelf {
  constructor(private readonly sql: SqlStorage) {
    sql.exec(`
      CREATE TABLE IF NOT EXISTS texts (path TEXT PRIMARY KEY, text TEXT, stamp TEXT, at INTEGER);
      CREATE TABLE IF NOT EXISTS files (path TEXT PRIMARY KEY, key TEXT, size INTEGER, stamp TEXT);
      CREATE TABLE IF NOT EXISTS rooms (key TEXT PRIMARY KEY, size INTEGER, until INTEGER);
      CREATE TABLE IF NOT EXISTS unwanted (key TEXT PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS total (one INTEGER PRIMARY KEY, size INTEGER);
      INSERT OR IGNORE INTO total VALUES (1, 0);
    `);
    // Dogear asks for the total every half a minute, and Cloudflare counts every row that's read. A file counts once,
    // however many notes have it. The triggers that are dropped are from before notes could share one.
    const times = (key: string) =>
      `(SELECT COUNT(*) FROM files WHERE key = ${key}) + (SELECT COUNT(*) FROM rooms WHERE key = ${key})`;
    sql.exec("CREATE INDEX IF NOT EXISTS files_by_key ON files (key)");
    for (const table of ["files", "rooms"]) {
      sql.exec(`
        DROP TRIGGER IF EXISTS ${table}_more;
        DROP TRIGGER IF EXISTS ${table}_less;
        CREATE TRIGGER IF NOT EXISTS ${table}_first AFTER INSERT ON ${table} WHEN ${times("NEW.key")} = 1 BEGIN
          UPDATE total SET size = size + NEW.size WHERE one = 1;
        END;
        CREATE TRIGGER IF NOT EXISTS ${table}_last AFTER DELETE ON ${table} WHEN ${times("OLD.key")} = 0 BEGIN
          UPDATE total SET size = size - OLD.size WHERE one = 1;
        END;
      `);
    }
  }

  texts(): Map<string, Kept> {
    const all = this.sql.exec<{ path: string; text: string; at: number }>("SELECT path, text, at FROM texts");
    return new Map([...all].map(({ path, text, at }) => [path, { text, at }]));
  }

  sizes(): Record<string, number> {
    const all = this.sql.exec<{ path: string; size: number }>("SELECT path, size FROM files");
    return Object.fromEntries([...all].map(({ path, size }) => [path, size]));
  }

  stamps(): Record<string, string> {
    const all = this.sql.exec<{ path: string; stamp: string }>("SELECT path, stamp FROM texts UNION ALL SELECT path, stamp FROM files");
    return Object.fromEntries([...all].map(({ path, stamp }) => [path, stamp]));
  }

  file(path: string): Stored | undefined {
    return this.sql.exec<{ key: string; size: number; stamp: string }>("SELECT key, size, stamp FROM files WHERE path = ?", path).toArray()[0];
  }

  /** With the room that's promised to files on their way. */
  used(): number {
    return this.sql.exec<{ size: number }>("SELECT size FROM total WHERE one = 1").one().size;
  }

  /** Room for a file that's sent soon, for this many seconds. None if it wouldn't fit. */
  promise(name: string, size: number, seconds: number): string | undefined {
    if (this.used() + size > MOST) return undefined;
    this.sql.exec("INSERT INTO rooms VALUES (?, ?, ?)", name, size, Date.now() + seconds * 1000);
    return name;
  }

  promised(key: string): { size: number; until: number } | undefined {
    return this.sql.exec<{ size: number; until: number }>("SELECT size, until FROM rooms WHERE key = ?", key).toArray()[0];
  }

  write(path: string, text: string, stamp: string) {
    this.sql.exec("INSERT OR REPLACE INTO texts VALUES (?, ?, ?, ?)", path, text, stamp, Date.now());
  }

  /** Puts a file that Dogear sent in its place. */
  keep(path: string, key: string, stamp: string) {
    const before = this.put(path, key, stamp);
    this.sql.exec("DELETE FROM rooms WHERE key = ?", key);
    this.forget(before);
  }

  /** Puts files that an AI sent in notes. They keep their room, so that other notes can have them too. */
  share(files: { path: string; key: string }[], stamp: string) {
    // First all of them, as one note can give up what another one gets.
    const before = files.map(({ path, key }) => this.put(path, key, stamp));
    before.forEach((key) => this.forget(key));
  }

  remove(path: string) {
    const before = this.take(path);
    this.sql.exec("DELETE FROM texts WHERE path = ?", path);
    this.forget(before);
  }

  /** Gives the key of the file that was there. */
  private put(path: string, key: string, stamp: string): string | undefined {
    const promised = this.promised(key);
    if (!promised) throw new Refused("That file isn't here any more. Send it again.");
    const before = this.take(path);
    this.sql.exec("INSERT INTO files VALUES (?, ?, ?, ?)", path, key, promised.size, stamp);
    return before;
  }

  private take(path: string): string | undefined {
    const key = this.file(path)?.key;
    this.sql.exec("DELETE FROM files WHERE path = ?", path);
    return key;
  }

  /** Once no note has a file any more, it goes, also if there was still time to give it to another. */
  private forget(key: string | undefined) {
    if (key === undefined || this.sql.exec("SELECT 1 FROM files WHERE key = ? LIMIT 1", key).toArray().length) return;
    this.sql.exec("DELETE FROM rooms WHERE key = ?", key);
    this.sql.exec("INSERT OR IGNORE INTO unwanted VALUES (?)", key);
  }

  change({ path, stamp, text, key }: Change) {
    if (text !== undefined) this.write(path, text, stamp);
    else if (key !== undefined) this.keep(path, key, stamp);
    else this.sql.exec("UPDATE files SET stamp = ? WHERE path = ?", stamp, path);
  }

  /** Files in the storage that nothing needs any more, and when the next one won't be needed. */
  unwanted(): { keys: string[]; next: number | null } {
    const now = Date.now();
    const unused = "NOT EXISTS (SELECT 1 FROM files WHERE files.key = rooms.key)";
    this.sql.exec(`INSERT OR IGNORE INTO unwanted SELECT key FROM rooms WHERE until < ? AND ${unused}`, now);
    this.sql.exec("DELETE FROM rooms WHERE until < ?", now);
    const keys = [...this.sql.exec<{ key: string }>("SELECT key FROM unwanted LIMIT 1000")].map(({ key }) => key);
    const { next } = this.sql.exec<{ next: number | null }>("SELECT MIN(until) AS next FROM rooms").one();
    return { keys, next };
  }

  deleted(keys: string[]) {
    for (const key of keys) this.sql.exec("DELETE FROM unwanted WHERE key = ?", key);
  }
}

/** The name a file from Dogear has in the storage. It says nothing about the note. */
export const newKey = () => `dogear/${random()}`;
