import { defineConfig, devices } from "@playwright/test";

const CI = !!process.env["CI"];

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  reporter: CI ? "github" : "list",
  projects: [
    {
      name: "dev",
      use: { ...devices["Desktop Chrome"], baseURL: "http://localhost:5173" },
      testIgnore: /minimal-host/,
    },
    {
      name: "build",
      use: { ...devices["Desktop Chrome"], baseURL: "http://localhost:4173" },
      testIgnore: /minimal-host/,
    },
    {
      name: "host",
      use: { ...devices["Desktop Chrome"], baseURL: "http://localhost:4174" },
      testMatch: /minimal-host/,
    },
  ],
  webServer: [
    {
      command: "npm run dev -w apps/explorer -- --port 5173 --strictPort",
      url: "http://localhost:5173",
      reuseExistingServer: !CI,
      timeout: 120_000,
    },
    {
      command:
        "npm run build -w apps/explorer && npm run preview -w apps/explorer -- --port 4173 --strictPort",
      url: "http://localhost:4173",
      reuseExistingServer: !CI,
      timeout: 300_000,
    },
    {
      // embeddability proof: build the LIBRARY, then the host that consumes
      // the built artifact, then serve the host's production build
      command:
        "npm run build -w packages/pivot-react && npm run check -w examples/minimal-host && npm run build -w examples/minimal-host && npm run preview -w examples/minimal-host -- --port 4174 --strictPort",
      url: "http://localhost:4174",
      reuseExistingServer: !CI,
      timeout: 300_000,
    },
  ],
});
