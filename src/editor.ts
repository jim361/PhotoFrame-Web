import type { CaptureMetadata } from './captureMetadata';
import { readCaptureMetadata } from './captureMetadata.ts';
import { captionFontFamily, clampFrameStyleSize, frameTextLayout } from './frameText.ts';
import { activeFrameFooterHeight, designNames, designOptions, frameBackgroundColor, frameBackgrounds, frameLogoSize, frameMargins, inheritedFrameTextColor, isDarkFramePaper, isDesignedFrame, usesFramePlan, validFrameDesign, validFrameMargins } from './frame-ui/settings.ts';
import type { FrameKind, DesignFrameSettings } from './frame-ui/settings';
import { designedGeometry, framePreviewDensity, resolveFooterHeight } from './frame-ui/geometry.ts';
import type { FooterHeightMetrics } from './frame-ui/geometry.ts';
import { applyFrameOutput, checkFinishedFrameSize, hasFrameOutputColors, paintFrameCard, roundedFrameCard, validateFrameOutput } from './frame-ui/output.ts';
import type { FrameCard } from './frame-ui/output.ts';
import { composeDesignedFrame, loadBrand, logoBadge, logoPlacement, paintLogo, planDesignedFrame } from './frame-ui/renderer.ts';
import { brandCatalog, resolveCaptureBrand } from './frame-ui/brandCatalog.ts';
import { captureBlockHeight } from './frame-ui/captureBlockLayout.ts';
import { studioOptions } from './frame-ui/studio.ts';
import { waitForFrame } from './waitForFrame.ts';
import { canvasPhotoEffects, capturePalette, framePhotoEffects, informationFooter, paintPalette, paintPhotoBorder } from './frame-ui/photoEffects.ts';
import { captureFramePhoto, visiblePhotoBounds } from './frame-ui/previewCapture.ts';
import type { FramePreviewCapture } from './frame-ui/previewCapture.ts';
import { addDecorationHandle, captureFooterBounds, decorationDelta, offsetDecoration, placeDecorationText } from './frame-ui/decorationPlacement.ts';
import { isGroupedCaptureRole, paintLegacyCaptureBlock, setGroupedCaptureTypography, visibleTextInk } from './frame-ui/footerRenderer.ts';
import type { CaptureLogoPaint, GroupedCaptureText } from './frame-ui/footerRenderer.ts';
import { preflightImage, checkPhotoSize } from './imagePreflight.ts';

export type Edit = DesignFrameSettings;
export type FrameSettings = DesignFrameSettings;
export type Frame = FrameKind;
export const initialEdit: DesignFrameSettings = { frame: 'white', frameWidth: 6, caption: '', frameDesign: { layoutRevision: 1 } };
export const frameNames: Record<Frame, string> = { none: '없음', white: '웜 화이트', instant: '즉석사진풍', ...designNames };

