import type { DesignFrameSettings, FrameDesign } from './settings';
import type { FooterText } from './previewCapture';

type Frame = Pick<DesignFrameSettings, 'frame' | 'frameDesign'>;
type Rules = Readonly<Record<string, (x: unknown) => boolean>>;
const range = (min: number, max: number) => (x: unknown) =>
  typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max;
const size = range(10, 400);
const flag = (x: unknown) => typeof x === 'boolean';
const color = (x: unknown) => typeof x === 'string' && /^#[a-fA-F0-9]{6}$/.test(x);
const choice = (...values: string[]) => (x: unknown) => typeof x === 'string' && values.includes(x);

export type StudioOptions = {
  paletteSize?: number; paletteCount?: number; paletteGap?: number;
  paletteDirection?: 'horizontal' | 'vertical'; paletteShape?: 'square' | 'rounded' | 'circle';
  blur?: number; brightness?: number; saturation?: number;
  blurTextSizes?: Partial<Record<FooterText, number>>;
  marginTop?: number; marginRight?: number; marginBottom?: number; marginLeft?: number;
  blurBlock?: boolean; autoInk?: boolean; shadow?: boolean;
  borderWidth?: number; borderColor?: string; radius?: number; paperColor?: string;
  bandSide?: 'left' | 'right'; bandWidth?: number;
  accentPosition?: 'top' | 'middle' | 'bottom'; accentWidth?: number; accentHeight?: number;
  accentColor?: string; accentTextColor?: string; showAccent?: boolean;
  titleDirection?: 'stack' | 'clockwise' | 'counterclockwise'; infoDirection?: 'down' | 'up';
  bandLine?: 'none' | 'vertical' | 'horizontal'; bandLogo?: 'top' | 'bottom' | 'free';
  signature?: 'line' | 'split' | 'center' | 'double' | 'free'; flip?: boolean; logoGap?: number;
  divider?: boolean; dividerColor?: string; dividerWidth?: number; dividerLength?: number;
  printAlign?: 'left' | 'center' | 'right';
  coverTitleMode?: 'linked' | 'separate'; subtitleX?: number; subtitleY?: number;
  subtitle?: string; subtitleSize?: number; headingSize?: number; coverMargin?: number; coverInfoLine?: boolean;
};

function validFields(value: unknown, rules: Rules): value is object {
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) return false;
  const keys = Reflect.ownKeys(value);
  return keys.length > 0 && keys.every(key => {
    if (typeof key !== 'string' || !Object.hasOwn(rules, key)) return false;
    const descriptor = Object.getOwnPropertyDescriptor(value, key)!;
    return descriptor.enumerable && 'value' in descriptor && rules[key](descriptor.value);
  });
}

const blurTextSizeRules = {
  camera: size, lens: size, film: size, author: size, caption: size, dateTime: size, settings: size,
} satisfies Record<FooterText, Rules[string]>;

const margin = range(0, 60);
const rules = {
  coverTitleMode: choice('linked', 'separate'), subtitleX: range(0, 100), subtitleY: range(0, 100),
  paletteSize: size, paletteCount: (x: unknown) => Number.isInteger(x) && range(3, 7)(x), paletteGap: range(0, 100),
  paletteDirection: choice('horizontal', 'vertical'), paletteShape: choice('square', 'rounded', 'circle'),
  blur: range(0, 100), brightness: range(0, 200), saturation: range(0, 200),
  blurTextSizes: (x: unknown) => validFields(x, blurTextSizeRules),
  marginTop: margin, marginRight: margin, marginBottom: margin, marginLeft: margin,
  blurBlock: flag, autoInk: flag, shadow: flag, borderWidth: range(0, 40), borderColor: color,
  radius: range(0, 20), paperColor: color,
  bandSide: choice('left', 'right'), bandWidth: range(8, 60),
  accentPosition: choice('top', 'middle', 'bottom'), accentWidth: range(10, 100), accentHeight: range(0, 80),
  accentColor: color, accentTextColor: color, showAccent: flag,
  titleDirection: choice('stack', 'clockwise', 'counterclockwise'), infoDirection: choice('down', 'up'),
  bandLine: choice('none', 'vertical', 'horizontal'), bandLogo: choice('top', 'bottom', 'free'),
  signature: choice('line', 'split', 'center', 'double', 'free'), flip: flag, logoGap: range(0, 100),
  divider: flag, dividerColor: color, dividerWidth: range(1, 12), dividerLength: range(10, 100),
  printAlign: choice('left', 'center', 'right'), subtitleSize: size, headingSize: size, coverMargin: margin, coverInfoLine: flag,
  subtitle: (x: unknown) => typeof x === 'string' && x.length <= 120 && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(x),
} satisfies Record<keyof StudioOptions, Rules[string]>;

