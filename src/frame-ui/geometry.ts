import { activeFrameFooterHeight, designOptions, frameMargins, isDesignedFrame, isSocialFrame, validFrameDesign } from './settings.ts';
import type { DesignFrameSettings, DesignedFrame } from './settings.ts';
import { applyFrameOutput, checkFinishedFrameSize, roundedFrameCard } from './output.ts';
import type { FrameOutputLayout } from './output.ts';
import type { LayoutPlan } from './frameLayoutSolver.ts';
import { studioOptions } from './studio.ts';

type Rect = { x: number; y: number; width: number; height: number };

export type FrameProjection = { x: number; y: number; scale: number };

// Keep mathematical half-pixels on the same side of a tie after centering/scaling.
const rasterEdge = (value: number) => Math.round(value + 1e-9);

export function projectFrameRect(rect: Rect, p: FrameProjection, snap = false): Rect {
  const edge = snap ? rasterEdge : (value: number) => value;
  const x = edge(p.x + p.scale * rect.x), y = edge(p.y + p.scale * rect.y);
  return { x, y, width: edge(p.x + p.scale * (rect.x + rect.width)) - x,
    height: edge(p.y + p.scale * (rect.y + rect.height)) - y };
}

/** Rasterize additive margins without filtering a full-size, fully visible photo across fractional pixels. */
export function alignUnscaledFramePhoto(drawRect: Rect, photoWindow: Rect, width: number, height: number) {
  if (drawRect.width !== width || drawRect.height !== height || drawRect.x < photoWindow.x || drawRect.y < photoWindow.y
    || drawRect.x + width > photoWindow.x + photoWindow.width || drawRect.y + height > photoWindow.y + photoWindow.height)
    return { drawRect, photoWindow };
  const photo = { x: rasterEdge(drawRect.x), y: rasterEdge(drawRect.y), width, height };
  const x = rasterEdge(photoWindow.x), y = rasterEdge(photoWindow.y);
  const right = Math.max(photo.x + width, rasterEdge(photoWindow.x + photoWindow.width));
  const bottom = Math.max(photo.y + height, rasterEdge(photoWindow.y + photoWindow.height));
  return { drawRect: photo, photoWindow: { x, y, width: right - x, height: bottom - y } };
}

/** Project source geometry onto the finished raster for both synchronous geometry and solved decorations. */
export function projectFrameGeometry(source: Pick<LayoutPlan, 'canvas' | 'photoWindow' | 'photoRect'>,
  photoWidth: number, edit: DesignFrameSettings, maxEdge: number) {
  const { photoWindow, photoRect } = source;
  // The cover is normally full bleed. Keep its photo and title unchanged and add
  // a real information margin before fitting the sheet into the chosen output.
  const extra = edit.frame === 'magazine' ? coverMargin(edit) : 0;
  const canvas = extra
    ? { ...source.canvas, height: source.canvas.height + Math.max(3, Math.round(extra / 100 * Math.min(photoWindow.width, photoWindow.height))) }
    : source.canvas;
  const footerTop = photoWindow.y + photoWindow.height;
  const footer = { x: 0, y: footerTop, width: canvas.width, height: canvas.height - footerTop };
  const base: FrameOutputLayout = { ...canvas, scale: 1, x: photoRect.x, y: photoRect.y,
    imageWidth: photoRect.width, imageHeight: photoRect.height, drawRect: photoRect, photoWindow, footer };
  const outer = edit.frameOutput && applyFrameOutput(base, edit.frameOutput, maxEdge);
  const scale = outer?.scale ?? Math.min(1, Math.floor(maxEdge) / Math.max(canvas.width, canvas.height));
  const projection = { scale, x: outer?.footer.x ?? 0, y: outer ? outer.photoWindow.y - scale * photoWindow.y : 0 };
  const width = outer?.width ?? Math.max(1, rasterEdge(canvas.width * scale));
  const height = outer?.height ?? Math.max(1, rasterEdge(canvas.height * scale));
  checkFinishedFrameSize(width, height);
  const drawRect = projectFrameRect(photoRect, projection, true), window = projectFrameRect(photoWindow, projection, true);
  if (drawRect.width < 1 || drawRect.height < 1) throw new Error('현재 출력 크기에서는 사진 영역이 1픽셀 미만입니다.');
  const geometry: FrameOutputLayout = { ...outer, width, height, scale: scale * photoRect.width / photoWidth,
    x: drawRect.x, y: drawRect.y, imageWidth: drawRect.width, imageHeight: drawRect.height,
    drawRect, photoWindow: window, footer: projectFrameRect(footer, projection, true) };
  if (edit.frameDesign?.roundedCorners) geometry.card = roundedFrameCard(geometry, studioOptions(edit).radius);
  return { geometry, projection, logicalFooterHeight: footer.height };
}

