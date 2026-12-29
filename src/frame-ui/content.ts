import { designOptions, informationFields } from './settings.ts';
import type { DesignFrameSettings, DesignMetadata, InformationField } from './settings';
import { frameCaptureMetadata, frameMetadataState } from './metadataOverrides.ts';

const numericFields: readonly InformationField[] = ['iso', 'focalLength', 'aperture', 'shutter'];
const decimal = (value: number) => Number(value.toPrecision(6)).toString();
function shutter(value: number): string {
  const reciprocal = 1 / value, denominator = Math.round(reciprocal);
  return value < 1 && Number.isSafeInteger(denominator) && denominator > 1 && Math.abs(reciprocal - denominator) < .001
    ? `1/${denominator}s` : `${decimal(value)}s`;
}

function informationValues(edit: DesignFrameSettings, metadata?: DesignMetadata) {
  metadata = frameCaptureMetadata(edit.frameDesign?.acceptScannerExif, metadata);
  const options = designOptions(edit), state = frameMetadataState(edit, metadata);
  const focal = state[options.focalLength === 'equivalent' ? 'focalLength35mm' : 'focalLength'];
  const values: Partial<Record<InformationField, string>> = {};
  if (typeof state.iso.value === 'number') values.iso = `ISO${decimal(state.iso.value)}`;
  if (typeof state.aperture.value === 'number') values.aperture = `F${decimal(state.aperture.value)}`;
  if (typeof state.shutter.value === 'number') values.shutter = shutter(state.shutter.value);
  if (typeof focal.value === 'number') values.focalLength = `${decimal(focal.value)}mm`;
  for (const key of ['camera', 'lens'] as const) {
    const { value, manual } = state[key];
    if (typeof value === 'string') values[key] = manual ? value.trim() : value;
  }
  const separator = options.dateStyle === 'slashes' ? '/' : '.';
  if (typeof state.date.value === 'string') values.date = state.date.value.replaceAll('-', separator);
  if (typeof state.time.value === 'string') values.time = state.time.value;
  if (metadata?.date && ((!state.date.manual && values.date === undefined) || (!state.time.manual && values.time === undefined))) {
    // Keep legacy display labels that were accepted before structured date validation.
    const match = /^(\d{4})\.(\d{2})\.(\d{2})(?: (\d{2}:\d{2}))?$/.exec(metadata.date);
    if (!state.date.manual && values.date === undefined) values.date = match ? [match[1], match[2], match[3]].join(separator) : metadata.date;
    if (!state.time.manual && values.time === undefined && match?.[4]) values.time = match[4];
  }
  values.film = edit.filmName?.trim();
  return { options, values, state, focal };
}

export function availableInformation(edit: DesignFrameSettings, metadata?: DesignMetadata): InformationField[] {
  const { values } = informationValues(edit, metadata);
  return informationFields.filter(field => !!values[field]);
}

export function frameContent(edit: DesignFrameSettings, metadata?: DesignMetadata) {
  metadata = frameCaptureMetadata(edit.frameDesign?.acceptScannerExif, metadata);
  const { options, values, state, focal } = informationValues(edit, metadata);
  const selected = new Set(options.fields), warnings: string[] = [];
  const pick = (field: InformationField) => selected.has(field) ? values[field] || '' : '';
  let settings = options.fields.filter(field => numericFields.includes(field)).map(pick).filter(Boolean).join(' ');
  const captureNumbers = { iso: state.iso, aperture: state.aperture, shutter: state.shutter, focalLength: focal };
  const legacySettings = !!metadata?.settings && !Object.values(captureNumbers).some(field => field.original !== undefined);
  const manualNumbers = state.iso.manual || state.aperture.manual || state.shutter.manual || state.focalLength.manual || state.focalLength35mm.manual;
  let fallbackUsed = false;
  if (legacySettings && numericFields.some(field => selected.has(field))) {
    if (manualNumbers) {
      if (Object.entries(captureNumbers).some(([field, entry]) => selected.has(field as InformationField) && !entry.manual)) {
        warnings.push('이전 작업에는 개별 촬영값이 없습니다. 직접 수정한 항목이 있어 보관된 한 줄 문구를 표시하지 않습니다.');
      }
    } else if (numericFields.every(field => selected.has(field)) && options.focalLength === 'actual') {
      settings = metadata!.settings!; fallbackUsed = true;
      warnings.push('이전 작업의 촬영 설정은 보관된 한 줄 문구로 표시합니다. 항목별 표시는 원본의 촬영 정보가 필요합니다.');
    } else warnings.push('이전 작업에는 개별 촬영값이 없습니다. 촬영 설정 네 항목을 모두 선택하면 보관된 문구를 표시할 수 있습니다.');
  }
  if (selected.has('focalLength') && options.focalLength === 'equivalent' && !values.focalLength && !focal.manual) {
    warnings.push('이 사진에는 확인된 35mm 환산 초점거리가 없어 해당 값을 표시하지 않습니다.');
  }
  return {
    caption: edit.caption.trim(), author: options.author.trim(), camera: pick('camera'), lens: pick('lens'),
    settings, dateTime: [pick('date'), pick('time')].filter(Boolean).join(' '),
    film: pick('film'),
    missingFields: options.fields.filter(field => !values[field] && !(fallbackUsed && numericFields.includes(field))), warnings,
  };
}
