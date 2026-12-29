import { frameStyleSizeMax, frameStyleSizeMin, validCaptionFont } from '../frameText.ts';
import type { CaptionFont, FrameTextSettings } from '../frameText';
import type { CaptureMetadata } from '../captureMetadata';
import type { CaptureDetails } from './captureDetails';
import { brandIds, validLocalLogo } from './brandCatalog.ts';
import type { BrandId } from './brandCatalog';
import { validMetadataOverrides } from './metadataOverrides.ts';
import type { FrameMetadataOverrides } from './metadataOverrides';
import type { FrameOutput } from './output';
import { hasFrameOutputColors, validFrameOutput } from './output.ts';
import type { FooterBlock, FooterElement, FooterText } from './previewCapture';
import { frameLayoutPresets } from './frameLayoutSolver.ts';
import { studioOptions, validStudioOptions } from './studio.ts';
import type { StudioOptions } from './studio';

export const socialFrames = ['vertical-band', 'blurred-print'] as const;
export type SocialFrame = typeof socialFrames[number];
export function isSocialFrame(frame: unknown): frame is SocialFrame {
  return frame === 'vertical-band' || frame === 'blurred-print';
}
export const designedFrames = ['exif-bar', 'split-signature', 'gallery', 'instax-mini', 'instax-square', 'instax-wide', 'polaroid-classic', 'magazine', ...socialFrames] as const;
export type DesignedFrame = typeof designedFrames[number];
export type FrameKind = 'none' | 'white' | 'instant' | DesignedFrame;
const framesWithMoveGroups = ['white', 'instant', ...designedFrames] as const;
const framesWithFooters = framesWithMoveGroups.filter(frame => frame !== 'magazine');
type FooterHeights = Partial<Record<typeof framesWithFooters[number], number>>;
export const logoBrands = brandIds;
export type LogoBrand = BrandId;
const defaultInformationFields = ['iso', 'focalLength', 'aperture', 'shutter', 'date', 'time', 'camera', 'lens'] as const;
export const informationFields = [...defaultInformationFields, 'film'] as const;
export type InformationField = typeof informationFields[number];
export const frameLayoutFields = ['textPositionX', 'textPositionY', 'logoPositionX', 'logoPositionY', 'logoSizePercent'] as const;
export const frameDecorationFields = ['decorationPositions', 'basicLogoSizePercent', 'whiteLogo'] as const;
export function isSolverFrame(frame: FrameKind): frame is keyof typeof frameLayoutPresets {
  return Object.hasOwn(frameLayoutPresets, frame);
}
export const slotTextRoles = ['camera', 'lens', 'settings', 'dateTime', 'filmName', 'caption', 'author', 'filmCode'] as const;
export const slotRoles = [...slotTextRoles, 'logo'] as const;
export type FrameSlotRole = typeof slotRoles[number];
const socialSlotRoles = slotRoles.filter(role => role !== 'filmCode');
export type FilmCode = { stock_code: string | null; frame_number: string | null; user_override_visible: boolean | null };
export type SlotStyle = { font?: CaptionFont; size?: number; weight?: 400 | 700; color?: string };
export const slotLayoutFields = ['layoutRevision', 'slotStyles', 'slotPositions'] as const;
export const filmTokenLimit = 40;
export function validFilmToken(value: unknown) {
  return value === null || (typeof value === 'string' && value.length <= filmTokenLimit && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value));
}
const legacyTextPositions = ['author', 'camera', 'film'] as const;
export const decorationTextRoles = ['caption', ...legacyTextPositions] as const;
export type DecorationTextRole = typeof decorationTextRoles[number];
export function isDecorationText(id?: string): id is DecorationTextRole {
  return decorationTextRoles.some(role => role === id);
}
export function isEditableDecorationText(id?: string, captureBlock?: boolean): id is DecorationTextRole | 'lens' {
  return isDecorationText(id) || (id === 'lens' && captureBlock === true);
}
type DecorationPoint = { x: number; y: number };
export type FrameRegionPositions = Partial<Record<keyof typeof frameLayoutPresets, Partial<Record<FrameSlotRole, DecorationPoint>>>>;
export type DecorationPositions = Partial<Record<DecorationTextRole, DecorationPoint>>
  & { logo?: DecorationPoint & { keepReserve?: true } };
type MoveGroupElement = Exclude<FooterElement, 'palette'>;
type MoveGroups = Partial<Record<Exclude<FrameKind, 'none'>, MoveGroupElement[]>>;
const independentCaptureBlocks = ['camera', 'film', 'captureDetails'] as const;
type FooterPosition = Exclude<FooterBlock, 'palette'> | typeof independentCaptureBlocks[number];
export type FooterLayout = {
  base?: 'template';
  cameraFilmLinked?: true;
  positions?: Partial<Record<FooterPosition, { x: number; y: number }>>;
  styles?: Partial<Record<FooterText, SlotStyle>>;
};
export const rememberedFrameDesignFields = [
  'palette', 'layoutRevision', 'slotStyles', 'slotPositions', 'roundedCorners', 'background', 'basicBackground',
  'captureBlock', 'textColor', 'logo', 'basicLogoSizePercent', 'decorationPositions', 'decorationStyles',
  'logoSize', ...frameLayoutFields, 'layout', 'swapSides', 'separator', 'footerHeight', 'fit',
  'positionX', 'positionY', 'focalLength', 'dateStyle', 'fields', 'basicCapture',
] as const;
export const rememberedFrameTextFields = ['captionFont', 'captionSize', 'captionAlign', 'captureFields'] as const;
type RememberedFrame = Pick<FrameTextSettings, typeof rememberedFrameTextFields[number]>
  & { frameWidth?: number; frameMargins?: FrameMargins; design?: Pick<FrameDesign, typeof rememberedFrameDesignFields[number]> };
