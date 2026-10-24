export type MediaEntry = { name: string; path: string; kind: 'photo' | 'video' | 'audio' | 'other'; extension: string; size: number; modified?: number | null };
export type FormatSummary = { extension: string; files: number; bytes: number };

/** Pure, linear-time aggregation. This screen never reads or changes the underlying media files. */
export function summarizeLibrary(files: MediaEntry[]) {
  const byFormat = new Map<string, FormatSummary>();
  const byKind: Record<MediaEntry['kind'], {count:number;bytes:number}> = {
    photo: {count:0,bytes:0}, video: {count:0,bytes:0}, audio: {count:0,bytes:0}, other: {count:0,bytes:0}
  };
  let total = 0;
  const top: MediaEntry[] = [];
  for (const file of files) {
    const size = Math.max(0, file.size || 0);
    total += size;
    byKind[file.kind].count++;
    byKind[file.kind].bytes += size;
    const ext = (file.extension || 'unknown').toUpperCase();
    const entry = byFormat.get(ext) || { extension: ext, files:0, bytes:0 };
    entry.files++;
    entry.bytes += size;
    byFormat.set(ext, entry);
    if (top.length < 12 || size > top[top.length - 1].size) {
      const idx = top.findIndex(item => item.size < size);
      top.splice(idx < 0 ? top.length : idx, 0, file);
      if (top.length > 12) top.pop();
    }
  }
  const formats = [...byFormat.values()].sort((a,b)=>b.bytes-a.bytes).slice(0,12);
  return { total, byKind, formats, largest:top };
}

