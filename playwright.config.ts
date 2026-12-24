import { defineConfig } from "@playwright/test";

const serve = (config: string, port: number) => ({
  command: `npx vite preview --config ${config} --port ${port} --strictPort`,
  url: `http://localhost:${port}`,
  reuseExistingServer: !process.env.CI,
});

// Checks in a real browser, on the pages as they're built, with a stand-in for the app behind them (e2e/stand-in.ts).
// Build first: npm run build && npm run setup:build
export default defineConfig({
  testDir: "e2e",
  testMatch: "*.e2e.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: { trace: "off", screenshot: "only-on-failure" },
  webServer: [serve("vite.config.ts", 4173), serve("src-tauri/setup/vite.config.ts", 4174)],
});
