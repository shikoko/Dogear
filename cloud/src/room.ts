// Keeps everything within what Cloudflare gives for free. Only the storage could ever cost something: the rest of a free
// account stops instead. So this counts what's stored, and what's asked of the storage, and stops well before.
import { Refused } from "./env";

const GB = 1_000_000_000;
/** 10 GB are free. */
export const MOST = 9 * GB;
/** In a month, a million changes and ten million reads are free. */
const CHANGES = 900_000;
const READS = 9_000_000;

export interface Counted {
  month: string;
  changes: number;
  reads: number;
}

export class Counter {
  constructor(private readonly sql: SqlStorage) {
    sql.exec("CREATE TABLE IF NOT EXISTS counted (month TEXT PRIMARY KEY, changes INTEGER, reads INTEGER) WITHOUT ROWID");
  }

  now(at = new Date()): Counted {
    const month = at.toISOString().slice(0, 7);
    const found = this.sql.exec<Record<keyof Counted, SqlStorageValue>>("SELECT * FROM counted WHERE month = ?", month);
    return (found.toArray()[0] as unknown as Counted | undefined) ?? { month, changes: 0, reads: 0 };
  }

  /** Before the storage is asked for anything. */
  count({ changes = 0, reads = 0 }: { changes?: number; reads?: number }) {
    const now = this.now();
    if (now.changes + changes > CHANGES || now.reads + reads > READS) {
      throw new Refused("The cloud copy was used so much this month that Cloudflare would charge for more. It goes on next month.");
    }
    this.sql.exec("DELETE FROM counted WHERE month < ?", now.month);
    this.sql.exec(
      "INSERT OR REPLACE INTO counted VALUES (?, ?, ?)",
      now.month,
      now.changes + changes,
      now.reads + reads,
    );
  }
}
