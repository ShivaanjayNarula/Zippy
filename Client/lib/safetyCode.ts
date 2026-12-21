const FINGERPRINT = /^a=fingerprint:(.+)$/gim;

const fingerprints = (sdp: string) => Array.from(sdp.matchAll(FINGERPRINT), (m) => m[1].trim().toLowerCase());

// Six BIP-39 words = 66 bits, from SHA-256 of both DTLS fingerprints (sorted, so both sides agree).
// Null unless each side has exactly one distinct fingerprint and the two differ.
export async function safetyCode(localSdp: string, remoteSdp: string): Promise<string | null> {
  const local = new Set(fingerprints(localSdp));
  const remote = new Set(fingerprints(remoteSdp));
  if (local.size !== 1 || remote.size !== 1) return null;
  const lines = [...local, ...remote].sort();
  if (lines[0] === lines[1]) return null;
  const [{ WORDS }, hash] = await Promise.all([
    import("./wordlist"),
    crypto.subtle.digest("SHA-256", new TextEncoder().encode(lines.join("\n"))),
  ]);
  const bytes = new Uint8Array(hash);
  const words: string[] = [];
  for (let i = 0; i < 6; i++) {
    let index = 0;
    for (let bit = i * 11; bit < i * 11 + 11; bit++) index = (index << 1) | ((bytes[bit >> 3] >> (7 - (bit & 7))) & 1);
    words.push(WORDS[index]);
  }
  return words.join(" ");
}