/** Decode only after checking encoded dimensions, then use browser EXIF orientation. */
export async function inspectFile(file: File): Promise<{ width: number; height: number; metadata: CaptureMetadata; thumbnail: string }> {
  if (!/\.(jpe?g|png)$/i.test(file.name) || (file.type && !['image/jpeg', 'image/png'].includes(file.type)))
    throw new Error('JPG·PNG 사진만 열 수 있습니다.');
  const bytes = await preflightImage(file);
  const url = URL.createObjectURL(file);
  let image: HTMLImageElement | undefined;
  let canvas: HTMLCanvasElement | undefined;
  try {
    image = await loadImage(url);
    const width = image.naturalWidth, height = image.naturalHeight;
    checkPhotoSize(width, height);
    canvas = document.createElement('canvas');
    const scale = Math.min(1, 192 / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('사진 썸네일을 만들 수 없습니다.');
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const thumbnail = canvas.toDataURL('image/png');
    if (!thumbnail.startsWith('data:image/png;base64,')) throw new Error('사진 썸네일을 만들 수 없습니다.');
    return { width, height, thumbnail, metadata: await readCaptureMetadata(file, bytes) };
  } finally {
    if (canvas) canvas.width = canvas.height = 0;
    image?.removeAttribute('src');
    URL.revokeObjectURL(url);
  }
}

/** Source dimensions determine layout; previewEdge limits only the finished raster. */
export async function renderFrame(image: HTMLImageElement, edit: DesignFrameSettings, metadata?: CaptureMetadata,
  previewEdge?: number): Promise<{ canvas: HTMLCanvasElement; capture: FramePreviewCapture; warnings: string[]; geometry: Parameters<typeof informationFooter>[0] }> {
  const width = image.naturalWidth, height = image.naturalHeight;
  checkPhotoSize(width, height);
  if (previewEdge !== undefined && (!Number.isFinite(previewEdge) || previewEdge < 1))
    throw new Error('미리보기 긴 변은 1px 이상의 유한한 수여야 합니다.');
  const frame = structuredClone(edit), information = metadata ? structuredClone(metadata) : undefined;
  if (!Object.hasOwn(frameNames, frame.frame) || !Number.isFinite(frame.frameWidth) || frame.frameWidth < 0 || frame.frameWidth > 100
    || (frame.frameDesign !== undefined && !validFrameDesign(frame.frameDesign))
    || (frame.frameMargins !== undefined && !validFrameMargins(frame.frameMargins)))
    throw new Error('프레임 설정이 올바르지 않습니다.');
  if (frame.frameOutput !== undefined && !validateFrameOutput(frame.frameOutput))
    throw new Error('완성본 출력 규격이 올바르지 않습니다.');
  // Infinity preserves additive source pixels (or explicit print dimensions) on export.
  // The shared geometry validators reject outputs exceeding the existing frame budget.
  const maxEdge = previewEdge === undefined ? Infinity : Math.floor(previewEdge);
  const capture: FramePreviewCapture = { lines: [] };
  const canvas = document.createElement('canvas');
  let keep = false;
  try {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('이 브라우저에서는 캔버스를 사용할 수 없습니다.');
    context.imageSmoothingQuality = 'high';
    // Capture before framing and clipping: the UI needs the complete original photo.
    const sample = document.createElement('canvas');
    try {
      const scale = Math.min(1, 256 / Math.max(width, height));
      sample.width = Math.max(1, Math.round(width * scale));
      sample.height = Math.max(1, Math.round(height * scale));
      const target = sample.getContext('2d');
      if (!target) throw new Error('미리보기 사진을 준비하지 못했습니다.');
      target.imageSmoothingQuality = 'high';
      target.drawImage(image, 0, 0, sample.width, sample.height);
      captureFramePhoto(capture, sample, 0, 0, sample.width, sample.height, frame.frame === 'vertical-band');
    } finally { sample.width = sample.height = 0; }
    if (usesFramePlan(frame)) {
      const plan = await planDesignedFrame(width, height, frame, information, maxEdge);
      const sampleEdge = Math.max(plan.geometry.drawRect.width, plan.geometry.drawRect.height);
      const scale = Math.min(1, sampleEdge / Math.max(width, height));
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      context.imageSmoothingQuality = 'high';
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      // Canvas samples the original photo directly, including deliberate print enlargement.
      // The plan still checks its ratio and output size; no pixel-processing engine is involved.
      const result = await composeDesignedFrame(canvas, frame, information, maxEdge, plan, undefined, true, capture);
      return { ...result, capture, geometry:plan.geometry };
    }
    const geometry = frameGeometry(width, height, frame, maxEdge, information);
    canvas.width = geometry.width;
    canvas.height = geometry.height;
    context.imageSmoothingQuality = 'high';
    context.fillStyle = frameBackgroundColor(frame);
    context.fillRect(0, 0, canvas.width, canvas.height);
    const { x, y, imageWidth, imageHeight } = geometry;
    context.drawImage(image, x, y, imageWidth, imageHeight);
    const finished = await finishBasicFrame(context, geometry, width, height, frame, information, undefined, capture);
    keep = finished === canvas;
    return { canvas: finished, capture, warnings: [], geometry };
  } finally { if (!keep) canvas.width = canvas.height = 0; }
}

/** The caller owns src (including revoking its object URL). */
export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const clear = () => { image.onload = image.onerror = null; };
    image.onload = () => { clear(); resolve(image); };
    image.onerror = () => { clear(); image.removeAttribute('src'); reject(new Error('이미지를 읽을 수 없습니다. 다른 JPG·PNG를 선택해 주세요.')); };
    image.src = src;
  });
}

