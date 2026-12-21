/** Short room codes (ROADMAP 3.4): typed pairing, share link prefill, expired and unknown codes. */
import { expect, test, type Browser } from "@playwright/test";
import { SharePage } from "../tests/support/sharePage";

async function peer(browser: Browser, baseURL: string, path = "/share") {
  const context = await browser.newContext({ baseURL });
  const share = new SharePage(await context.newPage());
  await share.page.goto(path);
  return { share, close: () => context.close() };
}

test("two people pair by typing the code in lowercase without the prefix @firefox", async ({ browser, baseURL }) => {
  const [a, b] = await Promise.all([peer(browser, baseURL!), peer(browser, baseURL!)]);
  const [aCode, bCode] = await Promise.all([a.share.token(), b.share.token()]);
  expect(bCode).toMatch(/^ZIP-[0-9A-HJKMNP-TV-Z]{4}$/);
  await a.share.connectTo(bCode.slice(4).toLowerCase());
  await b.share.acceptIncoming();
  await Promise.all([a.share.waitUntilConnected(bCode), b.share.waitUntilConnected(aCode)]);
  await a.share.sendMessage("hi by code");
  await b.share.waitForMessage("hi by code");
  await Promise.all([a.close(), b.close()]);
});

test("a share link /share?code=ZIP-XXXX pre-fills the peer's code and pairs @firefox", async ({ browser, baseURL }) => {
  const a = await peer(browser, baseURL!);
  const aCode = await a.share.token();
  const link = await a.share.shareLink();
  expect(link).toBe(`${new URL(a.share.page.url()).origin}/share?code=${aCode}`);
  await a.share.page.keyboard.press("Escape");
  const b = await peer(browser, baseURL!, `/share?code=${aCode}`);
  await expect(b.share.page.getByLabel("Peer's code")).toHaveValue(aCode);
  const bCode = await b.share.token();
  await b.share.page.getByRole("button", { name: "Connect", exact: true }).click();
  await a.share.acceptIncoming();
  await Promise.all([b.share.waitUntilConnected(aCode), a.share.waitUntilConnected(bCode)]);
  await Promise.all([a.close(), b.close()]);
});

test("a lowercase link code is normalised in the field @firefox", async ({ browser, baseURL }) => {
  const a = await peer(browser, baseURL!, "/share?code=zip-7k4q");
  await expect(a.share.page.getByLabel("Peer's code")).toHaveValue("ZIP-7K4Q");
  await a.close();
});

test("an expired code shows 'This code has expired. Ask for a new one.' @firefox", async ({ browser, baseURL }) => {
  const [a, b] = await Promise.all([peer(browser, baseURL!), peer(browser, baseURL!)]);
  const bCode = await b.share.token();
  await a.share.token();
  await b.close();
  await new Promise((r) => setTimeout(r, 1000));
  await a.share.connectTo(bCode);
  await a.share.expectToast("This code has expired. Ask for a new one.", 5_000);
  await expect(a.share.page.getByRole("button", { name: "Connect", exact: true })).toHaveText("Connect", { timeout: 2_000 });
  await a.close();
});

test("an unknown code shows 'No one is using this code.' @firefox", async ({ browser, baseURL }) => {
  const a = await peer(browser, baseURL!);
  await a.share.token();
  await a.share.connectTo("ZIP-0000");
  await a.share.expectToast("No one is using this code", 5_000);
  await a.close();
});

async function pairByTyping(browser: Browser, baseURL: string, form: (code: string) => string, submit: "click" | "enter") {
  const [a, b] = await Promise.all([peer(browser, baseURL), peer(browser, baseURL)]);
  const [aCode, bCode] = await Promise.all([a.share.token(), b.share.token()]);
  await expect(a.share.page.getByRole("status", { name: "Your code" })).toHaveText(aCode);
  const typed = form(bCode);
  const field = a.share.page.getByLabel("Peer's code");
  await field.pressSequentially(typed);
  await expect(field).toHaveValue(typed);
  if (submit === "enter") await field.press("Enter");
  else await a.share.page.getByRole("button", { name: "Connect", exact: true }).click();
  await b.share.acceptIncoming();
  await Promise.all([a.share.waitUntilConnected(bCode), b.share.waitUntilConnected(aCode)]);
  await Promise.all([a.close(), b.close()]);
}

test("typing a prefixed code key by key is not mangled, and connects @firefox", async ({ browser, baseURL }) => {
  await pairByTyping(browser, baseURL!, (c) => c, "click");
});

test("typing a lowercase code without the prefix key by key connects @firefox", async ({ browser, baseURL }) => {
  await pairByTyping(browser, baseURL!, (c) => c.replace("-", "").toLowerCase(), "click");
});

test("a 10-character token typed key by key is kept as typed @firefox", async ({ browser, baseURL }) => {
  const a = await peer(browser, baseURL!);
  const field = a.share.page.getByLabel("Peer's code");
  await field.pressSequentially("zip7k4q123");
  await expect(field).toHaveValue("zip7k4q123");
  await field.blur();
  await expect(field).toHaveValue("zip7k4q123");
  await a.close();
});

test("a lowercase code and one Enter connects @firefox", async ({ browser, baseURL }) => {
  await pairByTyping(browser, baseURL!, (c) => c.replace("-", "").toLowerCase(), "enter");
});
