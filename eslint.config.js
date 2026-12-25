import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config({ ignores: ["**/dist", "src-tauri/target", "**/gen"] }, {
  files: ["src/**/*.{ts,tsx}", "src-tauri/setup/**/*.{ts,tsx}", "cloud/**/*.ts", "e2e/*.ts", "*.config.ts"],
  extends: [js.configs.recommended, ...tseslint.configs.recommended],
  languageOptions: { globals: globals.browser },
  plugins: { "react-hooks": reactHooks },
  rules: {
    "react-hooks/rules-of-hooks": "error",
    "react-hooks/exhaustive-deps": "warn",
  },
}, {
  files: ["tools/**/*.mjs", ".github/scripts/*.mjs"],
  extends: [js.configs.recommended],
  languageOptions: { globals: globals.node },
});
