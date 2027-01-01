import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "e2e", fullyParallel: true, workers: 3, timeout: 30_000,
  use: { baseURL: "http://127.0.0.1:3217", viewport: { width: 1280, height: 800 }, screenshot: "only-on-failure" },
  webServer: { command: "DEMO_OFFLINE=1 pnpm exec next start -p 3217 -H 127.0.0.1", url: "http://127.0.0.1:3217/changes", reuseExistingServer: false },
});
