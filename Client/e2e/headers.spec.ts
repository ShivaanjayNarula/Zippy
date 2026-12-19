/** Security headers (ROADMAP 2.8): present on every page, and /share can't be framed. */
import { expect, test } from "@playwright/test";

const socket = `http://localhost:${process.env.PW_SERVER_PORT ?? 8000}`;
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self' ${socket} ${socket.replace("http", "ws")}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

for (const path of ["/", "/share"]) {
  test(`${path} sends the security headers`, async ({ request }) => {
    const response = await request.get(path);
    const headers = () => response.headers();
    expect(headers()["content-security-policy"]).toBe(csp);
    expect(headers()["x-content-type-options"]).toBe("nosniff");
    expect(headers()["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers()["permissions-policy"]).toBe("camera=(), microphone=(), geolocation=()");
  });
}

test("/share inside an iframe on another origin does not load", async ({ page, baseURL }) => {
  await page.route("http://other.test/", (route) =>
    route.fulfill({ contentType: "text/html", body: `<iframe src="${baseURL}/share"></iframe>` }),
  );
  await page.goto("http://other.test/");
  const framed = () => page.frames().find((f) => f !== page.mainFrame());
  await expect.poll(() => framed()?.url()).toMatch(/^chrome-error:/); // the browser replaced the refused page
  await expect(page.frameLocator("iframe").getByLabel("My Token")).toHaveCount(0);
});
