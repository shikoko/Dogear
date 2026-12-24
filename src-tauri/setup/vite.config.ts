// The setup window's page, built into setup/dist for the setup program to carry:
//   npm run setup:build
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  root: here("./ui"),
  base: "./",
  plugins: [react()],
  build: { outDir: here("./dist"), emptyOutDir: true },
});
