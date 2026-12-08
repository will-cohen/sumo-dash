import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/browser",
  workers: 1,
  maxFailures: 1,
  timeout: 45000,
  use: {
    baseURL: "http://127.0.0.1:8080",
    headless: true,
    launchOptions: {
      args: ["--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
    },
  },
  webServer: [
    { command: "node node_modules/y-webrtc/bin/server.js", url: "http://127.0.0.1:4444" },
    { command: "pnpm build && pnpm dev", url: "http://127.0.0.1:8080" },
  ],
});