type BasicFrameGeometry = { width: number; height: number; scale: number; x: number; y: number; imageWidth: number; imageHeight: number;
  outputFooter?: { x: number; y: number; width: number; height: number }; card?: FrameCard; footerHeight?: FooterHeightMetrics };

function basicLogoBrand(edit: DesignFrameSettings, metadata?: CaptureMetadata) {
  const design = edit.frameDesign;
  const logo = edit.frame === 'instant' ? design?.instantLogo : edit.frame === 'white' ? design?.whiteLogo : undefined;
  if (!logo) return;
  const id = logo === 'auto'
    ? resolveCaptureBrand(metadata, design?.acceptScannerExif, design?.metadataOverrides?.camera ?? design?.cameraLabel)
    : logo;
  return brandCatalog.find(brand => brand.id === id);
}

export function basicFooter(geometry: BasicFrameGeometry) {
  return informationFooter(geometry);
}

function sharesBasicLogoSpace(edit: DesignFrameSettings) {
  const position = edit.frameDesign?.decorationPositions?.logo;
  // Stored 0.1.48 positions released the stack. New drags preserve its original footprint.
  return !!position && !('keepReserve' in position && position.keepReserve === true);
}

function basicLogoHeight(width: number, shortEdge: number, brand: NonNullable<ReturnType<typeof basicLogoBrand>>) {
  return Math.min(shortEdge * .10, width * .28 * brand.height / brand.width);
}

function basicFooterMinimum(edit: DesignFrameSettings, metadata: CaptureMetadata | undefined, width: number, shortEdge: number, textSpace: number) {
  const brand = basicLogoBrand(edit, metadata);
  if (!brand) return textSpace;
  const scale = captureBlockHeight(edit) === undefined ? (edit.frameDesign?.basicLogoSizePercent ?? 100) / 100 : 1;
  const logoHeight = basicLogoHeight(width, shortEdge, brand) * scale;
  const stack = logoHeight + (sharesBasicLogoSpace(edit) ? 0 : textSpace);
  return Math.max(textSpace, Math.min(stack + shortEdge * .05, stack / .76));
}

export function basicLogoMark(geometry: BasicFrameGeometry, edit: DesignFrameSettings, metadata?: CaptureMetadata) {
  const brand = basicLogoBrand(edit, metadata);
  if (!brand) return;
  const footer = basicFooter(geometry);
  if (footer.height <= 0) return;
  const shortEdge = Math.min(geometry.imageWidth, geometry.imageHeight);
  const padding = Math.min(shortEdge * .025, footer.height * .12);
  const logoScale = captureBlockHeight(edit) === undefined ? (edit.frameDesign?.basicLogoSizePercent ?? 100) / 100 : 1;
  const height = Math.min(basicLogoHeight(footer.width, shortEdge, brand) * logoScale, footer.height - 2 * padding);
  const width = height * brand.width / brand.height;
  const box = { x: footer.x + (footer.width - width) / 2, y: footer.y + footer.height - padding - height, width, height };
  const position = edit.frameDesign?.decorationPositions?.logo;
  return { brand, ...offsetDecoration(box, decorationDelta(footer, box, position)), footer, frame: geometry,
    reserve: height + padding * 2, dark: isDarkFramePaper(edit) };
}

function drawBasicLogo(context: CanvasRenderingContext2D, image: HTMLImageElement,
  mark: NonNullable<ReturnType<typeof basicLogoMark>>, density: number) {
  if (mark.dark) {
    const tint = mark.brand.neutralMonochrome ? '#ffffff' : undefined;
    const badge = tint ? undefined : logoBadge(image, frameBackgrounds.black);
    paintLogo(context, image, logoPlacement(mark.brand, mark, badge), badge, tint, density);
  } else context.drawImage(image, mark.x, mark.y, mark.width, mark.height);
}

