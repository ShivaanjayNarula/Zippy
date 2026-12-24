/** Decline and busy (ROADMAP 3.9). */
import { expect, test, type Browser, type BrowserContext } from "@playwright/test";
import { deadIce } from "../tests/support/deadIce";
import { installConnectionDrop, lateCandidate } from "../tests/support/dropConnection";
import { randomFile } from "../tests/support/files";
import { pair, SharePage } from "../tests/support/sharePage";
import { sha256OfSavedFile, stubSavePicker } from "../tests/support/savePicker";

async function peer(browser: Browser, baseURL: string, prepare?: (context: BrowserContext) => Promise<void>) {
  const context = await browser.newContext({ baseURL, acceptDownloads: true });
  await prepare?.(context);
  await stubSavePicker(context, "save");
  const share = new SharePage(await context.newPage());
  await share.open();
  return { share, token: await share.token(), close: () => context.close() };
}

const declineConnection = (s: SharePage) => s.page.getByRole("button", { name: "Decline connection" });
const prompt = (s: SharePage) => s.page.getByRole("button", { name: /Click here to connect to/ });
type Side = { share: SharePage; token: string };
const bothConnected = (x: Side, y: Side) =>
  Promise.all([x.share.waitUntilConnected(y.token), y.share.waitUntilConnected(x.token)]);

test("callee declines: caller sees 'declined' within 1 s and the prompt is gone", async ({ browser, baseURL }) => {
  const [a, b] = await Promise.all([peer(browser, baseURL!), peer(browser, baseURL!)]);
  await a.share.connectTo(b.token);
  await declineConnection(b.share).click({ timeout: 30_000 });
  await a.share.expectToast(`${b.token} declined`, 1000);
  await expect(prompt(b.share)).toHaveCount(0);
  await expect(declineConnection(b.share)).toHaveCount(0);
  await Promise.all([a.close(), b.close()]);
});

test("connected callee answers a third caller 'busy'; A-B stay connected", async ({ browser, baseURL }) => {
  const [a, b, c] = await Promise.all([peer(browser, baseURL!), peer(browser, baseURL!), peer(browser, baseURL!)]);
  await pair(a.share, b.share);
  await c.share.connectTo(b.token);
  await c.share.expectToast(`${b.token} is busy`, 1000);
  await expect(prompt(b.share)).toHaveCount(0);
  await a.share.sendMessage("still-here");
  await b.share.waitForMessage("still-here");
  const file = await randomFile(1);
  await a.share.chooseFile(file.path);
  await a.share.startUpload();
  await b.share.waitForOffer(file.name);
  await b.share.acceptFile();
  await b.share.waitUntilReceived(file.name);
  expect(await sha256OfSavedFile(b.share.page, file.name)).toEqual({ sha256: file.sha256, bytes: file.bytes });
  await Promise.all([a.close(), b.close(), c.close()]);
});

test("prompting callee answers a second caller 'busy'; the first prompt still connects", async ({ browser, baseURL }) => {
  const [a, b, c] = await Promise.all([peer(browser, baseURL!), peer(browser, baseURL!), peer(browser, baseURL!)]);
  await a.share.connectTo(b.token);
  await expect(prompt(b.share)).toContainText(a.token, { timeout: 30_000 });
  await c.share.connectTo(b.token);
  await c.share.expectToast(`${b.token} is busy`, 1000);
  await expect(prompt(b.share)).toContainText(a.token);
  await b.share.acceptIncoming();
  await bothConnected(a, b);
  await Promise.all([a.close(), b.close(), c.close()]);
});

test("after the partner leaves, a new call to the survivor is not busy", async ({ browser, baseURL }) => {
  const [a, b, c] = await Promise.all([peer(browser, baseURL!), peer(browser, baseURL!), peer(browser, baseURL!)]);
  await pair(a.share, b.share);
  await a.close();
  await b.share.waitUntilDisconnected();
  await c.share.connectTo(b.token);
  await expect(prompt(b.share)).toContainText(c.token, { timeout: 30_000 });
  await expect(c.share.page.getByText(`${b.token} is busy`)).toHaveCount(0);
  await Promise.all([b.close(), c.close()]);
});