export type FrameDesign = {
  studio?: Partial<Record<Exclude<FrameKind, 'none'>, StudioOptions>>;
  /** Shared legacy fields from inactive frames. The active frame uses its original edit fields. */
  frameMemory?: Partial<Record<Exclude<FrameKind, 'none'>, RememberedFrame>>;
  /** Each photo supplies its own palette colours. */
  palette?: 'strip' | 'chips';
  /** Fractions of available travel in the information area, after subtracting the palette size. */
  palettePositions?: Partial<Record<Exclude<FrameKind, 'none'>, DecorationPoint>>;
  socialPositions?: Partial<Record<SocialFrame, Partial<Record<Exclude<FrameSlotRole, 'filmCode'>, DecorationPoint>>>>;
  layoutRevision?: 1;
  filmCode?: FilmCode;
  slotStyles?: Partial<Record<typeof slotTextRoles[number], SlotStyle>>;
  slotPositions?: Partial<Record<FrameSlotRole, { x: number; y: number; keepRowSize?: true }>>;
  regionPositions?: FrameRegionPositions;
  explicitLogoSizePercent?: Partial<Record<keyof FrameRegionPositions, number>>;
  roundedCorners?: true;
  background?: keyof typeof frameBackgrounds;
  basicBackground?: FrameDesign['background'];
  captureBlock?: true;
  captureBlockPositions?: Partial<Record<Exclude<FrameKind, 'none'>, DecorationPoint>>;
  captureBlockHeights?: Partial<Record<Exclude<FrameKind, 'none'>, number>>;
  textColor?: string;
  logo?: 'auto' | 'none' | LogoBrand;
  instantLogo?: 'auto' | LogoBrand;
  whiteLogo?: 'auto' | LogoBrand;
  basicLogoSizePercent?: number;
  decorationPositions?: DecorationPositions;
  decorationStyles?: Partial<Record<DecorationTextRole | 'lens', SlotStyle>>;
  /** An absent frame inherits its legacy link. An explicit empty or singleton group moves individually. */
  moveGroups?: MoveGroups;
  logoSize?: number;
  logoSizePercent?: number;
  textPositionX?: number;
  textPositionY?: number;
  logoPositionX?: number;
  logoPositionY?: number;
  author?: string;
  cameraLabel?: string;
  layout?: 'compact' | 'detailed';
  swapSides?: boolean;
  separator?: boolean;
  footerHeight?: number;
  instantFooterHeight?: number;
  footerHeights?: FooterHeights;
  footerLayout?: FooterLayout;
  fit?: 'photo' | 'contain' | 'cover';
  positionX?: number;
  positionY?: number;
  focalLength?: 'actual' | 'equivalent';
  dateStyle?: 'dots' | 'slashes';
  fields?: InformationField[];
  metadataOverrides?: FrameMetadataOverrides;
  acceptScannerExif?: true;
  basicCapture?: true;
};
export const frameMarginSides = ['top', 'right', 'bottom', 'left'] as const;
export type FrameMargins = Record<typeof frameMarginSides[number], number>;
export type DesignFrameSettings = FrameTextSettings & { frame: FrameKind; frameWidth: number; frameMargins?: FrameMargins; frameDesign?: FrameDesign; frameOutput?: FrameOutput };
export type DesignMetadata = CaptureMetadata & { details?: CaptureDetails };

type SolverLayoutEdit = { frame: 'magazine'; frameDesign?: FrameDesign }
  | { frame: Exclude<keyof FrameRegionPositions, 'magazine'>; frameDesign: FrameDesign & { layoutRevision: 1 } };

export function usesSolverLayout(edit: Pick<DesignFrameSettings, 'frame' | 'frameDesign'>): edit is SolverLayoutEdit {
  return edit.frame === 'magazine' || (edit.frameDesign?.layoutRevision === 1 && isSolverFrame(edit.frame));
}

export function isDarkFramePaper(edit: DesignFrameSettings) {
  if (!studioOptions(edit).paperColor) return designOptions(edit).background === 'black';
  return inheritedFrameTextColor({ ...edit, frameDesign: { ...edit.frameDesign, textColor: 'auto' } }) === '#ffffff';
}

export function usesDecorationStyles(edit: Pick<DesignFrameSettings, 'frame' | 'frameDesign'>): boolean {
  return edit.frame !== 'none' && edit.frame !== 'split-signature' && !usesSolverLayout(edit);
}

export function usesFramePlan(edit: Pick<DesignFrameSettings, 'frame' | 'frameDesign'>) {
  return isDesignedFrame(edit.frame) || usesSolverLayout(edit);
}

