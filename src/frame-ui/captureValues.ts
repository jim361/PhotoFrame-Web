import { frameCaptureMetadata, frameMetadataState, metadataOverrideKeys, validMetadataOverrides } from './metadataOverrides.ts';
import type { FrameMetadataOverrides, MetadataOverrideKey } from './metadataOverrides';
import { designOptions, inheritedFrameTextColor, isDesignedFrame, rememberedFrameDesignFields, rememberedFrameTextFields } from './settings.ts';
import { blurredPrintUsesDarkInk } from './socialFrame.ts';
import { studioOptions } from './studio.ts';
import type { DesignFrameSettings, DesignMetadata, FrameDesign, FrameKind, InformationField } from './settings';

export const numericCaptureFields = ['iso', 'focalLength', 'aperture', 'shutter'] as const;
export const captureValueKeys = ['camera', 'lens', 'filmName', 'author', 'date', 'time',
  'iso', 'aperture', 'shutter', 'focalLength', 'focalLength35mm'] as const;

export type CaptureValueKey = typeof captureValueKeys[number];
export type CaptureValues = FrameMetadataOverrides & { filmName?: string; author?: string };
export type CaptureVisibility = 'keep' | 'show' | 'hide';
export type CaptureBatchRequest = { label: string; values: CaptureValues; scope: 'current' | 'selected' | 'roll' };

export function hasCaptureValues(values: CaptureValues) {
  return Object.keys(values).length > 0;
}

export function validCaptureValues(values: unknown): values is CaptureValues {
  if (!values || typeof values !== 'object' || Object.getPrototypeOf(values) !== Object.prototype) return false;
  if (Reflect.ownKeys(values).some(key => {
    if (!(captureValueKeys as readonly PropertyKey[]).includes(key)) return true;
    const field = Object.getOwnPropertyDescriptor(values, key)!;
    return !field.enumerable || !('value' in field);
  })) return false;
  const { filmName, author, ...metadata } = values as CaptureValues;
  return (filmName === undefined || (typeof filmName === 'string' && filmName.length <= 40 && !/\p{Cc}/u.test(filmName)))
    && (author === undefined || (typeof author === 'string' && author.length <= 60 && !/[\p{Cc}\p{Cf}]/u.test(author)))
    && validMetadataOverrides(metadata);
}

export function captureValues(edit: DesignFrameSettings, metadata?: DesignMetadata): CaptureValues {
  const state = frameMetadataState(edit, metadata);
  return {
    ...Object.fromEntries(metadataOverrideKeys.flatMap(key => {
      const current = state[key];
      if (current.value === undefined) return [];
      const value = validMetadataOverrides({ [key]: current.value });
      return value ? [[key, current.value]] : [];
    })),
    ...(edit.filmName !== undefined ? { filmName: edit.filmName } : {}),
    ...(edit.frameDesign?.author !== undefined ? { author: edit.frameDesign.author } : {}),
  };
}

export function defaultCaptureValues(values: CaptureValues): CaptureValues {
  return Object.fromEntries((['camera', 'lens', 'filmName'] as const).flatMap(key => {
    const value = values[key];
    return typeof value === 'string' && value.trim() ? [[key, value]] : [];
  }));
}

export function rollCaptureValues(edit: DesignFrameSettings, metadata?: DesignMetadata): CaptureValues {
  const values = defaultCaptureValues(captureValues(edit, metadata));
  return Object.fromEntries(Object.entries(values).map(([key, value]) => [key, String(value).trim()]));
}

export function missingCaptureValues(edit: DesignFrameSettings, metadata: DesignMetadata | undefined, values: CaptureValues): CaptureValues {
  const state = frameMetadataState(edit, metadata);
  const numericKeys = [...numericCaptureFields, 'focalLength35mm'] as const;
  const legacySettings = !!frameCaptureMetadata(edit.frameDesign?.acceptScannerExif, metadata)?.settings?.trim()
    && numericKeys.every(key => state[key].original === undefined);
  return Object.fromEntries(captureValueKeys.flatMap(key => {
    const missing = key === 'filmName' ? edit.filmName === undefined : key === 'author' ? edit.frameDesign?.author === undefined
      : !state[key].manual && state[key].value === undefined;
    if (legacySettings && numericKeys.some(numericKey => numericKey === key)) return [];
    return values[key] !== undefined && missing ? [[key, values[key]]] : [];
  }));
}