function coverMargin(edit: DesignFrameSettings) {
  return Math.max(studioOptions(edit).coverMargin ?? 0, edit.frameDesign?.palette ? 8 : 0);
}

export const framePreviewEdgeLimit = 2048;

export type FooterHeightMetrics = { footerHeightPercent?: number; minFooterHeightPercent?: number };

export function resolveFooterHeight(shortEdge: number, automatic: number, requested: number | undefined,
  minimum = 0, metrics?: FooterHeightMetrics) {
  const actual = requested === undefined ? automatic : Math.max(shortEdge * requested / 100, minimum);
  if (metrics) {
    metrics.footerHeightPercent = actual / shortEdge * 100;
    metrics.minFooterHeightPercent = requested === undefined ? undefined : minimum / shortEdge * 100;
  }
  return actual;
}

/** More display pixels without changing the photo render or frame layout. */
export function framePreviewDensity({ width, height }: { width: number; height: number }, previewEdge = 0) {
  return Math.max(1, Math.min(framePreviewEdgeLimit, previewEdge) / Math.max(width, height));
}

// mm proportions; the 6 mm top is a starting design value, not an official measurement.
const instantSizes: Partial<Record<DesignedFrame, readonly [number, number, number, number]>> = {
  'instax-mini': [54, 86, 46, 62],
  'instax-square': [72, 86, 62, 62],
  'instax-wide': [108, 86, 99, 62],
  'polaroid-classic': [88, 107, 79, 79],
};

export function galleryBorder(photoWidth: number, photoHeight: number, edit: DesignFrameSettings) {
  const shortEdge = Math.min(photoWidth, photoHeight);
  const margin = shortEdge * edit.frameWidth / 100;
  const sides = frameMargins(edit);
  return edit.frameMargins === undefined
    ? { left: margin, right: margin, top: margin, bottom: margin * 2.8 }
    : { left: shortEdge * sides.left / 100, right: shortEdge * sides.right / 100,
      top: shortEdge * sides.top / 100, bottom: shortEdge * sides.bottom / 100 };
}

/** Input dimensions already include the caller's rotation/crop. Never transforms the edit. */
export function designedGeometry(photoWidth: number, photoHeight: number, edit: DesignFrameSettings, maxEdge: number, contentHeight = 0,
  metrics?: FooterHeightMetrics) {
  if (![photoWidth, photoHeight].every(value => Number.isFinite(value) && value >= 1)
    || !(maxEdge >= 1) || (maxEdge !== Infinity && !Number.isFinite(maxEdge))) {
    throw new Error('사진 크기는 1 이상의 유한한 값, 출력 긴 변은 1 이상 또는 Infinity여야 합니다.');
  }
  if (!isDesignedFrame(edit.frame)) throw new Error('새 7종 프레임 전용 경로입니다.');
  if (edit.frameDesign !== undefined && !validFrameDesign(edit.frameDesign)) throw new Error('프레임 설정이 올바르지 않습니다.');
  if (!Number.isFinite(edit.frameWidth) || edit.frameWidth < 0 || edit.frameWidth > 100) throw new Error('프레임 여백이 올바르지 않습니다.');
  if (isSocialFrame(edit.frame)) {
    const side = Math.min(photoWidth, photoHeight);
    const vertical = edit.frame === 'vertical-band';
    const values = studioOptions(edit);
    const inset = (percent: number | undefined, fallback: number) => percent === undefined
      ? Math.max(1, Math.round(side * fallback)) : Math.round(side * percent / 100);
    const band = Math.max(1, inset(values.bandWidth, .208));
    const rightBand = values.bandSide === 'right';
    const x = vertical ? (rightBand ? 0 : band) : inset(values.marginLeft, .24);
    const right = vertical ? (rightBand ? band : 0) : inset(values.marginRight, .24);
    const y = vertical ? 0 : inset(values.marginTop, .095);
    const bottom = vertical ? 0 : Math.max(edit.frameDesign?.palette ? Math.max(3, Math.round(side * .08)) : 0,
      inset(values.marginBottom, .255));
    const canvas = { width: photoWidth + x + right, height: photoHeight + y + bottom };
    const photoRect = { x, y, width: photoWidth, height: photoHeight };
    const { geometry, projection } = projectFrameGeometry({ canvas, photoRect, photoWindow: photoRect }, photoWidth, edit, maxEdge);
    geometry.sheet = projectFrameRect({ x: 0, y: 0, ...canvas }, projection, true);
    return geometry;
  }
  if (edit.frame === 'magazine') {
    const canvas = { width: photoWidth, height: photoHeight };
    const photoRect = { x: 0, y: 0, ...canvas };
    const { geometry } = projectFrameGeometry({ canvas, photoRect, photoWindow: photoRect }, photoWidth, edit, maxEdge);
    if (metrics) {
      metrics.footerHeightPercent = coverMargin(edit);
      metrics.minFooterHeightPercent = undefined;
    }
    return geometry;
  }
  const { rawWidth, rawHeight, left, top, bottom, windowWidth, windowHeight, followPhoto } =
    designedCardDimensions(photoWidth, photoHeight, edit, contentHeight, metrics);
  const options = designOptions(edit);
  if (!Number.isFinite(rawWidth) || !Number.isFinite(rawHeight)) throw new Error('프레임 크기를 계산할 수 없습니다.');
  const reduction = edit.frameOutput === undefined ? Math.min(1, Math.floor(maxEdge) / Math.max(rawWidth, rawHeight)) : 1;
  const flushPhoto = edit.frame === 'exif-bar' || edit.frame === 'split-signature';
  const width = Math.max(1, flushPhoto ? Math.round(rawWidth * reduction) : Math.ceil(rawWidth * reduction - 1e-9));
  const height = Math.max(1, Math.ceil(rawHeight * reduction - 1e-9));
  if (edit.frameOutput === undefined) checkFinishedFrameSize(width, height);

  // Footer-only frames share one raster edge for the photo and canvas.
  const reduced = (rect: Rect): Rect => ({ x: rect.x * reduction, y: rect.y * reduction, width: rect.width * reduction, height: rect.height * reduction });
  const photoWindow = reduced({ x: left, y: top, width: windowWidth, height: windowHeight });
  const footer = reduced({ x: left, y: top + windowHeight, width: windowWidth, height: bottom });
  if (flushPhoto) photoWindow.width = footer.width = width;
  const scale = followPhoto || flushPhoto ? reduction
    : Math.min(1, (options.fit === 'cover' ? Math.max : Math.min)(photoWindow.width / photoWidth, photoWindow.height / photoHeight));
  const drawRect = {
    x: flushPhoto ? 0 : photoWindow.x + (photoWindow.width - photoWidth * scale) * (options.fit === 'cover' ? options.positionX : .5),
    y: photoWindow.y + (photoWindow.height - photoHeight * scale) * (options.fit === 'cover' ? options.positionY : .5),
    width: flushPhoto ? photoWindow.width : photoWidth * scale, height: photoHeight * scale,
  };
  const layout: FrameOutputLayout = { width, height, scale, x: drawRect.x, y: drawRect.y, imageWidth: drawRect.width, imageHeight: drawRect.height, photoWindow, drawRect, footer };
  const result = edit.frameOutput === undefined ? layout : applyFrameOutput(layout, edit.frameOutput, maxEdge);
  if (options.roundedCorners) result.card = roundedFrameCard(result, studioOptions(edit).radius);
  return result;
}

