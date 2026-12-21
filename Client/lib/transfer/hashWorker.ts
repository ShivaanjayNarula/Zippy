import { createSHA256 } from "hash-wasm";

export type HashRequest = { type: "update"; bytes: Uint8Array } | { type: "digest" };
export type HashResponse = { type: "digest"; hex: string } | { type: "updated" } | { type: "error" };

const hasher = createSHA256();

// Messages are handled one at a time so updates always land before the digest.
let chain: Promise<void> = Promise.resolve();

self.onmessage = (event: MessageEvent<HashRequest>) => {
  const request = event.data;
  chain = chain.then(async () => {
    try {
      const sha = await hasher;
      if (request.type === "update") {
        sha.update(request.bytes);
        const response: HashResponse = { type: "updated" };
        self.postMessage(response);
      } else {
        const response: HashResponse = { type: "digest", hex: sha.digest("hex") };
        self.postMessage(response);
      }
    } catch {
      const response: HashResponse = { type: "error" };
      self.postMessage(response);
    }
  });
};
