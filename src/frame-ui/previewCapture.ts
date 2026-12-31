import { captureBlockRoles } from './captureBlockLayout.ts';
import type { CaptureBlockFitLimit } from './captureBlockLayout.ts';
import { slotRole } from './footerSnap.ts';
import type { FooterRect } from './footerSnap.ts';
import type { CaptionFont } from '../frameText.ts';
import { photoPalette } from './photoTones.ts';
import type { DesignFrameSettings } from './settings.ts';

export type FooterBlock = 'capture' | 'camera' | 'film' | 'captureDetails' | 'caption' | 'author' | 'logo';
export type FooterText = 'camera' | 'film' | 'lens' | 'settings' | 'dateTime' | 'caption' | 'author';
export type FooterElement = FooterText | 'filmCode' | 'logo' | 'palette';
type CoverContrast = {
  currentRatio: number;
  recommendation?: { color: '#000000' | '#ffffff'; ratio: number };
};
export type FooterPreview = {
  hasSubtitle?: true;
  bounds: FooterRect;
  blurContrast?: CoverContrast & { key: string; background: string; weakest: FooterText };
  captureBlock?: true;
  captureBlockBounds?: FooterRect;
  captureBlockArea?: FooterRect;
  captureBlockFitLimit?: CaptureBlockFitLimit;
  region?: { bounds: FooterRect };
  photoBounds?: FooterRect;
  elements: { id: FooterElement; block: FooterBlock | 'palette'; text: string; box: FooterRect; slot?: FooterRect; baseline?: number;
    textStyle?: { font?: CaptionFont; weight: number; coverContrast?: CoverContrast | null; blurRatio?: number }; sizeFitted?: true; fittedSize?: number }[];
};

export type FramePreviewCapture = {
  image?: string;
  accentColors?: string[];
  lines: { text: string; align: string }[];
  logo?: string;
  error?: string;
  footerOverflow?: boolean;
  footerHeightPercent?: number;
  minFooterHeightPercent?: number;
  footerLayout?: FooterPreview;
};

export function fittedCaptureElements(preview?: FooterPreview) {
  return preview?.captureBlock ? preview.elements.filter(({ id, sizeFitted }) =>
    sizeFitted && captureBlockRoles.some(role => role === slotRole(id))) : [];
}

export function fittedPercentLabel(percent: number) {
  const rounded = Math.round(percent * 10) / 10;
  return percent > 0 && rounded === 0 ? '<0.1%' : `${rounded}%`;
}

export function visiblePhotoBounds(frame: Pick<FooterRect, 'width' | 'height'>, draw: FooterRect, clip = draw): FooterRect | undefined {
  const left = Math.max(0, draw.x, clip.x);
  const top = Math.max(0, draw.y, clip.y);
  const right = Math.min(frame.width, draw.x + draw.width, clip.x + clip.width);
  const bottom = Math.min(frame.height, draw.y + draw.height, clip.y + clip.height);
  if (right <= left || bottom <= top) return;
  return { x: left / frame.width, y: top / frame.height, width: (right - left) / frame.width, height: (bottom - top) / frame.height };
}

const linearSrgb = Array.from({ length: 256 }, (_, byte) => {
  const channel = byte / 255;
  return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
});

function luminance(r: number, g: number, b: number) {
  return .2126 * linearSrgb[r] + .7152 * linearSrgb[g] + .0722 * linearSrgb[b];
}