export function solverTemplate(edit: Pick<DesignFrameSettings, 'frame' | 'frameDesign'>) {
  return usesSolverLayout(edit) ? frameLayoutPresets[edit.frame] : undefined;
}

export function withoutFrameRegionPositions(design: FrameDesign, frame: FrameKind): FrameDesign {
  if (!isSolverFrame(frame) || !design.regionPositions?.[frame]) return design;
  const regions = { ...design.regionPositions };
  delete regions[frame];
  const next = { ...design };
  if (Object.keys(regions).length) next.regionPositions = regions;
  else delete next.regionPositions;
  return next;
}

export function withoutPalettePosition(design: FrameDesign, frame: FrameKind): FrameDesign {
  const next = { ...design };
  if (design.palettePositions) {
    const positions = { ...design.palettePositions };
    if (frame !== 'none') delete positions[frame];
    if (Object.keys(positions).length) next.palettePositions = positions;
    else delete next.palettePositions;
  }
  return next;
}

export function withoutOverlayPositions(design: FrameDesign, frame: FrameKind): FrameDesign {
  const next = withoutPalettePosition(design, frame);
  if (design.socialPositions) {
    const positions = { ...design.socialPositions };
    if (isSocialFrame(frame)) delete positions[frame];
    if (Object.keys(positions).length) next.socialPositions = positions;
    else delete next.socialPositions;
  }
  return next;
}

export function setCaptureBlockPosition(design: FrameDesign, frame: FrameKind, point?: DecorationPoint): FrameDesign {
  if (frame === 'none') return design;
  if (point) return { ...design, captureBlockPositions: { ...design.captureBlockPositions, [frame]: point } };
  if (!design.captureBlockPositions?.[frame]) return design;
  const positions = { ...design.captureBlockPositions }, next = { ...design };
  delete positions[frame];
  if (Object.keys(positions).length) next.captureBlockPositions = positions;
  else delete next.captureBlockPositions;
  return next;
}

export function setCaptureBlockHeight(design: FrameDesign, frame: FrameKind, height?: number): FrameDesign {
  if (frame === 'none') return design;
  if (height !== undefined) return { ...design, captureBlockHeights: { ...design.captureBlockHeights, [frame]: height } };
  if (design.captureBlockHeights?.[frame] === undefined) return design;
  const heights = { ...design.captureBlockHeights }, next = { ...design };
  delete heights[frame];
  if (Object.keys(heights).length) next.captureBlockHeights = heights;
  else delete next.captureBlockHeights;
  return next;
}

export function hasV32FrameFields(design?: FrameDesign): boolean {
  if (!design) return false;
  const styles = Object.getOwnPropertyDescriptor(design, 'decorationStyles')?.value;
  return Object.hasOwn(design, 'captureBlockHeights') || (styles != null && Object.hasOwn(styles, 'lens'));
}

export function hasV33FrameFields(frame: unknown, design?: FrameDesign, captionSize?: number): boolean {
  if (isSocialFrame(frame) || (captionSize !== undefined && (captionSize < 75 || captionSize > 175))) return true;
  if (!design) return false;
  const field = (obj: object, key: string) => Object.getOwnPropertyDescriptor(obj, key)?.value;
  const expanded = (value: unknown) => typeof value === 'number' && (value < 50 || value > 200);
  const logos = field(design, 'explicitLogoSizePercent');
  return Object.hasOwn(design, 'palette')
    || ['moveGroups', 'footerHeights', 'captureBlockPositions', 'captureBlockHeights'].some(key => {
      const map = field(design, key);
      return map != null && socialFrames.some(id => Object.hasOwn(map, id));
    })
    || ['logoSize', 'logoSizePercent', 'basicLogoSizePercent'].some(key => expanded(field(design, key)))
    || (logos != null && Object.keys(logos).some(key => expanded(field(logos, key))))
    || someTextStyle(design, style => expanded(field(style, 'size')), true);
}

export function hasV34FrameFields(design?: FrameDesign): boolean {
  return !!design && (Object.hasOwn(design, 'palettePositions') || Object.hasOwn(design, 'socialPositions'));
}

export function hasV36FrameFields(design?: FrameDesign): boolean {
  return !!design && (Object.hasOwn(design, 'studio') || Object.hasOwn(design, 'frameMemory'));
}

export function hasV37FrameFields(design?: FrameDesign): boolean {
  const studio: unknown = design && Object.getOwnPropertyDescriptor(design, 'studio')?.value;
  if (!studio || typeof studio !== 'object') return false;
  const options: unknown = Object.getOwnPropertyDescriptor(studio, 'blurred-print')?.value;
  return !!options && typeof options === 'object' && Object.hasOwn(options, 'blurTextSizes');
}

export function setExplicitLogoSize(design: FrameDesign, frame: FrameKind, size?: number): FrameDesign {
  if (!isSolverFrame(frame)) return design;
  if (size !== undefined) return { ...design, explicitLogoSizePercent: { ...design.explicitLogoSizePercent, [frame]: size } };
  if (design.explicitLogoSizePercent?.[frame] === undefined) return design;
  const sizes = { ...design.explicitLogoSizePercent }, next = { ...design };
  delete sizes[frame];
  if (Object.keys(sizes).length) next.explicitLogoSizePercent = sizes;
  else delete next.explicitLogoSizePercent;
  return next;
}

