import { waitForFrame } from '../waitForFrame.ts';
import { captionFontFamily, clampFrameStyleSize, frameTextRow, validCaptionFont } from '../frameText.ts';
import { brandCatalog, resolveCaptureBrand } from './brandCatalog.ts';
import { captureBlockHeight } from './captureBlockLayout.ts';
import { frameContent } from './content.ts';
import { addDecorationHandle, captureFooterBounds, decorationDelta, offsetDecoration, placeDecorationText } from './decorationPlacement.ts';
import { footerRows, groupedCaptureRoles, hasTextTypography, isGroupedCaptureRole, paintLegacyCaptureBlock, placeFooter, prepareSignature,
  setGroupedCaptureTypography, visibleTextInk } from './footerRenderer.ts';
import type { CaptureLogoPaint, GroupedCaptureText, SignatureLine, TextPaint } from './footerRenderer.ts';
import { alignUnscaledFramePhoto, designedCardDimensions, designedGeometry, framePreviewDensity, galleryBorder } from './geometry.ts';
import type { FooterHeightMetrics } from './geometry.ts';
import { checkFinishedFrameSize, paintFrameCard, validateFrameOutput } from './output.ts';
import { canvasPhotoEffects, capturePalette, framePhotoEffects, paintBackdrop, paintPalette, paintPhotoBorder } from './photoEffects.ts';
import { studioOptions } from './studio.ts';
import { frameBackgroundColor, inheritedFrameTextColor, isDarkFramePaper } from './settings.ts';
import { blurredPrintUsesDarkInk, paintSocialFrame } from './socialFrame.ts';
import { isSocialFrame } from './settings.ts';
import type { FooterPreview, FooterText, FramePreviewCapture } from './previewCapture.ts';
import { visiblePhotoBounds } from './previewCapture.ts';
import type { SolverCanvasPayload } from './solverCanvas.ts';
import { activeFrameFooterHeight, designOptions, frameLogoSize, usesFramePlan, usesSolverLayout, isInstantFrame, validFrameDesign, validFrameMargins } from './settings.ts';
import type { DesignFrameSettings, DesignMetadata, FooterLayout } from './settings.ts';

type Layout = ReturnType<typeof designedGeometry>;
type Rect = Layout['footer'];
type Brand = typeof brandCatalog[number];
type Row = { text: string; weight: number; ratio: number; align?: CanvasTextAlign; singleLine?: boolean; parts?: SignatureLine['row']['parts'];
  style?: NonNullable<FooterLayout['styles']>[FooterText] };
type RowPaint = SignatureLine & { row: Row };
type TextLayout = { lines: { row: Row; text: string; size: number; width: number; height?: number }[]; height: number; width: number };
const manualReferenceWidth = 1000;
type PreparedStrips = { captureText?: TextLayout; identityText?: TextLayout; identityWidth: number; warnings: string[] };
type ManualFooter = { sizeRatio: number; outerWidthRatio: number; logoHeightRatio: number; stackText?: TextLayout;
  strips?: PreparedStrips };
export type DesignedFramePlan = { geometry: Layout; solver?: SolverCanvasPayload; galleryText?: TextLayout; sourceRatio?: number; footerHeight?: FooterHeightMetrics; manual?: ManualFooter };
const imageCache = new WeakMap<Brand, Promise<HTMLImageElement>>();
const logoLuminance = new WeakMap<HTMLImageElement, number>();

function luminance(r: number, g: number, b: number) {
  const linear = (value: number) => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
  return .2126 * linear(r) + .7152 * linear(g) + .0722 * linear(b);
}

export function logoBadge(logo: HTMLImageElement, background: string): string | undefined {
  let value = logoLuminance.get(logo);
  if (value === undefined) {
    const sample = document.createElement('canvas');
    try {
      const scale = 96 / Math.max(logo.naturalWidth, logo.naturalHeight);
      sample.width = Math.max(1, Math.round(logo.naturalWidth * scale));
      sample.height = Math.max(1, Math.round(logo.naturalHeight * scale));
      const ctx = sample.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('로고 대비를 검사할 수 없습니다.');
      try {
        ctx.drawImage(logo, 0, 0, sample.width, sample.height);
        const pixels = ctx.getImageData(0, 0, sample.width, sample.height).data;
        let total = 0, alpha = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          const a = pixels[i + 3] / 255;
          total += luminance(pixels[i] / 255, pixels[i + 1] / 255, pixels[i + 2] / 255) * a;
          alpha += a;
        }
        if (!alpha) throw new Error('빈 로고');
        value = total / alpha;
        logoLuminance.set(logo, value);
      } catch { throw new Error('로고 픽셀을 읽어 대비를 검사하지 못했습니다. 로컬 로고 자산을 확인해 주세요.'); }
    } finally {
      sample.width = 0;
      sample.height = 0;
    }
  }
  const bg = luminance(parseInt(background.slice(1, 3), 16) / 255, parseInt(background.slice(3, 5), 16) / 255, parseInt(background.slice(5, 7), 16) / 255);
  const contrast = (Math.max(value, bg) + .05) / (Math.min(value, bg) + .05);
  return contrast >= 3 ? undefined : '#ffffff';
}

export function loadBrand(brand: Brand): Promise<HTMLImageElement> {
  const cached = imageCache.get(brand);
  if (cached) return cached;
  const loading = new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      void (async () => {
        try {
          if (image.decode) await image.decode();
          if (!image.naturalWidth || !image.naturalHeight) throw new Error('빈 이미지');
          resolve(image);
        } catch { reject(new Error(`${brand.label} 로고를 디코딩하지 못했습니다.`)); }
      })();
    };
    image.onerror = () => reject(new Error(`${brand.label} 로고를 불러오지 못했습니다.`));
    image.src = brand.url;
  });
  imageCache.set(brand, loading);
  void loading.catch(() => { imageCache.delete(brand); });
  return loading;
}

function font(size: number, weight: number, family: string) { return `${weight} ${size}px ${family}`; }
function nonempty(rows: Row[]) { return rows.filter(value => value.text.trim()); }

function row(content: ReturnType<typeof frameContent>, ids: FooterText[],
  weight = 400, ratio = 1, align?: CanvasTextAlign): Row {
  return { ...frameTextRow(content, ids), weight, ratio, align };
}

function informationTokens(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const groups = text.split(' · ');
  return groups.flatMap((part, index) => {
    const group = (index ? '· ' : '') + part + (index < groups.length - 1 ? ' ' : '');
    return ctx.measureText(group.trimEnd()).width <= maxWidth
      ? [group] : group.match(/(?:·\s+\S+|\S+)\s*/gu) ?? [''];
  });
}

function measure(ctx: CanvasRenderingContext2D, rows: Row[], size: number, family: string, maxWidth: number, wrapInformation = false, gallery = false,
  styleBaseSize?: number): TextLayout {
  const lines: TextLayout['lines'] = [];
  const graphemes = wrapInformation || gallery ? new Intl.Segmenter() : undefined;
  for (const entry of rows) {
    const rowSize = entry.style?.size === undefined || styleBaseSize === undefined ? size : styleBaseSize * entry.style.size / 100;
    const actualSize = rowSize * entry.ratio;
    const rowFamily = entry.style?.font === undefined ? family : captionFontFamily(entry.style.font);
    ctx.font = font(actualSize, entry.weight, rowFamily);
    // Preserve words where possible; split unspaced Korean/long lens names without dropping characters.
    for (const paragraph of entry.text.split(/\r?\n/)) {
      const wrap = entry.singleLine && wrapInformation;
      if (entry.singleLine && !wrap) {
        lines.push({ row: entry, text: paragraph, size: actualSize, width: ctx.measureText(paragraph).width });
        continue;
      }
      let line = '';
      const tokens = wrap ? informationTokens(ctx, paragraph, maxWidth) : paragraph.match(/\S+\s*/gu) ?? [''];
      for (const word of tokens) {
        if (line && ctx.measureText(line + word.trimEnd()).width > maxWidth) {
          const text = line.trimEnd();
          lines.push({ row: entry, text, size: actualSize, width: ctx.measureText(text).width });
          line = '';
        }
        if (wrap && ctx.measureText(word.trimEnd()).width <= maxWidth) {
          line += word;
          continue;
        }
        const prefix = wrap && word.startsWith('· ') ? '· ' : '';
        const characters = wrap || gallery ? Array.from(graphemes!.segment(word.slice(prefix.length)), item => item.segment) : word;
        if (prefix && Array.isArray(characters)) characters[0] = prefix + characters[0];
        for (const character of characters) {
          if (line && ctx.measureText(line + character).width > maxWidth) {
            const text = line.trimEnd();
            if (text) lines.push({ row: entry, text, size: actualSize, width: ctx.measureText(text).width });
            line = '';
          }
          line += character;
        }
      }
      const text = line.trimEnd();
      if (text || !paragraph) lines.push({ row: entry, text, size: actualSize, width: ctx.measureText(text).width });
    }
  }
  if (gallery) {
    ctx.textBaseline = 'middle';
    for (const line of lines) {
      ctx.font = font(line.size, line.row.weight, line.row.style?.font === undefined ? family : captionFontFamily(line.row.style.font));
      const ink = ctx.measureText(line.text);
      line.height = Math.max(line.size * 1.3, 2 * Math.max(ink.actualBoundingBoxAscent || 0, ink.actualBoundingBoxDescent || 0));
    }
  }
  return { lines, height: lines.reduce((sum, line) => sum + (line.height ?? line.size * 1.3), 0), width: Math.max(0, ...lines.map(line => line.width)) };
}

