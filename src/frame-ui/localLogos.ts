import { logoId, replaceBrands, type Brand, type BrandId } from './brandCatalog.ts';

const maxBytes = 1024 * 1024;
const maxTotal = 4 * maxBytes;
const maxPixels = 8 * 1024 * 1024;
const maxLogos = 32;
const invalid = '읽을 수 있는 정지 PNG만 추가할 수 있습니다.';
const limits = '최대 32개, 합계 4 MiB와 8,388,608픽셀까지 추가할 수 있습니다.';

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});

// Reject unbounded sizes and animation before the browser allocates a decoded image.
export function inspectLogoPng(bytes: Uint8Array<ArrayBuffer>) {
  if (bytes.length > maxBytes || bytes.length < 45 ||
    ![137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v)) throw new Error(invalid);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  if (bytes[26] !== 0 || bytes[27] !== 0) throw new Error(invalid);
  const width = view.getUint32(16), height = view.getUint32(20);
  if (!width || !height || width > 2048 || height > 2048) throw new Error('가로·세로 각각 2,048px 이하여야 합니다.');
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let dataEnded = false;
  for (let start = 8; start + 12 <= bytes.length;) {
    const size = view.getUint32(start), end = start + 12 + size;
    const type = String.fromCharCode(...bytes.subarray(start + 4, start + 8));
    if (end > bytes.length || !/^[a-zA-Z]{4}$/.test(type)) throw new Error(invalid);
    if (start === 8 ? type !== 'IHDR' || size !== 13 : type === 'IHDR') throw new Error(invalid);
    if (type === 'acTL' || type === 'fcTL' || type === 'fdAT') throw new Error(invalid);
    if (type === 'IDAT' && dataEnded) throw new Error(invalid);
    if (type !== 'IDAT' && parts.length) dataEnded = true;
    let crc = 0xffffffff;
    for (let i = start + 4; i < end - 4; i++) crc = crcTable[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
    if ((~crc >>> 0) !== view.getUint32(end - 4)) throw new Error(invalid);
    if (type === 'IDAT' && size) parts.push(bytes.subarray(start + 8, end - 4));
    if (type === 'IEND') {
      if (!parts.length || size !== 0 || end !== bytes.length) throw new Error(invalid);
      return { width, height, parts, depth: bytes[24], color: bytes[25], interlace: bytes[28] };
    }
    start = end;
  }
  throw new Error(invalid);
}

// Chrome can decode a damaged PNG as a blank image. Check the deflate stream
// against the exact scanlines (including Adam7 passes) without buffering pixels.
async function checkScanlines({ width, height, parts, depth, color, interlace }: ReturnType<typeof inspectLogoPng>) {
  const channels = [1, 0, 3, 1, 2, 0, 4][color];
  if (!channels || ![1, 2, 4, 8, 16].includes(depth) || (depth < 8 && channels > 1)
    || (color === 3 && depth === 16) || interlace > 1) throw new Error(invalid);
  const passes = interlace
    ? [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]]
    : [[0, 0, 1, 1]];
  const rows: number[] = [];
  for (const [x, y, dx, dy] of passes) {
    if (width <= x) continue;
    const length = 1 + Math.ceil(Math.ceil((width - x) / dx) * channels * depth / 8);
    for (let i = y; i < height; i += dy) rows.push(length);
  }
  const reader = new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  let row = 0, remaining = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      let pos = 0;
      while (pos < value.length) {
        if (!remaining) {
          if (row >= rows.length || value[pos] > 4) throw new Error(invalid);
          remaining = rows[row++];
        }
        const length = Math.min(remaining, value.length - pos);
        pos += length;
        remaining -= length;
      }
    }
    if (remaining || row !== rows.length) throw new Error(invalid);
  } finally { await reader.cancel().catch(() => {}); }
}

async function decodePng(file: File) {
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reader.onabort = () => reject(new Error(invalid));
    reader.readAsDataURL(file);
  });
  const image = new Image();
  image.src = url;
  await image.decode();
  return { url, width: image.naturalWidth, height: image.naturalHeight };
}

type Entry = { brand: Brand; file: File };
const pixels = (size: { width: number; height: number }) => size.width * size.height;