export async function paintBasicLogo(context: CanvasRenderingContext2D, mark: NonNullable<ReturnType<typeof basicLogoMark>>,
  capture?: FramePreviewCapture, signal?: AbortSignal, density = 1) {
  signal?.throwIfAborted();
  const image = await waitForFrame(loadBrand(mark.brand), signal);
  signal?.throwIfAborted();
  drawBasicLogo(context, image, mark, density);
  if (capture) capture.logo = mark.brand.label;
  addDecorationHandle(capture, mark.frame, mark.footer, 'logo', mark.brand.label, mark);
}

export function frameGeometry(width: number, height: number, edit: Edit, maxEdge: number, metadata?: CaptureMetadata): BasicFrameGeometry {
  if (isDesignedFrame(edit.frame)) return designedGeometry(width, height, edit, maxEdge);
  const shortEdge = Math.min(width, height);
  const sides = frameMargins(edit);
  const margin = edit.frame === 'none' ? 0 : Math.round(Math.min(width, height) * edit.frameWidth / 100);
  const independent = edit.frame !== 'none' && edit.frameMargins !== undefined;
  const top = independent ? Math.round(shortEdge * sides.top / 100) : margin;
  const left = independent ? Math.round(shortEdge * sides.left / 100) : margin;
  const right = independent ? Math.round(shortEdge * sides.right / 100) : margin;
  const text = frameTextLayout(edit, metadata, shortEdge);
  const textSpace = text.lines.length ? text.height + shortEdge * 0.04 : 0;
  const logoSpace = basicLogoBrand(edit, metadata) ? shortEdge * (.06 + (edit.frameDesign?.basicLogoSizePercent ?? 100) / 1000) : 0;
  const instantFooterHeight = edit.frame === 'instant' ? edit.frameDesign?.instantFooterHeight : undefined;
  const minimumBottom = independent ? Math.round(shortEdge * sides.bottom / 100) : edit.frame === 'instant' ? margin * 2.8 : margin;
  const sharedFooter = instantFooterHeight !== undefined && sharesBasicLogoSpace(edit);
  const automatic = edit.frame === 'none' ? 0 : instantFooterHeight === undefined
    ? Math.max(minimumBottom, textSpace + logoSpace)
    : Math.max(Math.round(shortEdge * instantFooterHeight / 100), sharedFooter ? Math.max(textSpace, logoSpace) : textSpace + logoSpace);
  const requested = activeFrameFooterHeight(edit);
  const footerHeight: FooterHeightMetrics | undefined = requested === undefined ? undefined : {};
  const paletteMinimum = edit.frame !== 'none' && edit.frameDesign?.palette
    ? Math.max(3, shortEdge * .08, textSpace + logoSpace + shortEdge * .055) : 0;
  const bottom = resolveFooterHeight(shortEdge, Math.max(automatic, paletteMinimum), requested,
    requested === undefined ? 0 : Math.max(paletteMinimum, basicFooterMinimum(edit, metadata, width, shortEdge, textSpace)), footerHeight);
  const totalWidth = width + left + right;
  const totalHeight = height + top + bottom;
  const rounded = edit.frame !== 'none' && edit.frameDesign?.roundedCorners === true;
  let result: BasicFrameGeometry;
  const output = edit.frameOutput;
  if (output !== undefined) {
    if (!validateFrameOutput(output)) throw new Error('완성본 비율·mm·DPI 규격이 올바르지 않습니다.');
    const outerCard = output.mode === 'matte' ? output.inner === undefined : hasFrameOutputColors(output);
    const cardHeight = outerCard && requested === undefined ? Math.round(totalHeight) : totalHeight;
    const drawRect = { x: left, y: top, width, height };
    const layout = applyFrameOutput({ width: totalWidth, height: cardHeight, scale: 1, x: left, y: top, imageWidth: width, imageHeight: height,
      drawRect, photoWindow: drawRect, footer: { x: left, y: top + height, width, height: outerCard && requested === undefined ? cardHeight - top - height : bottom } }, output, maxEdge);
    if (layout.card) {
      const { width, height, scale, x, y, imageWidth, imageHeight, footer: outputFooter, card } = layout;
      result = { width, height, scale, x, y, imageWidth, imageHeight, outputFooter, card };
    } else {
      const x = Math.min(layout.width - 1, Math.round(layout.x)), y = Math.min(layout.height - 1, Math.round(layout.y));
      result = { width: layout.width, height: layout.height, scale: layout.scale, x, y,
        imageWidth: Math.min(width, layout.width - x, Math.max(1, Math.round(layout.imageWidth))),
        imageHeight: Math.min(height, layout.height - y, Math.max(1, Math.round(layout.imageHeight))), outputFooter: layout.footer };
      if (requested !== undefined) {
        const footerY = y + result.imageHeight;
        result.outputFooter = { x, y: footerY, width: result.imageWidth,
          height: Math.max(0, Math.min(bottom * layout.scale, layout.height - footerY)) };
      }
    }
  } else {
    const scale = Math.min(1, maxEdge / Math.max(totalWidth, totalHeight));
    result = {
      scale,
      width: Math.max(1, Math.round(totalWidth * scale)),
      height: Math.max(1, Math.round(totalHeight * scale)),
      x: Math.round(left * scale), y: Math.round(top * scale),
      imageWidth: Math.max(1, Math.round(width * scale)),
      imageHeight: Math.max(1, Math.round(height * scale)),
    };
    if (requested !== undefined) {
      result.y = Math.min(result.y, result.height - 1);
      result.imageHeight = Math.min(result.height - result.y, Math.max(1, Math.round((top + height) * scale) - result.y));
    }
  }
  checkFinishedFrameSize(result.width, result.height);
  if (footerHeight) result.footerHeight = footerHeight;
  if (rounded) result.card = roundedFrameCard(result, studioOptions(edit).radius);
  return result;
}

