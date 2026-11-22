import js from "@eslint/js";

export default [
  {
    ignores: [
      "node_modules/**",
      "dist/**",
      ".secrets/**",
      "state/**",
      "template/assets/fonts/**",
      "**/*.ts"
    ]
  },
  js.configs.recommended,
  {
    files: ["**/*.mjs"],
    languageOptions: {
      globals: {
        console: "readonly",
        process: "readonly",
        document: "readonly",
        getComputedStyle: "readonly"
      }
    }
  }
];
