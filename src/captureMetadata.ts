import exifr from 'exifr';
import { readCaptureDetails } from './frame-ui/captureDetails.ts';
import type { CaptureDetails } from './frame-ui/captureDetails';
import { rasterFormat } from './imageFormat.ts';

export type CaptureMetadata = {
  status: 'present' | 'missing' | 'unreadable';
  date?: string;
  camera?: string;
  lens?: string;
  settings?: string;
  details?: CaptureDetails;
  review?: 'scanner';
};

const options = {
  pick: ['DateTimeOriginal', 'Make', 'Model', 'Software', 'LensModel', 'FNumber', 'ExposureTime', 'ISO', 'FocalLength', 'FocalLengthIn35mmFormat'],
  translateKeys: true,
  translateValues: false,
  reviveValues: false,
  gps: false, xmp: false, icc: false, iptc: false, jfif: false, ihdr: false,
  ifd1: false, interop: false, makerNote: false, userComment: false,
  silentErrors: false,
};

function text(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 200 || /[\p{Cc}\p{Cf}]/u.test(value)) return;
  return value.trim() || undefined;
}

function captureDate(value: unknown): string | undefined {
  if (typeof value !== 'string') return;
  const match = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(value);
  if (!match) return;
  const [, y, m, d, h, min] = match;
  const [year, month, day, hour, minute, second] = match.slice(1).map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > days[month - 1]
    || hour > 23 || minute > 59 || second > 59) return;
  return `${y}.${m}.${d} ${h}:${min}`;
}

function cameraName(makeValue: unknown, modelValue: unknown): string | undefined {
  const make = text(makeValue);
  const model = text(modelValue);
  if (!make || !model) return make || model;
  const brand = make.replace(/\s+(?:corporation|corp\.?|inc\.?|ltd\.?)$/i, '').toLowerCase();
  const lowerModel = model.toLowerCase();
  if (lowerModel === brand || (lowerModel.startsWith(brand) && /^[\s\p{P}]/u.test(model.slice(brand.length)))) {
    return model;
  }
  return text(`${make} ${model}`);
}

function positive(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

function decimal(value: number): string {
  return Number(value.toPrecision(6)).toString();
}

function captureSettings(tags: Record<string, unknown>): string | undefined {
  const parts: string[] = [];
  const aperture = positive(tags.FNumber);
  const exposure = positive(tags.ExposureTime);
  const iso = positive(tags.ISO);
  const focalLength = positive(tags.FocalLength);
  if (aperture !== undefined) parts.push(`f/${decimal(aperture)}`);
  if (exposure !== undefined) {
    const reciprocal = 1 / exposure;
    const denominator = Math.round(reciprocal);
    parts.push(exposure < 1 && Number.isSafeInteger(denominator) && denominator > 1
      && Math.abs(reciprocal - denominator) < 0.001
      ? `1/${denominator}s` : `${decimal(exposure)}s`);
  }
  if (iso !== undefined && Number.isSafeInteger(iso)) parts.push(`ISO ${iso}`);
  if (focalLength !== undefined) parts.push(`${decimal(focalLength)}mm`);
  return parts.join(' · ') || undefined;
}

function exifInput(bytes: Uint8Array): Uint8Array | undefined {
  if (rasterFormat(bytes) === 'tiff') return bytes;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return bytes;
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (!signature.every((value, index) => bytes[index] === value)) throw new Error('Unsupported image');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // exifr 7.1.3 processes PNG iCCP even with icc:false. Only hand its TIFF parser the eXIf payload.
  for (let offset = 8; offset < bytes.length;) {
    if (offset + 12 > bytes.length) throw new Error('Truncated PNG chunk');
    const size = view.getUint32(offset);
    const end = offset + 12 + size;
    if (end > bytes.length) throw new Error('Truncated PNG payload');
    const type = view.getUint32(offset + 4);
    if (type === 0x65584966) return bytes.subarray(offset + 8, end - 4);
    if (type === 0x49454e44) return;
    offset = end;
  }
  throw new Error('Missing PNG end');
}

export async function readCaptureMetadata(file: Blob, original?: ArrayBuffer): Promise<CaptureMetadata> {
  try {
    if (!(file instanceof Blob)) return { status: 'unreadable' };
    const input = exifInput(new Uint8Array(original ?? await file.arrayBuffer()));
    if (!input) return { status: 'missing' };
    const tags: Record<string, unknown> | undefined = await exifr.parse(input, options);
    if (!tags) return { status: 'missing' };
    if (Array.isArray(tags.errors) && tags.errors.length) return { status: 'unreadable' };
    const result: CaptureMetadata = { status: 'missing' };
    const date = captureDate(tags.DateTimeOriginal);
    const camera = cameraName(tags.Make, tags.Model);
    const lens = text(tags.LensModel);
    const settings = captureSettings(tags);
    if (date) result.date = date;
    if (camera) result.camera = camera;
    if (lens) result.lens = lens;
    if (settings) result.settings = settings;
    const details = readCaptureDetails(tags);
    if (details) result.details = details;
    if (date || camera || lens || settings || details) {
      result.status = 'present';
      const device = [tags.Make, tags.Model, tags.Software].map(text).filter(Boolean).join(' ');
      if (/\b(?:scanner|coolscan|scanjet|plustek|reflecta|silverfast|vuescan|noritsu|epson perfection|fujifilm frontier)\b/i.test(device)) {
        result.review = 'scanner';
      }
    }
    return result;
  } catch {
    return { status: 'unreadable' };
  }
}
