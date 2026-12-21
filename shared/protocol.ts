// Socket.io signaling protocol: the single source of truth for client and server (ROADMAP 2.1).
// Data-channel frames live in Client/lib/transfer/protocol.ts.

export const EVENTS = {
  details: "details",
  registered: "registered",
  sendSignal: "send-signal",
  acceptSignal: "accept-signal",
  signal: "signal",
  error: "error",
  signaling: "signaling",
  callAccepted: "callAccepted",
  iceServers: "ice-servers",
  decline: "decline",
  declined: "declined",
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

export type ErrorCode = "INVALID_PAYLOAD" | "PEER_NOT_FOUND" | "TOKEN_TAKEN" | "RATE_LIMITED" | "CODE_EXPIRED";

export interface ErrorPayload {
  code: ErrorCode;
  message: string;
  event?: string;
}

export interface DetailsPayload {
  socketId?: string; // ignored by the server since 2.4; old clients still send it
  uniqueId: string;
  secret?: string;
}

export interface RegisteredPayload {
  code: string;
}

export interface SignalPayload {
  to: string;
  data: unknown;
}

export interface IncomingSignalPayload {
  from: string;
  data: unknown;
}

export interface SendSignalPayload {
  from: string;
  signalData: unknown;
  to: string;
}

export type DeclineReason = "declined" | "busy";

export interface DeclinePayload {
  to: string;
  reason: DeclineReason;
}

export interface DeclinedPayload {
  from: string;
  reason: DeclineReason;
}

export interface AcceptSignalPayload {
  signalData: unknown;
  to: string;
}

export type SignalingPayload = SendSignalPayload;

export type CallAcceptedPayload = AcceptSignalPayload;

export interface ClientToServerEvents {
  [EVENTS.details]: (data: DetailsPayload) => void;
  [EVENTS.signal]: (data: SignalPayload) => void;
  [EVENTS.decline]: (data: DeclinePayload) => void;
  [EVENTS.sendSignal]: (data: SendSignalPayload) => void;
  [EVENTS.acceptSignal]: (data: AcceptSignalPayload) => void;
  [EVENTS.iceServers]: (ack: (response: IceServersResponse) => void) => void;
}

export interface ServerToClientEvents {
  [EVENTS.registered]: (data: RegisteredPayload) => void;
  [EVENTS.signal]: (data: IncomingSignalPayload) => void;
  [EVENTS.declined]: (data: DeclinedPayload) => void;
  [EVENTS.error]: (data: ErrorPayload) => void;
  [EVENTS.signaling]: (data: SignalingPayload) => void;
  [EVENTS.callAccepted]: (data: CallAcceptedPayload) => void;
}
