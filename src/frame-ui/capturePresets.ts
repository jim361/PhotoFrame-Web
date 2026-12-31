import { captureValues, defaultCaptureValues, hasCaptureValues, validCaptureValues } from './captureValues.ts';
import type { CaptureValueKey, CaptureValues } from './captureValues';
import { parseMetadataInput } from './metadataOverrides.ts';
import { designOptions } from './settings.ts';
import type { DesignFrameSettings, DesignMetadata, InformationField } from './settings';

type Names = { camera: string; lens: string; filmName: string };
type CapturePreset = Names & { name: string; values?: CaptureValues };
const prefix = 'photoframe-web-preview-capture-preset-v1:';

function validPreset(value: unknown): value is CapturePreset {
  if (!value || typeof value !== 'object') return false;
  const { name, camera, lens, filmName, values } = value as Partial<CapturePreset>;
  return typeof name === 'string' && !!name.trim() && name.length <= 60 && !/[\p{Cc}\p{Cf}]/u.test(name)
    && typeof camera === 'string' && !('error' in parseMetadataInput('camera', camera))
    && typeof lens === 'string' && !('error' in parseMetadataInput('lens', lens))
    && typeof filmName === 'string' && filmName.length <= 40 && !/\p{Cc}/u.test(filmName)
    && (values === undefined ? !!(camera.trim() || lens.trim() || filmName.trim()) : validCaptureValues(values) && hasCaptureValues(values));
}

export function capturePresetDraft(edit: DesignFrameSettings, metadata?: DesignMetadata) {
  // Invalid EXIF fields can be skipped, but invalid overrides must fail preset validation.
  const values = { ...captureValues(edit, metadata), ...edit.frameDesign?.metadataOverrides };
  const { camera, lens, filmName } = values;
  const trimName = (value: unknown) => typeof value === 'string' ? value.trim() : '';
  const names = { camera: trimName(camera), lens: trimName(lens), filmName: trimName(filmName) };
  return { names, values };
}

export function presetValuesToSave(values: CaptureValues, extras: readonly CaptureValueKey[]): CaptureValues {
  const selected = defaultCaptureValues(values);
  for (const key of extras) {
    if (values[key] !== undefined) Object.assign(selected, { [key]: values[key] });
  }
  return selected;
}

export function capturePresetPatch(edit: DesignFrameSettings, value: Names): Partial<DesignFrameSettings> {
  const { camera, lens, filmName } = value;
  const fields: InformationField[] = [...designOptions(edit).fields];
  if (camera && !fields.includes('camera')) fields.push('camera');
  if (lens && !fields.includes('lens')) fields.push('lens');
  if (filmName && !fields.includes('film')) fields.push('film');
  return {
    ...(filmName ? { filmName } : {}),
    frameDesign: { ...edit.frameDesign, fields,
      ...(camera || lens ? { metadataOverrides: { ...edit.frameDesign?.metadataOverrides,
        ...(camera ? { camera } : {}), ...(lens ? { lens } : {}) } } : {}),
    },
  };
}

export function readCapturePresets(storage: Storage) {
  const entries: { key: string; preset: CapturePreset }[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(prefix)) continue;
    const raw = storage.getItem(key);
    if (!raw || raw.length > 2048) continue;
    let preset: unknown;
    try { preset = JSON.parse(raw); } catch { continue; }
    if (validPreset(preset)) entries.push({ key, preset });
  }
  return entries.sort((a, b) => a.preset.name.localeCompare(b.preset.name));
}

export function savedCaptureValues(preset: CapturePreset): CaptureValues {
  const { camera, lens, filmName, values } = preset;
  return values ?? { ...(camera ? { camera } : {}), ...(lens ? { lens } : {}), ...(filmName ? { filmName } : {}) };
}

export function saveCapturePreset(storage: Storage, name: string, names: Names, values?: CaptureValues) {
  const preset = { name: name.trim(), ...names, ...(values === undefined ? {} : { values }) };
  if (!validPreset(preset)) throw new Error('프리셋 이름과 저장할 촬영 정보를 확인해 주세요.');
  // One key per preset makes saves from different windows independent.
  const key = prefix + crypto.randomUUID();
  storage.setItem(key, JSON.stringify(preset));
  return key;
}
