// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require("eslint/config");
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  { ignores: ["dist/*", ".expo/*"] },
  // An apostrophe in <Text> is plain text in React Native; the rule guards HTML entities.
  { rules: { "react/no-unescaped-entities": "off" } },
]);
