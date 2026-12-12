// Streams a received file into a browser download. The page sends chunks over a
// MessageChannel; the response body pulls them, so memory stays bounded.
const PREFIX = "/zippy-download/";
const downloads = new Map();

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("message", (event) => {
  const { id, name, mime, size } = event.data || {};
  const port = event.ports[0];
  if (typeof id !== "string" || typeof name !== "string" || !port) return;

  const queue = [];
  let finished = false;
  let failed = false;
  let wake = null;
  port.onmessage = (message) => {
    const data = message.data;
    if (data.type === "chunk") queue.push(data.bytes);
    else if (data.type === "close") finished = true;
    else if (data.type === "abort") failed = true;
    if (wake) wake();
  };

  const body = new ReadableStream(
    {
      pull: (controller) =>
        new Promise((resolve) => {
          const step = () => {
            wake = null;
            if (failed) {
              controller.error(new Error("Transfer aborted"));
              port.close();
            } else if (queue.length) {
              const bytes = queue.shift();
              controller.enqueue(bytes);
              port.postMessage({ type: "consumed", bytes: bytes.byteLength });
            } else if (finished) {
              controller.close();
              port.close();
            } else {
              wake = step;
              return;
            }
            resolve();
          };
          step();
        }),
      cancel: () => {
        port.postMessage({ type: "cancelled" });
        port.close();
      },
    },
    { highWaterMark: 0 },
  );

  downloads.set(id, { body, name, mime, size });
  port.postMessage({ type: "ready" });
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (!url.pathname.startsWith(PREFIX)) return;
  const entry = downloads.get(url.pathname.slice(PREFIX.length));
  if (!entry) {
    event.respondWith(new Response("Not found", { status: 404 }));
    return;
  }
  downloads.delete(url.pathname.slice(PREFIX.length));
  const filename = encodeURIComponent(entry.name).replace(
    /['()*]/g,
    (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase(),
  );
  const safeMime = /^[\w.+-]+\/[\w.+-]+$/.test(entry.mime) ? entry.mime : "application/octet-stream";
  event.respondWith(
    new Response(entry.body, {
      headers: {
        "Content-Type": safeMime,
        "Content-Length": String(entry.size),
        "Content-Disposition": `attachment; filename*=UTF-8''${filename}`,
        "X-Content-Type-Options": "nosniff",
      },
    }),
  );
});
