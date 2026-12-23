import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3001";
const api = "http://127.0.0.1:8017";

export default defineConfig({
  testDir: "./e2e",
  use: { baseURL },
  webServer: [
    {
      cwd: "../backend",
      command: ".venv/bin/python browser_api.py",
      url: api + "/health",
      gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
    },
    {
      command: "npm run dev -- --hostname 127.0.0.1 --port 3001",
      env: {
        NEXT_PUBLIC_API_URL: api,
        NEXT_PUBLIC_REGISTRY_ID: "",
        NEXT_PUBLIC_ESCROW_V2_ID: "",
      },
      url: baseURL,
      timeout: 120000,
    },
  ],
});