export async function readyBasicDecorationFonts(edit: FrameSettings, width: number, height: number,
  metadata?: CaptureMetadata, signal?: AbortSignal) {
  const styles = edit.frameDesign?.decorationStyles;
  const fonts = document.fonts;
  const grouped = edit.frameDesign?.captureBlock;
  if (edit.frame === 'none' || (!styles && !grouped) || !fonts) return;
  const size = ({ width, height });
  const lines = frameTextLayout(edit, metadata, Math.min(size.width, size.height)).lines;
  await waitForFrame(fonts.ready, signal);
  const styled = Object.entries(styles ?? {}).flatMap(([id, style]) => {
    if (!style || (style.font === undefined && style.weight === undefined)) return [];
    return lines.flatMap(line => {
      const part = line.parts?.find(part => part.id === id);
      if (!part) return [];
      const family = captionFontFamily(style.font ?? edit.captionFont);
      return [fonts.load((style.weight ?? 400) + ' ' + line.size + 'px ' + family, part.text)];
    });
  });
  if (grouped) {
    const family = captionFontFamily(edit.captionFont);
    for (const line of lines) styled.push(fonts.load('400 ' + line.size + 'px ' + family, line.text));
  }
  await waitForFrame(Promise.all(styled), signal);
}

type BasicCapturePaint = { grouped: GroupedCaptureText; occupied: ReturnType<typeof visibleTextInk>[] };
export function paintFrameText(context: CanvasRenderingContext2D, geometry: ReturnType<typeof frameGeometry>, width: number, height: number, edit: Edit,
  metadata?: CaptureMetadata, drawLine?: (text: string, x: number, y: number) => void, capture?: FramePreviewCapture, block?: BasicCapturePaint) {
  const { x, imageWidth: w } = geometry;
  if (edit.frame !== 'none') {
    const size = ({ width, height });
    const text = frameTextLayout(edit, metadata, Math.min(size.width, size.height));
    const footer = basicFooter(geometry);
    const logo = basicLogoMark(geometry, edit, metadata);
    const sharedFooter = (geometry.footerHeight !== undefined || (edit.frame === 'instant' && edit.frameDesign?.instantFooterHeight !== undefined))
      && sharesBasicLogoSpace(edit);
    const bottomSpace = footer.height - (sharedFooter ? 0 : logo?.reserve ?? 0);
    const textColor = inheritedFrameTextColor(edit);
    context.fillStyle = textColor;
    context.textAlign = edit.captionAlign ?? studioOptions(edit).printAlign ?? 'center';
    context.textBaseline = 'middle';
    const baseX = context.textAlign === 'left' ? x + w * 0.05 : context.textAlign === 'right' ? x + w * 0.95
      : geometry.outputFooter ? geometry.outputFooter.x + geometry.outputFooter.width / 2 : edit.frameMargins === undefined ? geometry.width / 2 : x + w / 2;
    const { textPositionX, textPositionY } = edit.frameDesign ?? {};
    let textX = baseX;
    if (textPositionX !== undefined && text.lines.length) {
      const widths = text.lines.map(line => {
        context.font = Math.max(1, line.size * geometry.scale) + 'px ' + captionFontFamily(edit.captionFont);
        return Math.min(w * .9, context.measureText(line.text).width);
      });
      const groupWidth = Math.max(...widths), freeWidth = Math.max(0, w * .9 - groupWidth);
      const anchor = context.textAlign === 'left' ? 0 : context.textAlign === 'right' ? 1 : .5;
      textX = x + w * .05 + freeWidth * textPositionX + groupWidth * anchor;
    }
    let cursor = footer.y + (bottomSpace - text.height * geometry.scale) * (textPositionY ?? .5);
    const paints = [];
    const align = context.textAlign;
    for (const line of text.lines) {
      const family = captionFontFamily(edit.captionFont);
      let fontSize = Math.max(1, line.size * geometry.scale);
      context.font = `${fontSize}px ${family}`;
      const measured = context.measureText(line.text).width;
      if (measured > w * 0.9) fontSize *= w * 0.9 / measured;
      const y = cursor + line.height * geometry.scale / 2;
      const baseSize = line.size * geometry.scale * 100 / clampFrameStyleSize(edit.captionSize ?? 100);
      paints.push({ x: textX, y, text: line.text, row: line, align, baseSize, font: `${fontSize}px ${family}` });
      cursor += line.height * geometry.scale;
    }
    for (const line of placeDecorationText(context, paints, geometry, footer, edit.frameDesign?.decorationPositions, capture, undefined, edit, block?.grouped)) {
      context.font = line.font;
      context.fillStyle = line.color ?? textColor;
      const { x, y, clip } = line;
      if (drawLine) drawLine(line.text, x, y);
      else if (clip) {
        context.save();
        context.beginPath();
        context.rect(clip.x, clip.y, clip.width, clip.height);
        context.clip();
        context.fillText(line.text, x, y);
        context.restore();
      }
      else context.fillText(line.text, x, y);
      if (block) block.occupied.push(visibleTextInk(context, line));
      capture?.lines.push({ text: line.text, align });
    }
    if (block) {
      const inherited = clampFrameStyleSize(edit.captionSize ?? 100);
      const sized = captureBlockHeight(edit) !== undefined;
      for (const [index, line] of text.lines.entries()) {
        for (const part of line.parts) {
          if (!isGroupedCaptureRole(part.id)) continue;
          const style = edit.frameDesign?.decorationStyles?.[part.id];
          if (!sized && (part.id !== 'lens' || !style)) continue;
          const size = line.size * geometry.scale;
          setGroupedCaptureTypography(block.grouped, part.id, part.text, paints[index], size * 100 / inherited, size,
            edit.captionFont ?? 'sans', 400, style);
        }
      }
    }
    context.fillStyle = textColor;
  }
}

