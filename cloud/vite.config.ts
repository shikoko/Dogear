// The cloud copy's server, built into cloud/dist for Dogear to carry and put in your Cloudflare account:
//   npm run cloud:build
// Dogear's own code in it is built first, from src-tauri/cloud.
import { copyFileSync } from "node:fs";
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
      closeBundle: () =>
        copyFileSync(here("../src-tauri/target/wasm32-wasip1/release/dogear-cloud.wasm"), here("./dist/dogear.wasm")),
    },
  ],
});