export function frameLogoSize(edit: Pick<DesignFrameSettings, 'frame' | 'frameDesign'>) {
  const design = edit.frameDesign;
  const explicit = usesSolverLayout(edit) ? design?.explicitLogoSizePercent?.[edit.frame] : undefined;
  return explicit ?? ((edit.frame === 'white' || edit.frame === 'instant')
    ? design?.basicLogoSizePercent : design?.logoSizePercent ?? design?.logoSize) ?? 100;
}

export function withFrameLogoSize(edit: Pick<DesignFrameSettings, 'frame' | 'frameDesign'>, size: number): FrameDesign {
  if (usesSolverLayout(edit)) return setExplicitLogoSize(edit.frameDesign ?? {}, edit.frame, size);
  const key = edit.frame === 'white' || edit.frame === 'instant' ? 'basicLogoSizePercent' : 'logoSizePercent';
  return { ...edit.frameDesign, [key]: size };
}

export function hasV26FrameFields(frame: unknown, design: unknown) {
  if (frame === 'magazine') return true;
  if (!design || typeof design !== 'object') return false;
  const groups = Object.getOwnPropertyDescriptor(design, 'moveGroups')?.value;
  return Object.hasOwn(design, 'regionPositions') || (groups != null && Object.hasOwn(groups, 'magazine'));
}

export function hasV23Fields(design?: FrameDesign) {
  return !!design && (Object.hasOwn(design, 'filmCode') || slotLayoutFields.some(key => Object.hasOwn(design, key)));
}

export function hasV24Fields(design?: FrameDesign) {
  if (!design) return false;
  const positions = Object.getOwnPropertyDescriptor(design, 'decorationPositions')?.value;
  if (Object.hasOwn(design, 'moveGroups') || (positions != null && legacyTextPositions.some(key => Object.hasOwn(positions, key)))) return true;
  const logo = positions != null && Object.getOwnPropertyDescriptor(positions, 'logo')?.value;
  if (logo && Object.hasOwn(logo, 'keepReserve')) return true;
  const slots = Object.getOwnPropertyDescriptor(design, 'slotPositions')?.value;
  return !!slots && slotRoles.some(key => {
    const point = Object.getOwnPropertyDescriptor(slots, key)?.value;
    return point != null && Object.hasOwn(point, 'keepRowSize');
  });
}

function someTextStyle(design: Pick<FrameDesign, 'slotStyles' | 'footerLayout' | 'decorationStyles'> | undefined, matches: (style: SlotStyle) => boolean,
  includeDecorations = false): boolean {
  if (!design) return false;
  const slots = Object.getOwnPropertyDescriptor(design, 'slotStyles')?.value;
  const footer = Object.getOwnPropertyDescriptor(design, 'footerLayout')?.value;
  const styles = footer != null && Object.getOwnPropertyDescriptor(footer, 'styles')?.value;
  const maps = [slots, styles];
  if (includeDecorations) maps.push(Object.getOwnPropertyDescriptor(design, 'decorationStyles')?.value);
  return maps.some(map => map && typeof map === 'object' && Object.keys(map).some(role => {
    const style = Object.getOwnPropertyDescriptor(map, role)?.value;
    return style != null && matches(style);
  }));
}

export function hasFrameTextWeight(design?: Pick<FrameDesign, 'slotStyles' | 'footerLayout'>): boolean {
  return someTextStyle(design, style => Object.hasOwn(style, 'weight'));
}

export function hasV29FrameFields(design?: FrameDesign): boolean {
  return (!!design && Object.hasOwn(design, 'explicitLogoSizePercent')) || hasFrameTextColor(design);
}

export function hasFrameTextColor(design?: FrameDesign): boolean {
  return someTextStyle(design, style => Object.hasOwn(style, 'color'), true);
}

export function hasExtendedFrameSizes(design?: FrameDesign): boolean {
  if (!design) return false;
  return ['logoSize', 'logoSizePercent', 'basicLogoSizePercent'].some(key => {
    const size = Object.getOwnPropertyDescriptor(design, key)?.value;
    return typeof size === 'number' && size > 150;
  }) || someTextStyle(design, style => {
    const size = Object.getOwnPropertyDescriptor(style, 'size')?.value;
    return typeof size === 'number' && (size < 75 || size > 175);
  });
}

export function hasV27FrameFields(design?: FrameDesign, output?: unknown): boolean {
  return (!!design && Object.hasOwn(design, 'decorationStyles')) || hasExtendedFrameSizes(design)
    || (validFrameOutput(output, false) && hasFrameOutputColors(output));
}

export function activeFrameFooterHeight(edit: DesignFrameSettings): number | undefined {
  const { frame, frameDesign } = edit;
  return frame === 'none' || frame === 'magazine' ? undefined : frameDesign?.footerHeights?.[frame];
}

export function setFrameMoveGroup(design: FrameDesign, frame: FrameKind, members: readonly FooterElement[] | undefined): FrameDesign {
  if (frame === 'none') return design;
  if (members !== undefined) {
    const group = members.filter((member): member is MoveGroupElement => footerElements.some(element => element === member));
    return { ...design, moveGroups: { ...design.moveGroups, [frame]: group } };
  }
  if (!design.moveGroups || !Object.hasOwn(design.moveGroups, frame)) return design;
  const otherGroups = { ...design.moveGroups };
  delete otherGroups[frame];
  const result = { ...design };
  if (Object.keys(otherGroups).length) result.moveGroups = otherGroups;
  else delete result.moveGroups;
  return result;
}

