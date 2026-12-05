import js from "@eslint/js";
import tseslint from "typescript-eslint";
import vue from "eslint-plugin-vue";
import globals from "globals";

export default tseslint.config(
  {
    ignores: [
      "dist/**",
      "dist-worker/**",
      "build/**",
      "node_modules/**",
      ".astro/**",
      ".nuxt/**",
      ".wrangler/**",
      "workers/worker-configuration.d.ts",
      "workers/drizzle/**",
      "workers/.wrangler/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...vue.configs["flat/recommended"],
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.node, ...globals.es2022 },
    },
  },
  {
    rules: {
      // La base no entiende tipos TS: se desactiva a favor de la de typescript-eslint.
      "no-unused-vars": "off",
      "@typescript-eslint/no-unused-vars": [
        "warn",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
          ignoreRestSiblings: true,
        },
      ],
      // `this.sql` del Agents SDK se usa como tagged template de efecto
      // (DDL/DML); no es una expresión huérfana.
      "@typescript-eslint/no-unused-expressions": [
        "error",
        { allowTaggedTemplates: true },
      ],
      "vue/multi-word-component-names": "off",
    },
  },
  {
    files: ["**/*.vue"],
    languageOptions: {
      // El <script setup> de Vue se parsea con el parser de TypeScript.
      parserOptions: { parser: tseslint.parser },
    },
  },
);
