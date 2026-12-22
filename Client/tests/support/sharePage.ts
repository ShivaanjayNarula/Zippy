import { expect, type Page } from "@playwright/test";

/**
 * Drives the /share page the way a user does. Shared by the benchmark (bench/)
 * and the end-to-end tests (ROADMAP 4.2), so selectors live in one place.
 *
 * Selectors use roles, accessible names and labels only. If the UI changes,
 * update them here only.
 */
export class SharePage {
  constructor(readonly page: Page) {}

  async open() {
    await this.page.goto("/share");
  }

  /** The room code (ZIP-XXXX, 3.4) shown under "Your code", once the socket is registered. Still named token() for the existing specs. */
  async token(): Promise<string> {
    const box = this.page.getByLabel("Your code");
    await expect(box).toHaveText(/^ZIP-[0-9A-HJKMNP-TV-Z]{4}$/, { timeout: 30_000 });
    return (await box.innerText()).trim();
  }

  /** Open the "Share link" dialog and return the link shown in its field. */
  async shareLink(): Promise<string> {
    await this.page.getByRole("button", { name: "Share link", exact: true }).click();
    return this.page.getByLabel("Share link URL").inputValue();
  }

  /** Caller side: enter the peer's code (or token) and press Connect. */
  async connectTo(peerToken: string) {
    await this.page.getByLabel("Peer's code").fill(peerToken);
    await this.page.getByRole("button", { name: "Connect", exact: true }).click();
  }

  /** Callee side: accept the incoming connection request. */
  async acceptIncoming() {
    await this.page.getByRole("button", { name: /Click here to connect to/ }).click({ timeout: 30_000 });
  }

  /** Callee side: two clicks on the same prompt in one task, before React can re-render. */
  async acceptIncomingTwice() {
    const prompt = this.page.getByRole("button", { name: /Click here to connect to/ });
    await prompt.waitFor({ timeout: 30_000 });
    await prompt.evaluate((el) => {
      (el as HTMLElement).click();
      (el as HTMLElement).click();
    });
  }

  async waitUntilConnected(peerToken: string) {
    await expect(this.page.getByText(`Connected to ${peerToken}`)).toBeVisible({ timeout: 30_000 });
  }

  /** Either side: end the connection with the Terminate button. */
  async terminate() {
    await this.page.getByRole("button", { name: "Terminate" }).click();
  }

  /** Leave /share by client-side navigation (Navbar home link), so React unmount cleanup runs. */
  async goHome() {
    await this.page.getByRole("link", { name: /^Z\s*i\s*p\s*p\s*y$/ }).click();
    await this.page.waitForURL((url) => url.pathname === "/");
  }

  /** Come back to /share by client-side navigation (home page button), so the SocketProvider remounts. */
  async startSharing() {
    await this.page.getByRole("link", { name: "Start sharing files" }).click();
    await this.page.waitForURL((url) => url.pathname === "/share");
  }

  async waitUntilDisconnected() {
    await expect(this.page.getByRole("status", { name: "Connection Status" })).toHaveText("No connection", { timeout: 30_000 });
  }

  /** How many times a chat message with this text is shown. */
  chatMessageCount(text: string): Promise<number> {
    return this.page.getByText(text, { exact: true }).count();
  }

  /** Sender side: pick the file to send (separate from startUpload so timing can exclude it). */
  async chooseFile(path: string) {
    await this.page.locator('input[type="file"][multiple]').setInputFiles(path);
  }

  /** Sender side: pick several files at once (the hidden input is `multiple`). */
  async chooseFiles(paths: string[]) {
    await this.page.locator('input[type="file"][multiple]').setInputFiles(paths);
  }

  /** Sender side: pick a folder (the hidden `webkitdirectory` input); paths are relative to its parent. */
  async chooseFolder(path: string) {
    await this.page.getByLabel("Folder input").setInputFiles(path);
  }

  /** Sender side: press the upload button for a batch of 2+ files. */
  async startBatchUpload() {
    await this.page.getByRole("button", { name: "Send files" }).click();
  }

  /** Receiver side: the batch card with "N files" and Accept all / Decline. */
  async waitForBatchOffer(count: number) {
    await expect(this.page.getByRole("button", { name: "Accept all files" })).toBeVisible({ timeout: 30_000 });
    await expect(this.page.getByText(new RegExp(`^${count} files · `))).toBeVisible();
  }

  /** Receiver side: one click for the whole batch (opens the folder picker). */
  async acceptAllFiles() {
    await this.page.getByRole("button", { name: "Accept all files" }).click();
  }

  async declineAllFiles() {
    await this.page.getByRole("button", { name: "Decline files" }).click();
  }

