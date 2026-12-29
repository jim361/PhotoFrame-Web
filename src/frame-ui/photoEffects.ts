import { blurredPrintTones, defaultPaletteCount, photoBackdrop, photoPalette } from './photoTones.ts';
import type { RGB, ToneSource } from './photoTones';
import { intersect } from './captureBlockLayout.ts';
import { studioOptions } from './studio.ts';
import type { StudioOptions } from './studio';
import type { DesignFrameSettings, FrameDesign } from './settings';
import type { FramePreviewCapture } from './previewCapture';
import type { FrameCard } from './output';

type Rect = { x: number; y: number; width: number; height: number };
type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type PalettePosition = { x: number; y: number };
type PaletteOptions = Pick<StudioOptions, 'paletteSize' | 'paletteCount' | 'paletteDirection' | 'paletteGap' | 'paletteShape'>;
type BorderOptions = Pick<StudioOptions, 'borderWidth' | 'borderColor'>;
type BackdropOptions = Pick<StudioOptions, 'blur' | 'brightness' | 'saturation'> & BorderOptions;
type InformationLayout = {
  width: number; height: number; x: number; y: number; imageWidth: number; imageHeight: number;
  footer?: Rect; outputFooter?: Rect; sheet?: Rect; photoWindow?: Rect; card?: FrameCard; innerFrame?: Rect;
};
export type PhotoEffects = {
  background?: Rect; palette?: FrameDesign['palette']; palettePosition?: PalettePosition;
  paletteArea?: Rect; verticalPalette?: boolean;
  paletteOptions?: PaletteOptions; backdropOptions?: BackdropOptions;
  printBorder?: { area: Rect; width: number; color: string };
};
type Swatch = Rect & { rgb: RGB; radius?: number };
type Backdrop = Rect & { pixels: ReturnType<typeof photoBackdrop>; outline?: Rect; outlineColor: RGB };
export type PhotoBorder = { strips: Rect[]; rgb: RGB };
export type ResolvedEffects = { backdrop?: Backdrop; swatches?: Swatch[]; photoBorder?: PhotoBorder };

export const paletteDefaults = { paletteSize: 100, paletteCount: defaultPaletteCount } as const;
export const blurredPrintDefaults = { ...blurredPrintTones, borderWidth: 3.5, borderColor: '#ffffff' } as const;
export const printPhotoBorderDefaults = { borderWidth: 0, borderColor: '#000000' } as const;
const defaultOutline: RGB = [255, 255, 255];
const outlineOpacity = .68;

export function informationFooter(layout: InformationLayout): Rect {
  const { x, y, imageWidth, imageHeight } = layout;
  return layout.footer ?? layout.outputFooter ?? { x, y: y + imageHeight, width: imageWidth, height: layout.height - y - imageHeight };
}

/** All three vertical-band rectangles use finished-frame coordinates before normalization. */
export function verticalBandArea(sheet: Rect, photo: Rect, options?: StudioOptions): Rect {
  if (options?.bandSide === 'right') {
    const x = photo.x + photo.width;
    return { ...sheet, x, width: Math.max(0, sheet.x + sheet.width - x) };
  }
  return { ...sheet, width: Math.max(0, photo.x - sheet.x) };
}

/** A title also reserves the accent rectangle when the color fill is disabled. */
export function verticalAccentArea(band: Rect, hasTitle: boolean, options?: StudioOptions): Rect | undefined {
  const fraction = options?.accentHeight === undefined ? .35 : options.accentHeight / 100;
  if ((!hasTitle && !options?.showAccent) || fraction === 0) return;
  const height = band.height * fraction;
  const free = band.height - height;
  const position = options?.accentPosition ?? 'top';
  const offset = position === 'top' ? 0 : position === 'bottom' ? free : free / 2;
  return { ...band, y: band.y + offset, height };
}

export function verticalInformationArea(band: Rect, hasTitle: boolean, options?: StudioOptions): Rect {
  const accent = verticalAccentArea(band, hasTitle, options);
  if (!accent) return { ...band };
  const height = band.height - accent.height;
  if (options?.accentPosition === 'bottom') return { ...band, height };
  return { ...band, y: accent.y + accent.height, height: options?.accentPosition === 'middle' ? height / 2 : height };
}

