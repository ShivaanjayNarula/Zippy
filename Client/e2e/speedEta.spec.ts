/** Speed and time remaining under the transfer bars (ROADMAP 3.5). */
import { expect, test } from "@playwright/test";
import { randomFile } from "../tests/support/files";
import { pair, SharePage } from "../tests/support/sharePage";
import { stubSavePicker } from "../tests/support/savePicker";

const STATS = /^\d+\.\d MB\/s · \d+:\d{2} left$/;

test("shows speed and time left on both sides during a transfer and hides them when done", async ({ browser, baseURL }) => {
  test.setTimeout(180_000);
  const file = await randomFile(300);
  const contexts = await Promise.all([browser.newContext({ baseURL }), browser.newContext({ baseURL })]);
  await Promise.all(contexts.map((c) => stubSavePicker(c, "save")));
  const [a, b] = await Promise.all(contexts.map(async (c) => new SharePage(await c.newPage())));
  await Promise.all([a.open(), b.open()]);
  await pair(a, b);

  await a.chooseFile(file.path);
  await a.startUpload();
  await b.waitForOffer(file.name);
  await b.acceptFile();

  const upload = a.page.getByRole("progressbar", { name: "Upload progress" });
  const download = b.page.getByRole("progressbar", { name: "Download progress" });
  await expect(upload).toHaveAttribute("aria-valuenow", /.+/);
  await expect(download).toHaveAttribute("aria-valuenow", /.+/);
  const wrapperHeight = (bar: typeof upload) => bar.locator("..").evaluate((el) => el.getBoundingClientRect().height);
  const heightBefore = await wrapperHeight(upload);
  await expect(a.page.getByText(STATS)).toBeVisible({ timeout: 60_000 });
  await expect(b.page.getByText(STATS)).toBeVisible({ timeout: 60_000 });

  expect(await wrapperHeight(upload)).toBe(heightBefore);

  await b.waitUntilReceived(file.name, 120_000);
  await expect(a.page.getByText(/MB\/s/)).toHaveCount(0);
  await expect(b.page.getByText(/MB\/s/)).toHaveCount(0);
  await Promise.all(contexts.map((c) => c.close()));
});
