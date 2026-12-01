// The app's text lives in the repo's shared catalog (packages/messages, used by the web too), outside this folder.
const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
config.watchFolders = [path.resolve(__dirname, "../../packages/messages")];
module.exports = config;