test("stale prompt (caller gone > 30 s) is replaced by a new caller, not answered busy", async ({ browser, baseURL }) => {
  const [a, b, c] = await Promise.all([peer(browser, baseURL!), peer(browser, baseURL!), peer(browser, baseURL!)]);
  await a.share.connectTo(b.token);
  await expect(prompt(b.share)).toContainText(a.token, { timeout: 30_000 });
  await a.close();
  await b.share.page.waitForTimeout(31_000);
  await c.share.connectTo(b.token);
  await expect(prompt(b.share)).toContainText(c.token, { timeout: 30_000 });
  await expect(c.share.page.getByText(`${b.token} is busy`)).toHaveCount(0);
  await b.share.acceptIncoming();
  await bothConnected(c, b);
  await Promise.all([b.close(), c.close()]);
});

test("after Decline the token box is empty and Decline is centred under connect", async ({ browser, baseURL }) => {
  const [a, b] = await Promise.all([peer(browser, baseURL!), peer(browser, baseURL!)]);
  await a.share.connectTo(b.token);
  await expect(prompt(b.share)).toBeVisible({ timeout: 30_000 });
  const [p, d] = await Promise.all([prompt(b.share).boundingBox(), declineConnection(b.share).boundingBox()]);
  expect(Math.abs(p!.x + p!.width / 2 - (d!.x + d!.width / 2))).toBeLessThanOrEqual(2);
  await declineConnection(b.share).click();
  await expect(b.share.page.getByLabel("Peer's code")).toHaveValue("");
  await Promise.all([a.close(), b.close()]);
});

const endings: [string, (caller: SharePage, calleeToken: string) => Promise<void>][] = [
  ["Terminate", (caller) => caller.terminate()],
  ["a failed connection", (caller, calleeToken) => caller.expectToast(`${calleeToken} disconnected`, 40_000)],
];

for (const [ending, end] of endings) {
  test(`after ${ending} between answer and connect, the caller is not busy`, async ({ browser, baseURL }) => {
    const [a, b, c] = await Promise.all([
      peer(browser, baseURL!, deadIce),
      peer(browser, baseURL!, deadIce),
      peer(browser, baseURL!),
    ]);
    await a.share.connectTo(b.token);
    await b.share.acceptIncoming();
    // Terminate shows once the answer arrived.
    await expect(a.share.page.getByRole("button", { name: "Terminate" })).toBeVisible({ timeout: 30_000 });
    await end(a.share, b.token);
    // Text, not name: the button is labelled "Connect" even while it shows the loading dots.
    await expect(a.share.page.getByRole("button", { name: "Connect", exact: true })).toHaveText("Connect");
    await c.share.connectTo(a.token);
    await expect(prompt(a.share)).toContainText(c.token, { timeout: 30_000 });
    await expect(c.share.page.getByText(`${a.token} is busy`)).toHaveCount(0);
    await Promise.all([a.close(), b.close(), c.close()]);
  });
}