export class TextOverflow extends Error {
  readonly dimension: 'width' | 'height';
  declare footerOverflow?: true;

  constructor(message: string, dimension: 'width' | 'height') {
    super(message);
    this.dimension = dimension;
  }
}

type TextRecovery = {
  minimum: number; heightControl: string; reduciblePadding: boolean; warnings: string[]; baseSize: number; manualBaseSize?: number;
};

function fitText(ctx: CanvasRenderingContext2D, rows: Row[], bounds: Rect, size: number, family: string, recovery: TextRecovery, respectMinimum = false): TextLayout {
  const { minimum, heightControl, reduciblePadding, warnings, baseSize, manualBaseSize } = recovery;
  if (manualBaseSize !== undefined) {
    const measured = measure(ctx, rows, size, family, bounds.width, true, true, manualBaseSize);
    if (measured.lines.filter(line => line.row.singleLine).length > 1) {
      warnings.push('하단 EXIF 정보가 한 줄에 들어가지 않아 여러 줄로 표시했습니다.');
    }
    return measured;
  }
  const measureAt = (candidate: number, wrap = false) =>
    measure(ctx, rows, candidate, family, bounds.width, wrap, false, baseSize * (candidate / size));
  const noteShrink = (text: TextLayout) => {
    if (text.lines.some(({ row, size: actual }) =>
      actual < (row.style?.size === undefined ? size : baseSize * row.style.size / 100) * row.ratio)) {
      warnings.push('프레임에 문구를 모두 담기 위해 글자 크기를 자동으로 줄였습니다.');
    }
  };
  let result = measureAt(size);
  for (const factor of [.94, .88, .82, .76, .72]) {
    if (result.height <= bounds.height && result.width <= bounds.width) break;
    if (respectMinimum && size * factor < minimum) break;
    result = measureAt(size * factor);
  }
  const fits = (text: TextLayout) => text.height <= bounds.height + .01 && text.width <= bounds.width + .01;
  // Keep all successful 0.1.6 plans, including their previous shrink steps.
  if (fits(result)) {
    if (respectMinimum) noteShrink(result);
    return result;
  }

  const step = minimum / 15; // Five percentage points of the photo-width-based size.
  function retry(largest: number, wrap: boolean) {
    const smallest = measureAt(minimum, wrap);
    if (!fits(smallest)) return smallest;
    for (let candidate = largest; candidate > minimum; candidate -= step) {
      const text = measureAt(candidate, wrap);
      if (fits(text)) return text;
    }
    return smallest;
  }

  result = retry(size * .72 - step, false);
  if (result.width > bounds.width + .01 && rows.some(entry => entry.singleLine)) {
    result = retry(size, true);
  }
  const shorten = '문구를 짧게 하거나 표시 항목을 줄여 주세요.';
  if (result.width > bounds.width + .01) {
    throw new TextOverflow(`프레임의 글 영역이 너무 좁아 최소 크기로도 문구를 담을 수 없습니다. ${shorten}`, 'width');
  }
  if (!fits(result)) {
    const moreSpace = heightControl ? ` ${heightControl}를 늘려 보세요.` : '';
    const lessPadding = reduciblePadding ? ' 글자 크기를 낮추면 글 영역의 위아래 여백을 줄일 수 있습니다.' : '';
    throw new TextOverflow(`프레임의 글 영역 높이가 부족해 최소 크기로도 문구를 담을 수 없습니다. ${shorten}${moreSpace}${lessPadding}`, 'height');
  }
  if (result.lines.filter(line => line.row.singleLine).length > 1) {
    warnings.push('하단 EXIF 정보가 한 줄에 들어가지 않아 여러 줄로 표시했습니다.');
  }
  noteShrink(result);
  return result;
}

function placedAt(start: number, length: number, itemLength: number, position: number) {
  return start + Math.max(0, length - itemLength) * position;
}

function textPaints(text: TextLayout, bounds: Rect, family: string, align: CanvasTextAlign,
  positionX?: number, positionY?: number): RowPaint[] {
  const xStart = positionX === undefined ? bounds.x : placedAt(bounds.x, bounds.width, text.width, positionX);
  const width = positionX === undefined ? bounds.width : text.width;
  let y = placedAt(bounds.y, bounds.height, text.height, positionY ?? .5);
  return text.lines.map(line => {
    const alignment = line.row.align ?? align;
    const x = alignment === 'center' ? xStart + width / 2 : alignment === 'right' ? xStart + width : xStart;
    const middle = y + (line.height === undefined ? line.size * .65 : line.height / 2);
    y += line.height ?? line.size * 1.3;
    const rowFamily = line.row.style?.font === undefined ? family : captionFontFamily(line.row.style.font);
    return { ...line, family: rowFamily, font: font(line.size, line.row.weight, rowFamily), x, y: middle, align: alignment };
  });
}

function scaleTextLayout(text: TextLayout, scale: number): TextLayout {
  return { height: text.height * scale, width: text.width * scale,
    lines: text.lines.map(line => ({ ...line, size: line.size * scale, width: line.width * scale,
      height: line.height === undefined ? undefined : line.height * scale })) };
}

function paintLines(ctx: CanvasRenderingContext2D, lines: TextPaint[], clip: Rect, capture?: FramePreviewCapture, occupied?: Rect[]) {
  const defaultColor = ctx.fillStyle;
  let activeClip: Rect | undefined;
  for (const line of lines) {
    const nextClip = line.clip ?? clip;
    if (activeClip !== nextClip) {
      if (activeClip) ctx.restore();
      ctx.save();
      ctx.beginPath(); ctx.rect(nextClip.x, nextClip.y, nextClip.width, nextClip.height); ctx.clip();
      ctx.textBaseline = 'middle';
      activeClip = nextClip;
    }
    ctx.textAlign = line.align;
    ctx.font = line.font;
    ctx.fillStyle = line.color ?? defaultColor;
    ctx.fillText(line.text, line.x, line.y);
    occupied?.push(visibleTextInk(ctx, line, nextClip));
    capture?.lines.push({ text: line.text, align: line.align });
  }
  if (activeClip) ctx.restore();
}

const logoBadgeInset = .08;
function logoBadgePadding(bounds: Pick<Rect, 'width' | 'height'>) { return Math.min(bounds.width, bounds.height) * logoBadgeInset; }

export function logoPlacement(brand: Brand, bounds: Rect, badge?: string) {
  const padding = badge ? logoBadgePadding(bounds) : 0;
  const scale = Math.min((bounds.width - padding * 2) / brand.width, (bounds.height - padding * 2) / brand.height);
  const w = brand.width * scale, h = brand.height * scale;
  const x = bounds.x + (bounds.width - w) / 2, y = bounds.y + (bounds.height - h) / 2;
  return { x, y, w, h, padding };
}

function logoFootprint({ x, y, w, h, padding }: ReturnType<typeof logoPlacement>): Rect {
  return { x: x - padding, y: y - padding, width: w + 2 * padding, height: h + 2 * padding };
}

export function paintLogo(ctx: CanvasRenderingContext2D, logo: HTMLImageElement, mark: ReturnType<typeof logoPlacement>,
  badge?: string, tint?: string, density = 1, shift?: Pick<Rect, 'x' | 'y'>) {
  const { w, h, padding } = mark;
  const x = shift ? mark.x + shift.x : mark.x;
  const y = shift ? mark.y + shift.y : mark.y;
  if (badge) {
    ctx.save(); ctx.fillStyle = badge;
    ctx.fillRect(x - padding, y - padding, w + padding * 2, h + padding * 2); ctx.restore();
  }
  if (tint) {
    // Render the SVG at output resolution before masking, rather than enlarging its intrinsic bitmap size.
    const mask = document.createElement('canvas');
    try {
      mask.width = Math.max(1, Math.ceil(w * density)); mask.height = Math.max(1, Math.ceil(h * density));
      const maskContext = mask.getContext('2d');
      if (!maskContext) throw new Error('단색 로고를 합성할 수 없습니다.');
      maskContext.drawImage(logo, 0, 0, mask.width, mask.height);
      maskContext.globalCompositeOperation = 'source-in';
      maskContext.fillStyle = tint;
      maskContext.fillRect(0, 0, mask.width, mask.height);
      ctx.drawImage(mask, x, y, w, h);
    } finally {
      mask.width = 0;
      mask.height = 0;
    }
  } else ctx.drawImage(logo, x, y, w, h);
}

