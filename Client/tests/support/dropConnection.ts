import type { BrowserContext, Page } from "@playwright/test";

/**
 * Test-only (3.2 B): lets a test cut the WebRTC connection on demand and see the control frames a page sent.
 * Install with `installConnectionDrop(context)` before the page loads. `dropConnection(page)` closes every
 * RTCPeerConnection of that page, which the other side sees as a closed data channel. `sentControl(page)`
 * lists the control messages (frame type 0x01, JSON) this page sent, in order.
 */
export async function installConnectionDrop(context: BrowserContext) {
  await context.addInitScript(() => {
    const w = window as unknown as { __zippyPcs: RTCPeerConnection[]; __zippySent: { type: string; offset?: number; fileId?: string }[] };
    w.__zippyPcs = [];
    w.__zippySent = [];
    const Original = window.RTCPeerConnection;
    window.RTCPeerConnection = class extends Original {
      constructor(config?: RTCConfiguration) {
        super(config);
        w.__zippyPcs.push(this);
      }
    };
    const send = RTCDataChannel.prototype.send;
    RTCDataChannel.prototype.send = function (this: RTCDataChannel, data: string | Blob | ArrayBuffer | ArrayBufferView) {
      const view = data instanceof ArrayBuffer ? new Uint8Array(data) : ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : null;
      if (view?.[0] === 0x01) {
        try {
          w.__zippySent.push(JSON.parse(new TextDecoder().decode(view.subarray(1))));
        } catch {
          /* not a control frame */
        }
      }
      return send.call(this, data as never);
    };
  });
}

export async function dropConnection(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __zippyPcs: RTCPeerConnection[] };
    for (const pc of w.__zippyPcs) pc.close();
  });
}

export async function sentControl(page: Page, type: string): Promise<{ type: string; offset?: number; fileId?: string }[]> {
  return page.evaluate((t) => (window as unknown as { __zippySent: { type: string }[] }).__zippySent.filter((m) => m.type === t), type);
}