/** Read the composited preview below the clipped text lines, before decorations are painted. */
function sampleContrast(ctx: CanvasRenderingContext2D, lines: readonly FooterRect[], color: string) {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return null;
  const [r, g, b] = [1, 3, 5].map(start => Number.parseInt(color.slice(start, start + 2), 16));
  const current = luminance(r, g, b);
  const samples: number[] = [];
  const colors: number[] = [];
  try {
    // The compositor uses only translation and density scaling. Canvas readback takes device pixels.
    const { a, d, e, f } = ctx.getTransform();
    for (const line of lines) {
      if (line.width <= 0 || line.height <= 0) continue;
      const x = Math.max(0, Math.floor(a * line.x + e));
      const y = Math.max(0, Math.floor(d * line.y + f));
      const width = Math.min(ctx.canvas.width, Math.ceil(a * (line.x + line.width) + e)) - x;
      const height = Math.min(ctx.canvas.height, Math.ceil(d * (line.y + line.height) + f)) - y;
      if (width <= 0 || height <= 0) continue;
      const { data } = ctx.getImageData(x, y, width, height);
      const columns = Math.min(width, 48), rows = Math.min(height, 16);
      for (let row = 0; row < rows; row++) {
        const sampleY = Math.floor((row + .5) * height / rows);
        for (let column = 0; column < columns; column++) {
          const offset = 4 * (sampleY * width + Math.floor((column + .5) * width / columns));
          if (data[offset + 3] !== 255) continue;
          samples.push(luminance(data[offset], data[offset + 1], data[offset + 2]));
          colors.push((data[offset] << 16) | (data[offset + 1] << 8) | data[offset + 2]);
        }
      }
    }
  } catch {
    // Readback failure should leave the preview and its edit controls usable.
    return null;
  }
  if (!samples.length) return null;

  // Score low-contrast patches without letting a few isolated pixels decide the result.
  const ratio = (foreground: number, background: number) =>
    (Math.max(foreground, background) + .05) / (Math.min(foreground, background) + .05);
  function lowContrastRatio(foreground: number) {
    const ratios = samples.map(background => ratio(foreground, background));
    ratios.sort((a, b) => a - b);
    return ratios[Math.floor((ratios.length - 1) * .1)];
  }
  const currentRatio = lowContrastRatio(current);
  const index = samples.findIndex(value => ratio(current, value) === currentRatio);
  return { currentRatio, black: lowContrastRatio(0), white: lowContrastRatio(1),
    background: '#' + colors[index].toString(16).padStart(6, '0') };
}

function compareInk(currentRatio: number, black: number, white: number): CoverContrast {
  const ratio = Math.max(black, white);
  return ratio > currentRatio
    ? { currentRatio, recommendation: { ratio, color: black >= white ? '#000000' : '#ffffff' } }
    : { currentRatio };
}

export function captureCoverContrast(ctx: CanvasRenderingContext2D, lines: readonly FooterRect[], color: string): CoverContrast | null {
  const sample = sampleContrast(ctx, lines, color);
  return sample && compareInk(sample.currentRatio, sample.black, sample.white);
}

// The panel can keep the preceding preview visible while the next frame is rendering.
export function blurContrastKey(edit: DesignFrameSettings) {
  return JSON.stringify([edit.frameDesign, edit.frameOutput, edit.frameMargins, edit.frameWidth,
    edit.caption, edit.captionFont, edit.captionSize, edit.captionAlign, edit.captureFields, edit.filmName]);
}

export function captureBlurContrast(ctx: CanvasRenderingContext2D, layout: FooterPreview, edit: DesignFrameSettings,
  fields: readonly { id: FooterText; box: FooterRect; weight: number; element: FooterPreview['elements'][number] }[], ink: string) {
  if (!fields.length) return;
  // One shared ink. A long, easy-to-read caption must not mask a short, unreadable credit.
  const results = [];
  for (const field of fields) {
    const sample = sampleContrast(ctx, [field.box], ink);
    if (!sample) return;
    results.push({ ...field, ...sample });
  }
  const worst = results.reduce((a, b) => a.currentRatio <= b.currentRatio ? a : b);
  const black = Math.min(...results.map(item => item.black));
  const white = Math.min(...results.map(item => item.white));
  layout.blurContrast = { key: blurContrastKey(edit), weakest: worst.id, background: worst.background,
    ...compareInk(worst.currentRatio, black, white) };
  for (const { element, weight, currentRatio } of results) element.textStyle = { weight, blurRatio: currentRatio };
}

/** Capture the already rendered photo, before any frame can cover it. */
export function captureFramePhoto(capture: FramePreviewCapture | undefined, source: HTMLCanvasElement,
  x = 0, y = 0, width = source.width, height = source.height, sampleColors = false) {
  if (!capture) return;
  const canvas = document.createElement('canvas');
  try {
    const scale = Math.min(1, 256 / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext('2d');
    if (!context) return;
    context.imageSmoothingQuality = 'high';
    context.drawImage(source, x, y, width, height, 0, 0, canvas.width, canvas.height);
    capture.image = canvas.toDataURL('image/jpeg', .88);
    if (sampleColors) {
      const samples = context.getImageData(0, 0, canvas.width, canvas.height).data;
      capture.accentColors = photoPalette({ width: canvas.width, height: canvas.height, samples })
        .map(rgb => '#' + rgb.map(byte => byte.toString(16).padStart(2, '0')).join(''));
    }
  } catch {
    // A thumbnail failure must not interrupt the main preview.
  } finally { canvas.width = canvas.height = 0; }
}
