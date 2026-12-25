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

/** An hour more than a link works, for a file that's still on its way then. */
const LATE = 60 * 60 * 1000;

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
    // Dogear asks for this every half a minute, and Cloudflare counts every row that's read.
    for (const table of ["files", "rooms"]) {
      sql.exec(`
        CREATE TRIGGER IF NOT EXISTS ${table}_more AFTER INSERT ON ${table} BEGIN
          UPDATE total SET size = size + NEW.size WHERE one = 1;
        END;
        CREATE TRIGGER IF NOT EXISTS ${table}_less AFTER DELETE ON ${table} BEGIN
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

  /** Room for a file that's sent soon. None if it wouldn't fit. */
  promise(name: string, size: number, seconds: number): string | undefined {
    if (this.used() + size > MOST) return undefined;
    this.sql.exec("INSERT INTO rooms VALUES (?, ?, ?)", name, size, Date.now() + seconds * 1000 + LATE);
    return name;
  }

  promised(key: string): number | undefined {
    return this.sql.exec<{ size: number }>("SELECT size FROM rooms WHERE key = ?", key).toArray()[0]?.size;
  }

  write(path: string, text: string, stamp: string) {
    this.sql.exec("INSERT OR REPLACE INTO texts VALUES (?, ?, ?, ?)", path, text, stamp, Date.now());
  }

  /** Puts a file that was sent in its place. */
  keep(path: string, key: string, stamp: string) {
    const size = this.promised(key);
    if (size === undefined) throw new Refused("That file took too long to come. Send it again.");
    this.remove(path);
    this.sql.exec("INSERT INTO files VALUES (?, ?, ?, ?)", path, key, size, stamp);
    this.sql.exec("DELETE FROM rooms WHERE key = ?", key);
  }

  remove(path: string) {
    this.sql.exec("INSERT OR IGNORE INTO unwanted SELECT key FROM files WHERE path = ?", path);
    this.sql.exec("DELETE FROM files WHERE path = ?", path);
    this.sql.exec("DELETE FROM texts WHERE path = ?", path);
  }

  change({ path, stamp, text, key }: Change) {
    if (text !== undefined) this.write(path, text, stamp);
    else if (key !== undefined) this.keep(path, key, stamp);
    else this.sql.exec("UPDATE files SET stamp = ? WHERE path = ?", stamp, path);
  }

  /** Files in the storage that nothing needs any more, and when the next one won't be needed. */
  unwanted(): { keys: string[]; next: number | null } {
    this.sql.exec("INSERT OR IGNORE INTO unwanted SELECT key FROM rooms WHERE until < ?", Date.now());
    this.sql.exec("DELETE FROM rooms WHERE until < ?", Date.now());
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
