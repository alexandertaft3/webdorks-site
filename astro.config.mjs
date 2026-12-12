// @ts-check
import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";

// Fully static build: no server runtime, no database, no admin login.
export default defineConfig({
  site: "https://thewebdorks.com",
  output: "static",
  trailingSlash: "ignore",
  build: {
    // Keep every stylesheet external so the CSP can stay style-src 'self'.
    inlineStylesheets: "never",
    assets: "_assets",
  },
  integrations: [react()],
  devToolbar: { enabled: false },
  vite: {
    plugins: [tailwindcss()],
    // Never inline scripts or assets as data: URIs; scripts/csp.mjs hashes anything Astro still inlines.
    build: { assetsInlineLimit: 0 },
  },
});
