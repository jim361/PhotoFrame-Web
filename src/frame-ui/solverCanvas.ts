import { waitForFrame } from '../waitForFrame.ts';
import { captionFontFamily, clampFrameStyleSize, validCaptionFont } from '../frameText.ts';
import { selectedLogo, type Brand } from './brandCatalog.ts';
import { captureBlockHeight, captureBlockRoles, captureBlockSpaceMessage } from './captureBlockLayout.ts';
import { frameContent } from './content.ts';
import { captureBlockArea, intersect, positionDelta } from './footerRenderer.ts';
import { frameLayoutPresets, magazinePreset, shapingKey, solveFrameLayout } from './frameLayoutSolver.ts';
import type { LayoutInput, LayoutPlan, Rect, Role, ShapedLine, ShapingRequest, TemplateSpec } from './frameLayoutSolver.ts';
import { projectFrameGeometry, projectFrameRect } from './geometry.ts';
import type { FooterHeightMetrics, FrameProjection } from './geometry.ts';
import { frameCaptureMetadata } from './metadataOverrides.ts';
import type { FrameOutputLayout } from './output.ts';
import { captureCoverContrast, visiblePhotoBounds } from './previewCapture.ts';
import type { FooterElement, FooterPreview, FramePreviewCapture } from './previewCapture.ts';
import { loadBrand, logoBadge, logoPlacement, paintLogo } from './renderer.ts';
import { activeFrameFooterHeight, designOptions, frameBackgrounds, frameLogoSize, frameTextColor, inheritedFrameTextColor, isDarkFramePaper, slotTextRoles, supportsFrameMargins,
  usesSolverLayout, validFrameDesign, validFrameMargins } from './settings.ts';
import type { DesignFrameSettings, DesignMetadata } from './settings.ts';
import { studioOptions } from './studio.ts';
import type { StudioOptions } from './studio.ts';
import { centeredDivider, studioLogoSeparation, studioSignatureTemplate } from './studioSolverLayout.ts';

type Point = Pick<Rect, 'x' | 'y'>;
export type SolverCanvasPayload = {
  preset: TemplateSpec;
  layout: LayoutPlan; content: LayoutInput['content']; geometry: FrameOutputLayout; projection: FrameProjection; footerHeight: FooterHeightMetrics;
  clipSlots: Partial<Record<Role, Rect>>; decorationBounds: Rect; explicitLogoBounds?: Rect;
  captureBlockBounds?: Rect; captureDivider?: Rect; divider?: Rect; captureArea?: Rect; dividerColor?: string; shadow?: number;
  region: Rect; regionOffsets: Partial<Record<Role, Point>>; sourceShortEdge: number;
  background: string; textColor: string; darkPaper?: boolean; warnings: string[]; brand?: Brand;
};

const referenceSize = 128;
const solverTextRoles = [...slotTextRoles, 'subtitle'] as const;

function isSignature(frame: DesignFrameSettings['frame']) {
  return frame === 'exif-bar' || frame === 'split-signature';
}

function magazineSubtitle(template: TemplateSpec, caption: NonNullable<TemplateSpec['text']['caption']>, row: number) {
  template.text = { ...template.text, subtitle: { ...caption, weight: 400, baseRatio: .036,
    cell: { ...caption.cell, row } } };
}

function displayContent(edit: DesignFrameSettings, metadata?: DesignMetadata) {
  if ((edit.frame === 'instant' || edit.frame === 'white') && !edit.frameDesign?.basicCapture) {
    const source = frameCaptureMetadata(edit.frameDesign?.acceptScannerExif, metadata);
    const pick = (field: 'camera' | 'lens' | 'settings' | 'date') => edit.captureFields?.includes(field) ? source?.[field] ?? '' : '';
    return { content: { caption: edit.caption, camera: pick('camera'), lens: pick('lens'),
      settings: pick('settings'), dateTime: pick('date'), filmName: edit.filmName?.trim() ?? '' }, warnings: [] as string[] };
  }
  const { author, camera, lens, settings, dateTime, film, warnings } = frameContent(edit, metadata);
  return { content: { caption: edit.caption, author, camera, lens, settings, dateTime, filmName: film }, warnings };
}

