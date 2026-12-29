export type RasterFormat = 'jpeg' | 'png' | 'tiff';

/** Container identity only; decoding and strict TIFF layout checks belong to the engine. */
export function rasterFormat(bytes: Uint8Array): RasterFormat | undefined {
  if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'jpeg';
  if (bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, i) => bytes[i] === value)) return 'png';
  if (bytes.length >= 8 && ((bytes[0] === 73 && bytes[1] === 73 && bytes[2] === 42 && bytes[3] === 0)
    || (bytes[0] === 77 && bytes[1] === 77 && bytes[2] === 0 && bytes[3] === 42))) return 'tiff';
}

/** Route TIFF candidates to explicit validation, including unsupported BigTIFF/DNG. */
export async function isTiffFile(file: File): Promise<boolean> {
  const bytes = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  return rasterFormat(bytes) === 'tiff' || /\.tiff?$/i.test(file.name) || ['image/tiff', 'image/x-tiff'].includes(file.type)
    || (bytes.length >= 4 && ((bytes[0] === 73 && bytes[1] === 73 && bytes[2] === 43 && bytes[3] === 0)
      || (bytes[0] === 77 && bytes[1] === 77 && bytes[2] === 0 && bytes[3] === 43)));
}
