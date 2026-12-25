// Links to one file, for a while. They go straight to Cloudflare's storage, which agents in Claude's cloud can reach,
// unlike this server. Nothing else in the storage can be reached with one.
import { AwsV4Signer } from "aws4fetch";
import type { Env } from "./env";

const MINUTES = 60;
export const FOR_AN_AI = 15 * MINUTES;
/** The first copy can take a while on a slow line. */
export const FOR_DOGEAR = 60 * MINUTES;
/** How long what an AI sent is there for its notes, from when it got the link. The tools say so (mcp/cloud.rs). */
export const KEPT = 24 * 60 * MINUTES;

async function link(env: Env, key: string, seconds: number, method: string, headers: Record<string, string>) {
  const url = `${env.FILES_AT}/${key.split("/").map(encodeURIComponent).join("/")}?X-Amz-Expires=${seconds}`;
  const signer = new AwsV4Signer({
    url,
    method,
    headers,
    accessKeyId: env.FILES_ID,
    secretAccessKey: env.FILES_SECRET,
    service: "s3",
    region: "auto",
    signQuery: true,
    allHeaders: true,
  });
  return (await signer.sign()).url.toString();
}

export const toDownload = (env: Env, key: string, seconds: number) => link(env, key, seconds, "GET", {});

/** Only takes a file of exactly this size, so that what's promised room is all that comes. */
export const toSend = (env: Env, key: string, size: number, seconds: number) =>
  link(env, key, seconds, "PUT", { "content-length": String(size) });
