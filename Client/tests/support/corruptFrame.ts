import type { BrowserContext, Page } from "@playwright/test";

/**
 * Test-only: flips one byte in the next incoming data frame (type 0x02) on this browser,
 * to prove the receiver's SHA-256 check catches damage. Install with `installFrameCorruptor(context)`
 * before the page loads, then `corruptNextDataFrame(page)` to arm it (fires once).
 */
export async function installFrameCorruptor(context: BrowserContext) {
  await context.addInitScript(() => {
    const w = window as unknown as { __zippyCorruptNext?: boolean };
    const original = Object.getOwnPropertyDescriptor(RTCDataChannel.prototype, "onmessage");
    if (!original?.set) return;
    Object.defineProperty(RTCDataChannel.prototype, "onmessage", {
      configurable: true,
      get: original.get,
      set(handler: ((event: MessageEvent) => void) | null) {
        original.set!.call(
          this,
          handler &&
            ((event: MessageEvent) => {
              const data = event.data;
              if (w.__zippyCorruptNext && data instanceof ArrayBuffer && data.byteLength > 16 && new Uint8Array(data)[0] === 0x02) {
                w.__zippyCorruptNext = false;
                const copy = new Uint8Array(data.slice(0));
                copy[10] ^= 0xff;
                handler({ data: copy.buffer } as MessageEvent);
              } else {
                handler(event);
              }
            }),
        );
      },
    });
  });
}

export async function corruptNextDataFrame(page: Page) {
  await page.evaluate(() => ((window as unknown as { __zippyCorruptNext: boolean }).__zippyCorruptNext = true));
}
