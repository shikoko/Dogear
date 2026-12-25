// A stand-in for Cloudflare on this computer (cloud/tests/cloudflare.ts), for Dogear to put its server in.
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

export async function startCloudflare(root) {
  const child = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", "cloud/tests/serve.ts"], {
    cwd: root,
    stdio: ["pipe", "pipe", "inherit"],
  });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const next = async () => {
    const { value, done } = await lines.next();
    if (done) throw new Error("The stand-in for Cloudflare stopped");
    return JSON.parse(value);
  };
  const { api, key } = await next();
  return {
    api,
    key,
    /** What's in the account. */
    async state() {
      child.stdin.write("{}\n");
      return next();
    },
    stop: () => child.kill(),
  };
}
