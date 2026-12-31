import { frameStyleSizeMax, frameStyleSizeMin, validCaptionFont, windowsCaptionFontName } from '../frameText.ts';
import { capturePanelEdit, captureValues, frameSelectionPatch, hasCaptureValues, patchCaptureValues, validCaptureValues } from './captureValues.ts';
import type { CaptureValues } from './captureValues';
import { isFrameOutputColor, validFrameOutput } from './output.ts';
import type { StoredFrameOutput } from './output';
import { designOptions, frameDecorationFields, frameLayoutFields, hasExtendedFrameSizes, hasFrameTextWeight, hasIndependentCaptureLayout, hasV24Fields, hasV26FrameFields, hasV29FrameFields, informationFields,
  isDesignedFrame, isSolverFrame, setCaptureBlockHeight, validCaptureBlockHeights, hasV32FrameFields, hasV33FrameFields, setCaptureBlockPosition, validCaptureBlockPositions, setExplicitLogoSize, setFrameMoveGroup, slotLayoutFields, usesDecorationStyles, usesSolverLayout, validExplicitLogoSizes, validFooterHeights,
  hasV34FrameFields, isSocialFrame, validFooterLayout, validFrameDesign, validFrameMargins, validFrameRegionPositions, validMoveGroups,
  validPalettePositions, validSocialPositions, validStudioMap, withoutFrameRegionPositions, withoutOverlayPositions } from './settings.ts';
import type { DesignFrameSettings, FooterLayout, FrameDesign, InformationField } from './settings';
import { validStudioOptions } from './studio.ts';
import type { StudioOptions } from './studio';

const styleLayoutFields = [...frameLayoutFields, ...slotLayoutFields, 'roundedCorners', 'regionPositions', 'explicitLogoSizePercent', 'captureBlock', 'captureBlockPositions', 'captureBlockHeights'] as const;
const legacySolverCoordinates = ['layoutRevision', 'slotPositions'] as const;
const styleDecorationFields = [...frameDecorationFields, 'instantFooterHeight', 'decorationStyles', 'basicBackground', 'palette'] as const;
const outputColorKeys = ['color', 'borderColor'] as const;
type StyleOutputColors = Pick<StoredFrameOutput, typeof outputColorKeys[number]>;
type StyleLayout = Pick<FrameDesign, typeof styleLayoutFields[number] | typeof styleDecorationFields[number]
  | 'instantLogo' | 'footerHeights' | 'moveGroups' | 'palettePositions' | 'socialPositions' | 'textColor'>;
type StyleDesign = Pick<Required<FrameDesign>, typeof designKeys[number]>;
const rollKeys = ['camera', 'lens', 'filmName', 'author'] as const;
type RollSettings = {
  // Missing roll keeps the destination size. Null explicitly returns it to automatic.
  output: StoredFrameOutput | null;
  values: Pick<CaptureValues, typeof rollKeys[number]>;
  basicFields?: InformationField[];
};
export type FrameStyle = Required<Pick<DesignFrameSettings, 'frame' | 'frameWidth' | 'captionFont' | 'captionSize' | 'captureFields'>>
  & { captionAlign: NonNullable<DesignFrameSettings['captionAlign']> | null; frameDesign?: StyleDesign; frameLayout?: StyleLayout;
    frameMargins?: DesignFrameSettings['frameMargins']; footerLayout?: FooterLayout; frameOutputColors?: StyleOutputColors; roll?: RollSettings;
    studio?: StudioOptions; place?: string };
type StyleEntry = { id: string; name: string; style: FrameStyle };
type LibrarySnapshot = { entries: readonly StyleEntry[]; canWrite: boolean; error?: string; deletedName?: string };
type Lock = { request<T>(name: string, options: { mode: 'exclusive' }, task: () => T): Promise<T> };
type Environment = {
  storage: () => Pick<Storage, 'getItem' | 'setItem'>;
  locks: () => Lock | undefined;
  id: () => string;
  observe?: (change: () => void) => () => void;
};

export const STYLE_LIBRARY_KEY = 'photoframe-web-preview-frame-styles';
export const STYLE_LIMIT = 20;
export const STYLE_BYTE_LIMIT = 32 * 1024;
export const STYLE_NAME_LIMIT = 40;
const encoder = new TextEncoder();
const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const styleKeys = ['frame', 'frameWidth', 'captionFont', 'captionSize', 'captionAlign', 'captureFields'];
const designKeys = ['background', 'textColor', 'logo', 'logoSize', 'layout', 'swapSides', 'separator',
  'footerHeight', 'fit', 'focalLength', 'dateStyle', 'fields'] as const satisfies readonly (keyof FrameDesign)[];

function ownData(object: object, key: PropertyKey) {
  const descriptor = Object.getOwnPropertyDescriptor(object, key);
  return !!descriptor?.enumerable && Object.hasOwn(descriptor, 'value');
}

function activeDecorationFields(frame: FrameStyle['frame'], frameDesign?: FrameDesign) {
  const fields: (typeof styleDecorationFields[number])[] = [];
  if (usesDecorationStyles({ frame, frameDesign })) fields.push('decorationStyles');
  if (frame !== 'split-signature' && frame !== 'none' && frame !== 'magazine') fields.push('decorationPositions');
  if (frame === 'white' || frame === 'instant') fields.push('basicLogoSizePercent', 'basicBackground');
  if (frame === 'white') fields.push('whiteLogo');
  if (frame === 'instant') fields.push('instantFooterHeight');
  if (frame !== 'none') fields.push('palette');
  return fields;
}

function includesBasicInk(frame: FrameStyle['frame'], studio?: StudioOptions) {
  return (frame === 'white' || frame === 'instant') && studio?.paperColor !== undefined;
}

