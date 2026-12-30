/*
 * (c) 2026: 975L <contact@975l.com>
 * (c) 2026: Laurent Marquet <laurent.marquet@laposte.net>
 *
 * This source file is subject to the MIT license that is bundled
 * with this source code in the file LICENSE.
 */

// ESLint 9 flat configuration, read by Codacy, by GitPush.sh and by the CI: it only loads plugins that Codacy's own ESLint ships, or Codacy could not run it
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default tseslint.config({ ignores: ["dist/**", "coverage/**"] }, ...tseslint.configs.recommended, {
  files: ["**/*.ts", "**/*.tsx"],
  plugins: { "react-hooks": reactHooks },
  rules: {
    "react-hooks/rules-of-hooks": "error",
    "react-hooks/exhaustive-deps": "error",

    // The house rules of the c975L bundles: Yoda conditions, methods under the thresholds of Codacy (complexity 15, 100 lines)
    yoda: ["error", "always"],
    eqeqeq: "error",
    complexity: ["error", 14],
    "max-lines-per-function": ["error", { max: 99, skipBlankLines: true, skipComments: true }],
    "no-console": "error",
    "no-debugger": "error",
    "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
  },
});
