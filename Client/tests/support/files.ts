import { createHash, randomBytes } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { Readable } from "node:stream";

const DIR = join(tmpdir(), "zippy-test-files");
const BLOCK = 4 * 1024 * 1024;

export type TestFile = { path: string; name: string; bytes: number; sha256: string };

/**
 * A file of random bytes, cached in the OS temp dir between runs
 * (generating 1 GB every run would dominate the benchmark's wall time).
 */
export async function randomFile(megabytes: number): Promise<TestFile> {
  mkdirSync(DIR, { recursive: true });
  const name = `zippy-${megabytes}MB.bin`;
  const path = join(DIR, name);
  const hashPath = `${path}.sha256`;
  const bytes = megabytes * 1024 * 1024;

  if (existsSync(path) && existsSync(hashPath)) {
    return { path, name, bytes, sha256: readFileSync(hashPath, "utf8").trim() };
  }

  const hash = createHash("sha256");
  const out = createWriteStream(path);
  for (let written = 0; written < bytes; written += BLOCK) {
    const block = randomBytes(Math.min(BLOCK, bytes - written));
    hash.update(block);
    if (!out.write(block)) await new Promise<void>((resolve) => out.once("drain", () => resolve()));
  }
  await new Promise<void>((resolve, reject) => out.end((err?: Error | null) => (err ? reject(err) : resolve())));
  const sha256 = hash.digest("hex");
  writeFileSync(hashPath, sha256);
  return { path, name, bytes, sha256 };
}

export async function sha256OfStream(stream: Readable): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of stream) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

/** `count` small files with distinct names and random sizes (1 to 64 KiB), cached like randomFile. */
export async function smallFiles(count: number): Promise<TestFile[]> {
  const dir = join(DIR, "small");
  mkdirSync(dir, { recursive: true });
  return Array.from({ length: count }, (_, i) => {
    const name = `small-${String(i).padStart(3, "0")}.bin`;
    const path = join(dir, name);
    if (!existsSync(path)) writeFileSync(path, randomBytes(1024 + ((i * 7919) % (63 * 1024))));
    const data = readFileSync(path);
    return { path, name, bytes: data.length, sha256: createHash("sha256").update(data).digest("hex") };
  });
}

/** A nested folder on disk: top-level file, a subfolder with two files, one more level below. Cached like smallFiles. */
export async function nestedFolder(): Promise<{ path: string; files: (TestFile & { rel: string })[] }> {
  const root = join(DIR, "nested", "zippy-folder");
  const layout = ["top.bin", "sub/one.bin", "sub/two.bin", "sub/deep/three.bin"];
  const files = layout.map((rel, i) => {
    const path = join(root, rel);
    mkdirSync(dirname(path), { recursive: true });
    if (!existsSync(path)) writeFileSync(path, randomBytes(2048 + i * 4099));
    const data = readFileSync(path);
    return { path, name: rel.split("/").pop()!, rel, bytes: data.length, sha256: createHash("sha256").update(data).digest("hex") };
  });
  return { path: root, files };
}