function styleField(design: FrameDesign | undefined, key: keyof FrameDesign) {
  const descriptor = design && Object.getOwnPropertyDescriptor(design, key);
  if (descriptor && (!descriptor.enumerable || !('value' in descriptor))) {
    throw new LibraryError('프레임 스타일에 사용할 수 없는 설정이 있습니다.');
  }
  return descriptor;
}

function exactObject(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype
    && Reflect.ownKeys(value).length === keys.length && keys.every(key => ownData(value, key));
}

function validStyleOutputColors(value: unknown): value is StyleOutputColors {
  if (!value || typeof value !== 'object') return false;
  const keys = outputColorKeys.filter(key => Object.hasOwn(value, key));
  return keys.length > 0 && exactObject(value, keys) && keys.every(key => isFrameOutputColor(value[key]));
}

function denseArray(value: unknown, limit: number): value is unknown[] {
  return Array.isArray(value) && Object.getPrototypeOf(value) === Array.prototype && value.length <= limit
    && Reflect.ownKeys(value).length === value.length + 1
    && Array.from({ length: value.length }, (_, index) => ownData(value, index)).every(Boolean);
}

function choices(value: unknown, allowed: readonly string[]) {
  return denseArray(value, allowed.length) && value.every(item => typeof item === 'string' && allowed.includes(item))
    && new Set(value).size === value.length;
}

const inRange = (value: unknown, min: number, max: number) => typeof value === 'number' && value >= min && value <= max;
const withinBytes = (value: string) => value.length <= STYLE_BYTE_LIMIT && encoder.encode(value).length <= STYLE_BYTE_LIMIT;
const validId = (value: unknown): value is string => typeof value === 'string' && value.length === 36 && idPattern.test(value);

export function styleNameError(value: unknown): string {
  if (typeof value !== 'string') return '스타일 이름을 입력해 주세요.';
  if (/[\p{Cc}\p{Cf}]/u.test(value)) return '이름에 보이지 않는 제어 문자가 있습니다. 문자를 지우고 다시 저장해 주세요.';
  if (!value.trim()) return '스타일 이름을 입력해 주세요.';
  if (value.trim().length > STYLE_NAME_LIMIT) return '스타일 이름은 40자까지 입력할 수 있습니다.';
  return '';
}

function validRoll(value: unknown, designed: boolean): value is RollSettings {
  if (!exactObject(value, designed ? ['output', 'values'] : ['output', 'values', 'basicFields'])) return false;
  const { output, values } = value;
  if (output !== null && !validFrameOutput(output, false)) return false;
  if (!designed && !choices(value.basicFields, informationFields)) return false;
  if (!values || typeof values !== 'object') return false;
  const keys = rollKeys.filter(key => Object.hasOwn(values, key));
  return exactObject(values, keys) && validCaptureValues(values) && keys.every(key => !!values[key]?.trim());
}

function validPlace(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 40 && !!value.trim() && !/\p{Cc}/u.test(value);
}

export function canSavePlace(edit: DesignFrameSettings) {
  return edit.frame !== 'magazine' && edit.frame !== 'none' && validPlace(edit.caption);
}

// Cover text is never part of a saved style, including legacy styles with studio.subtitle.
export function coverText(edit: DesignFrameSettings) {
  const subtitle = edit.frameDesign?.studio?.magazine?.subtitle;
  return {
    caption: validPlace(edit.caption) ? edit.caption : undefined,
    subtitle: subtitle?.trim() && validStudioOptions({ subtitle }, 'magazine') ? subtitle : undefined,
  };
}

function studioFormatting(options?: StudioOptions) {
  if (!options) return;
  const { subtitle: _subtitle, ...format } = options;
  return Object.keys(format).length ? structuredClone(format) : undefined;
}

export function validFrameStyle(value: unknown): value is FrameStyle {
  if (!value || typeof value !== 'object' || !ownData(value, 'frame')) return false;
  const frame = (value as Record<string, unknown>).frame;
  if (typeof frame !== 'string') return false;
  const designed = isDesignedFrame(frame);
  if (!designed && frame !== 'none' && frame !== 'white' && frame !== 'instant') return false;
  const keys = [...styleKeys, ...(designed ? ['frameDesign'] : []), ...(Object.hasOwn(value, 'frameMargins') ? ['frameMargins'] : [])];
  const hasLayout = Object.hasOwn(value, 'frameLayout');
  const hasFooterLayout = Object.hasOwn(value, 'footerLayout');
  const hasColors = Object.hasOwn(value, 'frameOutputColors');
  const hasRoll = Object.hasOwn(value, 'roll');
  const hasPlace = Object.hasOwn(value, 'place');
  if (hasPlace) keys.push('place');
  const hasStudio = Object.hasOwn(value, 'studio');
  if (hasRoll) keys.push('roll');
  if (hasColors) keys.push('frameOutputColors');
  if (hasLayout) keys.push('frameLayout');
  if (hasFooterLayout) keys.push('footerLayout');
  if (hasStudio) keys.push('studio');
  if (!exactObject(value, keys)
    || (hasPlace && (frame === 'none' || frame === 'magazine' || !validPlace(value.place)))
    || (hasStudio && (frame === 'none' || !validStudioOptions(value.studio, frame)))
    || (hasRoll && (hasColors || !validRoll(value.roll, designed)))
    || (hasColors && !validStyleOutputColors(value.frameOutputColors))
    || (Object.hasOwn(value, 'frameMargins') && !validFrameMargins(value.frameMargins))
    || (hasFooterLayout && (frame !== 'split-signature' || !validFooterLayout(value.footerLayout)))
    || !inRange(value.frameWidth, 2, 14) || !inRange(value.captionSize, frameStyleSizeMin, frameStyleSizeMax)
    || !validCaptionFont(value.captionFont)
    || (value.captionAlign !== null && value.captionAlign !== 'left' && value.captionAlign !== 'center' && value.captionAlign !== 'right')
    || !choices(value.captureFields, ['date', 'camera', 'lens', 'settings'])) return false;
  const layout = value.frameLayout;
  if (hasLayout) {
    if (!validFrameDesign(layout)) return false;
    const allowed = [...styleLayoutFields, ...activeDecorationFields(frame, layout), ...(frame === 'instant' ? ['instantLogo'] : []),
      ...(frame !== 'none' ? ['footerHeights', 'moveGroups', 'palettePositions', 'socialPositions'] : []),
      ...(includesBasicInk(frame, hasStudio ? value.studio as StudioOptions : undefined) ? ['textColor'] : [])];
    if (!Object.keys(layout).length
      || !Object.keys(layout).every(key => allowed.includes(key) && layout[key as keyof FrameDesign] !== undefined)
      || (frame === 'magazine' && legacySolverCoordinates.some(key => Object.hasOwn(layout, key)))
      || (layout.regionPositions !== undefined && !exactObject(layout.regionPositions, [frame]))
      || (frame === 'none' && layout.captureBlock !== undefined)
      || (layout.captureBlockHeights !== undefined && !exactObject(layout.captureBlockHeights, [frame]))
      || (layout.captureBlockPositions !== undefined && !exactObject(layout.captureBlockPositions, [frame]))
      || (layout.palettePositions !== undefined && !exactObject(layout.palettePositions, [frame]))
      || (layout.socialPositions !== undefined && !exactObject(layout.socialPositions, [frame]))
      || (layout.explicitLogoSizePercent !== undefined && (!usesSolverLayout({ frame, frameDesign: layout }) || !exactObject(layout.explicitLogoSizePercent, [frame])))
      || (layout.footerHeights !== undefined && !exactObject(layout.footerHeights, [frame]))
      || (layout.moveGroups !== undefined && !exactObject(layout.moveGroups, [frame]))) return false;
  }
  const design = value.frameDesign;
  return !designed || (exactObject(design, designKeys) && designKeys.every(key => design[key] !== undefined)
    && choices(design.fields, informationFields) && validFrameDesign(design));
}