export function footerHeightPatch(edit: DesignFrameSettings, value: number | undefined): Pick<DesignFrameSettings, 'frameDesign'> {
  const { frame } = edit;
  if (frame === 'none') return {};
  if (frame === 'magazine') return { frameDesign: edit.frameDesign };
  const frameDesign = { ...edit.frameDesign };
  const footerHeights = { ...frameDesign.footerHeights };
  if (value === undefined) {
    delete footerHeights[frame];
    if (frame === 'instant') delete frameDesign.instantFooterHeight;
  } else {
    if (!finiteRange(value, 0, 100)) throw new Error('하단 높이는 사진 짧은 변의 0~100%여야 합니다.');
    footerHeights[frame] = value;
  }
  if (Object.keys(footerHeights).length) frameDesign.footerHeights = footerHeights;
  else delete frameDesign.footerHeights;
  return { frameDesign };
}

export function supportsFrameMargins(frame: FrameKind) { return frame === 'white' || frame === 'instant' || frame === 'gallery'; }

export function validFrameMargins(value: unknown): value is FrameMargins {
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype
    || Reflect.ownKeys(value).length !== frameMarginSides.length) return false;
  return frameMarginSides.every(side => {
    const field = Object.getOwnPropertyDescriptor(value, side);
    return !!field?.enumerable && 'value' in field && typeof field.value === 'number'
      && Number.isFinite(field.value) && field.value >= 0 && field.value <= 40;
  });
}

export function frameMargins(edit: DesignFrameSettings): FrameMargins {
  if (edit.frameMargins !== undefined) {
    if (!validFrameMargins(edit.frameMargins)) throw new Error('네 변 여백은 사진 짧은 변의 0~40%여야 합니다.');
    if (supportsFrameMargins(edit.frame)) return edit.frameMargins;
  }
  const width = edit.frameWidth;
  const preset = solverTemplate(edit);
  if (preset) {
    const { marginsS } = preset;
    const percent = supportsFrameMargins(edit.frame) ? width / 6 * 100 : 100;
    return { top: marginsS.top * percent, right: marginsS.right * percent, bottom: marginsS.bottom * percent, left: marginsS.left * percent };
  }
  return { top: width, right: width, bottom: edit.frame === 'instant' || edit.frame === 'gallery' ? Math.round(width * 28) / 10 : width, left: width };
}

export const designNames: Record<DesignedFrame, string> = {
  'exif-bar': '하단 EXIF', 'split-signature': '좌우 시그니처', gallery: '전시형 시그니처',
  'instax-mini': 'instax mini', 'instax-square': 'instax SQUARE', 'instax-wide': 'instax WIDE', 'polaroid-classic': 'Polaroid 클래식',
  magazine: '잡지 표지', 'vertical-band': '세로 띠지', 'blurred-print': '흐린 배경 인화',
};
export const frameBackgrounds = { white: '#ffffff', black: '#151515', ivory: '#f4f0e6' } as const;
export const informationLabels: Record<InformationField, string> = {
  iso: 'ISO', focalLength: '초점거리', aperture: '조리개', shutter: '셔터 속도', date: '촬영 날짜', time: '촬영 시간', camera: '카메라', lens: '렌즈', film: '필름명',
};
export function isDesignedFrame(frame: string): frame is DesignedFrame { return (designedFrames as readonly string[]).includes(frame); }
export function isInstantFrame(frame: string): boolean { return frame.startsWith('instax-') || frame === 'polaroid-classic'; }

export const instantFitLabels = { photo: '사진에 맞춤', contain: '전체 보기', cover: '영역 채우기' } as const;

type LayoutField = typeof frameLayoutFields[number];
type OptionalDesignOption = LayoutField | 'palette' | 'palettePositions' | 'socialPositions' | typeof slotLayoutFields[number] | 'regionPositions' | 'explicitLogoSizePercent' | 'filmCode' | typeof frameDecorationFields[number] | 'decorationStyles' | 'footerLayout' | 'roundedCorners' | 'basicBackground' | 'captureBlock' | 'captureBlockPositions' | 'captureBlockHeights' | 'instantLogo' | 'instantFooterHeight' | 'footerHeights' | 'moveGroups' | 'studio' | 'frameMemory';
type DesignOptions = Required<Omit<FrameDesign, 'metadataOverrides' | 'acceptScannerExif' | 'basicCapture' | OptionalDesignOption>> & Pick<FrameDesign, OptionalDesignOption>;
export function designOptions(edit: DesignFrameSettings): DesignOptions {
  const hideCaptureDefaults = edit.frame === 'magazine' || isInstantFrame(edit.frame);
  const explicit = Object.fromEntries(Object.entries(edit.frameDesign ?? {}).filter(([, value]) => value !== undefined)) as FrameDesign;
  // Legacy basic layouts could store an inactive background from another frame.
  const background = edit.frame === 'white' || edit.frame === 'instant'
    ? explicit.basicBackground ?? (usesSolverLayout(edit) ? explicit.background : undefined) ?? 'ivory'
    : explicit.background ?? (edit.frame === 'vertical-band' ? 'ivory' : edit.frame === 'blurred-print' ? 'black' : 'white');
  return {
    textColor: 'auto', logo: hideCaptureDefaults || isSocialFrame(edit.frame) ? 'none' : 'auto', logoSize: 100,
    author: '', cameraLabel: '', layout: 'detailed', swapSides: false, separator: true,
    footerHeight: edit.frame === 'exif-bar' ? 8 : 12, fit: 'contain', positionX: .5, positionY: .5,
    focalLength: 'actual', dateStyle: 'slashes', fields: hideCaptureDefaults ? [] : isSocialFrame(edit.frame) ? ['camera', 'film'] : edit.frame === 'gallery' ? ['camera', 'lens'] : [...defaultInformationFields],
    ...explicit, background,
  };
}