function checkLayout(layout: Layout, maxEdge: number) {
  checkFinishedFrameSize(layout.width, layout.height);
  if (!(maxEdge >= 1) || Math.max(layout.width, layout.height) > maxEdge) throw new Error('계획한 프레임이 출력 긴 변을 초과합니다.');
  for (const rect of [layout.photoWindow, layout.drawRect, layout.footer]) {
    if (![rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) || rect.width <= 0 || rect.height < 0) throw new Error('프레임 영역 계획이 올바르지 않습니다.');
  }
  if (layout.drawRect.height <= 0 || layout.photoWindow.height <= 0) throw new Error('사진 영역이 비어 있습니다.');
  for (const rect of [layout.photoWindow, layout.footer]) {
    if (rect.x < 0 || rect.y < 0 || rect.x + rect.width > layout.width + 1e-7 || rect.y + rect.height > layout.height + 1e-7) throw new Error('프레임 영역이 캔버스 밖에 있습니다.');
  }
}

function brandFor(edit: DesignFrameSettings, options: ReturnType<typeof designOptions>, metadata: DesignMetadata | undefined) {
  const overrides = edit.frameDesign?.metadataOverrides;
  const manualCamera = overrides?.camera ?? edit.frameDesign?.cameraLabel;
  const brandId = options.logo === 'auto' ? resolveCaptureBrand(metadata, edit.frameDesign?.acceptScannerExif, manualCamera) : options.logo;
  const brand = brandCatalog.find(value => value.id === brandId);
  return brand;
}

function typography(edit: DesignFrameSettings, photoWidth: number) {
  if (!validCaptionFont(edit.captionFont ?? 'sans') || (edit.captionSize !== undefined && (!Number.isFinite(edit.captionSize) || edit.captionSize <= 0))) throw new Error('글꼴 설정이 올바르지 않습니다.');
  const family = captionFontFamily(edit.captionFont);
  const baseSize = photoWidth * .024;
  return { family, baseSize, size: baseSize * clampFrameStyleSize(edit.captionSize ?? 100) / 100 };
}

async function readyFonts(size: number, family: string, sample: string, weight?: number) {
  if (document.fonts) {
    await document.fonts.ready;
    await Promise.all((weight === undefined ? [400, 600] : [weight])
      .map(value => document.fonts.load(font(size, value, family), sample)));
  }
}

function readySignatureStyle(style: Row['style'], size: number, family: string, text: string) {
  return !text || (style?.font === undefined && style?.weight === undefined) ? []
    : [readyFonts(size, style.font === undefined ? family : captionFontFamily(style.font), text, style.weight)];
}

function footerPlacement(width: number, footer: Rect, size: number, logoScale: number, brand?: Brand, sizedGalleryLogo = false, minAreaEdge = .01,
  manualLogoHeight?: number) {
  const pad = Math.min(width * .03, footer.width * .06);
  const verticalPad = Math.min(footer.height * .17, size * .9);
  const area = { x: footer.x + pad, y: footer.y + verticalPad,
    width: Math.max(minAreaEdge, footer.width - pad * 2), height: Math.max(minAreaEdge, footer.height - verticalPad * 2) };
  const gap = manualLogoHeight === undefined ? width * .018 : Math.min(width * .018, size * 2);
  const logoWidth = brand ? manualLogoHeight !== undefined
    ? Math.min(area.width * .18 * logoScale, manualLogoHeight * brand.width / brand.height)
    : sizedGalleryLogo
    ? Math.min(area.width * .18, footer.width * .07 * brand.width / brand.height) * logoScale
    : Math.min(area.width * .18 * logoScale, Math.min(area.height, footer.height * .48 * logoScale) * brand.width / brand.height) : 0;
  const logoHeight = brand ? logoWidth * brand.height / brand.width : 0;
  return { area, verticalPad, gap, logoBox: { width: logoWidth, height: logoHeight } };
}

function stackedLogoBox(box: { width: number; height: number }, height: number, hasText: boolean) {
  const scale = box.height && hasText ? Math.min(1, height * .32 / box.height) : 1;
  return { width: box.width * scale, height: box.height * scale };
}

function stackedPositions(area: Rect, textArea: Rect, text: TextLayout | undefined, logoHeight: number, gap: number, padding: number) {
  const top = area.y - padding / 2;
  const bottom = area.y + area.height + padding / 2;
  // Keep both items independently movable within their own part of the footer.
  const separated = text && logoHeight > 0;
  const textEnd = separated ? placedAt(textArea.y, textArea.height, text.height, .5) + text.height : bottom;
  const logoTop = separated ? Math.min(textEnd + gap, bottom - logoHeight) : top;
  return {
    text: { ...textArea, y: top, height: (separated ? logoTop - gap : bottom) - top },
    logo: { ...area, y: logoTop, height: bottom - logoTop },
  };
}

function stackedRows(edit: DesignFrameSettings, content: ReturnType<typeof frameContent>) {
  return nonempty([row(content, ['caption'], 600, 1.08, edit.captionAlign), row(content, ['author'], 400, .9),
    row(content, ['camera'], 600, .85), row(content, ['lens'], 400, .8), row(content, ['settings'], 600, .8),
    row(content, ['dateTime'], 400, .8), row(content, ['film'], 400, .8)]);
}

function stripRows(edit: DesignFrameSettings, options: ReturnType<typeof designOptions>, content: ReturnType<typeof frameContent>,
  styles?: FooterLayout['styles'], manual = false) {
  if (edit.frame !== 'split-signature') return {
    captureRows: nonempty([row(content, ['caption'], 600, 1.08, edit.captionAlign),
      { ...row(content, ['settings', 'dateTime', 'camera', 'lens', 'author'], 400, .8), singleLine: true },
      row(content, ['film'], 400, .8)]),
    identityRows: [],
  };
  const detailed = options.layout === 'detailed';
  const hasLayoutStyle = (id: FooterText) => {
    const style = styles?.[id];
    return style && (style.color === undefined || hasTextTypography(style));
  };
  const parts = (first: FooterText, second: FooterText) => detailed || (manual && (hasLayoutStyle(first) || hasLayoutStyle(second)))
    ? [row(content, [first], 600), row(content, [second])]
    : [row(content, [first, second], 600)];
  const styled = (rows: Row[]) => nonempty(rows).map(entry => {
    const id = entry.parts?.length === 1 ? entry.parts[0].id : undefined;
    const style = id && styles?.[id];
    return style && (manual || style.weight !== undefined) ? { ...entry, style, weight: style.weight ?? entry.weight } : entry;
  });
  return {
    captureRows: styled([...parts('settings', 'dateTime'), row(content, ['film'], 400, .8)]),
    identityRows: styled([...parts('camera', 'lens'), row(content, ['caption'], 600, 1.08, edit.captionAlign),
      row(content, ['author'], 400, .9)]),
  };
}

function withoutCaptureTypography(layout?: FooterLayout): FooterLayout | undefined {
  if (!layout?.styles) return layout;
  const styles = { ...layout.styles };
  for (const role of groupedCaptureRoles) delete styles[role];
  return { ...layout, styles };
}

function withoutCaptureRows(rows: Row[], content: ReturnType<typeof frameContent>) {
  return nonempty(rows.map(row => ({ ...row, ...frameTextRow(content,
    (row.parts ?? []).map(part => part.id).filter(id => !isGroupedCaptureRole(id))) })));
}

