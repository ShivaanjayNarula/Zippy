import { defineConfig } from "@playwright/test";

const CLIENT_PORT = 3000;
const SERVER_PORT = 8000;

/**
 * Starts the real signaling server and a production build of the client, then runs
 * Playwright projects against them. "bench" is the transfer benchmark (ROADMAP 4.5);
 * the end-to-end tests (ROADMAP 4.2) add an "e2e" project here.
 */
export default defineConfig({
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${CLIENT_PORT}` },
  projects: [{ name: "bench", testDir: "./bench", testMatch: /.*\.bench\.ts$/ }],
  webServer: [
    {
      command: "node index.js",
      cwd: "../Server",
      url: `http://localhost:${SERVER_PORT}/`,
      env: { PORT: String(SERVER_PORT) },
      reuseExistingServer: !process.env.CI,
    },
    {
      // A production build: dev mode would make the numbers meaningless.
      command: "npm run build && npm run start",
      url: `http://localhost:${CLIENT_PORT}/share`,
      env: { PORT: String(CLIENT_PORT), NEXT_PUBLIC_SOCKET_SERVER_URL: `http://localhost:${SERVER_PORT}` },
      reuseExistingServer: !process.env.CI,
      timeout: 300_000,
    },
  ],
});
