let chunks: Uint8Array[] = [];

self.addEventListener("message", (event) => {
  if (event.data === "reset") {
    chunks = [];
  } else if (event.data === "download") {
    self.postMessage({ blob: new Blob(chunks as BlobPart[], { type: "application/octet-stream" }) });
    chunks = [];
  } else {
    chunks.push(event.data);
  }
});
