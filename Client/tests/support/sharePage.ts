import { expect, type Download, type Page } from "@playwright/test";

/**
 * Drives the /share page the way a user does. Shared by the benchmark (bench/)
 * and the end-to-end tests (ROADMAP 4.2), so selectors live in one place.
 *
 * The UI has no test ids yet, so selectors use visible text, placeholders and
 * lucide icon classes. If the UI changes, update them here only.
 */
export class SharePage {
  constructor(readonly page: Page) {}

  async open() {
    await this.page.goto("/share");
  }

  /** The 10-character token shown under "My Token", once the socket is registered. */
  async token(): Promise<string> {
    const box = this.page.locator("div.bg-muted").first();
    await expect(box).toHaveText(/^[A-Za-z0-9_-]{10}$/, { timeout: 30_000 });
    return (await box.innerText()).trim();
  }

  /** Caller side: enter the peer's token and press Connect. */
  async connectTo(peerToken: string) {
    await this.page.getByPlaceholder("Input Peer's Token").fill(peerToken);
    await this.page.getByRole("button", { name: "Connect" }).click();
  }

  /** Callee side: accept the incoming connection request. */
  async acceptIncoming() {
    await this.page.getByText(/Click here to connect to/).click({ timeout: 30_000 });
  }

  async waitUntilConnected(peerToken: string) {
    await expect(this.page.getByText(`Connected to ${peerToken}`)).toBeVisible({ timeout: 30_000 });
  }

  /** Sender side: pick the file to send (separate from startUpload so timing can exclude it). */
  async chooseFile(path: string) {
    await this.page.locator('input[type="file"]').setInputFiles(path);
  }

  /** Sender side: press the upload button for the chosen file. */
  async startUpload() {
    await this.page.locator("button:has(svg.lucide-upload)").click();
  }

  /** Receiver side: download progress in percent (0–100), or null when no bar is shown. */
  async receiveProgress(): Promise<number | null> {
    return this.page.evaluate(() => {
      const bars = Array.from(document.querySelectorAll<HTMLElement>('[role="progressbar"] > div'));
      const bar = bars.at(-1);
      if (!bar) return null;
      const match = /translateX\(-?([\d.]+)%\)/.exec(bar.style.transform);
      return match ? 100 - Number(match[1]) : null;
    });
  }

  /** Receiver side: true once the file is assembled and the row shows its name instead of "Receiving...". */
  async isReceived(fileName: string): Promise<boolean> {
    return this.page.evaluate(
      (name) =>
        !document.body.innerText.includes("Receiving...") &&
        document.querySelector("button svg.lucide-download") !== null &&
        document.body.innerText.includes(name),
      fileName,
    );
  }

  /** Receiver side: press the download button and return Playwright's download handle. */
  async download(): Promise<Download> {
    const [download] = await Promise.all([
      this.page.waitForEvent("download"),
      this.page.locator("button:has(svg.lucide-download)").click(),
    ]);
    return download;
  }
}

/** Pairs two share pages: `caller` connects to `callee`, which accepts. */
export async function pair(caller: SharePage, callee: SharePage) {
  const [callerToken, calleeToken] = await Promise.all([caller.token(), callee.token()]);
  await caller.connectTo(calleeToken);
  await callee.acceptIncoming();
  await Promise.all([caller.waitUntilConnected(calleeToken), callee.waitUntilConnected(callerToken)]);
}