function fitStrip(ctx: CanvasRenderingContext2D, { area, gap, logoBox }: ReturnType<typeof footerPlacement>, size: number, family: string,
  { captureRows, identityRows }: ReturnType<typeof stripRows>, logo: boolean, swapped: boolean, recovery: TextRecovery,
  prepared?: PreparedStrips, scale = 1) {
  const identityHasContent = identityRows.length > 0 || logo;
  const captureHasContent = captureRows.length > 0;
  const identityTextWidth = prepared ? 0 : measure(ctx, identityRows, size, family, Number.MAX_VALUE, false, false, recovery.baseSize).width;
  const identityGap = logo && identityRows.length ? gap * 2 : 0;
  const desiredWidth = logoBox.width + identityGap + identityTextWidth;
  const identityWidth = prepared ? prepared.identityWidth * scale
    : identityHasContent ? (captureHasContent ? Math.min(area.width * .61, desiredWidth) : area.width) : 0;
  const captureWidth = captureHasContent ? (identityHasContent ? Math.max(.01, area.width - identityWidth - gap * 2) : area.width) : 0;
  const identityArea = { ...area, x: swapped ? area.x : area.x + area.width - identityWidth, width: identityWidth };
  const captureArea = { ...area, x: swapped && identityHasContent ? area.x + identityWidth + gap * 2 : area.x, width: captureWidth };
  const captureText = prepared
    ? prepared.captureText && scaleTextLayout(prepared.captureText, scale)
    : captureHasContent ? fitText(ctx, captureRows, captureArea, size, family, recovery) : undefined;
  const captureFont = ctx.font;
  if (!identityHasContent) return { captureArea, captureText, captureFont };
  const reserved = logo ? Math.min(logoBox.width, identityArea.width * (identityRows.length ? .45 : 1)) : 0;
  const textArea = { ...identityArea, x: identityArea.x + reserved + identityGap, width: Math.max(.01, identityArea.width - reserved - identityGap) };
  const text = prepared?.identityText ? scaleTextLayout(prepared.identityText, scale)
    : fitText(ctx, identityRows, textArea, size, family, recovery);
  return { captureArea, captureText, captureFont, identity: { identityArea, identityGap, reserved, textArea, text } };
}

function placeSignatureFooter(ctx: CanvasRenderingContext2D, { area, gap, logoBox }: ReturnType<typeof footerPlacement>,
  rows: ReturnType<typeof footerRows>, baseSize: number, positions: FooterLayout['positions'], badge = false, manual = false) {
  const padding = badge ? logoBadgePadding(logoBox) : 0;
  // Match the box that paintLogo actually fills, including the contrast badge.
  const scale = badge ? 1 - 2 * logoBadgeInset : 1;
  const mark = { width: logoBox.width * scale + 2 * padding, height: logoBox.height * scale + 2 * padding };
  return placeFooter(ctx, area, gap, rows, mark, positions, manual ? .001 : baseSize * .375, manual);
}

async function planManualFooter(width: number, height: number, edit: DesignFrameSettings, metadata: DesignMetadata | undefined,
  maxEdge: number, signal?: AbortSignal): Promise<DesignedFramePlan> {
  const referenceWidth = manualReferenceWidth;
  const { rawWidth, windowWidth } = designedCardDimensions(width, height, edit);
  const shortEdge = Math.min(width, height);
  const options = designOptions(edit), content = frameContent(edit, metadata);
  const fixedBlock = captureBlockHeight(edit) !== undefined;
  const brand = brandFor(edit, options, metadata), logoScale = fixedBlock ? 1 : (options.logoSizePercent ?? options.logoSize) / 100;
  const logoHeightRatio = Math.min(.07, shortEdge * .065 / windowWidth) * logoScale;
  const manual: ManualFooter = { outerWidthRatio: rawWidth / windowWidth,
    sizeRatio: edit.frame === 'exif-bar' ? 1 : Math.min(1, shortEdge * 2 / windowWidth), logoHeightRatio };
  const { family, baseSize, size } = typography(edit, referenceWidth * manual.sizeRatio);
  const originalLayout = edit.frame === 'split-signature' ? options.footerLayout : undefined;
  const layout = fixedBlock ? withoutCaptureTypography(originalLayout) : originalLayout;
  const templateStyles = layout?.base === 'template' ? layout.styles : undefined;
  const rows = layout && layout.base !== 'template' ? footerRows(edit, content, layout, baseSize, size) : undefined;
  const stack = edit.frame === 'gallery' || isInstantFrame(edit.frame);
  const strips = stripRows(edit, options, content, templateStyles, true);
  const stackRows = stack ? stackedRows(edit, content) : [];
  let minimum = 0;
  if (brand || stackRows.length || rows?.length || strips.captureRows.length || strips.identityRows.length) {
    const texts = [...stackRows, ...strips.captureRows, ...strips.identityRows];
    await waitForFrame(Promise.all([
      readyFonts(size, family, texts.map(entry => entry.text).join(' ')),
      ...(rows ?? []).map(entry => readyFonts(entry.size, entry.family, entry.text, entry.weight === 700 ? 700 : undefined)),
      ...texts.flatMap(entry => readySignatureStyle(entry.style, baseSize * (entry.style?.size ?? 100) / 100, family, entry.text)),
    ]), signal);
    signal?.throwIfAborted();
    const sample = document.createElement('canvas');
    try {
      sample.width = sample.height = 1;
      const context = sample.getContext('2d');
      if (!context) throw new Error('이 브라우저에서는 캔버스를 사용할 수 없습니다.');
      const footer = { x: 0, y: 0, width: referenceWidth, height: referenceWidth };
      const padSize = rows ? baseSize * .45 : size;
      const placement = footerPlacement(referenceWidth * manual.outerWidthRatio, footer, padSize, logoScale, brand,
        false, 0, referenceWidth * logoHeightRatio);
      const { area, gap, logoBox } = placement;
      let innerHeight = logoBox.height;
      if (rows) {
        const placed = placeSignatureFooter(context, placement, rows, baseSize, undefined, false, true);
        if (!('dimension' in placed)) innerHeight = placed.contentHeight;
      } else if (stack) {
        const text = measure(context, stackRows, size, family, area.width, false, true, baseSize);
        if (stackRows.length) manual.stackText = text;
        innerHeight += text.height + (brand && stackRows.length ? gap : 0);
      } else {
        const warnings: string[] = [];
        const recovery = { minimum: 0, heightControl: '', reduciblePadding: false, warnings, baseSize, manualBaseSize: baseSize };
        const fitted = fitStrip(context, placement, size, family, strips, !!brand, options.swapSides, recovery);
        manual.strips = { captureText: fitted.captureText, identityText: fitted.identity?.text,
          identityWidth: fitted.identity?.identityArea.width ?? 0, warnings };
        innerHeight = Math.max(innerHeight, fitted.captureText?.height ?? 0, fitted.identity?.text.height ?? 0);
      }
      // Invert the renderer's padding and leave a small tolerance for scaled font metrics.
      if (innerHeight) minimum = (Math.min(innerHeight / .66, innerHeight + 1.8 * padSize) + .5) * windowWidth / referenceWidth;
    } finally { sample.width = sample.height = 0; }
  }
  const footerHeight: FooterHeightMetrics = {};
  const geometry = designedGeometry(width, height, edit, maxEdge, minimum, footerHeight);
  return { geometry, sourceRatio: width / height, footerHeight, manual };
}

/** Measure from the cropped source proportions so line breaks agree at every output size. */
export async function planDesignedFrame(width: number, height: number, edit: DesignFrameSettings, metadata: DesignMetadata | undefined, maxEdge: number, signal?: AbortSignal): Promise<DesignedFramePlan> {
  if (isSocialFrame(edit.frame)) {
    return { geometry: designedGeometry(width, height, edit, maxEdge), sourceRatio: width / height };
  }
  if (usesSolverLayout(edit)) {
    const { planSolverFrame } = await import('./solverCanvas.ts');
    return planSolverFrame(width, height, edit, metadata, maxEdge, signal);
  }
  if (activeFrameFooterHeight(edit) !== undefined) return planManualFooter(width, height, edit, metadata, maxEdge, signal);
  const footerHeight: FooterHeightMetrics = {};
  if (edit.frame === 'exif-bar' || edit.frame === 'split-signature') {
    return { geometry: designedGeometry(width, height, edit, maxEdge, 0, footerHeight), sourceRatio: width / height, footerHeight };
  }
  const rows = edit.frame === 'gallery' ? stackedRows(edit, frameContent(edit, metadata)) : [];
  const sizedGalleryLogo = edit.frame === 'gallery' && edit.frameDesign?.logoSizePercent !== undefined;
  if (!rows.length && !sizedGalleryLogo) return { geometry: designedGeometry(width, height, edit, maxEdge, 0, footerHeight), footerHeight };

  const base = designedGeometry(width, height, { ...edit, frameOutput: undefined }, 1280);
  const referenceWidth = 1000;
  const normalize = referenceWidth / base.photoWindow.width;
  const footer = { x: base.footer.x * normalize, y: 0, width: referenceWidth, height: base.footer.height * normalize };
  const outerWidth = edit.frameMargins === undefined ? footer.width + 2 * footer.x
    : footer.width + footer.x + Math.min(width, height) / width * referenceWidth * edit.frameMargins.right / 100;
  const { family, size } = typography(edit, referenceWidth);
  const options = designOptions(edit), brand = brandFor(edit, options, metadata);
  const logoScale = captureBlockHeight(edit) === undefined ? (options.logoSizePercent ?? options.logoSize) / 100 : 1;
  const { area, gap, logoBox } = footerPlacement(outerWidth, footer, size, logoScale, brand, sizedGalleryLogo);
  let text: TextLayout | undefined;
  if (rows.length) {
    await waitForFrame(readyFonts(size, family, rows.map(entry => entry.text).join(' ')), signal);
    signal?.throwIfAborted();
    const sample = document.createElement('canvas');
    try {
      sample.width = sample.height = 1;
      const context = sample.getContext('2d');
      if (!context) throw new Error('이 브라우저에서는 캔버스를 사용할 수 없습니다.');
      text = measure(context, rows, size, family, area.width, false, true);
    } finally { sample.width = sample.height = 0; }
    if (text.width > area.width + 1e-7) throw new TextOverflow('프레임의 글 영역이 너무 좁아 문구를 담을 수 없습니다. 문구를 짧게 해 주세요.', 'width');
  }

  const textHeight = text?.height ?? 0;
  const hasText = text !== undefined;
  const available = (space: typeof area, box: typeof logoBox) =>
    space.height - (brand ? stackedLogoBox(box, space.height, hasText && !sizedGalleryLogo).height + (hasText ? gap : 0) : 0);
  let required = 0;
  if (textHeight > available(area, logoBox)) {
    // Padding and the logo grow with the footer, but the remaining text space always increases.
    let low = footer.height;
    let high = textHeight + 2 * size * .9 + (brand ? (hasText ? gap : 0) + area.width * .18 * logoScale * brand.height / brand.width : 0) + .01;
    while (high - low > .01) {
      const middle = (low + high) / 2;
      const candidate = footerPlacement(outerWidth, { ...footer, height: middle }, size, logoScale, brand, sizedGalleryLogo);
      if (textHeight > available(candidate.area, candidate.logoBox)) low = middle;
      else high = middle;
    }
    required = high * width / referenceWidth;
  }
  const geometry = designedGeometry(width, height, edit, maxEdge, required, footerHeight);
  if (!text) return { geometry, footerHeight };
  const scale = geometry.photoWindow.width / referenceWidth;
  return { geometry, footerHeight, galleryText: scaleTextLayout(text, scale) };
}

