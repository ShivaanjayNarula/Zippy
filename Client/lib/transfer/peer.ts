import Peer from "simple-peer";
import type { IceServer } from "@shared/protocol";
import { decodeFrame, encodeControl, encodeData, type ControlInput, type Frame } from "./protocol";

export type PeerConnection = {
  peer: Peer.Instance;
  send(message: ControlInput): void;
  sendData(bytes: Uint8Array): Promise<void>;
  subscribe(handler: (frame: Frame) => void): () => void;
  sdps(): { local: string; remote: string };
  closeChannel(): void;
};

export function createPeer({ initiator, iceServers }: { initiator: boolean; iceServers?: IceServer[] }): PeerConnection {
  const peer = new Peer({ initiator, trickle: true, ...(iceServers && { config: { iceServers } }) });
  const handlers = new Set<(frame: Frame) => void>();

  peer.on("data", (data) => {
    const frame = decodeFrame(data);
    if (frame) handlers.forEach((handler) => handler(frame));
  });

  // simple-peer's _pc and _channel are private (pinned version): the only way to read the descriptions the browser
  // applied, and to close the channel gracefully.
  const pc = () => (peer as unknown as { _pc: RTCPeerConnection })._pc;

  return {
    peer,
    sdps: () => ({ local: pc().localDescription?.sdp ?? "", remote: pc().remoteDescription?.sdp ?? "" }),
    // The browser delivers what is queued before the channel closes; its close event then destroys the peer.
    closeChannel: () => (peer as unknown as { _channel: RTCDataChannel | null })._channel?.close(),
    send: (message) => peer.write(encodeControl(message)),
    sendData: (bytes) =>
      new Promise<void>((resolve) => {
        if (peer.write(encodeData(bytes)) || peer.destroyed) {
          resolve();
          return;
        }
        const settle = () => {
          peer.off("drain", settle);
          peer.off("close", settle);
          peer.off("error", settle);
          resolve();
        };
        peer.on("drain", settle);
        peer.on("close", settle);
        peer.on("error", settle);
      }),
    subscribe: (handler) => {
      handlers.add(handler);
      return () => {
        handlers.delete(handler);
      };
    },
  };
}