class LibraryError extends Error {}

function requireStyle(value: unknown): asserts value is FrameStyle {
  if (!validFrameStyle(value)) throw new LibraryError('프레임 스타일에 사용할 수 없는 설정이 있습니다.');
}

function outputColors(output: DesignFrameSettings['frameOutput']) {
  if (!output || !outputColorKeys.some(key => Object.hasOwn(output, key))) return;
  if (!validFrameOutput(output, false)) throw new LibraryError('프레임 스타일의 출력 규격 또는 색이 올바르지 않습니다.');
  return Object.fromEntries(outputColorKeys.filter(key => Object.hasOwn(output, key)).map(key => [key, output[key]]));
}

export function extractFrameStyle(edit: DesignFrameSettings, includePlace = false): FrameStyle {
  const style: FrameStyle = {
    ...(includePlace && canSavePlace(edit) ? { place: edit.caption } : {}),
    frame: edit.frame, frameWidth: edit.frameWidth, captionFont: edit.captionFont ?? 'sans',
    captionSize: edit.captionSize ?? 100,
    // A missing alignment lets the template align separate text blocks differently.
    captionAlign: edit.captionAlign ?? null,
    captureFields: [...(edit.captureFields ?? [])],
    ...(edit.frameMargins === undefined ? {} : { frameMargins: { ...edit.frameMargins } }),
  };
  const studio = styleField(edit.frameDesign, 'studio');
  if (studio) {
    const values: unknown = studio.value;
    if (!validStudioMap(values)) throw new LibraryError('프레임 세부 옵션이 올바르지 않습니다.');
    const active = edit.frame === 'none' ? undefined : values[edit.frame];
    const format = studioFormatting(active);
    if (format) style.studio = format;
  }
  const colors = outputColors(edit.frameOutput);
  if (colors) style.frameOutputColors = colors;
  const footer = edit.frame === 'split-signature' && edit.frameDesign
    ? Object.getOwnPropertyDescriptor(edit.frameDesign, 'footerLayout') : undefined;
  if (footer) {
    if (!footer.enumerable || !('value' in footer) || !validFooterLayout(footer.value)) {
      throw new LibraryError('하단 띠 배치 설정이 올바르지 않습니다.');
    }
    style.footerLayout = structuredClone(footer.value);
  }
  const corners = edit.frameDesign && Object.getOwnPropertyDescriptor(edit.frameDesign, 'roundedCorners');
  if (corners && (!corners.enumerable || !('value' in corners) || corners.value !== true)) {
    throw new LibraryError('모서리 둥글기 설정이 올바르지 않습니다.');
  }
  const instantLogo = edit.frame === 'instant' && edit.frameDesign
    ? Object.getOwnPropertyDescriptor(edit.frameDesign, 'instantLogo') : undefined;
  if (instantLogo && (!instantLogo.enumerable || !('value' in instantLogo))) {
    throw new LibraryError('즉석사진풍 로고 설정이 올바르지 않습니다.');
  }
  const footerHeights = styleField(edit.frameDesign, 'footerHeights');
  if (footerHeights && !validFooterHeights(footerHeights.value)) {
    throw new LibraryError('프레임 스타일에 사용할 수 없는 하단 높이입니다.');
  }
  const moveGroups = styleField(edit.frameDesign, 'moveGroups');
  if (moveGroups && !validMoveGroups(moveGroups.value)) throw new LibraryError('프레임 스타일의 이동 그룹이 올바르지 않습니다.');
  const blockHeights = styleField(edit.frameDesign, 'captureBlockHeights');
  if (blockHeights && !validCaptureBlockHeights(blockHeights.value)) throw new LibraryError('촬영 정보 블록 높이가 올바르지 않습니다.');
  const blockPositions = styleField(edit.frameDesign, 'captureBlockPositions');
  if (blockPositions && !validCaptureBlockPositions(blockPositions.value)) throw new LibraryError('촬영 정보 블록 위치가 올바르지 않습니다.');
  const palettePositions = styleField(edit.frameDesign, 'palettePositions');
  if (palettePositions && !validPalettePositions(palettePositions.value)) throw new LibraryError('팔레트 위치가 올바르지 않습니다.');
  const socialPositions = styleField(edit.frameDesign, 'socialPositions');
  if (socialPositions && !validSocialPositions(socialPositions.value)) throw new LibraryError('소셜 프레임 요소 위치가 올바르지 않습니다.');
  const regions = styleField(edit.frameDesign, 'regionPositions');
  const sizes = styleField(edit.frameDesign, 'explicitLogoSizePercent');
  if (sizes && !validExplicitLogoSizes(sizes.value)) throw new LibraryError('프레임 스타일의 로고 크기가 올바르지 않습니다.');
  if (regions && !validFrameRegionPositions(regions.value)) throw new LibraryError('프레임 스타일의 이동 좌표가 올바르지 않습니다.');
  if (isDesignedFrame(edit.frame)) {
    const fields = designKeys.map(key => [key, styleField(edit.frameDesign, key)?.value]);
    const options = designOptions({ ...edit, frameDesign: Object.fromEntries(fields) });
    style.frameDesign = { ...Object.fromEntries(designKeys.map(key => [key, options[key]])), fields: [...options.fields] } as StyleDesign;
  }
  const layout: StyleLayout = Object.fromEntries([...frameLayoutFields, ...slotLayoutFields].flatMap(key => {
    if (edit.frame === 'magazine' && legacySolverCoordinates.some(legacy => legacy === key)) return [];
    const field = styleField(edit.frameDesign, key);
    if (field && field.value === undefined && slotLayoutFields.some(name => name === key)) {
      throw new LibraryError('프레임 스타일에 사용할 수 없는 설정이 있습니다.');
    }
    const value = field?.value;
    return value === undefined ? [] : [[key, value]];
  }));
  if (corners) layout.roundedCorners = true;
  if (edit.frame !== 'none') {
    const block = styleField(edit.frameDesign, 'captureBlock');
    if (block) layout.captureBlock = block.value;
    const height = blockHeights?.value[edit.frame];
    if (height !== undefined) layout.captureBlockHeights = { [edit.frame]: height };
    const point = blockPositions?.value[edit.frame];
    if (point) layout.captureBlockPositions = { [edit.frame]: point };
    const palette = palettePositions?.value[edit.frame];
    if (palette) layout.palettePositions = { [edit.frame]: palette };
  }
  if (isSocialFrame(edit.frame)) {
    const positions = socialPositions?.value[edit.frame];
    if (positions) layout.socialPositions = { [edit.frame]: positions };
  }
  if (usesSolverLayout(edit) && sizes?.value[edit.frame] !== undefined)
    layout.explicitLogoSizePercent = { [edit.frame]: sizes.value[edit.frame] };
  if (isSolverFrame(edit.frame)) {
    const points = regions?.value[edit.frame];
    if (points) layout.regionPositions = { [edit.frame]: points };
  }
  if (edit.frame !== 'none') {
    const value = edit.frame === 'magazine' ? undefined : footerHeights?.value[edit.frame];
    if (value !== undefined) layout.footerHeights = { [edit.frame]: value };
    const group = moveGroups?.value[edit.frame];
    if (group !== undefined) layout.moveGroups = { [edit.frame]: group };
  }
  for (const key of activeDecorationFields(edit.frame, layout)) {
    const descriptor = styleField(edit.frameDesign, key);
    if (descriptor) Object.assign(layout, { [key]: descriptor.value });
  }
  if (includesBasicInk(edit.frame, style.studio)) {
    const ink = styleField(edit.frameDesign, 'textColor')?.value;
    if (ink !== undefined && ink !== 'auto') layout.textColor = ink;
  }
  // Earlier solver-based basic frames could inherit a visible color from another design.
  if ((edit.frame === 'white' || edit.frame === 'instant') && usesSolverLayout(edit)
    && layout.basicBackground === undefined && styleField(edit.frameDesign, 'background')?.value !== undefined) {
    layout.basicBackground = designOptions(edit).background;
  }
  if (instantLogo) layout.instantLogo = instantLogo.value;
  if (layout.instantLogo === 'auto') delete layout.instantLogo;
  if (layout.whiteLogo === 'auto') delete layout.whiteLogo;
  if (Object.keys(layout).length) style.frameLayout = layout;
  requireStyle(style);
  if (layout.footerHeights) delete layout.instantFooterHeight;
  if (style.frameLayout) style.frameLayout = structuredClone(layout);
  return style;
}