test("partner gone right after accepting: a late ICE candidate frees the caller", async ({ browser, baseURL }) => {
  const [a, b, c] = await Promise.all([
    peer(browser, baseURL!, async (context) => {
      await deadIce(context);
      await installConnectionDrop(context);
    }),
    peer(browser, baseURL!, deadIce),
    peer(browser, baseURL!),
  ]);
  await a.share.connectTo(b.token);
  await b.share.acceptIncoming();
  const terminate = a.share.page.getByRole("button", { name: "Terminate" });
  await expect(terminate).toBeVisible({ timeout: 30_000 });
  await b.close();
  // Repeat until the server has dropped b. The toast needs a live peer on a, so ICE failing first cannot pass this.
  await expect(async () => {
    await lateCandidate(a.share.page);
    await a.share.expectToast("This code has expired. Ask for a new one.", 500);
  }).toPass({ timeout: 10_000 });
  await expect(a.share.page.getByText("No connection")).toBeVisible();
  await expect(terminate).toHaveCount(0);
  const connect = a.share.page.getByRole("button", { name: "Connect", exact: true });
  await expect(connect).toBeEnabled();
  await expect(connect).toHaveText("Connect");
  await c.share.connectTo(a.token);
  await expect(prompt(a.share)).toContainText(c.token, { timeout: 30_000 });
  await Promise.all([a.close(), c.close()]);
});

// B23: A holds B's request and does something else first. Accept must still mean B.
const accepts: [string, (a: SharePage, c: SharePage, cToken: string) => Promise<void>, ((a: SharePage, c: SharePage, aToken: string) => Promise<void>)?, boolean?][] = [
  ["typing another code", async (a, _c, cToken) => a.page.getByLabel("Peer's code").fill(cToken)],
  [
    "calling C, who then declines",
    (a, _c, cToken) => a.connectTo(cToken),
    async (_a, c) => declineConnection(c).click(),
    true,
  ],
  [
    "calling C, who then accepts",
    (a, _c, cToken) => a.connectTo(cToken),
    async (a, c) => {
      await c.acceptIncoming();
      await a.page.waitForTimeout(3000);
    },
  ],
  ["calling C, who never answers", (a, _c, cToken) => a.connectTo(cToken), (a) => a.page.waitForTimeout(31_000), true],
];

for (const [what, before, after, freed] of accepts) {
  test(`accept after ${what}: connects to the caller in the prompt`, async ({ browser, baseURL }) => {
    const [a, b, c] = await Promise.all([peer(browser, baseURL!), peer(browser, baseURL!), peer(browser, baseURL!)]);
    await b.share.connectTo(a.token);
    await expect(prompt(a.share)).toContainText(b.token, { timeout: 30_000 });
    await before(a.share, c.share, c.token);
    // C's prompt first, so the call really is under way.
    if (after) await expect(prompt(c.share)).toContainText(a.token, { timeout: 30_000 });
    await a.share.acceptIncoming();
    await bothConnected(a, b);
    await after?.(a.share, c.share, a.token);
    await a.share.sendMessage("still-here");
    await b.share.waitForMessage("still-here");
    await a.share.waitUntilConnected(b.token);
    if (freed) {
      await b.share.terminate();
      await a.share.waitUntilDisconnected();
      await c.share.connectTo(a.token);
      await expect(prompt(a.share)).toContainText(c.token, { timeout: 30_000 });
    }
    await Promise.all([a.close(), b.close(), c.close()]);
  });
}

test("the box edited after calling C: the status still names C", async ({ browser, baseURL }) => {
  const [a, c] = await Promise.all([peer(browser, baseURL!), peer(browser, baseURL!)]);
  await a.share.connectTo(c.token);
  await expect(prompt(c.share)).toContainText(a.token, { timeout: 30_000 });
  await a.share.page.getByLabel("Peer's code").fill("ZIP-0000");
  await c.share.acceptIncoming();
  await bothConnected(a, c);
  await Promise.all([a.close(), c.close()]);
});

test("a request still waiting when your own call connects is answered 'busy'", async ({ browser, baseURL }) => {
  const [a, b, c] = await Promise.all([peer(browser, baseURL!), peer(browser, baseURL!), peer(browser, baseURL!)]);
  await b.share.connectTo(a.token);
  await expect(prompt(a.share)).toContainText(b.token, { timeout: 30_000 });
  await a.share.connectTo(c.token);
  await c.share.acceptIncoming();
  await bothConnected(a, c);
  await b.share.expectToast(`${a.token} is busy`, 2000);
  await expect(prompt(a.share)).toHaveCount(0);
  await expect(declineConnection(a.share)).toHaveCount(0);
  await a.share.sendMessage("still-here");
  await c.share.waitForMessage("still-here");
  await Promise.all([a.close(), b.close(), c.close()]);
});

