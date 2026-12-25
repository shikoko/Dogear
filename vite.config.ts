import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  // Keep Rust's errors on screen under `tauri dev`.
  clearScreen: false,
  // Not Tributary's port (1420), so both can be worked on at once.
  server: { port: 1430, strictPort: true, watch: { ignored: ["**/src-tauri/**"] } },
  test: {
    environment: "happy-dom",
    include: ["src/**/*.test.{ts,tsx}", "src-tauri/setup/ui/*.test.tsx", "cloud/tests/*.test.ts", ".github/scripts/*.test.mjs"],
  },
});
