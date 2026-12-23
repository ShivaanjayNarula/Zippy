import type { BrowserContext, Page } from "@playwright/test";

/**
 * Test-only (B20): stands in for a slow connection. Install with `installSlowChannel(context)` before the page loads.
 * `holdSendQueue(page)` then keeps everything the page sends on a data channel inside the page for `ms` (delivered in
 * order afterwards) and reports a full queue, so simple-peer applies backpressure. Whatever is still held when the
 * connection closes is lost, as on a real slow link.
 */
export async function installSlowChannel(context: BrowserContext) {
  await context.addInitScript(() => {
    // Data sent before the hold can still drain during it; that must not end simple-peer's backpressure.
    const low = Object.getOwnPropertyDescriptor(RTCDataChannel.prototype, "onbufferedamountlow")!;
    Object.defineProperty(RTCDataChannel.prototype, "onbufferedamountlow", {
      ...low,
      set(this: RTCDataChannel, handler: (event: Event) => void) {
        low.set!.call(this, (event: Event) => {
          // `__zippyHeld` collects the channels that are owed this event when the hold ends.
          const held = (window as unknown as { __zippyHeld?: Set<RTCDataChannel> }).__zippyHeld;
          if (held) held.add(this);
          else handler.call(this, event);
        });
      },
    });
  });
}

export async function holdSendQueue(page: Page, ms = 3000) {
  await page.evaluate((duration) => {
    const w = window as unknown as { __zippyHeld?: Set<RTCDataChannel> };
    const proto = RTCDataChannel.prototype;
    const send = proto.send;
    const amount = Object.getOwnPropertyDescriptor(proto, "bufferedAmount")!;
    const held: [RTCDataChannel, ArrayBuffer][] = [];
    const channels = (w.__zippyHeld = new Set<RTCDataChannel>());
    proto.send = function (this: RTCDataChannel, data: ArrayBuffer) {
      held.push([this, data]);
      channels.add(this);
    } as typeof send;
    Object.defineProperty(proto, "bufferedAmount", { configurable: true, get: () => 8 * 1024 * 1024 });
    setTimeout(() => {
      delete w.__zippyHeld;
      proto.send = send;
      Object.defineProperty(proto, "bufferedAmount", amount);
      for (const [channel, data] of held) if (channel.readyState === "open") channel.send(data);
      // The reported queue has emptied: tell simple-peer, which in Chrome waits for this event only.
      for (const channel of channels) channel.dispatchEvent(new Event("bufferedamountlow"));
    }, duration);
  }, ms);
}