export function frameBackgroundColor(edit: DesignFrameSettings) {
  return studioOptions(edit).paperColor ?? frameBackgrounds[edit.frame === 'none' ? 'ivory' : designOptions(edit).background];
}

export function frameTextColor(frame: FrameKind, { textColor, background }: Pick<DesignOptions, 'textColor' | 'background'>) {
  if (textColor !== 'auto') return textColor;
  if (frame === 'magazine' || frame === 'blurred-print') return '#ffffff';
  if (background === 'black') return '#f4f4f4';
  return frame === 'white' || frame === 'instant' ? '#49483f' : '#202020';
}

export function inheritedFrameTextColor(edit: DesignFrameSettings) {
  const paper = studioOptions(edit).paperColor;
  if (paper) {
    const { textColor } = designOptions(edit);
    if (textColor !== 'auto') return textColor;
    const linear = (channel: number) => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
    const rgb = [1, 3, 5].map(start => linear(Number.parseInt(paper.slice(start, start + 2), 16) / 255));
    const luminance = .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2] + .05;
    return luminance / (linear(0x20 / 255) + .05) >= 1.05 / luminance ? '#202020' : '#ffffff';
  }
  // Basic frames saved before the color picker used fixed ink, even with another frame's text color stored.
  return !usesFramePlan(edit) && edit.frameDesign?.basicBackground === undefined
    ? '#49483f' : frameTextColor(edit.frame, designOptions(edit));
}

export function isFrameTextHexColor(value: unknown): value is string {
  return typeof value === 'string' && value.length === 7 && /^#[0-9a-f]{6}$/i.test(value);
}

const footerBlocks = ['capture', 'caption', 'author', 'logo', ...independentCaptureBlocks] as const satisfies readonly FooterPosition[];
const footerTexts = ['camera', 'film', 'lens', 'settings', 'dateTime', 'caption', 'author'] as const satisfies readonly FooterText[];
const footerElements = [...footerTexts, 'filmCode', 'logo'] as const satisfies readonly MoveGroupElement[];
function validFooterFields(value: unknown, keys: readonly string[], validate: (entry: unknown, key: string) => boolean, required = false): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) return false;
  const ownKeys = Reflect.ownKeys(value);
  return (!required || ownKeys.length === keys.length) && ownKeys.every(key => {
    if (typeof key !== 'string' || !keys.includes(key)) return false;
    const descriptor = Object.getOwnPropertyDescriptor(value, key)!;
    return descriptor.enumerable && 'value' in descriptor && validate(descriptor.value, key);
  });
}

const finiteRange = (value: unknown, min: number, max: number) =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

export function validFooterHeights(value: unknown): value is FooterHeights {
  return validFooterFields(value, framesWithFooters, height => finiteRange(height, 0, 100))
    && Reflect.ownKeys(value as object).length > 0;
}

export function validExplicitLogoSizes(value: unknown): value is NonNullable<FrameDesign['explicitLogoSizePercent']> {
  return validFooterFields(value, Object.keys(frameLayoutPresets), n => finiteRange(n, frameStyleSizeMin, frameStyleSizeMax))
    && Reflect.ownKeys(value as object).length > 0;
}

function validPosition(value: unknown): boolean {
  return validFooterFields(value, ['x', 'y'], coordinate => finiteRange(coordinate, 0, 1), true);
}

export function validPalettePositions(value: unknown): value is NonNullable<FrameDesign['palettePositions']> {
  return validFooterFields(value, framesWithMoveGroups, validPosition) && Reflect.ownKeys(value as object).length > 0;
}

export function validSocialPositions(value: unknown): value is NonNullable<FrameDesign['socialPositions']> {
  return validFooterFields(value, socialFrames, positions =>
    validFooterFields(positions, socialSlotRoles, validPosition) && Reflect.ownKeys(positions as object).length > 0)
    && Reflect.ownKeys(value as object).length > 0;
}

export function validCaptureBlockPositions(value: unknown): value is NonNullable<FrameDesign['captureBlockPositions']> {
  return validFooterFields(value, framesWithMoveGroups, validPosition) && Reflect.ownKeys(value as object).length > 0;
}

export function validCaptureBlockHeights(value: unknown): value is NonNullable<FrameDesign['captureBlockHeights']> {
  return validFooterFields(value, framesWithMoveGroups, height => finiteRange(height, 10, 100))
    && Reflect.ownKeys(value as object).length > 0;
}

