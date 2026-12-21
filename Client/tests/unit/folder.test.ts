import { describe, expect, it } from "vitest";
import { filesFromDrop, pickedFromList } from "@/lib/transfer/folder";

const file = (name: string) => new File(["x"], name);

function fileEntry(fullPath: string) {
  const name = fullPath.split("/").pop()!;
  return { isFile: true, isDirectory: false, name, fullPath, file: (ok: (f: File) => void) => ok(file(name)) };
}

// readEntries hands out `pageSize` entries per call, then [] (like Chromium's ~100).
function dirEntry(fullPath: string, children: unknown[], pageSize = 100) {
  return {
    isFile: false,
    isDirectory: true,
    name: fullPath.split("/").pop()!,
    fullPath,
    createReader: () => {
      let i = 0;
      return {
        readEntries: (ok: (e: unknown[]) => void) => {
          const page = children.slice(i, i + pageSize);
          i += pageSize;
          ok(page);
        },
      };
    },
  };
}

const items = (...list: { entry?: unknown; file?: File }[]) =>
  list.map(({ entry, file: f }) => ({ kind: "file", webkitGetAsEntry: () => entry ?? null, getAsFile: () => f ?? null })) as unknown as DataTransferItemList;

describe("pickedFromList", () => {
  it("keeps the folder part of webkitRelativePath, empty for a plain file", () => {
    const nested = Object.assign(file("a.jpg"), { webkitRelativePath: "photos/2024/a.jpg" });
    const top = Object.assign(file("b.jpg"), { webkitRelativePath: "photos/b.jpg" });
    const plain = Object.assign(file("c.txt"), { webkitRelativePath: "" });
    const out = pickedFromList([nested, top, plain] as unknown as FileList);
    expect(out.map((p) => p.relativePath)).toEqual(["photos/2024", "photos", ""]);
  });
});

describe("filesFromDrop", () => {
  it("walks nested folders and returns each file's folder path", async () => {
    const tree = dirEntry("/photos", [fileEntry("/photos/a.jpg"), dirEntry("/photos/2024", [fileEntry("/photos/2024/b.jpg")])]);
    const out = await filesFromDrop(items({ entry: tree }));
    expect(out.map((p) => [p.file.name, p.relativePath])).toEqual([
      ["a.jpg", "photos"],
      ["b.jpg", "photos/2024"],
    ]);
  });

  it("reads every readEntries page: 250 entries come back as 250 files", async () => {
    const kids = Array.from({ length: 250 }, (_, i) => fileEntry(`/big/f${i}.txt`));
    const out = await filesFromDrop(items({ entry: dirEntry("/big", kids) }));
    expect(out).toHaveLength(250);
    expect(new Set(out.map((p) => p.file.name)).size).toBe(250);
  });

  it("mixes loose files and folders, in drop order", async () => {
    const loose = file("loose.txt");
    const out = await filesFromDrop(
      items({ entry: fileEntry("/one.txt") }, { entry: dirEntry("/d", [fileEntry("/d/two.txt")]) }, { file: loose }),
    );
    expect(out.map((p) => [p.file.name, p.relativePath])).toEqual([
      ["one.txt", ""],
      ["two.txt", "d"],
      ["loose.txt", ""],
    ]);
  });

  it("an empty folder gives no files", async () => {
    expect(await filesFromDrop(items({ entry: dirEntry("/empty", []) }))).toEqual([]);
  });

  it("ignores non-file items", async () => {
    const list = [{ kind: "string", webkitGetAsEntry: () => null, getAsFile: () => null }] as unknown as DataTransferItemList;
    expect(await filesFromDrop(list)).toEqual([]);
  });
});