for (const when of ["before", "after"] as const) {
  test(`an old request declined ${when} C answers: the screen still names C (B23)`, async ({ browser, baseURL }) => {
    const [a, b, c] = await Promise.all([peer(browser, baseURL!, deadIce), peer(browser, baseURL!), peer(browser, baseURL!, deadIce)]);
    await b.share.connectTo(a.token);
    await expect(prompt(a.share)).toContainText(b.token, { timeout: 30_000 });
    await a.share.connectTo(c.token);
    await expect(prompt(c.share)).toContainText(a.token, { timeout: 30_000 });
    if (when === "before") {
      await declineConnection(a.share).click();
      await expect(a.share.page.getByLabel("Peer's code")).toHaveValue(c.token);
    }
    await c.share.acceptIncoming();
    // Terminate shows once the answer arrived; deadIce keeps the channel from opening.
    await expect(a.share.page.getByRole("button", { name: "Terminate" })).toBeVisible({ timeout: 30_000 });
    if (when === "after") await declineConnection(a.share).click();
    await expect(a.share.page.getByLabel("Peer's code")).toHaveValue(c.token);
    await expect(a.share.page.getByRole("status", { name: "Connection Status" })).toHaveText(`Connecting to ${c.token}…`);
    await Promise.all([a.close(), b.close(), c.close()]);
  });
}

test("call back after their call timed out: both connect (B23)", async ({ browser, baseURL }) => {
  const [a, c] = await Promise.all([peer(browser, baseURL!), peer(browser, baseURL!)]);
  await c.share.connectTo(a.token);
  await expect(prompt(a.share)).toContainText(c.token, { timeout: 30_000 });
  await c.share.expectToast(`${a.token} didn't answer`, 40_000);
  await a.share.connectTo(c.token);
  await c.share.acceptIncoming();
  await bothConnected(a, c);
  await expect(prompt(a.share)).toHaveCount(0);
  await expect(declineConnection(a.share)).toHaveCount(0);
  await Promise.all([a.close(), c.close()]);
});

// C calls A; A calls C back while still being called, so A gets "busy".
async function callEachOther(browser: Browser, baseURL: string) {
  const [a, c] = await Promise.all([peer(browser, baseURL), peer(browser, baseURL)]);
  await c.share.connectTo(a.token);
  await expect(prompt(a.share)).toContainText(c.token, { timeout: 30_000 });
  await a.share.connectTo(c.token);
  await a.share.expectToast(`${c.token} is busy`, 2000);
  return [a, c];
}

test("calling someone who is still calling you: 'busy', then Accept connects (B23)", async ({ browser, baseURL }) => {
  const [a, c] = await callEachOther(browser, baseURL!);
  await a.share.acceptIncoming();
  await bothConnected(a, c);
  await Promise.all([a.close(), c.close()]);
});

test("both call, nobody accepts: the first caller gets 'didn't answer' and can call again (B25)", async ({ browser, baseURL }) => {
  const [a, c] = await callEachOther(browser, baseURL!);
  // A's ICE candidates from its refused call reach C after the "busy".
  await c.share.page.waitForTimeout(3000);
  await expect(c.share.page.getByRole("button", { name: "Terminate" })).toHaveCount(0);
  await c.share.expectToast(`${a.token} didn't answer`, 40_000);
  await c.share.connectTo(a.token);
  // The old prompt looks the same: give the new offer time to replace it.
  await a.share.page.waitForTimeout(2000);
  await a.share.acceptIncoming();
  await bothConnected(a, c);
  await Promise.all([a.close(), c.close()]);
});