// Plan once in finished-frame pixels. The preview handles and both export workers use this same rectangle.
function paletteArea(edit: DesignFrameSettings, layout: InformationLayout, options: StudioOptions) {
  const { sheet, photoWindow, width, height } = layout;
  const vertical = edit.frame === 'vertical-band';
  const photo = photoWindow ?? { x: layout.x, y: layout.y, width: layout.imageWidth, height: layout.imageHeight };
  const area = vertical && sheet
    ? verticalInformationArea(verticalBandArea(sheet, photo, options), !!edit.caption.trim(), options)
    : informationFooter(layout);
  // The card mask and its 1px outline are painted after the information layer.
  // Inset the long axis at both ends so the end chips survive rounded corners.
  const card = layout.card;
  const rect = card?.rect ?? { x: 0, y: 0, width, height };
  const border = card?.borderColor === undefined ? 0 : 1;
  const padX = Math.max(border, vertical ? 0 : card?.radius ?? 0);
  const padY = Math.max(border, vertical ? card?.radius ?? 0 : 0);
  const x = Math.ceil(Math.max(0, area.x, rect.x + padX));
  const y = Math.ceil(Math.max(0, area.y, rect.y + padY, vertical ? 0 : photo.y + photo.height));
  const right = Math.floor(Math.min(area.x + area.width, rect.x + rect.width - padX,
    vertical && options.bandSide !== 'right' ? layout.x : width, width));
  const bottom = Math.floor(Math.min(area.y + area.height, rect.y + rect.height - padY, height));
  return { x, y, width: Math.max(0, right - x), height: Math.max(0, bottom - y) };
}

export function framePhotoEffects(edit: DesignFrameSettings, layout: InformationLayout): PhotoEffects | undefined {
  if (edit.frame === 'none') return;
  const palette = edit.frameDesign?.palette;
  const background = edit.frame === 'blurred-print' ? layout.sheet : undefined;
  const options = studioOptions(edit);
  const { paletteSize, paletteCount, paletteDirection, paletteGap, paletteShape,
    blur, brightness, saturation, borderWidth, borderColor } = options;
  const paper = edit.frame === 'white' || edit.frame === 'instant' || edit.frame === 'gallery';
  const frame = { x: 0, y: 0, width: layout.width, height: layout.height };
  const printBorder = paper && borderWidth && {
    area: intersect(layout.card?.rect ?? layout.innerFrame ?? frame, frame),
    width: borderWidth,
    color: borderColor ?? printPhotoBorderDefaults.borderColor,
  };
  if (!palette && !background && !printBorder) return;
  const palettePosition = edit.frameDesign?.palettePositions?.[edit.frame];
  return {
    ...(printBorder && { printBorder }),
    ...(background && { background, backdropOptions: { blur, brightness, saturation, borderWidth, borderColor } }),
    ...(palette && {
      palette, paletteArea: paletteArea(edit, layout, options),
      paletteOptions: { paletteSize, paletteCount, paletteDirection, paletteGap, paletteShape },
      ...(edit.frame === 'vertical-band' && { verticalPalette: true }), ...(palettePosition && { palettePosition }),
    }),
  };
}

