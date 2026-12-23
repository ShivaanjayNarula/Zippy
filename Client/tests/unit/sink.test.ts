import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanPath, openSink, SinkError } from "@/lib/transfer/sink";

const MB = 1024 * 1024;

function stubBrowser(picker?: () => Promise<unknown>) {
  const link = { href: "", download: "", click: vi.fn() };
  vi.stubGlobal("window", { showSaveFilePicker: picker });
  vi.stubGlobal("navigator", {});
  vi.stubGlobal("document", { createElement: vi.fn(() => link) });
  const createObjectURL = vi.fn(() => "blob:test");
  const revokeObjectURL = vi.fn();
  vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });
  return { link, createObjectURL, revokeObjectURL };
}

function fileHandle() {
  const writable = { write: vi.fn(async () => {}), close: vi.fn(async () => {}), abort: vi.fn(async () => {}) };
  const handle = { createWritable: vi.fn(async () => writable), remove: vi.fn(async () => {}) };
  return { writable, handle };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("openSink", () => {
  it("uses the save picker when the browser has one, and batches writes", async () => {
    const { writable, handle } = fileHandle();
    const picker = vi.fn(async () => handle);
    stubBrowser(picker);
    const sink = await openSink({ name: "a.bin", size: 4 * MB, mime: "" });
    expect(picker).toHaveBeenCalledWith({ suggestedName: "a.bin" });
    await sink.write(new Uint8Array(100));
    expect(writable.write).not.toHaveBeenCalled();
    await sink.write(new Uint8Array(MB));
    expect(writable.write).toHaveBeenCalledTimes(1);
    await sink.close();
    expect(writable.close).toHaveBeenCalled();
  });

  it("flushes the buffered tail on close, and writes nothing for an empty file", async () => {
    const { writable, handle } = fileHandle();
    stubBrowser(async () => handle);
    const sink = await openSink({ name: "a.bin", size: 0, mime: "" });
    await sink.close();
    expect(writable.write).not.toHaveBeenCalled();
    expect(writable.close).toHaveBeenCalled();
  });

  it("abort discards the data and removes the empty file the dialog created", async () => {
    const { writable, handle } = fileHandle();
    stubBrowser(async () => handle);
    const sink = await openSink({ name: "a.bin", size: 4 * MB, mime: "" });
    await sink.abort();
    expect(writable.abort).toHaveBeenCalled();
    expect(handle.remove).toHaveBeenCalled();
    expect(writable.close).not.toHaveBeenCalled();
  });

  it("a closed save dialog is reported as cancelled", async () => {
    stubBrowser(async () => {
      throw new DOMException("closed", "AbortError");
    });
    await expect(openSink({ name: "a.bin", size: 1, mime: "" })).rejects.toMatchObject({ reason: "cancelled" });
  });

  it("falls back to memory when the picker fails for another reason", async () => {
    const { link } = stubBrowser(async () => {
      throw new DOMException("blocked", "SecurityError");
    });
    const sink = await openSink({ name: "a.txt", size: 3, mime: "text/plain" });
    await sink.write(Uint8Array.of(1, 2, 3));
    await sink.close();
    expect(link.download).toBe("a.txt");
    expect(link.click).toHaveBeenCalled();
  });

  it("memory sink keeps the sender's MIME and revokes the object URL", async () => {
    vi.useFakeTimers();
    const { createObjectURL, revokeObjectURL } = stubBrowser();
    const sink = await openSink({ name: "a.txt", size: 3, mime: "text/plain" });
    await sink.write(Uint8Array.of(1, 2, 3));
    await sink.close();
    const blob = (createObjectURL.mock.calls[0] as unknown as [Blob])[0];
    expect(blob.type).toBe("text/plain");
    expect(blob.size).toBe(3);
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:test");
  });

  it("memory sink defaults to octet-stream and abort downloads nothing", async () => {
    const { link, createObjectURL } = stubBrowser();
    const empty = await openSink({ name: "a.bin", size: 1, mime: "" });
    await empty.write(Uint8Array.of(1));
    await empty.abort();
    expect(link.click).not.toHaveBeenCalled();
    const sink = await openSink({ name: "a.bin", size: 1, mime: "" });
    await sink.write(Uint8Array.of(1));
    await sink.close();
    expect((createObjectURL.mock.calls[0] as unknown as [Blob])[0].type).toBe("application/octet-stream");
  });

  it("refuses files over the 500 MB cap when only the memory sink is left", async () => {
    stubBrowser();
    await expect(openSink({ name: "big.bin", size: 500 * MB + 1, mime: "" })).rejects.toBeInstanceOf(SinkError);
    await expect(openSink({ name: "big.bin", size: 500 * MB + 1, mime: "" })).rejects.toMatchObject({ reason: "too-large" });
    await expect(openSink({ name: "ok.bin", size: 500 * MB, mime: "" })).resolves.toBeDefined();
  });

  describe("service worker sink", () => {
    async function openSw() {
      vi.useFakeTimers();
      const port1: { onmessage?: (e: { data: unknown }) => void; postMessage: ReturnType<typeof vi.fn> } = { postMessage: vi.fn() };
      const posted: { type?: string }[] = [];
      const worker = {
        postMessage: vi.fn((msg: { type?: string; id?: string }) => {
          posted.push(msg);
          if (msg.id) port1.onmessage?.({ data: { type: "ready" } });
        }),
      };
      vi.stubGlobal("MessageChannel", class { port1 = port1; port2 = {}; });
      vi.stubGlobal("crypto", { randomUUID: () => "id" });
      vi.stubGlobal("window", {});
      vi.stubGlobal("navigator", {
        serviceWorker: { register: vi.fn(async () => ({ active: { ...worker, state: "activated" } })) },
      });
      vi.stubGlobal("document", {
        createElement: vi.fn(() => ({ remove: vi.fn() })),
        body: { appendChild: vi.fn() },
      });
      const sink = await openSink({ name: "a.bin", size: 100 * MB, mime: "" });
      const keepalives = () => worker.postMessage.mock.calls.filter(([m]) => m.type === "keepalive").length;
      return { sink, port1, keepalives };
    }

    it("sends a keepalive every 10 s", async () => {
      const { sink, keepalives } = await openSw();
      await vi.advanceTimersByTimeAsync(30_000);
      expect(keepalives()).toBe(3);
      await sink.abort();
    });

    it("fails a write that gets no 'consumed' for 60 s, aborts the worker and stops the keepalive", async () => {
      const { sink, port1, keepalives } = await openSw();
      await sink.write(new Uint8Array(5 * MB));
      const stalled = sink.write(new Uint8Array(1));
      const assertion = expect(stalled).rejects.toThrow("Download stalled");
      await vi.advanceTimersByTimeAsync(60_000);
      await assertion;
      expect(port1.postMessage).toHaveBeenCalledWith({ type: "abort" });
      const before = keepalives();
      await vi.advanceTimersByTimeAsync(30_000);
      expect(keepalives()).toBe(before);
    });

    it("clears the keepalive on abort and on close", async () => {
      const a = await openSw();
      await a.sink.abort();
      const n = a.keepalives();
      await vi.advanceTimersByTimeAsync(30_000);
      expect(a.keepalives()).toBe(n);
      vi.useRealTimers();

      const b = await openSw();
      const closing = b.sink.close();
      b.port1.onmessage?.({ data: { type: "consumed", bytes: 0 } });
      await closing;
      const m = b.keepalives();
      await vi.advanceTimersByTimeAsync(30_000);
      expect(b.keepalives()).toBe(m);
    });
  });
});

describe("directory sink (batch)", () => {
  function fakeDir(existing: string[] = []) {
    const files = new Map<string, ReturnType<typeof fileHandle>>();
    for (const name of existing) files.set(name, fileHandle());
    const dir = {
      getDirectoryHandle: vi.fn(async (): Promise<never> => {
        throw new DOMException("no subfolders", "NotFoundError");
      }),
      getFileHandle: vi.fn(async (name: string, options?: { create?: boolean }) => {
        if (!files.has(name)) {
          if (!options?.create) throw new DOMException("missing", "NotFoundError");
          files.set(name, fileHandle());
        }
        return files.get(name)!.handle;
      }),
      removeEntry: vi.fn(async (name: string) => {
        files.delete(name);
      }),
    };
    return { dir, files };
  }

  it("creates the file in the picked folder and never opens the save picker", async () => {
    const picker = vi.fn();
    stubBrowser(picker);
    const { dir, files } = fakeDir();
    const sink = await openSink({ name: "a.txt", size: 3, mime: "" }, { dir });
    expect(picker).not.toHaveBeenCalled();
    expect(dir.getFileHandle).toHaveBeenCalledWith("a.txt", { create: true });
    await sink.write(Uint8Array.of(1, 2, 3));
    await sink.close();
    expect(files.get("a.txt")!.writable.close).toHaveBeenCalled();
  });

  it("adds ' (1)' then ' (2)' before the extension when the name is taken", async () => {
    stubBrowser();
    const { dir } = fakeDir(["a.txt", "a (1).txt"]);
    await openSink({ name: "a.txt", size: 1, mime: "" }, { dir });
    expect(dir.getFileHandle).toHaveBeenLastCalledWith("a (2).txt", { create: true });
  });

  it("suffixes a name without an extension, and a dotfile, at the end", async () => {
    stubBrowser();
    const { dir } = fakeDir(["README", ".env"]);
    await openSink({ name: "README", size: 1, mime: "" }, { dir });
    expect(dir.getFileHandle).toHaveBeenLastCalledWith("README (1)", { create: true });
    await openSink({ name: ".env", size: 1, mime: "" }, { dir });
    expect(dir.getFileHandle).toHaveBeenLastCalledWith(".env (1)", { create: true });
  });

  it("replaces path separators in the name", async () => {
    stubBrowser();
    const { dir } = fakeDir();
    await openSink({ name: "../x\\y.txt", size: 1, mime: "" }, { dir });
    expect(dir.getFileHandle).toHaveBeenLastCalledWith(".._x_y.txt", { create: true });
  });

  it.each(["", ".", ".."])("maps the name %j to 'file'", async (name) => {
    stubBrowser();
    const { dir } = fakeDir();
    await openSink({ name, size: 1, mime: "" }, { dir });
    expect(dir.getFileHandle).toHaveBeenLastCalledWith("file", { create: true });
  });

  it("treats a non-NotFound lookup error (a same-named folder) as taken", async () => {
    stubBrowser();
    const { dir } = fakeDir();
    const get = dir.getFileHandle.getMockImplementation()!;
    dir.getFileHandle.mockImplementation(async (name: string, options?: { create?: boolean }) => {
      if (name === "a.txt" && !options?.create) throw new DOMException("folder", "TypeMismatchError");
      return get(name, options);
    });
    await openSink({ name: "a.txt", size: 1, mime: "" }, { dir });
    expect(dir.getFileHandle).toHaveBeenLastCalledWith("a (1).txt", { create: true });
  });

  it("abort removes the entry from the folder and discards the data", async () => {
    stubBrowser();
    const { dir, files } = fakeDir();
    const sink = await openSink({ name: "a.txt", size: 5, mime: "" }, { dir });
    await sink.abort();
    expect(files.get("a.txt")).toBeUndefined();
    expect(dir.removeEntry).toHaveBeenCalledWith("a.txt");
  });

  it("removes the entry when createWritable fails", async () => {
    stubBrowser();
    const { dir, files } = fakeDir();
    dir.getFileHandle.mockImplementationOnce(async () => {
      throw new DOMException("missing", "NotFoundError");
    });
    const bad = fileHandle();
    bad.handle.createWritable.mockRejectedValueOnce(new Error("disk"));
    dir.getFileHandle.mockImplementationOnce(async () => bad.handle);
    await expect(openSink({ name: "a.txt", size: 1, mime: "" }, { dir })).rejects.toThrow("disk");
    expect(dir.removeEntry).toHaveBeenCalledWith("a.txt");
    expect(files.size).toBe(0);
  });

  it("without a directory handle a batch file goes to memory, not the save picker", async () => {
    const picker = vi.fn();
    const { link } = stubBrowser(picker);
    const sink = await openSink({ name: "a.txt", size: 1, mime: "" }, { dir: null });
    await sink.write(Uint8Array.of(1));
    await sink.close();
    expect(picker).not.toHaveBeenCalled();
    expect(link.click).toHaveBeenCalled();
  });
});

describe("cleanPath", () => {
  it("splits on / and \\ and keeps clean segments", () => {
    expect(cleanPath("photos/2024")).toEqual(["photos", "2024"]);
    expect(cleanPath("photos\\2024/raw")).toEqual(["photos", "2024", "raw"]);
  });

  it("drops empty, '.' and '..' segments, so a path can never climb out", () => {
    expect(cleanPath("../../etc/./passwd//x")).toEqual(["etc", "passwd", "x"]);
    expect(cleanPath("..\\..")).toEqual([]);
    expect(cleanPath("")).toEqual([]);
    expect(cleanPath(undefined)).toEqual([]);
  });

  it("keeps at most 32 levels and drops the deeper ones", () => {
    const deep = Array.from({ length: 40 }, (_, i) => `d${i}`);
    expect(cleanPath(deep.join("/"))).toEqual(deep.slice(0, 32));
    expect(cleanPath(deep.slice(0, 32).join("/"))).toHaveLength(32);
  });
});

describe("directory sink with subfolders", () => {
  type Tree = { files: Map<string, ReturnType<typeof fileHandle>>; dirs: Map<string, Tree> };
  const tree = (): Tree => ({ files: new Map(), dirs: new Map() });
  function handleOf(node: Tree): any {
    return {
      getDirectoryHandle: vi.fn(async (name: string, options?: { create?: boolean }) => {
        if (node.files.has(name)) throw new DOMException("is a file", "TypeMismatchError");
        if (!node.dirs.has(name)) {
          if (!options?.create) throw new DOMException("missing", "NotFoundError");
          node.dirs.set(name, tree());
        }
        return handleOf(node.dirs.get(name)!);
      }),
      getFileHandle: vi.fn(async (name: string, options?: { create?: boolean }) => {
        if (node.dirs.has(name)) throw new DOMException("is a dir", "TypeMismatchError");
        if (!node.files.has(name)) {
          if (!options?.create) throw new DOMException("missing", "NotFoundError");
          node.files.set(name, fileHandle());
        }
        return node.files.get(name)!.handle;
      }),
      removeEntry: vi.fn(async (name: string) => {
        node.files.delete(name);
      }),
    };
  }

  it("creates the subfolders and writes the file in the last one", async () => {
    stubBrowser();
    const root = tree();
    const sink = await openSink({ name: "a.txt", size: 1, mime: "", relativePath: "photos/2024" }, { dir: handleOf(root) });
    await sink.write(Uint8Array.of(1));
    await sink.close();
    expect(root.files.size).toBe(0);
    expect(root.dirs.get("photos")!.dirs.get("2024")!.files.has("a.txt")).toBe(true);
  });

  it("reuses an existing subfolder and suffixes a clashing file inside it", async () => {
    stubBrowser();
    const root = tree();
    const photos = tree();
    photos.files.set("a.txt", fileHandle());
    root.dirs.set("photos", photos);
    const dir = handleOf(root);
    await openSink({ name: "a.txt", size: 1, mime: "", relativePath: "photos" }, { dir });
    expect([...photos.files.keys()].sort()).toEqual(["a (1).txt", "a.txt"]);
    expect(root.dirs.size).toBe(1);
  });

  it("abort removes the file from its own subfolder, not the root", async () => {
    stubBrowser();
    const root = tree();
    root.files.set("a.txt", fileHandle());
    const dir = handleOf(root);
    const sink = await openSink({ name: "a.txt", size: 1, mime: "", relativePath: "x/y" }, { dir });
    await sink.abort();
    const y = root.dirs.get("x")!.dirs.get("y")!;
    expect(y.files.size).toBe(0);
    expect(root.files.has("a.txt")).toBe(true);
    expect(dir.removeEntry).not.toHaveBeenCalled();
  });

  it("a segment that clashes with an existing file fails that file with an error", async () => {
    stubBrowser();
    const root = tree();
    root.files.set("photos", fileHandle());
    await expect(openSink({ name: "a.txt", size: 1, mime: "", relativePath: "photos" }, { dir: handleOf(root) })).rejects.toThrow();
    expect(root.files.size).toBe(1);
  });

  it("'..' in the path never leaves the picked folder", async () => {
    stubBrowser();
    const root = tree();
    const dir = handleOf(root);
    await openSink({ name: "a.txt", size: 1, mime: "", relativePath: "../../up" }, { dir });
    expect(dir.getDirectoryHandle).toHaveBeenCalledTimes(1);
    expect(dir.getDirectoryHandle).toHaveBeenCalledWith("up", { create: true });
  });

  it("the memory path ignores relativePath", async () => {
    const { link } = stubBrowser();
    const sink = await openSink({ name: "a.txt", size: 1, mime: "", relativePath: "x/y" }, { dir: null });
    await sink.write(Uint8Array.of(1));
    await sink.close();
    expect(link.download).toBe("a.txt");
  });
});

describe("delete retry for a locked file (B17)", () => {
  const target = { name: "a.bin", size: 1, mime: "" };
  const locked = () => new DOMException("locked", "NoModificationAllowedError");

  async function openPicked(remove: () => Promise<void> = async () => Promise.reject(locked())) {
    vi.useFakeTimers();
    const { writable, handle } = fileHandle();
    handle.remove.mockImplementation(remove);
    stubBrowser(async () => handle);
    const sink = await openSink(target);
    return { sink, writable, remove: handle.remove };
  }
  async function abort(sink: { abort(): Promise<void> }) {
    const done = sink.abort();
    await vi.runAllTimersAsync();
    await done;
  }

  it("deletes it on a later try", async () => {
    let tries = 0;
    const { sink, remove } = await openPicked(async () => {
      if (++tries < 3) throw locked();
    });
    await abort(sink);
    expect(remove).toHaveBeenCalledTimes(3);
    await expect(remove.mock.results[2].value).resolves.toBeUndefined();
  });

  it("gives up quietly after the last try", async () => {
    const { sink, remove } = await openPicked();
    await abort(sink);
    expect(remove).toHaveBeenCalledTimes(5);
  });

  it("does not retry another error, and abort() never throws", async () => {
    const { sink, writable, remove } = await openPicked(async () => {
      throw new DOMException("gone", "NotFoundError");
    });
    writable.abort.mockRejectedValueOnce(new Error("already errored"));
    await abort(sink);
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("stops retrying once a newer sink with the same name opens", async () => {
    const { sink, remove } = await openPicked();
    const done = sink.abort();
    await vi.advanceTimersByTimeAsync(100);
    expect(remove).toHaveBeenCalledTimes(2);
    const newer = fileHandle();
    stubBrowser(async () => newer.handle);
    await openSink(target);
    await vi.runAllTimersAsync();
    await done;
    expect(remove).toHaveBeenCalledTimes(2);
    expect(newer.handle.remove).not.toHaveBeenCalled();
  });

  it("stops retrying when that newer sink has already closed", async () => {
    const { sink, remove } = await openPicked();
    const done = sink.abort();
    await vi.advanceTimersByTimeAsync(100);
    stubBrowser(async () => fileHandle().handle);
    await (await openSink(target)).close();
    await vi.runAllTimersAsync();
    await done;
    expect(remove).toHaveBeenCalledTimes(2);
  });

  // A sink that has let go of its name no longer owns the file, so a later abort() gets one try only.
  it("lets go of the name after close and after abort", async () => {
    const closed = await openPicked();
    await closed.sink.close();
    await abort(closed.sink);
    expect(closed.remove).toHaveBeenCalledTimes(1);

    const aborted = await openPicked();
    await abort(aborted.sink);
    await abort(aborted.sink);
    expect(aborted.remove).toHaveBeenCalledTimes(5 + 1);
  });

  it("keeps the name through a failed close, so the abort() after it still retries", async () => {
    const { sink, writable, remove } = await openPicked();
    writable.close.mockRejectedValueOnce(new Error("disk"));
    await expect(sink.close()).rejects.toThrow("disk");
    await abort(sink);
    expect(remove).toHaveBeenCalledTimes(5);
  });

  it("still retries when the pending close finishes during the abort", async () => {
    let tries = 0;
    const { sink, writable, remove } = await openPicked(async () => {
      if (++tries < 3) throw locked();
    });
    let finishClose = () => {};
    let finishAbort = () => {};
    writable.close.mockImplementationOnce(() => new Promise<void>((resolve) => (finishClose = resolve)));
    writable.abort.mockImplementationOnce(() => new Promise<void>((resolve) => (finishAbort = resolve)));
    const closing = sink.close();
    await vi.advanceTimersByTimeAsync(0); // close() flushes before it reaches writable.close()
    const done = sink.abort();
    finishClose();
    await closing;
    finishAbort();
    await vi.runAllTimersAsync();
    await done;
    expect(remove).toHaveBeenCalledTimes(3);
    await expect(remove.mock.results[2].value).resolves.toBeUndefined();
  });

  it("reports a failing createWritable at once and retries the delete afterwards", async () => {
    vi.useFakeTimers();
    const { handle } = fileHandle();
    handle.createWritable.mockRejectedValueOnce(new Error("disk"));
    handle.remove.mockRejectedValue(locked());
    stubBrowser(async () => handle);
    await expect(openSink(target)).rejects.toThrow("disk"); // no timer has been advanced
    expect(handle.remove).toHaveBeenCalledTimes(1);
    await vi.runAllTimersAsync();
    expect(handle.remove).toHaveBeenCalledTimes(5);
  });
});