export async function mergeLogos(current: readonly Entry[], files: readonly File[], decode = decodePng) {
  const next = new Map(current.map(entry => [entry.brand.id, entry]));
  const accepted = new Set<BrandId>();
  let bytes = current.reduce((sum, item) => sum + item.file.size, 0);
  let area = current.reduce((sum, item) => sum + pixels(item.brand), 0);
  let added = 0, replaced = 0, reason = '';
  // The first usable file for each ID wins within a single selection.
  for (const file of files.slice(0, 512)) {
    if (!(file instanceof File) || !/\.png$/i.test(file.name)) { reason = invalid; continue; }
    const stem = file.name.slice(0, -4).normalize('NFC');
    const id = logoId(stem);
    if (!id || stem.length > 64) { reason = '제조사 이름은 한글·영문·숫자로 시작하는 64자 이내로 입력하세요.'; continue; }
    if (accepted.has(id)) { reason = '같은 제조사의 로고는 하나만 추가됩니다.'; continue; }
    if (!file.size || file.size > maxBytes) { reason = '파일당 1 MiB 이하의 PNG를 선택하세요.'; continue; }
    const previous = next.get(id);
    const total = bytes - (previous?.file.size ?? 0) + file.size;
    if ((!previous && next.size >= maxLogos) || total > maxTotal) { reason = limits; continue; }
    try {
      const buffer = await file.arrayBuffer();
      const dimensions = inspectLogoPng(new Uint8Array(buffer));
      const count = area - (previous ? pixels(previous.brand) : 0) + pixels(dimensions);
      if (count > maxPixels) { reason = limits; continue; }
      await checkScanlines(dimensions);
      const label = stem.trim().replace(/\s+/gu, ' ');
      // Recreate a path-free PNG from the validated bytes, also on IndexedDB restore.
      const png = new File([buffer], label + '.png', { type: 'image/png', lastModified: 0 });
      const image = await decode(png);
      if (!image.width || !image.height || image.width > 2048 || image.height > 2048 ||
        pixels(image) !== pixels(dimensions)) throw new Error(invalid);
      const brand = { id, label, ...image, monochrome: false, neutralMonochrome: false };
      next.set(id, { brand, file: png });
      accepted.add(id);
      if (previous) replaced++; else added++;
      bytes = total;
      area = count;
    } catch { reason = invalid; }
  }
  if (files.length > 512) reason = '한 번에 처음 512개 파일만 확인합니다.';
  return { entries: [...next.values()], added, replaced, skipped: files.length - accepted.size, reason };
}

const store = 'library';
type Saved = { revision: number; files: File[] };

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('photoframe-web-logos', 1);
    let stopped = false;
    const fail = () => { stopped = true; clearTimeout(timer); reject(); };
    const timer = setTimeout(fail, 3000);
    request.onblocked = request.onerror = fail;
    request.onupgradeneeded = () => request.result.createObjectStore(store);
    request.onsuccess = () => {
      clearTimeout(timer);
      const db = request.result;
      if (stopped) { db.close(); return; }
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}

// A single small snapshot keeps count, bytes and pixels consistent across tabs.
// Refuse to overwrite a newer snapshot if another tab saved first.
function snapshot(db: IDBDatabase, update?: Saved) {
  return new Promise<Saved>((resolve, reject) => {
    const tx = db.transaction(store, update ? 'readwrite' : 'readonly');
    const table = tx.objectStore(store);
    const get = table.get('logos');
    let result: Saved;
    get.onsuccess = () => {
      result = get.result ?? { revision: 0, files: [] };
      if (!Number.isSafeInteger(result.revision) || !Array.isArray(result.files) ||
        (update && result.revision + 1 !== update.revision)) { tx.abort(); return; }
      if (update) {
        try { table.put(update, 'logos'); }
        catch { tx.abort(); }
      }
    };
    tx.oncomplete = () => resolve(update ?? result);
    tx.onabort = () => reject();
  });
}

let db: IDBDatabase | undefined;
let revision = 0;
let redraw = () => {};
const listeners = new Set<() => void>();
let state = { entries: [] as Entry[], busy: false, temporary: true, note: '' };
export const logoSnapshot = () => state;
export function subscribeLogos(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function publish(changes: Partial<typeof state>) {
  state = { ...state, ...changes };
  if (changes.entries) replaceBrands(changes.entries.map(entry => entry.brand));
  listeners.forEach(listener => listener());
}

export async function initLogos(onChange: () => void): Promise<void> {
  redraw = onChange;
  db?.close();
  db = undefined;
  if (typeof location !== 'undefined' && location.protocol !== 'file:') {
    try {
      db = await openDatabase();
      const saved = await snapshot(db);
      const { entries, skipped } = await mergeLogos([], saved.files);
      revision = saved.revision;
      publish({ entries, temporary: false, note: skipped ? '읽을 수 없는 로고를 건너뛰었습니다.' : '' });
      return;
    } catch {
      db?.close();
      db = undefined;
    }
  }
  publish({ entries: [], temporary: true, note: '' });
}

async function save(entries: Entry[], note: string) {
  if (db) {
    try {
      const result = await snapshot(db, { revision: revision + 1, files: entries.map(entry => entry.file) });
      revision = result.revision;
    } catch {
      db.close();
      db = undefined;
    }
  }
  publish({ entries, temporary: !db, note });
  redraw();
}

export async function addLogos(files: readonly File[]) {
  if (state.busy || !files.length) return;
  publish({ busy: true, note: '' });
  try {
    const { entries, added, replaced, skipped, reason } = await mergeLogos(state.entries, files);
    const counts = [added && added + '개 추가', replaced && replaced + '개 교체', skipped && skipped + '개 제외'].filter(Boolean);
    const note = [counts.join(' · '), reason].filter(Boolean).join('. ');
    if (added || replaced) await save(entries, note);
    else publish({ note });
  } finally { publish({ busy: false }); }
}

export async function removeLogo(id: BrandId) {
  if (state.busy || !state.entries.some(entry => entry.brand.id === id)) return;
  publish({ busy: true });
  try {
    await save(state.entries.filter(entry => entry.brand.id !== id), '로고를 삭제했습니다.');
  } finally { publish({ busy: false }); }
}