function rgbChannels(hex: string): RGB {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

function outsideStroke(photo: Pick<Rect, 'width' | 'height'>, width: number) {
  return width > 0 ? Math.max(1, Math.round(Math.min(photo.width, photo.height) * (width / 1000))) : 0;
}

export function resolvePhotoBorder(effects: PhotoEffects | undefined, draw: Rect, window: Rect): PhotoBorder | undefined {
  const border = effects?.printBorder;
  if (!border) return;
  const { x, y, width, height } = intersect(draw, window);
  if (width === 0 || height === 0) return;
  const stroke = outsideStroke({ width, height }, border.width);
  const strips = [
    { x: x - stroke, y: y - stroke, width: width + 2 * stroke, height: stroke },
    { x: x - stroke, y: y + height, width: width + 2 * stroke, height: stroke },
    { x: x - stroke, y, width: stroke, height },
    { x: x + width, y, width: stroke, height },
  ].map(strip => intersect(strip, border.area)).filter(strip => strip.width > 0 && strip.height > 0);
  if (strips.length) return { strips, rgb: rgbChannels(border.color) };
}

export function paintPhotoBorder(ctx: Context, border?: PhotoBorder) {
  if (!border) return;
  ctx.save();
  ctx.fillStyle = 'rgb(' + border.rgb.join(',') + ')';
  for (const { x, y, width, height } of border.strips) ctx.fillRect(x, y, width, height);
  ctx.restore();
}

export function paintPhotoBorderRow(target: Uint16Array, start: number, y: number, border?: PhotoBorder) {
  if (!border) return;
  for (const strip of border.strips) {
    const rowCoverage = Math.min(y + 1, strip.y + strip.height) - Math.max(y, strip.y);
    if (rowCoverage <= 0) continue;
    const right = strip.x + strip.width;
    for (let x = Math.floor(strip.x); x < Math.ceil(right); x++) {
      const coverage = rowCoverage * (Math.min(x + 1, right) - Math.max(x, strip.x));
      const offset = start + x * 3;
      for (let k = 0; k < 3; k++) {
        const value = border.rgb[k] * 257;
        target[offset + k] = Math.round(target[offset + k] * (1 - coverage) + value * coverage);
      }
    }
  }
}

/** Position fractions describe the available travel of the complete palette. */
export function paletteRects(area: Rect, shortEdge: number, mode: NonNullable<FrameDesign['palette']>, colors: RGB[],
  position?: PalettePosition, vertical = false, { paletteSize = paletteDefaults.paletteSize, paletteDirection, paletteGap, paletteShape }: PaletteOptions = {},
): Swatch[] {
  vertical = paletteDirection === undefined ? vertical : paletteDirection === 'vertical';
  const along = vertical ? area.height : area.width, across = vertical ? area.width : area.height;
  const count = colors.length;
  if (!count || along < count || across < 1) return [];
  const chips = mode === 'chips';
  let gap = chips ? Math.min(Math.round(shortEdge * .007), Math.floor((along - count) / count)) : 0;
  const maxLength = Math.floor((along - gap * (count - 1)) / count);
  let thickness = Math.max(1, Math.min(Math.round(shortEdge * (chips ? .032 : .019)), Math.floor(across * .36), maxLength));
  let length = chips ? thickness : Math.max(1, Math.min(maxLength, Math.round(shortEdge * .066)));
  if (paletteSize !== paletteDefaults.paletteSize || paletteGap !== undefined || paletteShape !== undefined) {
    const square = chips || paletteShape === 'square' || paletteShape === 'circle';
    const scale = paletteSize / 100;
    const requestedLength = (square ? thickness : length) * scale;
    const requestedThickness = thickness * scale;
    const requestedGap = paletteGap === undefined ? gap * scale : requestedLength * paletteGap / 100;
    const fit = Math.min(1, across / requestedThickness, along / (count * requestedLength + (count - 1) * requestedGap));
    const round = fit < 1 ? Math.floor : Math.round;
    length = Math.max(1, Math.min(Math.floor(along / count), round(requestedLength * fit)));
    thickness = Math.max(1, Math.min(Math.floor(across), round(requestedThickness * fit)));
    if (square) length = thickness = Math.min(length, thickness);
    const fittedGap = paletteGap === undefined ? requestedGap * fit : length * paletteGap / 100;
    gap = count > 1 ? Math.min(Math.round(fittedGap), Math.floor((along - count * length) / (count - 1))) : 0;
  }
  const radius = paletteShape === 'circle' ? thickness / 2 : paletteShape === 'rounded' ? Math.min(length, thickness) / 4 : 0;
  const span = count * length + (count - 1) * gap;
  const freeX = area.width - (vertical ? thickness : span), freeY = area.height - (vertical ? span : thickness);
  const inset = Math.round(shortEdge * .009);
  const left = area.x + (position ? Math.round(freeX * position.x) : vertical ? Math.min(inset, freeX) : Math.round(freeX / 2));
  const top = area.y + (position ? Math.round(freeY * position.y) : vertical ? Math.round(freeY / 2) : Math.max(0, freeY - inset));
  return colors.map((rgb, i) => ({ rgb, x: left + (vertical ? 0 : i * (length + gap)),
    y: top + (vertical ? i * (length + gap) : 0), width: vertical ? thickness : length, height: vertical ? length : thickness,
    ...(radius > 0 && { radius }) }));
}

/** The whole strip is a single target, including the spaces between chips. */
export function capturePalette(capture: FramePreviewCapture | undefined, frame: Pick<Rect, 'width' | 'height'>,
  area: Rect | undefined, swatches?: Swatch[]) {
  if (!capture || !area || !swatches?.length) return;
  const first = swatches[0], last = swatches[swatches.length - 1];
  const normalized = ({ x, y, width, height }: Rect) => ({
    x: x / frame.width, y: y / frame.height, width: width / frame.width, height: height / frame.height,
  });
  const slot = normalized(area);
  const box = normalized({ x: first.x, y: first.y, width: last.x + last.width - first.x, height: last.y + last.height - first.y });
  capture.footerLayout ??= { bounds: slot, elements: [] };
  capture.footerLayout.elements.push({ id: 'palette', block: 'palette', text: '', slot, box });
}

export function resolvePhotoEffects(effects: PhotoEffects, source: ToneSource, draw: Rect, window: Rect): ResolvedEffects {
  const rect = effects.background;
  const options = effects.backdropOptions;
  const stroke = outsideStroke(draw, options?.borderWidth ?? blurredPrintDefaults.borderWidth);
  const outline = stroke > 0 ? { x: draw.x - stroke, y: draw.y - stroke, width: draw.width + 2 * stroke, height: draw.height + 2 * stroke } : undefined;
  return {
    backdrop: rect && { ...rect, outline, pixels: photoBackdrop(source, rect.width / rect.height, options),
      outlineColor: options?.borderColor ? rgbChannels(options.borderColor) : defaultOutline },
    swatches: effects.palette && effects.paletteArea && paletteRects(effects.paletteArea, Math.min(window.width, window.height),
      effects.palette, photoPalette(source, effects.paletteOptions?.paletteCount), effects.palettePosition, effects.verticalPalette, effects.paletteOptions),
    photoBorder: resolvePhotoBorder(effects, draw, window),
  };
}

export function canvasPhotoEffects(effects: PhotoEffects, canvas: HTMLCanvasElement, draw: Rect, window: Rect,
  source = { x: 0, y: 0, width: canvas.width, height: canvas.height }): ResolvedEffects {
  if (!effects.background && !effects.palette) return { photoBorder: resolvePhotoBorder(effects, draw, window) };
  const thumbnail = document.createElement('canvas');
  const scale = Math.min(1, 192 / Math.max(source.width, source.height));
  const width = thumbnail.width = Math.max(1, Math.round(source.width * scale));
  const height = thumbnail.height = Math.max(1, Math.round(source.height * scale));
  try {
    const ctx = thumbnail.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('사진의 대표 색을 읽을 수 없습니다.');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, source.x, source.y, source.width, source.height, 0, 0, width, height);
    return resolvePhotoEffects(effects, { width, height, samples: ctx.getImageData(0, 0, width, height).data }, draw, window);
  } finally { thumbnail.width = thumbnail.height = 0; }
}