// An explicit save mode. Shape-only copy/paste and older styles keep their original semantics.
export function extractRollStyle(edit: DesignFrameSettings, includePlace = false): FrameStyle {
  const { frameOutputColors: _colors, ...style } = extractFrameStyle(edit, includePlace);
  const output = edit.frameOutput;
  if (output !== undefined && !validFrameOutput(output, false)) throw new LibraryError('저장할 수 없는 출력 규격입니다.');
  // Read manual entries (including applied presets and legacy camera labels), never a source photo's EXIF.
  const capture = captureValues(edit);
  const values = Object.fromEntries(rollKeys.filter(key => capture[key]?.trim()).map(key => [key, capture[key]]));
  const roll: RollSettings = {
    output: output ? { ...output } : null, values,
    ...(!isDesignedFrame(edit.frame) ? { basicFields: [...designOptions(capturePanelEdit(edit)).fields] } : {}),
  };
  const result = { ...style, roll };
  requireStyle(result);
  return result;
}

export function frameStylePatch(style: FrameStyle, destination: DesignFrameSettings, includeOutput = true): Partial<DesignFrameSettings> {
  requireStyle(style);
  const storedStudio = styleField(destination.frameDesign, 'studio');
  if (storedStudio && !validStudioMap(storedStudio.value)) throw new LibraryError('프레임 세부 옵션이 올바르지 않습니다.');
  const selection = frameSelectionPatch(destination, style.frame);
  const selected = { ...destination, ...selection };
  const { frameDesign, frameLayout: layout, footerLayout, captionAlign, captureFields, frameOutputColors, roll, studio: savedStudio, place, ...base } = style;
  const studio = studioFormatting(savedStudio);
  // Older styles used the destination's shared fields on the first application to a frame.
  const target = destination.frameDesign?.frameMemory || destination.frameDesign?.studio || studio ? selected : destination;
  const useSlots = usesSolverLayout({ frame: style.frame, frameDesign: layout });
  const { slotStyles, ...otherLayout } = layout ?? {};
  const frameLayout: StyleLayout = structuredClone(otherLayout);
  if (useSlots && slotStyles !== undefined) frameLayout.slotStyles = structuredClone(slotStyles);
  const activeDecorations = activeDecorationFields(style.frame, layout);
  const patch: Partial<DesignFrameSettings> = { ...base, captionAlign: captionAlign ?? undefined, captureFields: [...captureFields] };
  if (place !== undefined) patch.caption = place;
  const colors = frameOutputColors ?? (!includeOutput && roll?.output ? outputColors(roll.output) : undefined);
  if (colors && validFrameOutput(target.frameOutput, false)) {
    const { color: _color, borderColor: _borderColor, ...dimensions } = target.frameOutput;
    patch.frameOutput = { ...dimensions, ...colors };
  }
  if (style.frameMargins !== undefined || destination.frameMargins !== undefined) {
    patch.frameMargins = style.frameMargins === undefined ? undefined : { ...style.frameMargins };
  }
  if (frameDesign) {
    const design: FrameDesign = { ...frameDesign, ...frameLayout, fields: [...frameDesign.fields] };
    if (style.frame === 'split-signature' && !useSlots) {
      if (footerLayout !== undefined) design.footerLayout = structuredClone(footerLayout);
    } else if (target.frameDesign?.footerLayout !== undefined) {
      design.footerLayout = target.frameDesign.footerLayout;
    }
    if (!useSlots && target.frameDesign?.slotStyles !== undefined) design.slotStyles = target.frameDesign.slotStyles;
    if (style.frame === 'magazine') {
      for (const key of legacySolverCoordinates) {
        const value = target.frameDesign?.[key];
        if (value !== undefined) Object.assign(design, { [key]: value });
      }
    }
    for (const key of ['author', 'cameraLabel', 'positionX', 'positionY', 'acceptScannerExif', 'basicCapture', 'instantLogo',
      ...styleDecorationFields.filter(key => !activeDecorations.includes(key))] as const) {
      const value = target.frameDesign?.[key];
      if (value !== undefined && Object.hasOwn(target.frameDesign!, key)) Object.assign(design, { [key]: value });
    }
    if (target.frameDesign && Object.hasOwn(target.frameDesign, 'metadataOverrides') && target.frameDesign.metadataOverrides !== undefined) {
      design.metadataOverrides = { ...target.frameDesign.metadataOverrides };
    }
    if (target.frameDesign?.filmCode) design.filmCode = { ...target.frameDesign.filmCode };
    patch.frameDesign = design;
  } else {
    const { frameDesign: captureDesign } = target === destination ? selection : {};
    const resetInstantLogo = style.frame === 'instant' && target.frameDesign && Object.hasOwn(target.frameDesign, 'instantLogo');
    const priorStudio = style.frame === 'none' ? undefined : target.frameDesign?.studio?.[style.frame];
    const resetDecorations = style.frame === 'none' ? ['palette' as const]
      : [...activeDecorations, ...(includesBasicInk(style.frame, studio) || includesBasicInk(style.frame, priorStudio) ? ['textColor' as const] : [])];
    const hasActiveDecorations = resetDecorations.some(key => target.frameDesign && Object.hasOwn(target.frameDesign, key));
    const hasFooterHeight = style.frame !== 'none' && style.frame !== 'magazine' && target.frameDesign?.footerHeights?.[style.frame] !== undefined;
    const hasMoveGroup = style.frame !== 'none' && target.frameDesign?.moveGroups?.[style.frame] !== undefined;
    const resetLayoutFields = styleLayoutFields.filter(key => key !== 'regionPositions' && key !== 'explicitLogoSizePercent' && (useSlots || key !== 'slotStyles'));
    const hasActiveRegion = isSolverFrame(style.frame) && target.frameDesign?.regionPositions?.[style.frame] !== undefined;
    const hasActiveLogoSize = isSolverFrame(style.frame) && target.frameDesign?.explicitLogoSizePercent?.[style.frame] !== undefined;
    const hasActivePalettePosition = style.frame !== 'none' && target.frameDesign?.palettePositions?.[style.frame] !== undefined;
    if (captureDesign || Object.keys(frameLayout).length || resetInstantLogo || hasActiveDecorations || hasFooterHeight || hasMoveGroup
      || hasActiveRegion || hasActiveLogoSize || hasActivePalettePosition || resetLayoutFields.some(key => target.frameDesign?.[key] !== undefined)) {
      const design = { ...target.frameDesign, ...captureDesign };
      for (const key of resetLayoutFields) delete design[key];
      for (const key of resetDecorations) delete design[key];
      if (resetInstantLogo) delete design.instantLogo;
      patch.frameDesign = { ...design, ...frameLayout };
    }
  }
  if (patch.frameDesign && target.frameDesign?.captureBlockHeights) {
    const height = style.frame === 'none' ? undefined : frameLayout.captureBlockHeights?.[style.frame];
    patch.frameDesign = setCaptureBlockHeight({ ...patch.frameDesign, captureBlockHeights: target.frameDesign.captureBlockHeights }, style.frame, height);
  }
  if (patch.frameDesign && target.frameDesign?.captureBlockPositions) {
    const point = style.frame === 'none' ? undefined : frameLayout.captureBlockPositions?.[style.frame];
    patch.frameDesign = setCaptureBlockPosition({ ...patch.frameDesign, captureBlockPositions: target.frameDesign.captureBlockPositions }, style.frame, point);
  }
  if (patch.frameDesign && target.frameDesign?.moveGroups) {
    patch.frameDesign.moveGroups = target.frameDesign.moveGroups;
    const group = style.frame === 'none' ? undefined : frameLayout?.moveGroups?.[style.frame];
    patch.frameDesign = setFrameMoveGroup(patch.frameDesign, style.frame, group);
  }
  if (patch.frameDesign && target.frameDesign?.explicitLogoSizePercent) {
    const size = isSolverFrame(style.frame) ? layout?.explicitLogoSizePercent?.[style.frame] : undefined;
    patch.frameDesign = setExplicitLogoSize({ ...patch.frameDesign, explicitLogoSizePercent: target.frameDesign.explicitLogoSizePercent }, style.frame, size);
  }
  if (patch.frameDesign && target.frameDesign?.regionPositions) {
    const { regionPositions } = withoutFrameRegionPositions(target.frameDesign, style.frame);
    const regions = { ...regionPositions, ...frameLayout.regionPositions };
    if (Object.keys(regions).length) patch.frameDesign.regionPositions = regions;
    else delete patch.frameDesign.regionPositions;
  }
  const targetDesign = target.frameDesign;
  if (patch.frameDesign && targetDesign && hasV34FrameFields(targetDesign)) {
    const parked = withoutOverlayPositions(targetDesign, style.frame);
    const palettePositions = { ...parked.palettePositions, ...frameLayout.palettePositions };
    const socialPositions = { ...parked.socialPositions, ...frameLayout.socialPositions };
    if (Object.keys(palettePositions).length) patch.frameDesign.palettePositions = palettePositions;
    else delete patch.frameDesign.palettePositions;
    if (Object.keys(socialPositions).length) patch.frameDesign.socialPositions = socialPositions;
    else delete patch.frameDesign.socialPositions;
  }
  if (patch.frameDesign && (target.frameDesign?.footerHeights || frameLayout?.footerHeights)) {
    const heights = { ...target.frameDesign?.footerHeights };
    if (style.frame !== 'none' && style.frame !== 'magazine') delete heights[style.frame];
    Object.assign(heights, frameLayout?.footerHeights);
    if (Object.keys(heights).length) patch.frameDesign.footerHeights = heights;
    else delete patch.frameDesign.footerHeights;
  }
  const memory = selected.frameDesign?.frameMemory;
  const options = selected.frameDesign?.studio;
  if (memory || destination.frameDesign?.frameMemory || options || studio) {
    const design = { ...(patch.frameDesign ?? target.frameDesign) };
    if (memory) design.frameMemory = memory;
    else delete design.frameMemory;
    const nextOptions = { ...options };
    if (style.frame !== 'none') {
      const subtitle = options?.[style.frame]?.subtitle;
      if (subtitle !== undefined) nextOptions[style.frame] = { ...studio, subtitle };
      else if (studio) nextOptions[style.frame] = studio;
      else delete nextOptions[style.frame];
    }
    if (Object.keys(nextOptions).length) design.studio = nextOptions;
    else delete design.studio;
    patch.frameDesign = Object.keys(design).length ? design : undefined;
  }
  if (roll) {
    if (includeOutput) patch.frameOutput = roll.output ? { ...roll.output } : undefined;
    if (roll.basicFields) {
      const design = Object.hasOwn(patch, 'frameDesign') ? patch.frameDesign : target.frameDesign;
      patch.frameDesign = { ...design, basicCapture: true, fields: [...roll.basicFields] };
    }
    if (hasCaptureValues(roll.values)) {
      Object.assign(patch, patchCaptureValues({ ...target, ...patch }, roll.values, false));
    }
  }
  return patch;
}

