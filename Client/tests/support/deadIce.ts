import type { BrowserContext } from "@playwright/test";

/**
 * Keeps ICE from ever connecting: every remote candidate points at a dead local UDP port (not 9, which Chrome
 * ignores). Install it on both sides, or the other side's checks still get through. ICE fails after about 15 s.
 */
export async function deadIce(context: BrowserContext) {
  await context.addInitScript(cutIce);
}

/** The same on a page that is already open, for connections it makes from now on: `page.evaluate(cutIce)`. */
export function cutIce() {
  const add = RTCPeerConnection.prototype.addIceCandidate as (c: RTCIceCandidateInit) => Promise<void>;
  RTCPeerConnection.prototype.addIceCandidate = function (this: RTCPeerConnection, init: RTCIceCandidateInit) {
    // "candidate:<foundation> <component> <transport> <priority> <address> <port> typ ..."
    const parts = init.candidate?.split(" ") ?? [];
    if (parts.length > 5) parts.splice(4, 2, "127.0.0.1", "40009");
    return add.call(this, { sdpMid: init.sdpMid, sdpMLineIndex: init.sdpMLineIndex, candidate: parts.join(" ") });
  } as RTCPeerConnection["addIceCandidate"];
}