export function paintBackdrop(ctx: Context, backdrop?: Backdrop) {
  if (!backdrop) return;
  const { pixels, x, y, width, height, outline, outlineColor } = backdrop;
  const bitmap = new OffscreenCanvas(pixels.width, pixels.height);
  try {
    const temp = bitmap.getContext('2d');
    if (!temp) throw new Error('인화 배경을 만들 수 없습니다.');
    const image = temp.createImageData(pixels.width, pixels.height);
    image.data.set(pixels.data);
    temp.putImageData(image, 0, 0);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'low'; // Bilinear interpolation of the pre-blurred sample.
    ctx.drawImage(bitmap, x, y, width, height);
    if (outline) {
      ctx.beginPath(); ctx.rect(x, y, width, height); ctx.clip();
      ctx.fillStyle = 'rgba(' + outlineColor.join(',') + ',' + outlineOpacity + ')';
      ctx.fillRect(outline.x, outline.y, outline.width, outline.height);
    }
    ctx.restore();
  } finally { bitmap.width = bitmap.height = 0; }
}

export function paintPalette(ctx: Context, swatches?: Swatch[]) {
  if (!swatches?.length) return;
  ctx.save();
  for (const { rgb, x, y, width, height, radius } of swatches) {
    ctx.fillStyle = 'rgb(' + rgb.join(',') + ')';
    if (radius) {
      ctx.beginPath();
      ctx.roundRect(x, y, width, height, radius);
      ctx.fill();
    } else {
      ctx.fillRect(x, y, width, height);
    }
  }
  ctx.restore();
}