function invalidLibrary(): never {
  throw new LibraryError('저장된 스타일 목록을 읽을 수 없습니다. 데이터는 보존했으며 목록을 변경할 수 없습니다.');
}

const includesFilm = (style: FrameStyle) => style.frameDesign?.fields.includes('film') === true;
const includesDecoration = (style: FrameStyle) => frameDecorationFields.some(key => style.frameLayout?.[key] !== undefined);
const includesSlotLayout = (style: FrameStyle) => slotLayoutFields.some(key => style.frameLayout && Object.hasOwn(style.frameLayout, key));
const includesTextWeight = (style: FrameStyle) =>
  hasFrameTextWeight({ slotStyles: style.frameLayout?.slotStyles, footerLayout: style.footerLayout });
const needsStyleV19 = (style: FrameStyle) =>
  style.frameOutputColors !== undefined || style.frameLayout?.decorationStyles !== undefined
  || hasExtendedFrameSizes({ ...style.frameLayout, logoSize: style.frameDesign?.logoSize, footerLayout: style.footerLayout });
const needsStyleV21 = (style: FrameStyle) => hasV29FrameFields({ ...style.frameLayout, footerLayout: style.footerLayout });
const needsStyleV26 = (style: FrameStyle) => hasV33FrameFields(style.frame,
  { ...style.frameDesign, ...style.frameLayout, footerLayout: style.footerLayout }, style.captionSize);