export async function paintBasicDecorations(context: CanvasRenderingContext2D, geometry: BasicFrameGeometry, width: number, height: number,
  edit: Edit, metadata?: CaptureMetadata, capture?: FramePreviewCapture, signal?: AbortSignal, density = 1) {
  if (edit.frame === 'none') return;
  const block: BasicCapturePaint | undefined = edit.frameDesign?.captureBlock ? { grouped: {}, occupied: [] } : undefined;
  paintFrameText(context, geometry, width, height, edit, metadata, undefined, capture, block);
  const mark = basicLogoMark(geometry, edit, metadata);
  if (!block) {
    if (mark) await paintBasicLogo(context, mark, capture, signal, density);
    return;
  }
  signal?.throwIfAborted();
  let logo: CaptureLogoPaint | undefined;
  if (mark) {
    const image = await waitForFrame(loadBrand(mark.brand), signal);
    logo = { box: mark, label: mark.brand.label, draw: box => drawBasicLogo(context, image, { ...mark, ...box }, density) };
    if (captureBlockHeight(edit) !== undefined) {
      const sizePercent = clampFrameStyleSize(frameLogoSize(edit));
      const height = basicLogoHeight(mark.footer.width, Math.min(geometry.imageWidth, geometry.imageHeight), mark.brand);
      logo.preferred = { height: height * sizePercent / 100, aspect: mark.brand.width / mark.brand.height, sizePercent };
    }
  }
  signal?.throwIfAborted();
  paintLegacyCaptureBlock(context, block.grouped, logo, basicFooter(geometry), geometry, block.occupied,
    Math.min(geometry.imageWidth, geometry.imageHeight), designOptions(edit).separator, inheritedFrameTextColor(edit), capture,
    geometry.card, edit.frameDesign?.captureBlockPositions?.[edit.frame], captureBlockHeight(edit));
}

