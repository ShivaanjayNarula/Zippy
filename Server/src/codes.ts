import { randomInt } from "node:crypto";
import { MAX_EXPIRED_CODES } from "./config.js";
import { sameSecret } from "./validate.js";

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // Crockford base32: no I, L, O, U
const CODE_LENGTH = 4;
const MAX_ATTEMPTS = 50;
const CODE_RE = /^ZIP-[0-9A-HJKMNP-TV-Z]{4}$/;

interface Entry {
  token: string;
  secret?: string;
  timer?: NodeJS.Timeout;
}

export const isCode = (v: string): boolean => CODE_RE.test(v);

const randomCode = () => {
  let s = "";
  for (let i = 0; i < CODE_LENGTH; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  return `ZIP-${s}`;
};

// Codes live while their page is connected; after that they stay as "expired" for expiryMs, then can be issued again.
export function createCodes(expiryMs: number, maxExpired = MAX_EXPIRED_CODES) {
  let expired = 0;
  const byCode = new Map<string, Entry>();
  const byToken = new Map<string, string>();

  const drop = (code: string) => {
    const e = byCode.get(code);
    if (!e) return;
    clearTimeout(e.timer);
    if (e.timer) expired--;
    byCode.delete(code);
    byToken.delete(e.token);
  };

  return {
    issue(token: string, secret: string | undefined): string | undefined {
      const existing = byToken.get(token);
      if (existing !== undefined) {
        const e = byCode.get(existing)!;
        const same = e.secret === undefined ? secret === undefined : secret !== undefined && sameSecret(e.secret, secret);
        if (same) {
          if (e.timer) expired--;
          clearTimeout(e.timer);
          e.timer = undefined;
          return existing;
        }
        drop(existing);
      }
      for (let i = 0; i < MAX_ATTEMPTS; i++) {
        const code = randomCode();
        if (byCode.has(code)) continue;
        byCode.set(code, { token, secret });
        byToken.set(token, code);
        return code;
      }
      return undefined;
    },
    codeOf: (token: string) => byToken.get(token),
    lookup(code: string): { token: string; expired: boolean } | undefined {
      const e = byCode.get(code);
      return e && { token: e.token, expired: e.timer !== undefined };
    },
    release(token: string) {
      const code = byToken.get(token);
      const e = code === undefined ? undefined : byCode.get(code);
      if (code === undefined || !e || e.timer) return;
      if (expired >= maxExpired) return drop(code); // at the cap: free the code at once, no expired tombstone
      expired++;
      e.timer = setTimeout(() => drop(code), expiryMs);
      e.timer.unref();
    },
  };
}