const needsStyleV29 = (style: FrameStyle) => style.studio?.blurTextSizes !== undefined;

function decode(raw: string | null): StyleEntry[] {
  if (raw === null) return [];
  if (!withinBytes(raw)) invalidLibrary();
  let data: unknown;
  try { data = JSON.parse(raw); } catch { invalidLibrary(); }
  if (data && typeof data === 'object' && Object.hasOwn(data, 'version')
    && typeof (data as { version: unknown }).version === 'number' && (data as { version: number }).version > 30) {
    throw new LibraryError('더 새 버전에서 저장한 스타일 목록입니다. 앱을 업데이트해 주세요. 데이터는 보존했습니다.');
  }
  if (!exactObject(data, ['version', 'styles']) || (data.version !== 1 && data.version !== 2 && data.version !== 3
    && data.version !== 4 && data.version !== 5 && data.version !== 6 && data.version !== 7 && data.version !== 8
    && data.version !== 9 && data.version !== 10 && data.version !== 11 && data.version !== 12 && data.version !== 13 && data.version !== 14
    && data.version !== 15 && data.version !== 16 && data.version !== 17 && data.version !== 18 && data.version !== 19 && data.version !== 20
    && data.version !== 21 && data.version !== 22 && data.version !== 23 && data.version !== 24 && data.version !== 25 && data.version !== 26 && data.version !== 27 && data.version !== 28
    && data.version !== 29 && data.version !== 30)
    || !denseArray(data.styles, STYLE_LIMIT)) invalidLibrary();
  const entries: StyleEntry[] = [];
  const ids = new Set<string>(), names = new Set<string>();
  for (const item of data.styles) {
    if (!exactObject(item, ['id', 'name', 'style']) || !validId(item.id) || typeof item.name !== 'string'
      || item.name !== item.name.trim() || styleNameError(item.name) || !validFrameStyle(item.style)
      || (data.version === 1 && includesFilm(item.style)) || (data.version < 3 && item.style.frameMargins !== undefined)
      || (data.version < 5 && item.style.frameLayout !== undefined)
      || (data.version < 4 && windowsCaptionFontName(item.style.captionFont))
      || (data.version < 6 && item.style.frameDesign?.fit === 'photo')
      || (data.version < 7 && Object.hasOwn(item.style, 'footerLayout'))
      || (data.version < 8 && item.style.footerLayout?.base === 'template')
      || (data.version < 9 && hasIndependentCaptureLayout(item.style.footerLayout))
      || (data.version < 10 && item.style.frameLayout?.roundedCorners === true)
      || (data.version < 11 && item.style.frameLayout?.instantLogo !== undefined)
      || (data.version < 12 && includesDecoration(item.style))
      || (data.version < 13 && item.style.frameLayout?.instantFooterHeight !== undefined)
      || (data.version < 14 && item.style.frameLayout?.footerHeights !== undefined)
      || (data.version < 15 && includesSlotLayout(item.style))
      || (data.version < 16 && hasV24Fields(item.style.frameLayout))
      || (data.version < 17 && includesTextWeight(item.style))
      || (data.version < 18 && hasV26FrameFields(item.style.frame, item.style.frameLayout))
      || (data.version < 19 && needsStyleV19(item.style))
      || (data.version < 20 && item.style.frameLayout?.basicBackground !== undefined)
      || (data.version < 21 && needsStyleV21(item.style))
      || (data.version < 22 && item.style.frameLayout?.captureBlock === true)
      || (data.version < 23 && item.style.frameLayout?.captureBlockPositions !== undefined)
      || (data.version < 24 && hasV32FrameFields(item.style.frameLayout))
      || (data.version < 25 && item.style.roll !== undefined)
      || (data.version < 26 && needsStyleV26(item.style))
      || (data.version < 27 && hasV34FrameFields(item.style.frameLayout))
      || (data.version < 28 && item.style.studio !== undefined)
      || (data.version < 29 && needsStyleV29(item.style))
      || (data.version < 30 && item.style.place !== undefined)
      || ids.has(item.id) || names.has(item.name)) invalidLibrary();
    ids.add(item.id);
    names.add(item.name);
    entries.push({ id: item.id, name: item.name, style: item.style });
  }
  return entries;
}

