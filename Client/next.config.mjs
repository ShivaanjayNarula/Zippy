const socketUrl = process.env.NEXT_PUBLIC_SOCKET_SERVER_URL;
const socketOrigins = socketUrl
  ? (() => {
      let url;
      try {
        url = new URL(socketUrl);
      } catch {}
      if (!url || !["http:", "https:"].includes(url.protocol)) {
        throw new Error(
          `NEXT_PUBLIC_SOCKET_SERVER_URL must be an http: or https: URL, e.g. http://localhost:8000 (got "${socketUrl}")`,
        );
      }
      const { origin, host, protocol } = url;
      return [origin, `${protocol === "https:" ? "wss" : "ws"}://${host}`];
    })()
  : [];

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src ${["'self'", ...socketOrigins].join(" ")}`,
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

/** @type {import('next').NextConfig} */
const nextConfig = {
  images: { unoptimized: true },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
