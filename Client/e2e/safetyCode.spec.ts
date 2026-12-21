/** Safety code from the DTLS fingerprints (ROADMAP 3.8). */
import { expect, test, type Browser } from "@playwright/test";
import { dropConnection, installConnectionDrop } from "../tests/support/dropConnection";
import { pair, SharePage } from "../tests/support/sharePage";

async function peer(browser: Browser, baseURL: string) {
  const context = await browser.newContext({ baseURL });
  await installConnectionDrop(context);
  const share = new SharePage(await context.newPage());
  await share.open();
  return { share, close: () => context.close() };
}

const code = (s: SharePage) => s.page.getByRole("status", { name: "Safety code" });
const SIX_WORDS = /^[a-z]+( [a-z]+){5}$/;

async function sameCode(a: SharePage, b: SharePage) {
  await expect(code(a)).toHaveText(SIX_WORDS, { timeout: 30_000 });
  await expect(code(b)).toHaveText(SIX_WORDS, { timeout: 30_000 });
  expect(await code(a).innerText()).toBe(await code(b).innerText());
  await expect(a.page.getByText("Safety code unavailable")).toHaveCount(0);
  await expect(b.page.getByText("Safety code unavailable")).toHaveCount(0);
}

test("both pages show the same six-word code; it goes away on disconnect; a new connection shows a matching code", { tag: "@firefox" }, async ({ browser, baseURL }) => {
  const [a, b] = await Promise.all([peer(browser, baseURL!), peer(browser, baseURL!)]);
  try {
    await pair(a.share, b.share);
    await sameCode(a.share, b.share);

    const [aToken, bToken] = await Promise.all([a.share.token(), b.share.token()]);
    await dropConnection(b.share.page);
    await Promise.all([a.share.waitUntilDisconnected(), b.share.waitUntilDisconnected()]);
    await expect(code(a.share)).toHaveCount(0);
    await expect(code(b.share)).toHaveCount(0);
    await a.share.connectTo(bToken);
    await b.share.acceptIncoming();
    await Promise.all([a.share.waitUntilConnected(bToken), b.share.waitUntilConnected(aToken)]);
    await sameCode(a.share, b.share);

    await a.share.terminate();
    await Promise.all([a.share.waitUntilDisconnected(), b.share.waitUntilDisconnected()]);
    await expect(code(a.share)).toHaveCount(0);
    await expect(code(b.share)).toHaveCount(0);
  } finally {
    await Promise.all([a.close(), b.close()]);
  }
});