export function validFrameRegionPositions(value: unknown): value is FrameRegionPositions {
  return validFooterFields(value, Object.keys(frameLayoutPresets), positions =>
    validFooterFields(positions, slotRoles, validPosition) && Reflect.ownKeys(positions as object).length > 0)
    && Reflect.ownKeys(value as object).length > 0;
}

function validMarkedPosition(value: unknown, marker: 'keepRowSize' | 'keepReserve'): boolean {
  if (!value || typeof value !== 'object' || !Object.hasOwn(value, marker)) return validPosition(value);
  return validFooterFields(value, ['x', 'y', marker], (entry, key) =>
    key === marker ? entry === true : finiteRange(entry, 0, 1), true);
}

function validDecorationPositions(value: unknown): value is DecorationPositions {
  return validFooterFields(value, [...decorationTextRoles, 'logo'], (point, role) =>
    role === 'logo' ? validMarkedPosition(point, 'keepReserve') : validPosition(point))
    && Reflect.ownKeys(value as object).length > 0;
}

function validSelection(value: unknown, allowed: readonly unknown[]): boolean {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype
    || value.length > allowed.length || Reflect.ownKeys(value).length !== value.length + 1) return false;
  const selected = new Set<unknown>();
  for (let i = 0; i < value.length; i++) {
    const field = Object.getOwnPropertyDescriptor(value, i);
    if (!field?.enumerable || !('value' in field) || !allowed.includes(field.value) || selected.has(field.value)) return false;
    selected.add(field.value);
  }
  return true;
}

export function validStudioMap(value: unknown): value is NonNullable<FrameDesign['studio']> {
  return validFooterFields(value, framesWithMoveGroups, validStudioOptions) && Object.keys(value as object).length > 0;
}

function validFrameMemory(value: unknown): value is NonNullable<FrameDesign['frameMemory']> {
  const keys = ['frameWidth', 'frameMargins', ...rememberedFrameTextFields, 'design'];
  return validFooterFields(value, framesWithMoveGroups, entry =>
    validFooterFields(entry, keys, (field, key) => {
      if (key === 'frameWidth') return finiteRange(field, 2, 14);
      if (key === 'frameMargins') return validFrameMargins(field);
      if (key === 'captionFont') return validCaptionFont(field);
      if (key === 'captionSize') return finiteRange(field, frameStyleSizeMin, frameStyleSizeMax);
      if (key === 'captionAlign') return field === 'left' || field === 'center' || field === 'right';
      if (key === 'captureFields') return validSelection(field, ['date', 'camera', 'lens', 'settings']);
      return validFooterFields(field, rememberedFrameDesignFields, v => v !== undefined)
        && Object.keys(field as object).length > 0 && validFrameDesign(field);
    }) && Object.keys(entry as object).length > 0) && Object.keys(value as object).length > 0;
}

export function validMoveGroups(value: unknown): value is MoveGroups {
  return validFooterFields(value, framesWithMoveGroups, group => validSelection(group, footerElements));
}

export function hasIndependentCaptureLayout(layout: unknown): boolean {
  if (!layout || typeof layout !== 'object') return false;
  if (Object.hasOwn(layout, 'cameraFilmLinked')) return true;
  const positions = Object.getOwnPropertyDescriptor(layout, 'positions')?.value;
  return !!positions && typeof positions === 'object' && independentCaptureBlocks.some(block => Object.hasOwn(positions, block));
}

function validSlotStyle(value: unknown): value is SlotStyle {
  return validFooterFields(value, ['font', 'size', 'weight', 'color'], (entry, key) => {
    if (key === 'color') return isFrameTextHexColor(entry);
    if (key === 'font') return validCaptionFont(entry);
    if (key === 'size') return finiteRange(entry, frameStyleSizeMin, frameStyleSizeMax);
    return entry === 400 || entry === 700;
  });
}

export function validFooterLayout(value: unknown): value is FooterLayout {
  return validFooterFields(value, ['base', 'cameraFilmLinked', 'positions', 'styles'], (entries, key) => {
    if (key === 'base') return entries === 'template';
    if (key === 'cameraFilmLinked') return entries === true;
    return key === 'positions'
      ? validFooterFields(entries, footerBlocks, validPosition)
      : validFooterFields(entries, footerTexts, validSlotStyle);
  });
}

