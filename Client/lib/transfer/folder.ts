export type PickedFile = { file: File; relativePath: string };

// Folder part of a file's path: "photos/2024/a.jpg" -> "photos/2024".
function folderOf(path: string): string {
  const slash = path.lastIndexOf("/");
  return slash < 0 ? "" : path.slice(0, slash);
}

export function pickedFromList(list: FileList): PickedFile[] {
  return Array.from(list, (file) => ({ file, relativePath: folderOf(file.webkitRelativePath) }));
}

type Entry = FileSystemEntry;

const entryFile = (entry: FileSystemFileEntry) => new Promise<File>((resolve, reject) => entry.file(resolve, reject));

// readEntries returns about 100 entries per call, so call it until it returns none.
async function readAll(reader: FileSystemDirectoryReader): Promise<Entry[]> {
  const all: Entry[] = [];
  for (;;) {
    const batch = await new Promise<Entry[]>((resolve, reject) => reader.readEntries(resolve, reject));
    if (batch.length === 0) return all;
    all.push(...batch);
  }
}

async function walk(entry: Entry, out: PickedFile[]): Promise<void> {
  if (entry.isFile) {
    out.push({ file: await entryFile(entry as FileSystemFileEntry), relativePath: folderOf(entry.fullPath.replace(/^\//, "")) });
    return;
  }
  for (const child of await readAll((entry as FileSystemDirectoryEntry).createReader())) await walk(child, out);
}

// Call from the drop handler: the entries must be read from `items` before the first await.
export async function filesFromDrop(items: DataTransferItemList): Promise<PickedFile[]> {
  const sources = Array.from(items)
    .filter((item) => item.kind === "file")
    .map((item) => ({ entry: item.webkitGetAsEntry(), file: item.getAsFile() }));
  const out: PickedFile[] = [];
  for (const { entry, file } of sources) {
    if (entry) await walk(entry, out);
    else if (file) out.push({ file, relativePath: "" });
  }
  return out;
}
