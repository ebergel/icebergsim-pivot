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
    },
    {
      name: "build",
      use: { ...devices["Desktop Chrome"], baseURL: "http://localhost:4173" },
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
  ],
});