/** These constraints are also used at the workspace trust boundary; never accept URLs as logos. */
export function validFrameDesign(value: unknown, allowMetadata = true, allowLayout = true): value is FrameDesign {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) return false;
  const object = value as Record<string, unknown>;
  const backgrounds = Object.keys(frameBackgrounds);
  const choices: Record<string, readonly string[]> = {
    palette: ['strip', 'chips'],
    background: backgrounds, basicBackground: backgrounds, logo: ['auto', 'none', ...logoBrands], layout: ['compact', 'detailed'],
    instantLogo: ['auto', ...logoBrands], whiteLogo: ['auto', ...logoBrands],
    fit: Object.keys(instantFitLabels), focalLength: ['actual', 'equivalent'], dateStyle: ['dots', 'slashes'],
  };
  const logoRange: [number, number] = [frameStyleSizeMin, frameStyleSizeMax];
  const ranges: Record<string, [number, number]> = {
    logoSize: logoRange, footerHeight: [6, 24], positionX: [0, 1], positionY: [0, 1],
    ...(allowLayout ? { basicLogoSizePercent: logoRange, logoSizePercent: logoRange, textPositionX: [0, 1], textPositionY: [0, 1], logoPositionX: [0, 1], logoPositionY: [0, 1] } : {}),
  };
  const allowed = [...Object.keys(choices), ...Object.keys(ranges), 'author', 'cameraLabel', 'swapSides', 'separator', 'textColor', 'fields',
    ...(allowLayout ? ['footerLayout', 'decorationPositions', 'decorationStyles', 'instantFooterHeight', 'footerHeights', 'moveGroups', ...slotLayoutFields, 'regionPositions', 'explicitLogoSizePercent', 'filmCode', 'captureBlock', 'captureBlockPositions', 'captureBlockHeights', 'palettePositions', 'socialPositions', 'studio', 'frameMemory'] : []), 'roundedCorners',
    ...(allowMetadata ? ['metadataOverrides', 'acceptScannerExif', 'basicCapture'] : [])];
  for (const key of Reflect.ownKeys(object)) {
    if (typeof key !== 'string' || !allowed.includes(key)) return false;
    const descriptor = Object.getOwnPropertyDescriptor(object, key)!;
    if (!descriptor.enumerable || !('value' in descriptor)) return false;
    const entry: unknown = descriptor.value;
    if (key === 'studio') { if (!validStudioMap(entry)) return false; continue; }
    if (key === 'frameMemory') { if (!validFrameMemory(entry)) return false; continue; }
    if (key === 'layoutRevision') { if (entry !== 1) return false; continue; }
    if (key === 'filmCode') {
      if (!validFooterFields(entry, ['stock_code', 'frame_number', 'user_override_visible'], (v, name) =>
        name === 'user_override_visible' ? v === null || typeof v === 'boolean' : validFilmToken(v), true)) return false;
      continue;
    }
    if (key === 'slotPositions') {
      if (!validFooterFields(entry, slotRoles, point => validMarkedPosition(point, 'keepRowSize'))) return false;
      continue;
    }
    if (key === 'regionPositions') { if (!validFrameRegionPositions(entry)) return false; continue; }
    if (key === 'palettePositions') { if (!validPalettePositions(entry)) return false; continue; }
    if (key === 'socialPositions') { if (!validSocialPositions(entry)) return false; continue; }
    if (key === 'captureBlockPositions') { if (!validCaptureBlockPositions(entry)) return false; continue; }
    if (key === 'captureBlockHeights') { if (!validCaptureBlockHeights(entry)) return false; continue; }
    if (key === 'explicitLogoSizePercent') { if (!validExplicitLogoSizes(entry)) return false; continue; }
    if (key === 'slotStyles') {
      if (!validFooterFields(entry, slotTextRoles, validSlotStyle)) return false;
      continue;
    }
    if (key === 'metadataOverrides') { if (!validMetadataOverrides(entry)) return false; continue; }
    if (key === 'footerLayout') { if (!validFooterLayout(entry)) return false; continue; }
    if (key === 'decorationPositions') { if (!validDecorationPositions(entry)) return false; continue; }
    if (key === 'decorationStyles') {
      if (!validFooterFields(entry, [...decorationTextRoles, 'lens'], style => validSlotStyle(style) && Object.keys(style).length > 0)
        || !Object.keys(entry as object).length) return false;
      continue;
    }
    if (key === 'instantFooterHeight') { if (!finiteRange(entry, 0, 40)) return false; continue; }
    if (key === 'footerHeights') { if (!validFooterHeights(entry)) return false; continue; }
    if (key === 'moveGroups') { if (!validMoveGroups(entry)) return false; continue; }
    if (key === 'acceptScannerExif' || key === 'basicCapture' || key === 'roundedCorners' || key === 'captureBlock') { if (entry !== true) return false; continue; }
    if (entry === undefined && key !== 'instantLogo' && key !== 'whiteLogo' && key !== 'basicLogoSizePercent') continue;
    if ((key === 'logo' || key === 'instantLogo' || key === 'whiteLogo') && validLocalLogo(entry)) continue;
    if (Object.hasOwn(choices, key)) { if (typeof entry !== 'string' || !choices[key].includes(entry)) return false; }
    else if (Object.hasOwn(ranges, key)) { if (typeof entry !== 'number' || !Number.isFinite(entry) || entry < ranges[key][0] || entry > ranges[key][1]) return false; }
    else if (key === 'author' || key === 'cameraLabel') { if (typeof entry !== 'string' || entry.length > (key === 'author' ? 60 : 100) || /[\p{Cc}\p{Cf}]/u.test(entry)) return false; }
    else if (key === 'swapSides' || key === 'separator') { if (typeof entry !== 'boolean') return false; }
    else if (key === 'textColor') { if (typeof entry !== 'string' || (entry !== 'auto' && !/^#[0-9a-f]{6}$/i.test(entry))) return false; }
    else if (key === 'fields') {
      if (!validSelection(entry, allowMetadata ? informationFields : defaultInformationFields)) return false;
    } else return false;
  }
  return true;
}
