import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Generated or scratch output produced by local builds/deploys. These are
    // not source: linting them drowns the real findings in tens of thousands
    // of warnings.
    ".vercel/**",
    ".wrangler/**",
    "output/**",
    "coverage/**",
  ]),
]);

export default eslintConfig;