function inputFor(width: number, height: number, edit: DesignFrameSettings, metadata?: DesignMetadata) {
  if (!usesSolverLayout(edit) || (edit.frameDesign !== undefined && !validFrameDesign(edit.frameDesign)))
    throw new Error('프레임 솔버의 프리셋 또는 리비전 설정이 올바르지 않습니다.');
  if (!Number.isFinite(edit.frameWidth) || edit.frameWidth < 0 || edit.frameWidth > 100 ||
    (edit.frameMargins !== undefined && !validFrameMargins(edit.frameMargins))) throw new Error('프레임 여백이 올바르지 않습니다.');
  if (!validCaptionFont(edit.captionFont ?? 'sans') || (edit.captionSize !== undefined &&
    (!Number.isFinite(edit.captionSize) || edit.captionSize <= 0))) throw new Error('글꼴 설정이 올바르지 않습니다.');
  const design = edit.frameDesign ?? {}, options = designOptions(edit);
  const studio = studioOptions(edit);
  const magazine = edit.frame === 'magazine', signature = isSignature(edit.frame);
  const coverLine = magazine && studio.coverInfoLine && !design.captureBlock;
  const preset = coverLine ? magazinePreset(height / Math.min(width, height)) : frameLayoutPresets[edit.frame];
  const blockHeight = captureBlockHeight(edit);
  const basic = edit.frame === 'instant' || edit.frame === 'white';
  const brand = selectedLogo(edit);
  const logoScale = clampFrameStyleSize(basic ? design.basicLogoSizePercent ?? 100 : options.logoSizePercent ?? options.logoSize) / 100;
  const template = magazine ? { ...preset } : studioSignatureTemplate(preset, signature ? studio.signature : undefined,
    signature && studio.flip === true, studio.printAlign);
  if (brand && preset.logo && logoScale !== 1 && blockHeight === undefined)
    template.logo = { ...template.logo!, maxHeightS: preset.logo.maxHeightS * logoScale };
  const caption = template.text.caption;
  if (edit.captionAlign && caption) template.text = { ...template.text, caption: { ...caption,
    anchor: { ...caption.anchor, x: edit.captionAlign } } };

  const displayed = displayContent(edit, metadata);
  const content: LayoutInput['content'] = displayed.content;
  if (coverLine) {
    // Join only the render copy. The input fields and stored presets stay independent.
    content.camera = [content.camera, content.filmName].filter(Boolean).join('   ·   ');
    delete content.filmName;
  }
  const subtitle = magazine ? studio.subtitle?.trim() : undefined;
  let positionByRole: LayoutInput['positionByRole'] = magazine ? undefined : design.slotPositions;
  if (subtitle && template.text.caption) {
    const title = template.text.caption;
    magazineSubtitle(template, title, coverLine ? 2 : 1);
    content.subtitle = subtitle;
    positionByRole = { subtitle: { x: { left: 0, center: .5, right: 1 }[title.anchor.x], y: 0 } };
  }
  const sideOverrideS: LayoutInput['sideOverrideS'] = {};
  if (supportsFrameMargins(edit.frame) && edit.frameMargins) {
    for (const side of ['top', 'right', 'bottom', 'left'] as const) sideOverrideS[side] = edit.frameMargins[side] / 100;
  }
  const footer = activeFrameFooterHeight(edit) ?? (edit.frame === 'instant' ? design.instantFooterHeight : undefined);
  if (footer !== undefined) sideOverrideS.bottom = footer / 100;
  if (design.palette && template.grids.footer) {
    // Leave room below the automatic text rows. Manually placed elements still
    // have the whole information area available, including this bottom inset.
    const grid = template.grids.footer;
    const reserve = design.palette === 'chips' ? .05 : .037;
    template.grids = { footer: { ...grid, safeInsetS: { ...grid.safeInsetS, bottom: reserve } } };
    const margin = supportsFrameMargins(edit.frame) ? edit.frameWidth / 6 : 1;
    sideOverrideS.bottom = Math.max(sideOverrideS.bottom ?? preset.marginsS.bottom * margin, .067 + reserve, 3 / Math.min(width, height));
  }
  const fontByRole: LayoutInput['fontByRole'] = {}, fontScaleByRole: LayoutInput['fontScaleByRole'] = {};
  for (const role of slotTextRoles) {
    const style = design.slotStyles?.[role], font = style?.font ?? edit.captionFont;
    if (font) fontByRole[role] = font;
    if (style?.size !== undefined) fontScaleByRole[role] = clampFrameStyleSize(style.size) / 100;
    if (style?.weight !== undefined) {
      if (role === 'filmCode') template.film_code_slot = { ...template.film_code_slot, weight: style.weight };
      else {
        const slot = template.text[role];
        if (slot) template.text = { ...template.text, [role]: { ...slot, weight: style.weight } };
      }
    }
  }
  if (magazine && studio.headingSize !== undefined) fontScaleByRole.caption = studio.headingSize / 100;
  if (subtitle) {
    fontByRole.subtitle = fontByRole.caption;
    fontScaleByRole.subtitle = (studio.subtitleSize ?? 100) / 100;
  }
  const separator = (signature ? studio.divider : undefined) ?? options.separator;
  const customSignature = signature && studio.signature !== undefined && studio.signature !== 'free';
  const spacing = customSignature || (signature && (studio.logoGap !== undefined || studio.flip ||
    (separator && studio.dividerWidth !== undefined))) || (!magazine && studio.printAlign !== undefined)
    ? { gapS: !signature || studio.logoGap === undefined ? undefined : studio.logoGap / 1000,
      dividerWidthS: !signature || studio.dividerWidth === undefined ? undefined : studio.dividerWidth / Math.min(width, height),
      flip: signature && studio.flip, useNeighborSpace: customSignature }
    : undefined;
  const input: LayoutInput = { photo: { width, height }, template, content, sideOverrideS,
    marginScale: supportsFrameMargins(edit.frame) ? edit.frameWidth / 6 : 1,
    fontScale: clampFrameStyleSize(edit.captionSize ?? 100) / 100, fontByRole, fontScaleByRole,
    positionByRole,
    film: design.filmCode ?? { stock_code: null, frame_number: null, user_override_visible: null },
    ...(signature && (studio.signature === 'line' || studio.signature === 'double') && { singleLineRoles: true }),
    ...(design.captureBlock && { captureBlock: { separator, heightPercent: blockHeight, spacing, align: magazine ? undefined : studio.printAlign,
      logoHeightS: preset.logo && preset.logo.maxHeightS * clampFrameStyleSize(frameLogoSize(edit)) / 100 } }),
    ...(brand && { logo: { key: brand.id, aspect: brand.width / brand.height } }) };
  const paper = magazine ? undefined : studio.paperColor;
  const background = paper ?? frameBackgrounds[options.background];
  const textColor = paper ? inheritedFrameTextColor(edit) : frameTextColor(edit.frame, options);
  const darkPaper = paper && brand ? isDarkFramePaper(edit) : undefined;
  return { input, preset, warnings: displayed.warnings, background, textColor, brand, ...(darkPaper !== undefined && { darkPaper }) };
}

