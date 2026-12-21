import type { IceServer } from "../../shared/protocol.js";

export const STUN_SERVERS: IceServer[] = [{ urls: "stun:stun.l.google.com:19302" }];

export function parseCorsOrigins(value: string | undefined): string[] {
  const origins = (value ?? "")
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, "").toLowerCase())
    .filter(Boolean);
  return origins.length > 0 ? origins : ["http://localhost:3000"];
}

export function parseIceServers(env: Record<string, string | undefined>): IceServer[] {
  const urls = (env.TURN_URLS ?? "")
    .split(",")
    .map((u) => u.trim())
    .filter(Boolean);
  const { TURN_USERNAME: username, TURN_CREDENTIAL: credential } = env;
  if (urls.length === 0 || !username || !credential) return STUN_SERVERS;
  return [...STUN_SERVERS, { urls, username, credential }];
}

export const SIGNAL_BUCKET_SIZE = 100;
export const SIGNAL_REFILL_PER_SECOND = 20;
export const MAX_CONSECUTIVE_DROPS = 50;
export const MAX_SOCKETS_PER_IP = 50;
export const CODE_EXPIRY_MS = 10 * 60_000;
export const MAX_EXPIRED_CODES = 10_000; // bounds memory held by codes of gone pages
export const CODE_LOOKUP_FAIL_LIMIT = 20;
export const CODE_LOOKUP_WINDOW_MS = 60_000;
