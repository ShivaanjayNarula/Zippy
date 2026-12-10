import Peer from "simple-peer";

export const ICE_SERVERS: RTCIceServer[] = [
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

// v0.1 JSON messages; the typed envelope replaces this in 1.1.
export type PeerMessage = Record<string, any>;

export type PeerConnection = {
  peer: Peer.Instance;
  send(message: PeerMessage): void;
  subscribe(handler: (message: PeerMessage) => void): () => void;
};

export function createPeer({ initiator }: { initiator: boolean }): PeerConnection {
  // The callee keeps simple-peer's default STUN config until 1.5 unifies both sides.
  const peer = new Peer({
    initiator,
    trickle: false,
    config: initiator ? { iceServers: ICE_SERVERS } : undefined,
  });
  const handlers = new Set<(message: PeerMessage) => void>();

  peer.on("data", (data) => {
    const message = JSON.parse(data);
    handlers.forEach((handler) => handler(message));
  });

  return {
    peer,
    send: (message) => peer.write(JSON.stringify(message)),
    subscribe: (handler) => {
      handlers.add(handler);
      return () => {
        handlers.delete(handler);
      };
    },
  };
}