const readError = '이 PC의 스타일 저장소에 접근할 수 없습니다.';
export const noStyleLocks = '이 환경에서는 스타일을 영구 저장할 수 없습니다. 프레임 복사와 붙여넣기는 사용할 수 있습니다.';

export function createStyleLibrary(env: Environment) {
  let deleted: StyleEntry | undefined;
  let cache: { raw: string | null | undefined; deletedName?: string; hasLock: boolean; snapshot: LibrarySnapshot } | undefined;
  const listeners = new Set<() => void>();
  let stopObserving: (() => void) | undefined;
  const emit = () => { for (const listener of listeners) listener(); };

  function readRaw() {
    try { return env.storage().getItem(STYLE_LIBRARY_KEY); }
    catch { throw new LibraryError(readError); }
  }

  function getSnapshot(): LibrarySnapshot {
    let raw: string | null | undefined;
    try { raw = readRaw(); } catch { /* Report the read failure in the snapshot. */ }
    const hasLock = !!env.locks(), deletedName = deleted?.name;
    if (cache && cache.raw === raw && cache.deletedName === deletedName && cache.hasLock === hasLock) return cache.snapshot;
    let snapshot: LibrarySnapshot;
    try {
      if (raw === undefined) throw new LibraryError(readError);
      snapshot = { entries: decode(raw), canWrite: hasLock, deletedName };
    } catch (error) {
      snapshot = { entries: [], canWrite: false, deletedName, error: (error as Error).message };
    }
    cache = { raw, hasLock, deletedName, snapshot };
    return snapshot;
  }

  function write(entries: StyleEntry[]) {
    if (entries.length > STYLE_LIMIT) throw new LibraryError('스타일은 최대 20개까지 저장할 수 있습니다.');
    const raw = JSON.stringify({ version: entries.some(({ style }) => style.place !== undefined) ? 30
      : entries.some(({ style }) => needsStyleV29(style)) ? 29
      : entries.some(({ style }) => style.studio !== undefined) ? 28
      : entries.some(({ style }) => hasV34FrameFields(style.frameLayout)) ? 27
      : entries.some(({ style }) => needsStyleV26(style)) ? 26
      : entries.some(({ style }) => style.roll !== undefined) ? 25
      : entries.some(({ style }) => hasV32FrameFields(style.frameLayout)) ? 24
      : entries.some(({ style }) => style.frameLayout?.captureBlockPositions !== undefined) ? 23
      : entries.some(({ style }) => style.frameLayout?.captureBlock === true) ? 22
      : entries.some(({ style }) => needsStyleV21(style)) ? 21
      : entries.some(({ style }) => style.frameLayout?.basicBackground !== undefined) ? 20
      : entries.some(({ style }) => needsStyleV19(style)) ? 19
      : entries.some(({ style }) => hasV26FrameFields(style.frame, style.frameLayout)) ? 18
      : entries.some(({ style }) => includesTextWeight(style)) ? 17
      : entries.some(({ style }) => hasV24Fields(style.frameLayout)) ? 16
      : entries.some(({ style }) => includesSlotLayout(style)) ? 15
      : entries.some(({ style }) => style.frameLayout?.footerHeights !== undefined) ? 14
      : entries.some(({ style }) => style.frameLayout?.instantFooterHeight !== undefined) ? 13
      : entries.some(({ style }) => includesDecoration(style)) ? 12
      : entries.some(({ style }) => style.frameLayout?.instantLogo !== undefined) ? 11
      : entries.some(({ style }) => style.frameLayout?.roundedCorners === true) ? 10
      : entries.some(({ style }) => hasIndependentCaptureLayout(style.footerLayout)) ? 9
      : entries.some(({ style }) => style.footerLayout?.base === 'template') ? 8
      : entries.some(({ style }) => Object.hasOwn(style, 'footerLayout')) ? 7
      : entries.some(({ style }) => style.frameDesign?.fit === 'photo') ? 6
      : entries.some(({ style }) => style.frameLayout !== undefined) ? 5
      : entries.some(({ style }) => windowsCaptionFontName(style.captionFont)) ? 4
      : entries.some(({ style }) => style.frameMargins !== undefined) ? 3
      : entries.some(({ style }) => includesFilm(style)) ? 2 : 1, styles: entries });
    if (!withinBytes(raw)) throw new LibraryError('스타일 목록이 저장 한도(32 KiB)를 넘었습니다.');
    try { env.storage().setItem(STYLE_LIBRARY_KEY, raw); }
    catch (error) {
      throw new LibraryError((error as { name?: string } | null)?.name === 'QuotaExceededError'
        ? '저장 공간이 부족합니다. 기존 스타일 목록은 유지됩니다.' : '스타일 목록을 저장하지 못했습니다. 기존 목록은 유지됩니다.');
    }
  }

  async function mutate<T>(task: (entries: StyleEntry[]) => T): Promise<T> {
    const lock = env.locks();
    if (!lock) throw new LibraryError(noStyleLocks);
    try {
      return await lock.request(STYLE_LIBRARY_KEY, { mode: 'exclusive' }, () => task(decode(readRaw())));
    } catch (error) {
      if (error instanceof LibraryError) throw error;
      throw new LibraryError('스타일 저장을 시작할 수 없습니다. 잠시 후 다시 시도해 주세요.');
    } finally {
      emit();
    }
  }

  function insert(entries: StyleEntry[], entry: StyleEntry) {
    if (entries.some(item => item.name === entry.name)) {
      throw new LibraryError('같은 이름의 스타일이 있습니다. 기존 스타일을 선택해 현재 설정으로 덮어쓰거나 다른 이름을 쓰세요.');
    }
    if (entries.some(item => item.id === entry.id)) throw new LibraryError('같은 식별자의 스타일이 있어 목록을 변경하지 않았습니다.');
    write([...entries, entry]);
    return entry.id;
  }

  function find(entries: StyleEntry[], id: string): StyleEntry {
    const entry = entries.find(item => item.id === id);
    if (!entry) throw new LibraryError('선택한 스타일이 목록에 없습니다. 목록을 다시 확인해 주세요.');
    return entry;
  }

  return {
    getSnapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      if (listeners.size === 1) stopObserving = env.observe?.(emit);
      return () => {
        listeners.delete(listener);
        if (!listeners.size) { stopObserving?.(); stopObserving = undefined; }
      };
    },
    async add(name: string, style: FrameStyle) {
      const error = styleNameError(name);
      if (error) throw new LibraryError(error);
      requireStyle(style);
      const saved = structuredClone(style);
      return mutate(entries => {
        const id = env.id();
        if (!validId(id)) throw new LibraryError('스타일 식별자를 만들 수 없습니다.');
        return insert(entries, { id, name: name.trim(), style: saved });
      });
    },
    async replace(id: string, style: FrameStyle) {
      requireStyle(style);
      const saved = structuredClone(style);
      return mutate(entries => {
        const entry = find(entries, id);
        write(entries.map(item => item === entry ? { ...entry, style: saved } : item));
      });
    },
    async remove(id: string) {
      return mutate(entries => {
        const entry = find(entries, id);
        write(entries.filter(item => item !== entry));
        deleted = entry;
      });
    },
    async restore() {
      return mutate(entries => {
        if (!deleted) throw new LibraryError('복구할 스타일이 없습니다.');
        const id = insert(entries, deleted);
        deleted = undefined;
        return id;
      });
    },
  };
}

export const frameStyleLibrary = createStyleLibrary({
  storage: () => globalThis.localStorage,
  locks: () => {
    try {
      const locks = globalThis.navigator?.locks;
      return typeof locks?.request === 'function' ? locks : undefined;
    } catch { return undefined; }
  },
  id: () => globalThis.crypto.randomUUID(),
  observe(change) {
    const listener = (event: StorageEvent) => {
      if (event.key === STYLE_LIBRARY_KEY || event.key === null) change();
    };
    window.addEventListener('storage', listener);
    return () => window.removeEventListener('storage', listener);
  },
});
