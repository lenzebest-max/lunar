import { build } from "vite";
import baseConfig from "./vite.config.mjs";

// Keeps the home proxy browser mounted as its own entry regardless of shell
// markup refactors.
const browserMountEntry = {
  name: "lunar-browser-mount",
  transformIndexHtml: {
    order: "pre",
    handler() {
      return [
        {
          tag: "script",
          attrs: { type: "module", src: "./browser-mount.jsx" },
          injectTo: "body",
        },
      ];
    },
  },
};

await build({
  ...baseConfig,
  configFile: false,
  plugins: [...(baseConfig.plugins || []), browserMountEntry],
});