type FrameSelection = Pick<DesignFrameSettings, 'frame' | 'frameDesign'>
  & Partial<Pick<DesignFrameSettings, 'frameWidth' | 'frameMargins' | typeof rememberedFrameTextFields[number]>>;

export function frameSelectionPatch(edit: DesignFrameSettings, frame: FrameKind): FrameSelection {
  const patch: FrameSelection = { frame };
  if (frame === edit.frame) return patch;
  const design = edit.frameDesign;
  // In a legacy frameless edit, these fields may be the only copy of the former frame settings.
  if (edit.frame === 'none' && !design?.frameMemory) return patch;

  const memory = { ...design?.frameMemory };
  const restored = frame === 'none' ? undefined : memory[frame];
  if (frame !== 'none') delete memory[frame];
  const activeDesign = Object.fromEntries(rememberedFrameDesignFields.flatMap(key =>
    design?.[key] === undefined ? [] : [[key, design[key]]]));
  const activeText = {
    ...(edit.captionFont === undefined || edit.captionFont === 'sans' ? {} : { captionFont: edit.captionFont }),
    ...(edit.captionSize === undefined || edit.captionSize === 100 ? {} : { captionSize: edit.captionSize }),
    ...(edit.captionAlign === undefined ? {} : { captionAlign: edit.captionAlign }),
    ...(!edit.captureFields?.length ? {} : { captureFields: edit.captureFields }),
  };
  const previous = {
    ...(edit.frameWidth === 6 ? {} : { frameWidth: edit.frameWidth }),
    ...(edit.frameMargins === undefined ? {} : { frameMargins: edit.frameMargins }),
    ...activeText,
    ...(Object.keys(activeDesign).length ? { design: activeDesign } : {}),
  };
  if (edit.frame !== 'none') {
    delete memory[edit.frame];
    if (Object.keys(previous).length) memory[edit.frame] = structuredClone(previous);
  }

  const nextDesign = { ...design };
  delete nextDesign.frameMemory;
  for (const key of rememberedFrameDesignFields) delete nextDesign[key];
  if (restored?.design) Object.assign(nextDesign, structuredClone(restored.design));
  else if (!restored && !design?.frameMemory && !design?.studio && (frame === 'white' || frame === 'instant')) {
    Object.assign(nextDesign, legacyCaptureSelection(edit, frame));
  }
  if (Object.keys(memory).length) nextDesign.frameMemory = memory;
  const keys = Object.keys(nextDesign) as (keyof FrameDesign)[];
  if (keys.length !== Object.keys(design ?? {}).length || keys.some(key => nextDesign[key] !== design?.[key]))
    patch.frameDesign = keys.length ? nextDesign : undefined;

  const frameWidth = restored?.frameWidth ?? 6;
  if (frameWidth !== edit.frameWidth) patch.frameWidth = frameWidth;
  if (edit.frameMargins !== undefined || restored?.frameMargins !== undefined)
    patch.frameMargins = restored?.frameMargins && { ...restored.frameMargins };
  for (const key of rememberedFrameTextFields) {
    const value = restored?.[key];
    if (value !== edit[key]) Object.assign(patch, { [key]: Array.isArray(value) ? [...value] : value });
  }
  return patch;
}

function legacyCaptureSelection(edit: DesignFrameSettings, frame: FrameKind): Pick<FrameDesign, 'basicCapture' | 'fields'> | undefined {
  const design = edit.frameDesign;
  if (!isDesignedFrame(edit.frame) || !design || design.basicCapture) return;
  const hasCaptureEdits = design.fields !== undefined || design.author?.trim() || design.cameraLabel?.trim()
    || design.focalLength || design.dateStyle || design.acceptScannerExif || Object.keys(design.metadataOverrides ?? {}).length;
  if (!hasCaptureEdits) return;
  const fields = design.fields ?? (edit.frame === 'magazine'
    ? capturePanelEdit({ ...edit, frame }).frameDesign?.fields ?? []
    : designOptions(edit).fields);
  return { basicCapture: true, fields: [...fields] };
}

function legacyInformationFields(edit: DesignFrameSettings): InformationField[] {
  return (edit.captureFields ?? []).flatMap<InformationField>(field => {
    if (field === 'settings') return [...numericCaptureFields];
    if (field === 'date') return ['date', 'time'];
    return [field];
  });
}

