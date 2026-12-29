import type { CaptureMetadata } from './captureMetadata';
import { frameContent } from './frame-ui/content.ts';
import { frameCaptureMetadata } from './frame-ui/metadataOverrides.ts';
import type { DesignFrameSettings } from './frame-ui/settings';
import type { FooterText } from './frame-ui/previewCapture';

export type CaptureField = 'date' | 'camera' | 'lens' | 'settings';
export type CaptionPreset = 'sans' | 'serif' | 'mono';
const windowsFontPrefix = 'windows:';
export type WindowsCaptionFont = `${typeof windowsFontPrefix}${string}`;
export type CaptionFont = CaptionPreset | WindowsCaptionFont;
export type CaptionAlign = 'left' | 'center' | 'right';
export type FrameTextSettings = {
  caption: string;
  captionFont?: CaptionFont;
  captionSize?: number;
  captionAlign?: CaptionAlign;
  captureFields?: CaptureField[];
  filmName?: string;
};

export const captionFonts: Record<CaptionPreset, { label: string; family: string }> = {
  sans: { label: '고딕', family: 'system-ui, sans-serif' },
  serif: { label: '명조', family: 'Georgia, Batang, serif' },
  mono: { label: '타자기', family: 'Consolas, "Courier New", monospace' },
};

export const frameStyleSizeMin = 10;
export const frameStyleSizeMax = 400;

export function clampFrameStyleSize(size: number) {
  return Number.isFinite(size) ? Math.max(frameStyleSizeMin, Math.min(frameStyleSizeMax, size)) : 100;
}

export function windowsCaptionFont(family: string): WindowsCaptionFont | undefined {
  if (!family || family.length > 255 || family !== family.trim() || /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(family)) return;
  return `${windowsFontPrefix}${family}`;
}

export function windowsCaptionFontName(font: unknown): string | undefined {
  if (typeof font !== 'string' || !font.startsWith(windowsFontPrefix)) return;
  const family = font.slice(windowsFontPrefix.length);
  if (windowsCaptionFont(family)) return family;
}

export function validCaptionFont(value: unknown, allowWindows = true): value is CaptionFont {
  return typeof value === 'string' && (Object.hasOwn(captionFonts, value) || (allowWindows && !!windowsCaptionFontName(value)));
}

export function captionFontFamily(font?: CaptionFont): string {
  if (font === 'serif' || font === 'mono') return captionFonts[font].family;
  const name = windowsCaptionFontName(font);
  // One quoted CSS family keeps commas, quotes and backslashes literal.
  return name ? `${JSON.stringify(name)}, ${captionFonts.sans.family}` : captionFonts.sans.family;
}

export const captureFields: { key: CaptureField; label: string }[] = [
  { key: 'date', label: '촬영 날짜' }, { key: 'camera', label: '카메라' },
  { key: 'lens', label: '렌즈' }, { key: 'settings', label: '촬영 설정' },
];

export function frameTextRow(content: Partial<Record<FooterText, string | undefined>>, ids: FooterText[]) {
  let text = '';
  const parts = [];
  for (const id of ids) {
    const value = content[id];
    if (!value) continue;
    if (text) text += ' · ';
    parts.push({ id, text: value, start: text.length });
    text += value;
  }
  return { text, parts };
}

export function frameTextLayout(edit: FrameTextSettings & Partial<Pick<DesignFrameSettings, 'frame' | 'frameWidth' | 'frameDesign'>>,
  metadata: CaptureMetadata | undefined, shortEdge: number) {
  metadata = frameCaptureMetadata(edit.frameDesign?.acceptScannerExif, metadata);
  const selected = edit.captureFields ?? [];
  const value = (key: CaptureField) => selected.includes(key) ? metadata?.[key] : undefined;
  const size = shortEdge * 0.028 * clampFrameStyleSize(edit.captionSize ?? 100) / 100;
  const content = edit.frameDesign?.basicCapture && edit.frame && edit.frameWidth !== undefined
    ? frameContent({ ...edit, frame: edit.frame, frameWidth: edit.frameWidth }, metadata)
    : { caption: edit.caption.trim(), dateTime: value('date'), camera: value('camera'), lens: value('lens'),
      settings: value('settings'), film: edit.filmName?.trim() };
  const rows = [
    { ...frameTextRow(content, ['caption']), size },
    { ...frameTextRow(content, ['author']), size: size * 0.85 },
    { ...frameTextRow(content, ['dateTime', 'camera']), size: size * 0.75 },
    { ...frameTextRow(content, ['lens', 'settings', 'film']), size: size * 0.75 },
  ];
  const lines = rows.filter(line => line.text).map(line => ({ ...line, height: line.size * 1.6 }));
  return { lines, height: lines.reduce((height, line) => height + line.height, 0) };
}
