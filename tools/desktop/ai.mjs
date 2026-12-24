// Talks to Dogear the way an AI does: over MCP, with a dogear.exe of its own.
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

/** Starts Dogear's server for the notes in `notes`. What it returns calls one of its tools, and gives the words back. */
export async function startAi(binary, notes) {
  const server = spawn(binary, ["mcp"], { stdio: ["pipe", "pipe", "inherit"], env: { ...process.env, DOGEAR_HOME: notes } });
  const waiting = new Map();
  const stopped = new Promise((_, reject) => {
    server.on("error", reject);
    server.on("exit", (code) => reject(new Error(`Dogear's server stopped with ${code}`)));
  });
  stopped.catch(() => {});
  createInterface({ input: server.stdout }).on("line", (line) => {
    const answer = JSON.parse(line);
    waiting.get(answer.id)?.(answer);
  });
  const send = (message) => server.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
  let last = 0;
  const ask = async (method, params) => {
    const id = ++last;
    const answered = new Promise((resolve) => waiting.set(id, resolve));
    send({ id, method, params });
    const { result, error } = await Promise.race([answered, stopped]);
    if (error) throw new Error(error.message);
    return result;
  };
  await ask("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "desktop-test", version: "1" } });
  send({ method: "notifications/initialized" });

  async function use(tool, args) {
    const { content, isError } = await ask("tools/call", { name: tool, arguments: args });
    const words = content.map((part) => part.text ?? "").join("\n");
    if (isError) throw new Error(`${tool}: ${words}`);
    return words;
  }
  /** As when the AI's session ends. */
  const stop = () => new Promise((resolve) => server.on("exit", resolve) && server.stdin.end());
  return { use, stop };
}