// RGB16 stays in the worker. Only the decorative background and swatches use sRGB8.
export function paintBackdropRow(target: Uint16Array, start: number, y: number, { x, y: top, width, height, pixels, outline, outlineColor }: Backdrop) {
  if (y < top || y >= top + height) return;
  const sy = Math.max(0, (y - top + .5) * pixels.height / height - .5);
  const iy = Math.floor(sy), fy = sy - iy;
  const a = iy * pixels.width, b = Math.min(iy + 1, pixels.height - 1) * pixels.width;
  const { data } = pixels;
  const inRow = outline && y >= outline.y && y < outline.y + outline.height ? outline : undefined;
  for (let column = 0; column < width; column++) {
    const underPrint = inRow && x + column >= inRow.x && x + column < inRow.x + inRow.width;
    const sx = Math.max(0, (column + .5) * pixels.width / width - .5);
    const left = Math.floor(sx), right = Math.min(left + 1, pixels.width - 1), fx = sx - left;
    for (let k = 0; k < 3; k++) {
      const one = data[(a + left) * 4 + k] * (1 - fx) + data[(a + right) * 4 + k] * fx;
      const two = data[(b + left) * 4 + k] * (1 - fx) + data[(b + right) * 4 + k] * fx;
      const value = 257 * (one * (1 - fy) + two * fy);
      target[start + (x + column) * 3 + k] = Math.round(underPrint ? value * .32 + outlineColor[k] * 257 * outlineOpacity : value);
    }
  }
}

export function paintPaletteRow(target: Uint16Array, start: number, y: number, swatches: Swatch[]) {
  for (const item of swatches) {
    if (y < item.y || y >= item.y + item.height) continue;
    const { radius, rgb } = item;
    const right = item.x + item.width, bottom = item.y + item.height;
    // Integrate curved corners across four vertical samples, with exact horizontal overlap at each sample.
    const insets = radius && (y < item.y + radius || y + 1 > bottom - radius)
      ? Array.from({ length: 4 }, (_, i) => {
        const v = y + (i + .5) / 4;
        const distance = Math.max(item.y + radius - v, v - (bottom - radius), 0);
        return radius - Math.sqrt(Math.max(0, radius * radius - distance * distance));
      }) : undefined;
    const minInset = insets ? Math.min(...insets) : 0;
    for (let x = Math.floor(item.x + minInset); x < Math.ceil(right - minInset); x++) {
      const coverage = insets
        ? insets.reduce((sum, inset) => sum + Math.max(0, Math.min(right - inset, x + 1) - Math.max(item.x + inset, x)), 0) / 4
        : 1;
      const offset = start + x * 3;
      for (let k = 0; k < 3; k++) {
        const value = rgb[k] * 257;
        target[offset + k] = coverage === 1 ? value : Math.round(target[offset + k] * (1 - coverage) + value * coverage);
      }
    }
  }
}
