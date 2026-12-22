import { createHmac } from "node:crypto";
import type { IceServer } from "../../shared/protocol.js";

export const STUN_SERVERS: IceServer[] = [{ urls: "stun:stun.l.google.com:19302" }];

export function parseCorsOrigins(value: string | undefined): string[] {
  const origins = (value ?? "")
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, "").toLowerCase())
    .filter(Boolean);
  return origins.length > 0 ? origins : ["http://localhost:3000"];
}

const DEFAULT_TURN_TTL_SECONDS = 86_400; // coturn checks expiry only when an allocation is created; running transfers are not cut

function parseTurnUrls(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((u) => u.trim())
    .filter(Boolean);
}

export interface TurnSecret {
  urls: string[];
  secret: string;
  ttl: number;
}

// With TURN_SECRET set, credentials are short-lived and the static TURN_USERNAME/TURN_CREDENTIAL are ignored.
export function parseTurnSecret(env: Record<string, string | undefined>): TurnSecret | undefined {
  const urls = parseTurnUrls(env.TURN_URLS);
  if (urls.length === 0 || !env.TURN_SECRET) return undefined;
  const ttl = Number(env.TURN_CREDENTIAL_TTL_S);
  return { urls, secret: env.TURN_SECRET, ttl: Number.isSafeInteger(ttl) && ttl > 0 ? ttl : DEFAULT_TURN_TTL_SECONDS };
}

// coturn's REST API format (use-auth-secret): username "<expiry>:<name>", credential base64(HMAC-SHA1(secret, username))
export function turnServer({ urls, secret, ttl }: TurnSecret, now = Date.now()): IceServer {
  const username = `${Math.floor(now / 1000) + ttl}:zippy`;
  return { urls, username, credential: createHmac("sha1", secret).update(username).digest("base64") };
}

export function parseIceServers(env: Record<string, string | undefined>): IceServer[] {
  const urls = parseTurnUrls(env.TURN_URLS);
  const { TURN_USERNAME: username, TURN_CREDENTIAL: credential } = env;
  if (env.TURN_SECRET || urls.length === 0 || !username || !credential) return STUN_SERVERS;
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