  /** Receiver side: the batch summary line, e.g. "51 received, verified ✓". */
  async waitForBatchSummary(text: string | RegExp, timeout = 120_000) {
    await expect(this.page.getByText(text)).toBeVisible({ timeout });
  }

  /** Receiver side: wait for "Receiving i of N: name" to show. */
  async waitForBatchReceiving() {
    await expect(this.page.getByText(/^Receiving \d+ of \d+:/)).toBeVisible({ timeout: 60_000 });
  }

  /** Sender side: statuses shown in the "Files to send" list, in order. */
  async batchStatuses(): Promise<string[]> {
    return this.page.getByRole("list", { name: "Files to send" }).getByRole("listitem").locator("span:last-child").allInnerTexts();
  }

  /** Sender side: Playwright-free drop of in-page File objects onto the card. */
  async dropFiles(files: { name: string; content: string }[]) {
    await this.page.getByText("Upload files", { exact: true }).evaluate((target, list) => {
      const dt = new DataTransfer();
      for (const f of list) dt.items.add(new File([f.content], f.name, { type: "text/plain" }));
      for (const type of ["dragenter", "dragover", "drop"]) {
        target.dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true }));
      }
    }, files);
  }

  /** Sender side: press the upload button for the chosen file. */
  async startUpload(options?: { clickCount?: number }) {
    await this.page.getByRole("button", { name: "Send file" }).click(options);
  }

  /** Receiver side: download progress in percent (0–100), or null when no bar is shown. */
  async receiveProgress(): Promise<number | null> {
    const values = await this.page
      .getByRole("progressbar", { name: "Download progress" })
      .evaluateAll((bars) => bars.map((b) => b.getAttribute("aria-valuenow")));
    const value = values.at(-1);
    return value == null ? null : Number(value);
  }

  /** Receiver side: true once the file is saved: "Received · verified ✓" shown, "Receiving..." gone, name listed. */
  async isReceived(fileName: string): Promise<boolean> {
    return (
      (await this.page.getByText("Receiving...").count()) === 0 &&
      (await this.page.getByText(/· Received · verified ✓$/).count()) > 0 &&
      (await this.page.getByText(fileName).count()) > 0
    );
  }

  /** Receiver side: assert the file is still being received ("Receiving..." shown). */
  async expectReceiving() {
    await expect(this.page.getByText("Receiving...")).toBeVisible();
  }

  /** Receiver side: wait until the file is fully received and saved. */
  async waitUntilReceived(fileName: string, timeout = 60_000) {
    await expect.poll(() => this.isReceived(fileName), { timeout, intervals: [100, 250, 500] }).toBe(true);
  }

  /** Receiver side: wait for the offer card (name and Accept/Decline buttons). */
  async waitForOffer(fileName: string) {
    await expect(this.page.getByRole("button", { name: "Accept file" })).toBeVisible({ timeout: 30_000 });
    await expect(this.page.getByText(fileName)).toBeVisible();
  }

  /** Receiver side: press Accept (the user click that opens the save target). */
  async acceptFile() {
    await this.page.getByRole("button", { name: "Accept file" }).click();
  }

  /** Receiver side: press Decline. */
  async declineFile() {
    await this.page.getByRole("button", { name: "Decline file" }).click();
  }

  /** Sender side: wait until "Waiting for <partner> to accept…" is shown. */
  async expectWaitingForAccept(partnerToken: string) {
    await expect(this.page.getByText(`Waiting for ${partnerToken} to accept…`)).toBeVisible();
  }

  /** Either side: a toast with this text is shown. */
  async expectToast(text: string | RegExp, timeout = 30_000) {
    await expect(this.page.getByText(text)).toBeVisible({ timeout });
  }

  /** Type a chat message and press Send. */
  async sendMessage(text: string) {
    await this.page.getByRole("textbox", { name: "Message", exact: true }).fill(text);
    await this.page.getByRole("button", { name: "Send message" }).click();
  }

  /** Wait until a chat message with this text is shown. */
  async waitForMessage(text: string) {
    await expect(this.page.getByText(text, { exact: true })).toBeVisible({ timeout: 30_000 });
  }
}

/** Pairs two share pages: `caller` connects to `callee`, which accepts. */
export async function pair(caller: SharePage, callee: SharePage) {
  const [callerToken, calleeToken] = await Promise.all([caller.token(), callee.token()]);
  await caller.connectTo(calleeToken);
  await callee.acceptIncoming();
  await Promise.all([caller.waitUntilConnected(calleeToken), callee.waitUntilConnected(callerToken)]);
}