/** Composes real pixels. A supplied full-source layout survives caller-side photo downsampling. */
export async function composeDesignedFrame(
  photo: HTMLCanvasElement, edit: DesignFrameSettings, metadata: DesignMetadata | undefined, maxEdge: number, plan?: DesignedFramePlan, previewEdge?: number,
  reducedPreview = false, capture?: FramePreviewCapture, cpuPreview = false,
): Promise<{ canvas: HTMLCanvasElement; warnings: string[] }> {
  return composeDesignedLayer(photo, photo.width, photo.height, edit, metadata, maxEdge, plan, undefined, previewEdge, reducedPreview, undefined, capture, cpuPreview);
}

/** Transparent RGBA8 text/logo layer. */
export async function composeDesignedDecorations(width: number, height: number, edit: DesignFrameSettings,
  metadata: DesignMetadata | undefined, maxEdge: number, plan: DesignedFramePlan, signal?: AbortSignal, band?: Omit<FooterBand, 'pixels'>) {
  return composeDesignedLayer(undefined, width, height, edit, metadata, maxEdge, plan, signal, undefined, false, band);
}

export function paintDesignedFooter(width: number, height: number, edit: DesignFrameSettings, metadata: DesignMetadata | undefined,
  maxEdge: number, plan: DesignedFramePlan, signal: AbortSignal, top: number, pixels: ImageData, left = 0) {
  return composeDesignedLayer(undefined, width, height, edit, metadata, maxEdge, plan, signal, undefined, false,
    { top, left, width: pixels.width, height: pixels.height, pixels });
}

async function prepareLegacyPaint(edit: DesignFrameSettings, metadata: DesignMetadata | undefined, options: ReturnType<typeof designOptions>,
  geometry: Layout, galleryText?: TextLayout, manual?: ManualFooter, signal?: AbortSignal) {
  const content = frameContent(edit, metadata);
  const brand = brandFor(edit, options, metadata);
  const { family, baseSize, size } = typography(edit, geometry.photoWindow.width * (manual?.sizeRatio ?? 1));
  const originalFooterLayout = edit.frame === 'split-signature' ? edit.frameDesign?.footerLayout : undefined;
  const footerLayout = captureBlockHeight(edit) === undefined ? originalFooterLayout : withoutCaptureTypography(originalFooterLayout);
  const templateLayout = footerLayout?.base === 'template' ? footerLayout : undefined;
  const rows = footerLayout && !templateLayout ? footerRows(edit, content, footerLayout, baseSize, size) : undefined;
  const { positions: templatePositions, styles: templateStyles } = templateLayout ?? {};
  const textStyles = edit.frame === 'split-signature' ? templateStyles : edit.frameDesign?.decorationStyles;
  const styledFonts = Object.entries(textStyles ?? {})
    .flatMap(([id, style]) => readySignatureStyle(style, size, family, content[id as FooterText]));
  if (options.captureBlock) {
    for (const id of groupedCaptureRoles) {
      const style = originalFooterLayout?.styles?.[id] ?? edit.frameDesign?.decorationStyles?.[id];
      styledFonts.push(...readySignatureStyle(style, size, family, content[id]));
    }
  }
  const [logo] = await waitForFrame(Promise.all([
    brand ? loadBrand(brand) : Promise.resolve(undefined),
    rows ? Promise.all(rows.map(row => readyFonts(row.size, row.family, row.text, row.weight === 700 ? 700 : undefined)))
      : galleryText ? undefined : readyFonts(size, family, `${content.caption} ${content.author} ${content.camera} ${content.lens} 촬영${content.film ? ` ${content.film}` : ''}`),
    ...styledFonts,
  ]), signal);
  return { content, brand, family, baseSize, size, footerLayout, rows, templatePositions, templateStyles, logo };
}

type FooterBand = { top: number; height: number; left?: number; width?: number; pixels?: ImageData };

function paintPhotoLayer(canvas: HTMLCanvasElement, geometry: Layout, density: number, photo: HTMLCanvasElement | undefined,
  background: string, footerBand: FooterBand | undefined, cpuPreview: boolean, edit: DesignFrameSettings) {
  canvas.width = footerBand?.width ?? Math.round(geometry.width * density);
  canvas.height = footerBand?.height ?? Math.round(geometry.height * density);
  const ctx = cpuPreview ? canvas.getContext('2d', { willReadFrequently: true }) : canvas.getContext('2d');
  if (!ctx) throw new Error('이 브라우저에서는 캔버스를 사용할 수 없습니다.');
  if (footerBand) {
    if (footerBand.pixels) ctx.putImageData(footerBand.pixels, 0, 0);
    // Keep text and logo coordinates in the original output space.
    ctx.translate(0 - (footerBand.left ?? 0), 0 - footerBand.top);
  }
  ctx.fillStyle = background;
  if (photo) ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (density !== 1) ctx.scale(density, density);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  const { drawRect: draw, photoWindow: window } = photo && !edit.frameOutput
    ? alignUnscaledFramePhoto(geometry.drawRect, geometry.photoWindow, photo.width, photo.height) : geometry;
  const effects = photo && framePhotoEffects(edit, geometry);
  const colors = effects && photo ? canvasPhotoEffects(effects, photo, draw, window) : undefined;
  paintBackdrop(ctx, colors?.backdrop);
  paintPhotoBorder(ctx, colors?.photoBorder);
  ctx.save(); ctx.beginPath();
  ctx.rect(window.x, window.y, window.width, window.height); ctx.clip();
  if (photo) ctx.drawImage(photo, draw.x, draw.y, draw.width, draw.height); ctx.restore();
  return { ctx, swatches: colors?.swatches, paletteArea: effects?.paletteArea };
}

const maxFooterHeight = 24;

function canFitTallerFooter(geometry: Layout, edit: DesignFrameSettings, maxEdge: number, currentHeight: number,
  fits: (layout: Layout, type: ReturnType<typeof typography>) => boolean) {
  // Recover cropped source dimensions even when the preview photo was downsampled.
  const width = Math.round(geometry.drawRect.width / geometry.scale);
  const height = Math.round(geometry.drawRect.height / geometry.scale);
  for (let footerHeight = maxFooterHeight; footerHeight > currentHeight; footerHeight--) {
    try {
      const taller = designedGeometry(width, height, { ...edit, frameDesign: { ...edit.frameDesign, footerHeight } }, maxEdge);
      checkLayout(taller, maxEdge);
      if (fits(taller, typography(edit, taller.photoWindow.width))) return true;
    } catch { /* Keep the original error while checking other slider values. */ }
  }
  return false;
}

