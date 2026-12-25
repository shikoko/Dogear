// What Dogear gives the server when it sets it up (src-tauri/copy/src/cloudflare.rs).
import type { OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import type { Box } from "./box";

export interface Env {
  BOX: DurableObjectNamespace<Box>;
  FILES: R2Bucket;
  OAUTH_KV: KVNamespace;
  OAUTH_PROVIDER: OAuthHelpers;
  /** This server's own address, without a slash at the end. */
  ADDRESS: string;
  /** Where files are downloaded from and sent to: the bucket at Cloudflare's address for storage. */
  FILES_AT: string;
  FILES_ID: string;
  FILES_SECRET: string;
  /** What Dogear shows with, and the code that you type to let an AI in. Only stand-ins for them are here (SHA-256). */
  DOGEAR_HASH: string;
  CODE_HASH: string;
  VERSION: string;
}

/** Something to say to whoever asked, in words. */
export class Refused extends Error {}

export async function hash(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Without saying how much of it was right by how long it took. */
export async function isRight(text: string, expected: string): Promise<boolean> {
  const [one, other] = [await hash(text), expected].map((it) => new TextEncoder().encode(it));
  return one.byteLength === other.byteLength && crypto.subtle.timingSafeEqual(one, other);
}

/** Text that nobody can guess. */
export const random = () => crypto.randomUUID().replaceAll("-", "");
