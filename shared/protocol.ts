// Socket.io signaling protocol: the single source of truth for client and server (ROADMAP 2.1).
// Data-channel frames live in Client/lib/transfer/protocol.ts.

export const EVENTS = {
  details: "details",
  sendSignal: "send-signal",
  acceptSignal: "accept-signal",
  signaling: "signaling",
  callAccepted: "callAccepted",
  iceServers: "ice-servers",
} as const;

export interface IceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface IceServersResponse {
  iceServers: IceServer[];
  ttl: number;
}

// Filled in by ROADMAP 2.4.
export type ErrorCode = never;

export interface DetailsPayload {
  socketId: string;
  uniqueId: string;
}

export interface SendSignalPayload {
  from: string;
  signalData: unknown;
  to: string;
}

export interface AcceptSignalPayload {
  signalData: unknown;
  to: string;
}

export type SignalingPayload = SendSignalPayload;

export type CallAcceptedPayload = AcceptSignalPayload;

export interface ClientToServerEvents {
  [EVENTS.details]: (data: DetailsPayload) => void;
  [EVENTS.sendSignal]: (data: SendSignalPayload) => void;
  [EVENTS.acceptSignal]: (data: AcceptSignalPayload) => void;
  [EVENTS.iceServers]: (ack: (response: IceServersResponse) => void) => void;
}

export interface ServerToClientEvents {
  [EVENTS.signaling]: (data: SignalingPayload) => void;
  [EVENTS.callAccepted]: (data: CallAcceptedPayload) => void;
}
