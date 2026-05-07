import { defineConfig } from "astro/config";
import emdash, { local } from "emdash/astro";
import { sqlite } from "emdash/db";
import react from "@astrojs/react";

export default defineConfig({
  output: "server",
  // Astro session storage — required by EmDash auth (otherwise passkey verify
  // succeeds but the session write is a no-op and login loops back).
  // For prod on Cloudflare, swap `fs-lite` for `cloudflare-kv-binding`.
  session: {
    driver: "fs-lite",
    options: { base: ".astro/sessions" },
  },
  integrations: [
    react(),
    emdash({
      database: sqlite({ url: "file:./data.db" }),
      storage: local({
        directory: "./uploads",
        baseUrl: "/_emdash/api/media/file",
      }),
    }),
  ],
});