async function composeDesignedLayer(photo: HTMLCanvasElement | undefined, photoWidth: number, photoHeight: number,
  edit: DesignFrameSettings, metadata: DesignMetadata | undefined, maxEdge: number, plan?: DesignedFramePlan, signal?: AbortSignal, previewEdge?: number,
  reducedPreview = false, footerBand?: FooterBand, capture?: FramePreviewCapture, cpuPreview = false,
): Promise<{ canvas: HTMLCanvasElement; warnings: string[] }> {
  // Validate the edit even with a reused layout, without recomputing that output plan.
  if (!photoWidth || !photoHeight) throw new Error('합성할 사진이 비어 있습니다.');
  if (edit.frameOutput !== undefined && !validateFrameOutput(edit.frameOutput)) throw new Error('완성본 출력 규격이 올바르지 않습니다.');
  if (!usesFramePlan(edit) || (edit.frameDesign !== undefined && !validFrameDesign(edit.frameDesign))) throw new Error('새 프레임 설정이 올바르지 않습니다.');
  if (!Number.isFinite(edit.frameWidth) || edit.frameWidth < 0 || edit.frameWidth > 100) throw new Error('프레임 여백이 올바르지 않습니다.');
  if (edit.frameMargins !== undefined && !validFrameMargins(edit.frameMargins)) throw new Error('네 변 여백이 올바르지 않습니다.');
  const { geometry, galleryText, sourceRatio, footerHeight, manual, solver } = plan ?? await planDesignedFrame(photoWidth, photoHeight, edit, metadata, maxEdge);
  checkLayout(geometry, maxEdge);
  // Caller resizing may round each source dimension by one pixel, but must not upscale or distort a different crop.
  if (!reducedPreview && (geometry.drawRect.width > photoWidth + 1 || geometry.drawRect.height > photoHeight + 1))
    throw new Error('사진 해상도가 출력 계획보다 작습니다. 계획한 drawRect 크기로 사진을 준비해 주세요.');
  const ratio = sourceRatio ?? geometry.drawRect.width / geometry.drawRect.height;
  if (Math.abs(photoWidth - photoHeight * ratio) > 1 && Math.abs(photoHeight - photoWidth / ratio) > 1) throw new Error('사진 비율과 출력 계획이 다릅니다. 같은 보정·crop의 사진을 사용해 주세요.');
  const options = designOptions(edit);
  const social = isSocialFrame(edit.frame);
  const legacy = solver || social ? undefined : await prepareLegacyPaint(edit, metadata, options, geometry, galleryText, manual, signal);
  const warnings = [...(solver?.warnings ?? legacy?.content.warnings ?? [])];
  signal?.throwIfAborted();
  const canvas = document.createElement('canvas');
  const density = framePreviewDensity(geometry, previewEdge);
  try {
    const { ctx, swatches, paletteArea } = paintPhotoLayer(canvas, geometry, density, photo, solver?.background ?? frameBackgroundColor(edit), footerBand, cpuPreview, edit);
    const coverDecorations = edit.frame === 'magazine';
    const finish = () => {
      paintPalette(ctx, swatches);
      if (photo && !coverDecorations) paintFrameCard(ctx, geometry.card, density);
      if (swatches) capturePalette(capture, geometry, paletteArea, swatches);
      if (!solver && capture?.footerLayout) {
        const frame = { width: footerBand ? geometry.width : canvas.width / density, height: footerBand ? geometry.height : canvas.height / density };
        capture.footerLayout.photoBounds = visiblePhotoBounds(frame, geometry.drawRect, geometry.photoWindow);
      }
      return { canvas, warnings: [...new Set(warnings)] };
    };
    if (photo && coverDecorations) paintFrameCard(ctx, geometry.card, density);
    if (social) {
      const content = frameContent(edit, metadata);
      const brand = brandFor(edit, options, metadata);
      const family = captionFontFamily(edit.captionFont);
      const [image] = await waitForFrame(Promise.all([
        brand ? loadBrand(brand) : Promise.resolve(undefined),
        readyFonts(geometry.width * .03, family, [content.caption, content.camera, content.author, content.film,
          content.lens, content.settings, content.dateTime].join(' ')),
      ]), signal);
      const dark = edit.frame === 'blurred-print' ? !blurredPrintUsesDarkInk(studioOptions(edit)) : isDarkFramePaper(edit);
      const neutral = brand && 'neutralMonochrome' in brand && brand.neutralMonochrome;
      const badge = image && dark && !neutral ? logoBadge(image, '#151515') : undefined;
      const tint = neutral ? (dark ? '#ffffff' : '#151515') : undefined;
      const socialLogo = image && brand ? Object.assign((bounds: Rect) => {
        paintLogo(ctx, image, logoPlacement(brand, bounds, badge), badge, tint, density);
        if (capture) capture.logo = brand.label;
      }, { measure: (bounds: Rect) => logoFootprint(logoPlacement(brand, bounds, badge)) }) : undefined;
      warnings.push(...content.warnings, ...paintSocialFrame(ctx, geometry, edit, content, family, socialLogo, capture));
      return finish();
    }
    if (solver) {
      const { paintSolverDecorations } = await import('./solverCanvas.ts');
      await paintSolverDecorations(ctx, solver, edit, capture, density, signal);
      return finish();
    }
    const { content, brand, family, baseSize, size, footerLayout, rows, templatePositions, templateStyles, logo } = legacy!;
    const dark = isDarkFramePaper(edit);
    const neutral = !!brand && 'neutralMonochrome' in brand && brand.neutralMonochrome === true;
    const tint = neutral ? (dark ? '#ffffff' : '#151515') : undefined;
    const badge = logo && !neutral && dark ? logoBadge(logo, frameBackgroundColor(edit)) : undefined;
    const textColor = inheritedFrameTextColor(edit);
    ctx.fillStyle = textColor;
    const { footer, photoWindow: window } = geometry;
    const frameWidth = footerBand ? geometry.width : canvas.width / density, frameHeight = footerBand ? geometry.height : canvas.height / density;
    const frame = { width: frameWidth, height: frameHeight };
    const grouped: GroupedCaptureText | undefined = options.captureBlock ? {} : undefined;
    const blockHeight = captureBlockHeight(edit);
    const logoScale = blockHeight === undefined ? (options.logoSizePercent ?? options.logoSize) / 100 : 1;
    const manualLogoHeight = manual && window.width * manual.logoHeightRatio;
    let unscaledLogoHeight = 0;
    const occupied: Rect[] | undefined = grouped ? [] : undefined;
    let groupedLogo: CaptureLogoPaint | undefined;
    const paintPlacedLogo = (image: HTMLImageElement, label: string, mark: ReturnType<typeof logoPlacement>, shift?: Pick<Rect, 'x' | 'y'>) => {
      if (!grouped) {
        paintLogo(ctx, image, mark, badge, tint, density, shift);
        return;
      }
      const { x, y, w, h, padding } = mark;
      const box = { x: x - padding + (shift?.x ?? 0), y: y - padding + (shift?.y ?? 0),
        width: w + 2 * padding, height: h + 2 * padding };
      groupedLogo = { box, label, draw: target => {
        const scale = target.width / box.width;
        paintLogo(ctx, image, { x: target.x + padding * scale, y: target.y + padding * scale,
          w: w * scale, h: h * scale, padding: padding * scale }, badge, tint, density);
      } };
    };
    const paintGrouped = () => {
      if (!grouped) return;
      const stacked = edit.frame === 'gallery' || isInstantFrame(edit.frame);
      const strips = !stacked && stripRows(edit, options, content);
      const sourceRows = strips ? [...strips.captureRows, ...strips.identityRows] : stackedRows(edit, content);
      for (const id of groupedCaptureRoles) {
        const decorationStyle = edit.frameDesign?.decorationStyles?.[id];
        const signatureStyle = edit.frame === 'split-signature' ? edit.frameDesign?.footerLayout?.styles?.[id] : undefined;
        if (!content[id].trim() || (blockHeight === undefined && (id !== 'lens' || !decorationStyle))) continue;
        const source = rows?.find(row => row.id === id);
        const row = sourceRows.find(row => row.parts?.some(part => part.id === id));
        const base = source?.baseSize ?? baseSize * (row?.ratio ?? 1);
        setGroupedCaptureTypography(grouped, id, content[id], { x: footer.x, y: footer.y + footer.height / 2 },
          base, base * clampFrameStyleSize(edit.captionSize ?? 100) / 100, edit.captionFont ?? 'sans',
          source?.weight ?? row?.weight ?? 400, signatureStyle ?? decorationStyle);
      }
      if (blockHeight !== undefined && logo && brand && unscaledLogoHeight > 0) {
        const sizePercent = clampFrameStyleSize(frameLogoSize(edit));
        const height = unscaledLogoHeight * sizePercent / 100, aspect = brand.width / brand.height;
        const width = height * aspect;
        const box = groupedLogo?.box ?? { x: footer.x, y: footer.y + (footer.height - height) / 2, width, height };
        groupedLogo = { box, label: brand.label, preferred: { height, aspect, sizePercent },
          draw: target => paintLogo(ctx, logo, logoPlacement(brand, target, badge), badge, tint, density) };
      }
      paintLegacyCaptureBlock(ctx, grouped, groupedLogo, footer, frame, occupied!,
        Math.min(window.width, window.height), options.separator, textColor, capture, geometry.card,
        edit.frame === 'none' ? undefined : edit.frameDesign?.captureBlockPositions?.[edit.frame], blockHeight);
    };
    if (capture) {
      captureFooterBounds(capture, { width: frameWidth, height: frameHeight }, footer);
      capture.footerHeightPercent = footerHeight?.footerHeightPercent;
      capture.minFooterHeightPercent = footerHeight?.minFooterHeightPercent;
    }
    if (manual && footer.height === 0) return finish();
    const normalized = (box: Rect): Rect => ({ x: box.x / frameWidth, y: box.y / frameHeight,
      width: box.width / frameWidth, height: box.height / frameHeight });
    if (footerLayout !== undefined && rows) {
      const place = (layout: Layout, textRows: typeof rows, textBaseSize: number) => {
        const placement = footerPlacement(layout.footer.width * (manual?.outerWidthRatio ?? 1), layout.footer,
          textBaseSize * .45, logoScale, brand, false, 0, manualLogoHeight);
        return placeSignatureFooter(ctx, placement, textRows, textBaseSize, footerLayout.positions, !!badge, !!manual);
      };
      unscaledLogoHeight = footerPlacement(geometry.footer.width * (manual?.outerWidthRatio ?? 1), footer,
        baseSize * .45, logoScale, brand, false, 0, manualLogoHeight).logoBox.height;
      let placed = place(geometry, rows, baseSize);
      if ('dimension' in placed && blockHeight !== undefined) {
        placed = placeFooter(ctx, footer, 0, rows.filter(row => !isGroupedCaptureRole(row.id)), { width: 0, height: 0 },
          footerLayout.positions, baseSize * .375);
      }
      if ('dimension' in placed) {
        const height = placed.dimension === 'height';
        const message = height ? '프레임의 글 영역 높이가 부족해 최소 크기로도 문구를 담을 수 없습니다.'
          : '프레임의 글 영역이 너무 좁아 최소 크기로도 문구를 담을 수 없습니다.';
        const error = new TextOverflow(`${message} 문구를 짧게 하거나 표시 항목을 줄여 주세요.${height ? ' 하단 띠 높이를 늘려 보세요.' : ''}`, placed.dimension);
        if (capture && height && options.footerHeight < maxFooterHeight) {
          const canFit = canFitTallerFooter(geometry, edit, maxEdge, options.footerHeight, (taller, type) =>
            !('dimension' in place(taller, footerRows(edit, content, footerLayout, type.baseSize, type.size), type.baseSize)));
          if (canFit) error.footerOverflow = true;
        }
        throw error;
      }

      const preview: FooterPreview | undefined = capture ? { bounds: normalized(placed.bounds), elements: [] } : undefined;
      ctx.save();
      ctx.beginPath(); ctx.rect(footer.x, footer.y, footer.width, footer.height); ctx.clip();
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      for (const { line, block, box } of placed.text) {
        const baseline = box.y + line.baseline;
        if (grouped && isGroupedCaptureRole(line.row.id)) {
          grouped[line.row.id] = { text: line.row.text, font: line.font, color: line.row.color, x: box.x, y: box.y + box.height / 2,
            textStyle: { font: line.row.font, weight: line.row.weight },
            ...(line.size < line.row.size && { sizeFitted: true, fittedSize: 100 * line.size / line.row.baseSize }) };
          continue;
        }
        ctx.font = line.font;
        ctx.fillStyle = line.row.color ?? textColor;
        ctx.fillText(line.row.text, box.x + line.left, baseline);
        occupied?.push(visibleTextInk(ctx, { text: line.row.text, font: line.font, align: 'left', x: box.x + line.left, y: baseline }, footer));
        capture?.lines.push({ text: line.row.text, align: 'left' });
        preview?.elements.push({ id: line.row.id, block, text: line.row.text, box: normalized(box), baseline: baseline / frameHeight,
          textStyle: { font: line.row.font, weight: line.row.weight }, ...(line.size < line.row.size && { sizeFitted: true }) });
      }
      ctx.fillStyle = textColor;
      if (logo && brand && placed.logo) {
        paintPlacedLogo(logo, brand.label, logoPlacement(brand, placed.logo, badge));
        if (!grouped) {
          if (capture) capture.logo = brand.label;
          preview?.elements.push({ id: 'logo', block: 'logo', text: brand.label, box: normalized(placed.logo) });
        }
      }
      ctx.restore();
      if (capture) capture.footerLayout = preview;
      paintGrouped();
      if (blockHeight === undefined ? placed.shrunk : placed.text.some(({ line }) =>
        !isGroupedCaptureRole(line.row.id) && line.size < line.row.size))
        warnings.push('프레임에 문구를 모두 담기 위해 글자 크기를 자동으로 줄였습니다.');
      return finish();
    }
    const sizedGalleryLogo = edit.frame === 'gallery' && options.logoSizePercent !== undefined;
    const border = sizedGalleryLogo ? galleryBorder(window.width, window.height, edit) : undefined;
    const outerWidth = manual ? window.width * manual.outerWidthRatio : border ? window.width + border.left + border.right
      : geometry.contentWidth ?? (galleryText ? edit.frameMargins === undefined ? footer.width + 2 * footer.x
        : footer.width + footer.x + Math.min(window.width, window.height) * edit.frameMargins.right / 100 : geometry.width);
    const placement = footerPlacement(outerWidth, footer, size, logoScale, brand, sizedGalleryLogo, .01, manualLogoHeight);
    const { area, verticalPad, gap, logoBox } = placement;
    unscaledLogoHeight = logoBox.height;
    const minimum = Math.min(size, baseSize * 75 / 100);
    const heightControl = !isInstantFrame(edit.frame) && edit.frame !== 'gallery' && options.footerHeight < maxFooterHeight
      && footer.height < (footer.width + (footer.x - (geometry.card?.rect.x ?? 0)) * 2) * (maxFooterHeight / 100)
      ? '하단 띠 높이' : '';
    const recovery = { minimum, heightControl, reduciblePadding: verticalPad > minimum * .9, warnings, baseSize, manualBaseSize: manual ? baseSize : undefined };
    const { textPositionX, textPositionY, logoPositionX, logoPositionY } = options;
    const decorationPositions = edit.frameDesign?.decorationPositions;

    const paintDecorationText = (lines: RowPaint[], clip: Rect) => {
      const measured = lines.map(line => ({ ...line, baseSize: baseSize * line.row.ratio }));
      paintLines(ctx, placeDecorationText(ctx, measured, frame, footer, decorationPositions, capture, clip, edit, grouped), clip, capture, occupied);
    };

    const paintDecorationLogo = (logo: HTMLImageElement, brand: Brand, mark: ReturnType<typeof logoPlacement>) => {
      const box = logoFootprint(mark);
      const shift = decorationPositions?.logo ? decorationDelta(footer, box, decorationPositions.logo) : undefined;
      paintPlacedLogo(logo, brand.label, mark, shift);
      if (!grouped) addDecorationHandle(capture, frame, footer, 'logo', brand.label, shift ? offsetDecoration(box, shift) : box);
    };

    const paintStack = (text: TextLayout | undefined, textArea: Rect, stackArea: Rect, mark: typeof logoBox, padding: number) => {
      const positions = textPositionY === undefined && logoPositionY === undefined
        ? undefined : stackedPositions(stackArea, textArea, text, mark.height, gap, padding);
      if (text) {
        // The gallery padding absorbs overhang and small differences in scaled font metrics.
        const clip = edit.frame === 'gallery' || textPositionY !== undefined ? footer : textArea;
        const lines = textPaints(text, textPositionY === undefined ? textArea : positions!.text,
          family, edit.captionAlign ?? studioOptions(edit).printAlign ?? 'center', textPositionX, textPositionY);
        paintDecorationText(lines, clip);
      }
      if (logo && brand) {
        const x = logoPositionX === undefined ? stackArea.x + (stackArea.width - mark.width) / 2
          : placedAt(stackArea.x, stackArea.width, mark.width, logoPositionX);
        const y = logoPositionY === undefined
          ? text ? stackArea.y + stackArea.height - mark.height : stackArea.y + (stackArea.height - mark.height) / 2
          : placedAt(positions!.logo.y, positions!.logo.height, mark.height, logoPositionY);
        paintDecorationLogo(logo, brand, logoPlacement(brand, { x, y, ...mark }, badge));
      }
    };

    if (manual && (edit.frame === 'gallery' || isInstantFrame(edit.frame))) {
      const textArea = { ...area, height: area.height - (logo ? logoBox.height + gap : 0) };
      const text = manual.stackText && scaleTextLayout(manual.stackText, window.width / manualReferenceWidth);
      paintStack(text, textArea, area, logoBox, verticalPad);
    } else if (edit.frame === 'gallery') {
      const mark = stackedLogoBox(logoBox, area.height, !!galleryText && !sizedGalleryLogo);
      const textArea = { ...area, height: area.height - (logo ? mark.height + gap : 0) };
      paintStack(galleryText, textArea, area, mark, verticalPad);
    } else if (isInstantFrame(edit.frame)) {
      const rows = stackedRows(edit, content);
      const scale = rows.length && options.logoSizePercent !== undefined ? logoScale : 1;
      const baseLogoBox = scale === 1 ? logoBox : footerPlacement(outerWidth, footer, size, 1, brand).logoBox;
      const mark = stackedLogoBox(baseLogoBox, area.height, rows.length > 0);
      const initialScale = Math.min(scale, 1);
      let stackedLogo = { width: mark.width * initialScale, height: mark.height * initialScale };
      let stackArea = area;
      let textArea = area, text: TextLayout | undefined;
      if (rows.length) {
        const textBounds = (bounds: Rect) => ({ ...bounds, height: Math.max(.01, bounds.height - (logo ? stackedLogo.height + gap : 0)) });
        textArea = textBounds(stackArea);
        try {
          text = fitText(ctx, rows, textArea, size, family, recovery);
        } catch (error) {
          if (!(error instanceof TextOverflow)) throw error;
          const compactPad = baseSize * .2;
          try {
            if (compactPad >= verticalPad) throw error;
            // Keep the original mark size and gap; make room only inside the existing footer.
            stackArea = { ...area, y: footer.y + compactPad, height: Math.max(.01, footer.height - 2 * compactPad) };
            textArea = textBounds(stackArea);
            text = fitText(ctx, rows, textArea, size, family, recovery, true);
            warnings.push('프레임에 문구를 모두 담기 위해 하단의 위아래 여백을 줄였습니다.');
          } catch (retryError) {
            if (!(retryError instanceof TextOverflow)) throw retryError;
            if (blockHeight === undefined) throw error;
            stackArea = textArea = area;
            text = fitText(ctx, withoutCaptureRows(rows, content), area, size, family, recovery);
          }
        }
        if (scale > 1 && mark.height > 0) {
          // Apply the larger mark only to the space left by the fitted text.
          const appliedScale = Math.max(1, Math.min(scale, (stackArea.height - text.height - gap) / mark.height));
          stackedLogo = { width: mark.width * appliedScale, height: mark.height * appliedScale };
          textArea = textBounds(stackArea);
        }
      }
      paintStack(text, textArea, stackArea, stackedLogo, stackArea.y - footer.y);
    } else {
      const split = edit.frame === 'split-signature';
      const strips = stripRows(edit, options, content, templateStyles, !!manual);
      let { captureRows, identityRows } = strips;
      const swapped = split && options.swapSides;
      let fitted: ReturnType<typeof fitStrip>;
      try {
        fitted = fitStrip(ctx, placement, size, family, strips, !!logo, swapped, recovery, manual?.strips, window.width / manualReferenceWidth);
        if (manual?.strips) warnings.push(...manual.strips.warnings);
      } catch (error) {
        if (blockHeight !== undefined && error instanceof TextOverflow) {
          captureRows = withoutCaptureRows(captureRows, content);
          identityRows = withoutCaptureRows(identityRows, content);
          fitted = fitStrip(ctx, placement, size, family, { captureRows, identityRows }, false, swapped, recovery);
        } else {
          if (capture && heightControl && error instanceof TextOverflow && error.dimension === 'height') {
            const canFit = canFitTallerFooter(geometry, edit, maxEdge, options.footerHeight, (taller, type) => {
              const space = footerPlacement(taller.contentWidth ?? taller.width, taller.footer, type.size, logoScale, brand);
              fitStrip(ctx, space, type.size, family, strips, !!logo, swapped,
                { ...recovery, baseSize: type.baseSize, minimum: Math.min(type.size, type.baseSize * 75 / 100), warnings: [] });
              return true;
            });
            if (canFit) error.footerOverflow = true;
          }
          throw error;
        }
      }
      const { captureArea, captureText, captureFont, identity } = fitted;
      const align = studioOptions(edit).printAlign;
      const captureLines = captureText ? textPaints(captureText, captureArea, family,
        align ?? edit.captionAlign ?? (swapped ? 'right' : 'left'), textPositionX, textPositionY) : [];
      let identityLines: SignatureLine[] = [], identityClip = area;
      let mark: ReturnType<typeof logoPlacement> | undefined;
      let dividerX: number | undefined;
      if (identity) {
        const { identityArea, identityGap, reserved, textArea, text } = identity;
        // Keep the logo, divider and labels together within their allocated area.
        const textWidth = Math.min(textArea.width, text.width);
        const occupiedWidth = reserved + identityGap + textWidth;
        const identityAlign = align ?? (swapped ? 'left' : 'right');
        const groupX = identityAlign === 'left' ? identityArea.x : identityAlign === 'right'
          ? identityArea.x + identityArea.width - occupiedWidth
          : placedAt(identityArea.x, identityArea.width, occupiedWidth, .5);
        if (logo && brand) {
          const logoOnly = !identityRows.length && captureRows.length > 0;
          const logoStart = logoOnly && !swapped ? identityArea.x - gap : identityArea.x;
          const logoEnd = identityRows.length ? groupX + reserved + gap * .75
            : identityArea.x + identityArea.width + (logoOnly && swapped ? gap : 0);
          mark = logoPlacement(brand, {
            x: logoPositionX === undefined ? groupX : placedAt(logoStart, logoEnd - logoStart, reserved, logoPositionX),
            y: logoPositionY === undefined ? area.y + (area.height - logoBox.height) / 2
              : placedAt(area.y, area.height, logoBox.height, logoPositionY),
            width: reserved, height: logoBox.height,
          }, badge);
        }
        if (logo && identityRows.length && options.separator) dividerX = groupX + reserved + gap;
        if (identityRows.length) {
          const x = groupX + reserved + identityGap;
          const start = textPositionX === undefined ? x : logo ? groupX + reserved + gap * 1.25 : identityArea.x;
          const width = textPositionX === undefined ? textWidth : identityArea.x + identityArea.width - start;
          identityClip = { ...textArea, x: start, width };
          identityLines = textPaints(text, identityClip, family, identityAlign, textPositionX, textPositionY);
        }
      }
      const markElement = mark && brand ? { text: brand.label, box: {
        x: mark.x - mark.padding, y: mark.y - mark.padding, width: mark.w + mark.padding * 2, height: mark.h + mark.padding * 2,
      } } : undefined;
      const signature = split && (capture || templatePositions || templateStyles || grouped)
        ? prepareSignature(ctx, [{ lines: captureLines, clip: captureArea }, { lines: identityLines, clip: identityClip }],
           footer, markElement, { positions: templatePositions, styles: templateStyles, inheritedFont: edit.captionFont }, baseSize, size, grouped) : undefined;
      if (captureLines.length) {
        const identityFont = ctx.font;
        ctx.font = captureFont;
        if (split) paintLines(ctx, signature?.lines[0] ?? captureLines, captureArea, capture, occupied);
        else paintDecorationText(captureLines, captureArea);
        ctx.font = identityFont;
      }
      if (logo && mark && brand) {
        if (split) paintPlacedLogo(logo, brand.label, mark, signature?.logoShift);
        else paintDecorationLogo(logo, brand, mark);
      }
      if (dividerX !== undefined && !grouped) {
        ctx.save(); ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = Math.max(.5, (geometry.contentWidth ?? geometry.width) / 2530);
        const dividerHeight = Math.min(area.height, footer.height * .48);
        const dividerY = area.y + (area.height - dividerHeight) / 2;
        ctx.beginPath(); ctx.moveTo(dividerX, dividerY); ctx.lineTo(dividerX, dividerY + dividerHeight); ctx.stroke(); ctx.restore();
      }
      paintLines(ctx, signature?.lines[1] ?? identityLines, identityClip, capture, occupied);
      if (capture && signature) {
        capture.footerLayout = { bounds: normalized(footer), elements: signature.elements.map(element => ({
          ...element, box: normalized(element.box), ...(element.baseline === undefined ? {} : { baseline: element.baseline / frameHeight }),
        })) };
      }
    }
    paintGrouped();
    if (!grouped && capture && logo && brand) capture.logo = brand.label;
    return finish();
  } catch (error) {
    canvas.width = 0;
    canvas.height = 0;
    throw error;
  }
}
