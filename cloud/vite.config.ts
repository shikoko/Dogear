// The cloud copy's server, built into cloud/dist for Dogear to carry and put in your Cloudflare account:
//   npm run cloud:build
// Dogear's own code in it is built first, from src-tauri/cloud.
import { execFileSync } from "node:child_process";
import { copyFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  root: here("."),
  publicDir: false,
  build: {
    outDir: here("./dist"),
    emptyOutDir: true,
    target: "es2024",
    lib: { entry: here("./src/index.ts"), formats: ["es"], fileName: () => "server.js" },
    rolldownOptions: { external: [/^cloudflare:/, /\.wasm$/] },
  },
  plugins: [
    {
      name: "dogear-wasm",
      // Cloudflare takes it as a file of its own, beside the server.
      resolveId: (id) => (id.endsWith("/dogear.wasm") ? { id: "./dogear.wasm", external: true } : undefined),
      closeBundle: () => {
        copyFileSync(here("../src-tauri/target/wasm32-wasip1/release/dogear-cloud.wasm"), here("./dist/dogear.wasm"));
        // When its code was committed, which tells an older server from a newer one (src-tauri/copy/src/version.rs).
        writeFileSync(here("./dist/made.txt"), execFileSync("git", ["log", "-1", "--format=%ct"], { cwd: here(".") }));
      },
    },
  ],
});
