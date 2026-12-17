import path from "node:path";
import { fileURLToPath } from "node:url";

/** @type {import('next').NextConfig} */
const nextConfig = {
  images: { unoptimized: true },
  experimental: { externalDir: true },
  // shared/ at the repo root holds the socket protocol types.
  turbopack: { root: path.join(path.dirname(fileURLToPath(import.meta.url)), "..") },
};

export default nextConfig;