export function capturePanelEdit(edit: DesignFrameSettings): DesignFrameSettings {
  if (isDesignedFrame(edit.frame) || edit.frameDesign?.basicCapture) return edit;
  const fields = legacyInformationFields(edit);
  if (edit.filmName?.trim()) fields.push('film');
  return { ...edit, frameDesign: { ...edit.frameDesign, basicCapture: true, dateStyle: 'dots', fields } };
}

// Check the saved selection before capturePanelEdit synthesizes fields for a legacy frame.
export function hasCaptureSelection(edit: DesignFrameSettings) {
  return edit.frameDesign?.fields !== undefined || (!isDesignedFrame(edit.frame) && edit.captureFields !== undefined);
}

export function filmNameEditPatch(edit: DesignFrameSettings, filmName: string): Partial<DesignFrameSettings> {
  const panel = capturePanelEdit(edit);
  const design = { ...panel.frameDesign };
  const selected = designOptions(panel).fields;
  if (!hasCaptureSelection(edit) && filmName.trim() && edit.filmName === undefined && !selected.includes('film')) {
    design.fields = [...selected, 'film'];
  } else if (design.fields) design.fields = [...design.fields];
  return { filmName, frameDesign: design };
}

export function automaticFrameTextColor(edit: DesignFrameSettings) {
  if (edit.frame === 'blurred-print') return blurredPrintUsesDarkInk(studioOptions(edit)) ? '#151515' : '#ffffff';
  return inheritedFrameTextColor({ ...edit, frameDesign: { ...edit.frameDesign, textColor: 'auto' } });
}

export function nameOnlyPatch(edit: DesignFrameSettings, name: 'author' | 'camera'): Partial<DesignFrameSettings> {
  const design: FrameDesign = { ...capturePanelEdit(edit).frameDesign, fields: name === 'camera' ? ['camera'] : [] };
  if (design.filmCode) design.filmCode = { ...design.filmCode, user_override_visible: false };
  if (edit.frame === 'white') delete design.whiteLogo;
  else if (edit.frame === 'instant') delete design.instantLogo;
  else if (edit.frame !== 'none') design.logo = 'none';
  return { frameDesign: design };
}

export function patchCaptureValues(edit: DesignFrameSettings, values: CaptureValues, visibility: CaptureVisibility | boolean): Partial<DesignFrameSettings> {
  if (!validCaptureValues(values) || !hasCaptureValues(values)) throw new Error('적용할 촬영 정보를 선택해 주세요.');
  const { filmName, author, ...metadata } = values;
  const show = visibility === true || visibility === 'show';
  const hide = visibility === 'hide';
  if (hide && author !== undefined) throw new Error('작가명은 따로 숨길 수 없습니다. 작가명을 제외해 주세요.');
  // Preserve legacy date and settings labels if none of the copied values are on display.
  const keepLegacy = !isDesignedFrame(edit.frame) && !edit.frameDesign?.basicCapture
    && !show && author === undefined && filmName === undefined
    && !legacyInformationFields(edit).some(field => field !== 'film' && metadata[field] !== undefined);
  const frameEdit = keepLegacy ? edit : capturePanelEdit(edit);
  const design: FrameDesign = { ...frameEdit.frameDesign };
  if (author !== undefined) design.author = author;
  if (Object.keys(metadata).length) design.metadataOverrides = { ...design.metadataOverrides, ...metadata };
  if (hide && !keepLegacy) {
    design.fields = designOptions(frameEdit).fields.filter(field => {
      if (field === 'film') return filmName === undefined;
      if (field === 'focalLength' && metadata.focalLength35mm !== undefined) return false;
      return metadata[field] === undefined;
    });
  } else if (show) {
    const fields = new Set(designOptions(frameEdit).fields);
    for (const key of metadataOverrideKeys) {
      const value = metadata[key];
      if (value !== undefined && value !== null && value !== '') fields.add(key === 'focalLength35mm' ? 'focalLength' : key);
    }
    if (filmName?.trim()) fields.add('film');
    design.fields = [...fields];
    if (metadata.focalLength35mm != null && metadata.focalLength == null) design.focalLength = 'equivalent';
    if (metadata.focalLength != null && metadata.focalLength35mm == null) design.focalLength = 'actual';
  }
  return { ...(filmName !== undefined ? { filmName } : {}), frameDesign: design };
}

export function captureValueLabel(key: CaptureValueKey, metadataLabels: Record<MetadataOverrideKey, string>) {
  if (key === 'author') return '작가명';
  if (key === 'filmName') return '원필름 이름';
  return metadataLabels[key];
}