export function validStudioOptions(value: unknown, frame?: string): value is StudioOptions {
  return validFields(value, rules)
    && (frame === undefined || frame === 'magazine' ||
      !['coverTitleMode', 'subtitleX', 'subtitleY'].some(key => Object.hasOwn(value, key)))
    && (frame === undefined || frame === 'blurred-print' || !Object.hasOwn(value, 'blurTextSizes'))
    && (frame === undefined || frame === 'magazine' || !Object.hasOwn(value, 'coverInfoLine'));
}

export function studioOptions(edit: Frame): StudioOptions {
  return (edit.frame !== 'none' && edit.frameDesign?.studio?.[edit.frame]) || {};
}

export function resetStudio(edit: Frame): FrameDesign | undefined {
  // The cover text belongs to the photo even when all its formatting is reset.
  const subtitle = edit.frame === 'magazine' ? studioOptions(edit).subtitle : undefined;
  return replaceStudioOptions(edit, subtitle === undefined ? undefined : { subtitle });
}

export function resetCoverPositions(edit: Frame): Pick<DesignFrameSettings, 'frameDesign'> {
  if (edit.frame !== 'magazine') return { frameDesign: edit.frameDesign };
  const patch = studioPatch(edit, { coverTitleMode: undefined, subtitleX: undefined, subtitleY: undefined });
  const design = patch.frameDesign;
  if (!design?.regionPositions?.magazine?.caption) return patch;
  const { regionPositions, ...rest } = design;
  const regions = { ...regionPositions };
  const cover = { ...regions.magazine };
  delete cover.caption;
  if (Object.keys(cover).length) regions.magazine = cover;
  else delete regions.magazine;
  if (Object.keys(regions).length) return { frameDesign: { ...rest, regionPositions: regions } };
  return { frameDesign: Object.keys(rest).length ? rest : undefined };
}

function replaceStudioOptions(edit: Frame, options?: StudioOptions): FrameDesign | undefined {
  if (edit.frame === 'none' || (!options && !edit.frameDesign?.studio?.[edit.frame])) return edit.frameDesign;
  const { studio, ...rest } = edit.frameDesign ?? {};
  const remaining = { ...studio };
  if (options) remaining[edit.frame] = options;
  else delete remaining[edit.frame];
  if (Object.keys(remaining).length) return { ...rest, studio: remaining };
  return Object.keys(rest).length ? rest : undefined;
}

export function studioPatch(edit: Frame, changes: Partial<StudioOptions>): Pick<DesignFrameSettings, 'frameDesign'> {
  const sizes = Object.getOwnPropertyDescriptor(changes, 'blurTextSizes');
  if (sizes && (edit.frame !== 'blurred-print' || !sizes.enumerable || !('value' in sizes))) {
    throw new Error('프레임 세부 옵션의 범위를 확인해 주세요.');
  }
  if (edit.frame === 'none') return { frameDesign: edit.frameDesign };
  const values = { ...studioOptions(edit), ...changes };
  for (const key of Object.keys(values) as (keyof StudioOptions)[]) if (values[key] === undefined) delete values[key];
  if (!Object.keys(values).length) return { frameDesign: replaceStudioOptions(edit) };
  if (!validStudioOptions(values, edit.frame)) throw new Error('프레임 세부 옵션의 범위를 확인해 주세요.');
  return { frameDesign: replaceStudioOptions(edit, values) };
}
