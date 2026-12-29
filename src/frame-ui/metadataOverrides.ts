import type { CaptureMetadata } from '../captureMetadata';
import { captureDateTime } from './captureDetails.ts';
import type { CaptureDetails } from './captureDetails';

export const metadataOverrideKeys = ['camera', 'lens', 'iso', 'aperture', 'shutter', 'focalLength', 'focalLength35mm', 'date', 'time'] as const;
export type MetadataOverrideKey = typeof metadataOverrideKeys[number];
type TextKey = 'camera' | 'lens' | 'date' | 'time';
type NumericKey = Exclude<MetadataOverrideKey, TextKey>;
export type FrameMetadataOverrides = Partial<Record<TextKey, string> & Record<NumericKey, number | null>>;

const controls = /[\p{Cc}\p{Cf}]/u;
const validName = (value: string, limit: number) => value.length <= limit && !controls.test(value);
const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value)
  && !!captureDateTime(value.replaceAll('-', ':') + ' 00:00:00');
const validTime = (value: string) => /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value) && !controls.test(value);
const validNumber = (key: NumericKey, value: unknown): value is number => typeof value === 'number'
  && Number.isFinite(value) && value > 0 && value <= 1_000_000_000 && (key !== 'iso' || Number.isInteger(value));

function validValue(key: MetadataOverrideKey, value: unknown): boolean {
  switch (key) {
    case 'camera': case 'lens':
      return typeof value === 'string' && validName(value, key === 'camera' ? 100 : 200);
    case 'date': return typeof value === 'string' && (value === '' || validDate(value));
    case 'time': return typeof value === 'string' && (value === '' || validTime(value));
    default: return value === null || validNumber(key, value);
  }
}

export function validMetadataOverrides(value: unknown): value is FrameMetadataOverrides {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) return false;
  return Reflect.ownKeys(value).every(key => {
    if (!(metadataOverrideKeys as readonly PropertyKey[]).includes(key)) return false;
    const descriptor = Object.getOwnPropertyDescriptor(value, key)!;
    return descriptor.enumerable && 'value' in descriptor && validValue(key as MetadataOverrideKey, descriptor.value);
  });
}

const decimal = '(?:\\d+(?:\\.\\d+)?|\\.\\d+)';
const numericInputs: Record<NumericKey, RegExp> = {
  iso: /^(?:ISO ?)?(\d+)$/i,
  aperture: new RegExp('^(?:f/?)?(' + decimal + ')$', 'i'),
  shutter: new RegExp('^(' + decimal + ')(?:/(\\d+))?s?$', 'i'),
  focalLength: new RegExp('^(' + decimal + ')(?: ?mm)?$', 'i'),
  focalLength35mm: new RegExp('^(' + decimal + ')(?: ?mm)?$', 'i'),
};

export function parseMetadataInput(key: MetadataOverrideKey, input: string): { value: string | number | null } | { error: string } {
  if (controls.test(input)) return { error: '제어 문자를 지워 주세요.' };
  const text = input.trim();
  switch (key) {
    case 'camera': case 'lens': {
      const limit = key === 'camera' ? 100 : 200;
      return validName(input, limit) ? { value: input } : { error: limit + '자까지 입력할 수 있습니다.' };
    }
    case 'date': return validValue(key, text) ? { value: text } : { error: '날짜를 YYYY-MM-DD 형식으로 입력해 주세요.' };
    case 'time': return validValue(key, text) ? { value: text } : { error: '시간을 HH:mm 또는 HH:mm:ss 형식으로 입력해 주세요.' };
    default: {
      if (!text) return { value: null };
      const match = numericInputs[key].exec(text);
      if (match) {
        const [, numerator, denominator] = match;
        const divisor = Number(denominator ?? 1);
        const value = Number(numerator) / divisor;
        if ((!denominator || /^\d+$/.test(numerator)) && Number.isFinite(divisor) && validNumber(key, value)) return { value };
      }
      return { error: key === 'iso' ? 'ISO를 1 이상 10억 이하의 정수로 입력해 주세요.'
        : key === 'shutter' ? '셔터 속도를 1/125 또는 0.5와 같은 양수로 입력해 주세요.'
          : '0보다 크고 10억 이하인 숫자를 입력해 주세요.' };
    }
  }
}

export function metadataInputValue(key: MetadataOverrideKey, value: string | number | null | undefined): string {
  if (typeof value !== 'number') return value ?? '';
  if (key === 'shutter' && value > 0 && value < 1) {
    const denominator = Math.round(1 / value);
    if (Number.isSafeInteger(denominator) && 1 / denominator === value) return '1/' + denominator;
  }
  // The input grammar uses decimals, including for values JavaScript prints with a negative exponent.
  return String(value).replace(/^(\d)(?:\.(\d+))?e-(\d+)$/, (_, digit, fraction, exponent) =>
    '0.' + '0'.repeat(Number(exponent) - 1) + digit + (fraction ?? ''));
}

type MetadataState = { value: string | number | null | undefined; original: string | number | undefined; manual: boolean };

export function frameCaptureMetadata(accept: boolean | undefined, metadata?: CaptureMetadata) {
  return metadata?.review === 'scanner' && !accept ? undefined : metadata;
}

export function frameMetadataState(
  edit: { frameDesign?: { cameraLabel?: string; metadataOverrides?: FrameMetadataOverrides; acceptScannerExif?: true } },
  metadata?: CaptureMetadata & { details?: CaptureDetails },
): Record<MetadataOverrideKey, MetadataState> {
  metadata = frameCaptureMetadata(edit.frameDesign?.acceptScannerExif, metadata);
  const details = metadata?.details;
  const dateTime = captureDateTime(details?.dateTime);
  const legacy = /^(\d{4}\.\d{2}\.\d{2})(?: (\d{2}:\d{2}))?$/.exec(metadata?.date ?? '');
  const date = dateTime?.slice(0, 10).replaceAll(':', '-') ?? legacy?.[1].replaceAll('.', '-');
  const time = dateTime?.slice(11) ?? legacy?.[2];
  const originals: Partial<Record<MetadataOverrideKey, string | number>> = {
    camera: metadata?.camera, lens: metadata?.lens, iso: details?.iso, aperture: details?.fNumber,
    shutter: details?.exposureTime, focalLength: details?.focalLength, focalLength35mm: details?.focalLength35mm,
    date: date && validDate(date) ? date : undefined, time: time && validTime(time) ? time : undefined,
  };
  const { cameraLabel, metadataOverrides } = edit.frameDesign ?? {};
  const legacyCamera = typeof cameraLabel === 'string' && validName(cameraLabel, 100) ? cameraLabel.trim() : '';
  return Object.fromEntries(metadataOverrideKeys.map(key => {
    const original = originals[key];
    if (metadataOverrides && Object.hasOwn(metadataOverrides, key)) return [key, { original, value: metadataOverrides[key], manual: true }];
    if (key === 'camera' && legacyCamera) return [key, { original, value: legacyCamera, manual: true }];
    return [key, { original, value: original, manual: false }];
  })) as Record<MetadataOverrideKey, MetadataState>;
}
