const { defineConfig, globalIgnores } = require("eslint/config");
const expo = require("eslint-config-expo/flat");

module.exports = defineConfig([
  globalIgnores(["dist/**", "android/**", "ios/**", ".expo/**", "src/core/generated/**"]),
  expo,
  { files: ["scripts/**", "*.config.js", "*.config.ts"], languageOptions: { globals: { process: "readonly", console: "readonly", __dirname: "readonly" } } },
]);