export async function finishBasicFrame(context: CanvasRenderingContext2D, geometry: ReturnType<typeof frameGeometry>, width: number, height: number, edit: Edit,
  metadata?: CaptureMetadata, previewEdge?: number, capture?: FramePreviewCapture) {
  const { canvas } = context;
  const density = edit.frame === 'none' ? 1 : framePreviewDensity(geometry, previewEdge);
  const effects = framePhotoEffects(edit, geometry);
  if (capture && edit.frame !== 'none') {
    const footer = basicFooter(geometry);
    captureFooterBounds(capture, geometry, footer);
    if (capture.footerLayout) {
      const { x, y, imageWidth, imageHeight } = geometry;
      capture.footerLayout.photoBounds = visiblePhotoBounds(geometry, { x, y, width: imageWidth, height: imageHeight });
    }
    const size = ({ width, height });
    capture.footerHeightPercent = geometry.footerHeight?.footerHeightPercent
      ?? Math.max(0, footer.height) / (Math.min(size.width, size.height) * geometry.scale) * 100;
    capture.minFooterHeightPercent = geometry.footerHeight?.minFooterHeightPercent;
  }
  const area = { x: geometry.x, y: geometry.y, width: geometry.imageWidth, height: geometry.imageHeight };
  const resolved = effects && canvasPhotoEffects(effects, canvas, area, area, area);
  const swatches = resolved?.swatches;
  paintPhotoBorder(context, resolved?.photoBorder);
  const finish = (target: CanvasRenderingContext2D, scale = 1) => {
    paintPalette(target, swatches);
    capturePalette(capture, geometry, effects?.paletteArea, swatches);
    paintFrameCard(target, geometry.card, scale);
    return target.canvas;
  };
  await readyBasicDecorationFonts(edit, width, height, metadata);
  if (density === 1) {
    await paintBasicDecorations(context, geometry, width, height, edit, metadata, capture);
    return finish(context);
  }
  if (!swatches?.length && !basicLogoMark(geometry, edit, metadata)
    && !frameTextLayout(edit, metadata, Math.min(width, height)).lines.length) return finish(context);
  const display = document.createElement('canvas');
  try {
    display.width = Math.round(geometry.width * density); display.height = Math.round(geometry.height * density);
    const target = display.getContext('2d');
    if (!target) throw new Error('프레임을 그릴 수 없습니다.');
    target.imageSmoothingQuality = 'high';
    target.drawImage(canvas, 0, 0, display.width, display.height);
    target.scale(density, density);
    await paintBasicDecorations(target, geometry, width, height, edit, metadata, capture, undefined, density);
    finish(target, density);
    canvas.width = canvas.height = 0;
    return display;
  } catch (error) { display.width = display.height = 0; throw error; }
}