function canvasFont(fontKey: string, weight: number) {
  if (!validCaptionFont(fontKey)) throw new Error('측정할 프레임 글꼴을 찾을 수 없습니다.');
  return `${weight} ${referenceSize}px ${captionFontFamily(fontKey)}`;
}

function setRun(ctx: CanvasRenderingContext2D, request: Omit<ShapingRequest, 'text'>) {
  ctx.font = canvasFont(request.fontKey, request.weight);
  ctx.direction = 'ltr';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fontKerning = 'normal';
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${request.trackingEm * referenceSize}px`;
  else if (request.trackingEm !== 0) throw new Error('이 캔버스에서는 프레임 글자 사이 간격을 적용할 수 없습니다.');
}

function measureRun(ctx: CanvasRenderingContext2D, request: ShapingRequest): ShapedLine {
  setRun(ctx, request);
  const ink = ctx.measureText(request.text);
  // Some engines include one trailing spacing unit in the advance. Keep only inter-cluster spacing.
  let trailing = 0;
  if (request.trackingEm) {
    const tracked = ctx.measureText('H').width;
    ctx.letterSpacing = '0px';
    trailing = tracked - ctx.measureText('H').width;
  }
  return { runKey: shapingKey(request), advanceEm: (ink.width - trailing) / referenceSize,
    inkLeftEm: -(ink.actualBoundingBoxLeft ?? 0) / referenceSize,
    inkRightEm: (ink.actualBoundingBoxRight ?? ink.width - trailing) / referenceSize,
    ascentEm: (ink.actualBoundingBoxAscent ?? referenceSize * .8) / referenceSize,
    descentEm: (ink.actualBoundingBoxDescent ?? referenceSize * .2) / referenceSize };
}

function offset<T extends Point>(rect: T, delta?: Point): T {
  return delta ? { ...rect, x: rect.x + delta.x, y: rect.y + delta.y } : rect;
}

function envelope(rects: Rect[]): Rect {
  const x = Math.min(...rects.map(r => r.x)), y = Math.min(...rects.map(r => r.y));
  return { x, y, width: Math.max(...rects.map(r => r.x + r.width)) - x,
    height: Math.max(...rects.map(r => r.y + r.height)) - y };
}

function captureClip(r: Rect, region: Rect) {
  const x = Math.max(region.x, Math.floor(r.x)), y = Math.max(region.y, Math.floor(r.y));
  return { x, y, width: Math.max(0, Math.min(region.x + region.width, Math.ceil(r.x + r.width)) - x),
    height: Math.max(0, Math.min(region.y + region.height, Math.ceil(r.y + r.height)) - y) };
}

// Use the same text envelope for drag handles, clipping and final output.
function linkedCoverBlock(layout: LayoutPlan, edit: DesignFrameSettings) {
  if (edit.frame !== 'magazine' || studioOptions(edit).coverTitleMode !== 'linked') return;
  const title = layout.text.find(line => line.role === 'caption')?.block;
  const subtitle = layout.text.find(line => line.role === 'subtitle')?.block;
  if (title && subtitle) return envelope([title, subtitle]);
}

function projectedSlots(layout: LayoutPlan, projection: FrameProjection, region: Rect,
  positions: Partial<Record<Role, Point>> | undefined, explicitLogoHeight?: number, capturePosition?: Point,
  captureArea?: Rect, signature?: { studio: StudioOptions; sourceShortEdge: number; hasSlotPosition: boolean }, shadow?: number,
  linkedCover?: Rect) {
  const clipSlots: Partial<Record<Role, Rect>> = {};
  const regionOffsets: Partial<Record<Role, Point>> = {};
  const decoration: Rect[] = [];
  let explicitLogoBounds: Rect | undefined;
  const originalBlock = layout.captureBlock && projectFrameRect(layout.captureBlock.bounds, projection);
  const captureOffset = positionDelta(captureArea ?? region, originalBlock, capturePosition);
  const captureBlockBounds = originalBlock && offset(originalBlock, captureOffset);
  const blockDivider = layout.captureBlock?.divider && projectFrameRect(layout.captureBlock.divider, projection);
  const captureDivider = blockDivider && offset(centeredDivider(blockDivider, signature?.studio.dividerLength), captureOffset);
  if (captureDivider) decoration.push(captureDivider);
  for (const role of [...solverTextRoles, 'logo'] as const) {
    const slot = layout.slots[role];
    if (!slot) continue;
    const lines = layout.text.filter(line => line.role === role);
    const block = role === 'logo' ? layout.logo?.ink : lines[0]?.block;
    const grouped = !!layout.captureBlock && captureBlockRoles.some(member => member === role);
    const linked = linkedCover && (role === 'caption' || role === 'subtitle') ? linkedCover : undefined;
    const position = grouped ? undefined : positions?.[linked ? 'caption' : role];
    if (role === 'logo' && block && !grouped && explicitLogoHeight !== undefined) {
      // Resolve the requested size after layout so gallery height and neighboring text stay fixed.
      const original = projectFrameRect(block, projection), aspect = block.width / block.height;
      const height = Math.min(explicitLogoHeight * projection.scale, region.height, region.width / aspect);
      if (region.width < 1 || region.height < 1) throw new Error('로고를 담을 출력 공간이 없습니다.');
      const width = height * aspect, travelX = Math.max(0, region.width - width), travelY = Math.max(0, region.height - height);
      const x = position ? position.x * travelX : Math.min(travelX, Math.max(0, original.x - region.x + (original.width - width) / 2));
      const y = position ? position.y * travelY : Math.min(travelY, Math.max(0, original.y - region.y + (original.height - height) / 2));
      explicitLogoBounds = { x: region.x + x, y: region.y + y, width, height };
      clipSlots.logo = region;
      decoration.push(explicitLogoBounds);
      continue;
    }
    const originalClip = position && block ? region
      : grouped ? captureClip(projectFrameRect(slot, projection), region) : projectFrameRect(slot, projection, true);
    // A valid subpixel element can lose the extra raster padding when moved to the edge.
    if ((originalClip.width < 1 || originalClip.height < 1) && block)
      throw new Error(`선택한 출력 크기에 프레임 요소를 담을 픽셀 공간이 없습니다. (NoSpace · ${role})`);
    const clip = grouped && captureArea
      ? captureClip(offset(projectFrameRect(slot, projection), captureOffset), captureArea)
      : grouped && captureOffset ? intersect(offset(originalClip, captureOffset), region) : originalClip;
    clipSlots[role] = clip;
    if (grouped && captureOffset) {
      regionOffsets[role] = captureOffset;
      decoration.push(clip);
    } else if (position && block) {
      const delta = positionDelta(region, projectFrameRect(linked ?? block, projection), position)!;
      regionOffsets[role] = delta;
      // The large 8-bit path allocates only the rows that can contain decorations.
      const ink = lines.length ? lines.map(line => line.ink) : [block];
      decoration.push(...ink.map(rect => {
        const moved = offset(projectFrameRect(rect, projection), delta);
        return shadow ? intersect({ x: moved.x - shadow, y: moved.y - shadow,
          width: moved.width + shadow * 2, height: moved.height + shadow * 2 }, region) : moved;
      }));
    } else if (slot.width > 0 && slot.height > 0) {
      decoration.push(projectFrameRect(slot, projection));
    }
  }
  let divider: Rect | undefined;
  if (signature && !layout.captureBlock && layout.logo && (signature.studio.logoGap !== undefined || signature.studio.divider)) {
    const logo = explicitLogoBounds ?? offset(projectFrameRect(layout.logo.ink, projection), regionOffsets.logo);
    const ink = layout.text.map(line => offset(projectFrameRect(line.ink, projection), regionOffsets[line.role]));
    const separated = studioLogoSeparation(logo, ink, region, signature.studio, signature.sourceShortEdge, projection.scale,
      positions?.logo !== undefined || signature.hasSlotPosition);
    if (separated.logo && separated.logo !== logo) {
      explicitLogoBounds = separated.logo;
      clipSlots.logo = region;
      decoration.push(separated.logo);
    }
    divider = separated.divider;
    if (divider) decoration.push(divider);
  }
  return { clipSlots, region, regionOffsets, explicitLogoBounds, captureBlockBounds, captureDivider, captureArea,
    ...(divider && { divider }),
    decorationBounds: decoration.length ? envelope(decoration) : region };
}

function solverRegion(geometry: FrameOutputLayout, edit: DesignFrameSettings) {
  if (edit.frame === 'magazine') {
    // Older padded covers placed elements against their entire saved canvas.
    return edit.frameOutput?.coverAnchor === 'photo' ? geometry.photoWindow
      : geometry.innerFrame ?? { x: 0, y: 0, width: geometry.width, height: geometry.height };
  }
  return geometry.footer;
}

/** Project a solved template, including grids on any side, through the finished output format. */
export function projectSolverLayout(layout: LayoutPlan, photoWidth: number, edit: DesignFrameSettings, maxEdge: number, explicitLogoHeight?: number) {
  const { geometry, projection, logicalFooterHeight } = projectFrameGeometry(layout, photoWidth, edit, maxEdge);
  const region = solverRegion(geometry, edit);
  const area = captureBlockHeight(edit) === undefined ? undefined : captureBlockArea(region, geometry, geometry.card);
  const saved = usesSolverLayout(edit) ? edit.frameDesign?.regionPositions?.[edit.frame] : undefined;
  const capturePosition = area || edit.frame === 'none' ? undefined : edit.frameDesign?.captureBlockPositions?.[edit.frame];
  const studio = studioOptions(edit), sourceShortEdge = Math.min(layout.photoRect.width, layout.photoRect.height) * photoWidth / layout.photoRect.width;
  const signature = isSignature(edit.frame)
    ? { studio, sourceShortEdge, hasSlotPosition: edit.frameDesign?.slotPositions?.logo !== undefined } : undefined;
  const shadow = edit.frame === 'magazine' && studio.shadow ? .0025 * sourceShortEdge * projection.scale : undefined;
  const positions = edit.frame === 'magazine' && studio.coverTitleMode === 'separate'
    ? { ...saved, subtitle: { x: (studio.subtitleX ?? 50) / 100, y: (studio.subtitleY ?? 30) / 100 } } : saved;
  return { geometry, projection, logicalFooterHeight,
    ...projectedSlots(layout, projection, region, positions, explicitLogoHeight, capturePosition, area, signature, shadow && shadow * 5,
      linkedCoverBlock(layout, edit)),
    ...(shadow && { shadow }), ...(signature && studio.dividerColor && { dividerColor: studio.dividerColor }) };
}

async function measuredLayout(input: LayoutInput, edit: DesignFrameSettings, maxEdge: number, signal?: AbortSignal) {
  const samples = new Map<string, string[]>();
  for (const role of solverTextRoles) {
    const slot = role === 'filmCode' ? input.template.film_code_slot : input.template.text[role];
    const text = role === 'filmCode'
      ? (input.film.user_override_visible ?? input.template.film_code_slot.defaultVisible)
        && [input.film.stock_code, input.film.frame_number].filter(value => value?.trim()).join(' · ')
      : input.content[role];
    if (!slot || !text || !text.trim()) continue;
    const font = canvasFont(input.fontByRole?.[role] ?? slot.fontKey, slot.weight);
    const list = samples.get(font) ?? [];
    list.push(text);
    samples.set(font, list);
  }
  let sample: HTMLCanvasElement | undefined;
  try {
    let ctx: CanvasRenderingContext2D | null = null;
    if (samples.size) {
      if (typeof document === 'undefined') throw new Error('프레임 글꼴을 측정할 브라우저 캔버스가 필요합니다.');
      const fonts = document.fonts;
      if (fonts) {
        await waitForFrame(fonts.ready, signal);
        await waitForFrame(Promise.all(Array.from(samples, ([font, values]) => fonts.load(font, values.join(' ')))), signal);
        signal?.throwIfAborted();
      }
      sample = document.createElement('canvas');
      sample.width = sample.height = 1;
      ctx = sample.getContext('2d');
      if (!ctx) throw new Error('프레임 글자를 측정할 캔버스를 사용할 수 없습니다.');
    }
    const cache = new Map<string, ShapedLine>();
    const result = solveFrameLayout(input, request => {
      if (!ctx) return;
      const key = shapingKey(request);
      const cached = cache.get(key);
      if (cached) return cached;
      const run = measureRun(ctx, request);
      cache.set(key, run);
      return run;
    }, input.captureBlock?.heightPercent === undefined && !input.captureBlock?.spacing?.useNeighborSpace ? undefined : plan => {
      const { projection, region, regionOffsets, captureArea } = projectSolverLayout(plan, input.photo.width, edit, maxEdge);
      const inverse = { x: -projection.x / projection.scale, y: -projection.y / projection.scale, scale: 1 / projection.scale };
      return {
        area: projectFrameRect(captureArea ?? region, inverse),
        occupied: plan.text.filter(line => !captureBlockRoles.some(role => role === line.role)).map(line =>
          projectFrameRect(offset(projectFrameRect(line.ink, projection), regionOffsets[line.role]), inverse)),
        position: edit.frame === 'none' ? undefined : edit.frameDesign?.captureBlockPositions?.[edit.frame],
      };
    });
    if (!result.ok) {
      if (result.captureBlock) throw new Error(`${captureBlockSpaceMessage} (NoSpace)`);
      const reason = { InvalidInput: '프레임 입력이 올바르지 않습니다.', InvalidSpec: '프레임 프리셋이 올바르지 않습니다.',
        NoSpace: '프레임 요소를 담을 공간이 부족합니다. 여백이나 하단 높이를 늘려 주세요.',
        MissingMetrics: '프레임에 표시할 글자를 측정할 수 없습니다.' }[result.reason];
      throw new Error(`${reason} (${result.reason}${result.role ? ' · ' + result.role : ''})`);
    }
    return result.plan;
  } finally { if (sample) sample.width = sample.height = 0; }
}

/** width and height describe the oriented, cropped source, including when painting a reduced preview. */
export async function planSolverFrame(width: number, height: number, edit: DesignFrameSettings,
  metadata: DesignMetadata | undefined, maxEdge: number, signal?: AbortSignal) {
  signal?.throwIfAborted();
  if (![width, height].every(value => Number.isFinite(value) && value >= 1) || !(maxEdge >= 1))
    throw new Error('사진 크기는 1 이상의 유한한 값, 출력 긴 변은 1 이상 또는 Infinity여야 합니다.');
  const { input, ...appearance } = inputFor(width, height, edit, metadata);
  const layout = await measuredLayout(input, edit, maxEdge, signal);
  signal?.throwIfAborted();
  const shortEdge = Math.min(width, height);
  const preset = appearance.preset;
  const size = usesSolverLayout(edit) ? edit.frameDesign?.explicitLogoSizePercent?.[edit.frame] : undefined;
  const logoHeight = !input.captureBlock && size !== undefined && preset?.logo
    ? preset.logo.maxHeightS * shortEdge * clampFrameStyleSize(size) / 100 : undefined;
  const { logicalFooterHeight, ...output } = projectSolverLayout(layout, width, edit, maxEdge, logoHeight);
  const footerHeightPercent = logicalFooterHeight * 100 / Math.min(width, height);
  const requested = activeFrameFooterHeight(edit);
  const footerHeight: FooterHeightMetrics = { footerHeightPercent };
  if (requested !== undefined && input.template.bottomSizing === 'growToContent' && footerHeightPercent > requested + 1e-8)
    footerHeight.minFooterHeightPercent = footerHeightPercent;
  const solver: SolverCanvasPayload = { layout, content: input.content, footerHeight, sourceShortEdge: Math.min(width, height),
    ...output, ...appearance };
  return { geometry: output.geometry, solver, sourceRatio: width / height, footerHeight };
}

function normalized(rect: Rect, frame: FrameOutputLayout): Rect {
  return { x: rect.x / frame.width, y: rect.y / frame.height, width: rect.width / frame.width, height: rect.height / frame.height };
}

function captureId(role: Exclude<Role, 'subtitle'>): FooterElement { return role === 'filmName' ? 'film' : role; }

function captureElements(solver: SolverCanvasPayload, edit: DesignFrameSettings): FooterPreview {
  const { geometry, projection, layout, brand, region, regionOffsets, sourceShortEdge, captureBlockBounds } = solver;
  const preset = solver.preset;
  const box = (r: Rect, delta?: Point) => normalized(offset(projectFrameRect(r, projection), delta), geometry);
  const elements: FooterPreview['elements'] = [];
  for (const role of slotTextRoles) {
    const first = layout.text.find(line => line.role === role);
    if (!first) continue;
    const id = captureId(role);
    const delta = regionOffsets[role];
    const slot = role === 'filmCode' ? preset?.film_code_slot : preset?.text[role];
    const fittedSize = first.sizeFitted && slot ? 100 * first.fontSize / (slot.baseRatio * sourceShortEdge) : undefined;
    elements.push({ id, block: id === 'caption' || id === 'author' || id === 'film' || id === 'camera' ? id : 'captureDetails',
      text: role === 'filmCode' ? first.text : solver.content[role] ?? first.text,
      slot: box(first.slot, captureBlockBounds && captureBlockRoles.some(member => member === role) ? delta : undefined),
      box: box(role === 'caption' ? linkedCoverBlock(layout, edit) ?? first.block : first.block, delta),
      baseline: (projection.y + first.baselineY * projection.scale + (delta?.y ?? 0)) / geometry.height,
      textStyle: { font: validCaptionFont(first.fontKey) ? first.fontKey : undefined, weight: first.weight },
      ...(first.sizeFitted && { sizeFitted: true, fittedSize }) });
  }
  if (brand && layout.logo && layout.slots.logo) {
    const requested = clampFrameStyleSize(frameLogoSize(edit));
    const bounds = solver.explicitLogoBounds ?? offset(projectFrameRect(layout.logo.ink, projection), regionOffsets.logo);
    const actual = preset?.logo && 100 * bounds.height / (projection.scale * preset.logo.maxHeightS * sourceShortEdge);
    elements.push({ id: 'logo', block: 'logo', text: brand.label,
      box: normalized(bounds, geometry), slot: box(layout.slots.logo, captureBlockBounds ? regionOffsets.logo : undefined),
      ...(actual !== undefined && actual < requested - 1e-8 && { sizeFitted: true, fittedSize: actual }) });
  }
  const photoBounds = visiblePhotoBounds(geometry, geometry.drawRect, geometry.photoWindow);
  const regionBounds = normalized(region, geometry);
  const fitLimit = layout.captureBlock?.fitLimit;
  return { bounds: normalized(solver.decorationBounds, geometry), elements, region: { bounds: regionBounds }, photoBounds,
    ...(captureBlockBounds && { captureBlock: true as const, captureBlockBounds: normalized(captureBlockBounds, geometry),
      captureBlockArea: normalized(solver.captureArea ?? region, geometry) }),
    ...(fitLimit && { captureBlockFitLimit: fitLimit }) };
}

function clip(ctx: CanvasRenderingContext2D, { x, y, width, height }: Rect) {
  ctx.beginPath(); ctx.rect(x, y, width, height); ctx.clip();
}

function solverTextColor(solver: SolverCanvasPayload, edit: DesignFrameSettings, role: Exclude<Role, 'logo'>) {
  const styleRole = role === 'subtitle' ? 'caption' : role;
  return edit.frameDesign?.slotStyles?.[styleRole]?.color ?? solver.textColor;
}

/** The caller owns the background, photo, rounded card and current density/band transform. */
export async function paintSolverDecorations(ctx: CanvasRenderingContext2D, solver: SolverCanvasPayload,
  edit: DesignFrameSettings, capture?: FramePreviewCapture, density = 1, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const { layout, projection, brand, regionOffsets } = solver;
  const logo = brand && layout.logo ? await waitForFrame(loadBrand(brand), signal) : undefined;
  signal?.throwIfAborted();
  const footerLayout = capture && captureElements(solver, edit);
  if (footerLayout && edit.frame === 'magazine') {
    for (const { id, textStyle } of footerLayout.elements) {
      if ((id !== 'caption' && id !== 'author') || !textStyle) continue;
      const lines = layout.text.filter(line => line.role === id).map(line => intersect(
        offset(projectFrameRect(line.ink, projection), regionOffsets[id]), solver.clipSlots[id]!));
      textStyle.coverContrast = captureCoverContrast(ctx, lines, solverTextColor(solver, edit, id));
    }
  }
  ctx.save();
  try {
    for (const line of layout.text) {
      ctx.save();
      try {
        clip(ctx, solver.clipSlots[line.role]!);
        ctx.globalAlpha = line.opacity;
        ctx.fillStyle = solverTextColor(solver, edit, line.role);
        setRun(ctx, line);
        if (solver.shadow) {
          ctx.shadowColor = '#000000bf';
          ctx.shadowBlur = solver.shadow * density;
          ctx.shadowOffsetY = solver.shadow * density;
        }
        // Paint with the exact font size used to shape the run, even for a subpixel output font.
        const delta = regionOffsets[line.role];
        ctx.translate(projection.x + line.x * projection.scale + (delta?.x ?? 0),
          projection.y + line.baselineY * projection.scale + (delta?.y ?? 0));
        const scale = line.fontSize * projection.scale / referenceSize;
        ctx.scale(scale, scale);
        ctx.fillText(line.text, 0, 0);
      } finally { ctx.restore(); }
      capture?.lines.push({ text: line.text, align: line.anchor.x });
    }
    const divider = solver.captureDivider ?? solver.divider;
    if (divider) {
      const { x, y, width, height } = divider;
      ctx.fillStyle = solver.dividerColor ?? solver.textColor;
      ctx.fillRect(x, y, width, height);
    }
    if (brand && logo && layout.logo) {
      clip(ctx, solver.clipSlots.logo!);
      const bounds = solver.explicitLogoBounds ?? offset(projectFrameRect(layout.logo.ink, projection), regionOffsets.logo);
      const dark = solver.darkPaper ?? solver.background === frameBackgrounds.black;
      const badge = dark && !brand.neutralMonochrome ? logoBadge(logo, solver.background) : undefined;
      const tint = brand.neutralMonochrome ? (dark ? '#ffffff' : '#151515') : undefined;
      ctx.globalAlpha = layout.logo.opacity;
      // Finish pending text draws so WebView2 dithers Nikon's SVG gradients independently of text position.
      if (brand.id === 'nikon') ctx.getImageData(0, 0, 1, 1);
      paintLogo(ctx, logo, logoPlacement(brand, bounds, badge), badge, tint, density);
      if (capture) capture.logo = brand.label;
    }
  } finally { ctx.restore(); }
  if (capture) {
    if (footerLayout && layout.text.some(line => line.role === 'subtitle' && line.text.trim())) footerLayout.hasSubtitle = true;
    capture.footerLayout = footerLayout;
    capture.footerHeightPercent = solver.footerHeight.footerHeightPercent;
    capture.minFooterHeightPercent = solver.footerHeight.minFooterHeightPercent;
  }
}