export function designedCardDimensions(photoWidth: number, photoHeight: number, edit: DesignFrameSettings, contentHeight = 0,
  metrics?: FooterHeightMetrics) {
  const options = designOptions(edit);
  const border = edit.frame === 'gallery' ? galleryBorder(photoWidth, photoHeight, edit) : undefined;
  if (!border && edit.frameMargins !== undefined) frameMargins(edit);
  const instant = instantSizes[edit.frame as DesignedFrame];
  const followPhoto = instant !== undefined && options.fit === 'photo';
  let rawWidth: number, rawHeight: number, bottom: number, left: number, top: number;
  let windowWidth = photoWidth, windowHeight = photoHeight;
  if (instant) {
    const [outerW, outerH, windowW, windowH] = instant;
    // The limiting axis sets the border thickness without letting panoramas inflate it.
    const unit = (options.fit === 'contain' ? Math.max : Math.min)(photoWidth / windowW, photoHeight / windowH);
    left = (outerW - windowW) / 2 * unit;
    top = 6 * unit;
    bottom = (outerH - 6 - windowH) * unit;
    if (!followPhoto) {
      windowWidth = windowW * unit;
      windowHeight = windowH * unit;
    }
    rawWidth = followPhoto ? photoWidth + 2 * left : outerW * unit;
    rawHeight = followPhoto ? photoHeight + top + bottom : outerH * unit;
  } else {
    left = border?.left ?? 0;
    top = border?.top ?? 0;
    const right = border?.right ?? 0;
    rawWidth = photoWidth + left + right;
    bottom = rawWidth * options.footerHeight / 100;
    if (border) bottom = Math.max(bottom, border.bottom, contentHeight);
    rawHeight = photoHeight + top + bottom;
  }
  const requested = activeFrameFooterHeight(edit);
  const shortEdge = Math.min(photoWidth, photoHeight);
  const paletteMinimum = edit.frameDesign?.palette ? Math.max(3, shortEdge * .08) : 0;
  bottom = resolveFooterHeight(shortEdge, Math.max(bottom, paletteMinimum), requested, Math.max(contentHeight, paletteMinimum), metrics);
  if (requested !== undefined || paletteMinimum) rawHeight = top + windowHeight + bottom;
  return { rawWidth, rawHeight, left, top, bottom, windowWidth, windowHeight, followPhoto };
}
