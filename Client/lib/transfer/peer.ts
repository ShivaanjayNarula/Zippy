import Peer from "simple-peer";
import { decodeFrame, encodeControl, encodeData, type ControlInput, type Frame } from "./protocol";

const ICE_SERVERS: RTCIceServer[] = [
  {
    urls: "turn:openrelay.metered.ca:80",
    username: "openrelayproject",
    credential: "openrelayproject",
  },
  {
    urls: "turn:numb.viagenie.ca",
    credential: "muazkh",
    username: "webrtc@live.com",
  },
];

export type PeerConnection = {
  peer: Peer.Instance;
  send(message: ControlInput): void;
  sendData(bytes: Uint8Array): Promise<void>;
  subscribe(handler: (frame: Frame) => void): () => void;
};

export function createPeer({ initiator }: { initiator: boolean }): PeerConnection {
  // The callee keeps simple-peer's default STUN config until 1.5 unifies both sides.
  const peer = new Peer({
    initiator,
    trickle: false,
    config: initiator ? { iceServers: ICE_SERVERS } : undefined,
  });
  const handlers = new Set<(frame: Frame) => void>();

  peer.on("data", (data) => {
    const frame = decodeFrame(data);
    if (frame) handlers.forEach((handler) => handler(frame));
  });

  return {
    peer,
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
