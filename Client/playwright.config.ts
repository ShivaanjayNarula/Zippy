import { defineConfig } from "@playwright/test";
import { firefoxLaunchOptions, webrtcLaunchOptions } from "./tests/support/browser";

// Override to run beside dev servers on 3000/8000.
const CLIENT_PORT = Number(process.env.PW_CLIENT_PORT ?? 3000);
const SERVER_PORT = Number(process.env.PW_SERVER_PORT ?? 8000);

/**
 * Starts the real signaling server and a production build of the client, then runs
 * Playwright projects against them. "bench" is the transfer benchmark (ROADMAP 4.5);
 * "e2e" is the end-to-end smoke suite (ROADMAP 4.2, `npm run e2e`);
 * "e2e-firefox" reruns the @firefox-tagged tests in Playwright's Firefox (the service-worker receive path).
 */
export default defineConfig({
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${CLIENT_PORT}` },
  projects: [
    { name: "bench", testDir: "./bench", testMatch: /.*\.bench\.ts$/ },
    {
      name: "e2e",
      testDir: "./e2e",
      testMatch: /.*\.spec\.ts$/,
      retries: 0,
      timeout: 90_000,
      use: { launchOptions: webrtcLaunchOptions, trace: "retain-on-failure" },
    },
    {
      name: "e2e-firefox",
      testDir: "./e2e",
      testMatch: /.*\.spec\.ts$/,
      grep: /@firefox/,
      retries: 0,
      timeout: 90_000,
      use: { browserName: "firefox", launchOptions: firefoxLaunchOptions, trace: "retain-on-failure" },
    },
  ],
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
