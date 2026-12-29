/** Values read from the source file. Frame labels and logo choices never modify these. */
export type CaptureDetails = {
  make?: string;
  model?: string;
  dateTime?: string;
  iso?: number;
  fNumber?: number;
  exposureTime?: number;
  focalLength?: number;
  focalLength35mm?: number;
};

export function captureText(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 200 || /[\p{Cc}\p{Cf}]/u.test(value)) return;
  return value.trim() || undefined;
}

/** Keep the camera's wall time; EXIF without an offset cannot be converted to UTC. */
export function captureDateTime(value: unknown): string | undefined {
  if (typeof value !== 'string' || !/^\d{4}:\d{2}:\d{2} \d{2}:\d{2}:\d{2}$/.test(value)) return;
  const [year, month, day, hour, minute, second] = value.split(/[: ]/).map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > days[month - 1]
    || hour > 23 || minute > 59 || second > 59) return;
  return value;
}

function positive(value: unknown, integer = false): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 1_000_000_000
    || (integer && !Number.isSafeInteger(value))) return;
  return value;
}

export function readCaptureDetails(tags: Record<string, unknown>): CaptureDetails | undefined {
  const values: CaptureDetails = {
    make: captureText(tags.Make), model: captureText(tags.Model), dateTime: captureDateTime(tags.DateTimeOriginal),
    iso: positive(tags.ISO, true), fNumber: positive(tags.FNumber), exposureTime: positive(tags.ExposureTime),
    focalLength: positive(tags.FocalLength), focalLength35mm: positive(tags.FocalLengthIn35mmFormat),
  };
  const present = Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));
  return Object.keys(present).length ? present : undefined;
}

export function validCaptureDetails(value: unknown): value is CaptureDetails {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) return false;
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== 'string' || !['make', 'model', 'dateTime', 'iso', 'fNumber', 'exposureTime', 'focalLength', 'focalLength35mm'].includes(key)) return false;
    const descriptor = Object.getOwnPropertyDescriptor(value, key)!;
    if (!descriptor.enumerable || !('value' in descriptor)) return false;
    const entry: unknown = descriptor.value;
    if (entry === undefined) continue;
    if (key === 'dateTime') { if (!captureDateTime(entry)) return false; }
    else if (key === 'make' || key === 'model') { if (!captureText(entry)) return false; }
    else if (positive(entry, key === 'iso') === undefined) return false;
  }
  return true;
}
