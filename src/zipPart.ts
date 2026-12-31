import { Zip, ZipPassThrough } from 'fflate';
import { outputName, type Photo } from './photos.ts';

export const zipLimit = 256 * 1024 * 1024;
export type ZipPart = { blob: Blob; start: number; end: number; bytes: number };

export function partName({ start, end }: ZipPart) {
  return 'PhotoFrame-' + serial(start + 1) + '-' + serial(end) + '.zip';
}

const serial = (n: number) => String(n).padStart(3, '0');
const yieldToUI = () => new Promise<void>(resolve => setTimeout(resolve, 0));

// [start, end) indexes the unchanged selection. The first file that doesn't fit
// is rendered again on demand, never marked complete or held across downloads.
export async function prepareZipPart(photos: readonly Photo[], format: 'jpeg' | 'png', start: number,
  render: (photo: Photo) => Promise<{ blob: Blob }>, signal: AbortSignal,
  progress: (completed: number, bytes: number) => void, limit = zipLimit): Promise<ZipPart> {
  if (!Number.isSafeInteger(start) || start < 0 || start >= photos.length)
    throw new Error('저장할 사진 범위를 다시 선택하세요.');
  const parts: Blob[] = [];
  let end = start, bytes = 0, finalized = false;
  const zip = new Zip((error, data, final) => {
    if (error) throw error;
    parts.push(new Blob([data as Uint8Array<ArrayBuffer>]));
    finalized = final;
  });
  try {
    while (end < photos.length && end - start < 65535) {
      signal.throwIfAborted();
      const photo = photos[end];
      const { blob } = await render(photo);
      signal.throwIfAborted();
      if (!blob.size) throw new Error('빈 이미지입니다. 출력 크기를 확인하세요.');
      if (bytes + blob.size > Math.min(limit, zipLimit)) {
        if (end === start) throw new Error('한 장이 ZIP 한도 256MiB를 넘습니다. 한 장만 선택해 저장하거나 출력 크기를 줄이세요.');
        break;
      }
      const file = new ZipPassThrough(serial(end + 1) + '-' + outputName(photo.name, format));
      zip.add(file);
      const chunk = 1024 * 1024;
      for (let offset = 0; offset < blob.size; offset += chunk) {
        const data = await blob.slice(offset, offset + chunk).arrayBuffer();
        signal.throwIfAborted();
        file.push(new Uint8Array(data), offset + chunk >= blob.size);
      }
      bytes += blob.size;
      progress(++end, bytes);
      await yieldToUI();
      signal.throwIfAborted();
    }
    zip.end();
    if (!finalized) throw new Error('ZIP을 완성하지 못했습니다. 저장 범위를 줄여 주세요.');
    return { blob: new Blob(parts, { type: 'application/zip' }), start, end, bytes };
  } finally { zip.terminate(); }
}
