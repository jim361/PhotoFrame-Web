import { captionFontFamily, clampFrameStyleSize } from '../frameText.ts';
import type { CaptionFont } from '../frameText.ts';
import { captureBlockSpaceMessage, intersect, planCaptureBlock } from './captureBlockLayout.ts';
import type { FooterRect } from './footerSnap.ts';
import { frameCardBorderInterior } from './output.ts';
import type { FrameCard } from './output.ts';
import type { FooterBlock, FooterPreview, FooterText, FramePreviewCapture } from './previewCapture.ts';
import type { DesignFrameSettings, FooterLayout, SlotStyle } from './settings.ts';

const textDefaults: Record<FooterText, { weight: number; ratio: number }> = {
  camera: { weight: 600, ratio: .85 }, film: { weight: 400, ratio: .8 }, lens: { weight: 400, ratio: .8 },
  settings: { weight: 600, ratio: .8 }, dateTime: { weight: 400, ratio: .8 },
  caption: { weight: 600, ratio: 1.08 }, author: { weight: 400, ratio: .9 },
};
const textIds = Object.keys(textDefaults) as FooterText[];

export function hasTextTypography(style?: SlotStyle) {
  return style?.font !== undefined || style?.size !== undefined || style?.weight !== undefined;
}

export function footerRows(edit: DesignFrameSettings, content: Record<FooterText, string>, layout: FooterLayout,
  baseSize: number, inheritedSize: number) {
  return textIds.filter(id => content[id].trim()).map(id => {
    const { weight, ratio } = textDefaults[id];
    const style = layout.styles?.[id];
    const size = style?.size === undefined ? inheritedSize : baseSize * clampFrameStyleSize(style.size) / 100;
    const font = style?.font ?? edit.captionFont ?? 'sans';
    return { id, text: content[id], family: captionFontFamily(font), font,
      weight: style?.weight ?? weight, size: size * ratio, baseSize: baseSize * ratio, color: style?.color };
  });
}

type FooterRow = ReturnType<typeof footerRows>[number];

function measureLine(ctx: CanvasRenderingContext2D, row: FooterRow, size: number) {
  const font = `${row.weight} ${size}px ${row.family}`;
  ctx.font = font;
  const ink = ctx.measureText(row.text);
  const left = Math.max(0, ink.actualBoundingBoxLeft || 0);
  const ascent = ink.actualBoundingBoxAscent ?? size * .8;
  const descent = ink.actualBoundingBoxDescent ?? size * .2;
  const height = Math.max(size * 1.2, ascent + descent);
  return { row, size, font, width: left + Math.max(ink.width, ink.actualBoundingBoxRight || 0), height,
    left, baseline: (height - ascent - descent) / 2 + ascent };
}

type Line = ReturnType<typeof measureLine>;
type BlockSize = Pick<FooterRect, 'width' | 'height'>;
type TextPlacement = { line: Line; block: FooterBlock; box: FooterRect };

const blockSize = (lines: Line[]): BlockSize => ({
  width: Math.max(0, ...lines.map(line => line.width)),
  height: lines.reduce((height, line) => height + line.height, 0),
});

function fitLines(ctx: CanvasRenderingContext2D, preferred: Line[], bounds: BlockSize, minimum: number, manual: boolean) {
  function fit(lines: Line[], fits: (lines: Line[]) => boolean) {
    if (fits(lines)) return lines;
    const measure = (scale: number) => lines.map(({ row, size }) =>
      measureLine(ctx, row, Math.max(Math.min(minimum, size), size * scale)));
    let result = measure(0);
    if (!fits(result)) return undefined;
    let low = 0, high = 1;
    for (let step = 0; step < 10; step++) {
      const scale = (low + high) / 2;
      const candidate = measure(scale);
      if (fits(candidate)) {
        result = candidate;
        low = scale;
      } else high = scale;
    }
    return result;
  }
  const limited: Line[] = [];
  for (const line of preferred) {
    const candidate = manual && line.width > bounds.width
      ? measureLine(ctx, line.row, line.size * bounds.width / line.width * .99) : line;
    const fitted = fit([candidate], ([candidate]) => candidate.width <= bounds.width);
    if (!fitted) return 'width';
    limited.push(fitted[0]);
  }
  // A manual footer is measured with the same width-fitted rows before its height is chosen.
  if (manual) return limited;
  return fit(limited, lines => {
    const { width, height } = blockSize(lines);
    return width <= bounds.width && height <= bounds.height;
  }) ?? 'height';
}

export function placeFooter(ctx: CanvasRenderingContext2D, bounds: FooterRect, gap: number, rows: FooterRow[],
  mark: BlockSize, positions: FooterLayout['positions'], minimum: number, manual = false)
  : { bounds: FooterRect; text: TextPlacement[]; logo?: FooterRect; shrunk: boolean; contentHeight: number } | { dimension: 'width' | 'height' } {
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const preferred = rows.map(row => measureLine(ctx, row, row.size));
  const right = preferred.filter(({ row }) => row.id === 'caption' || row.id === 'author');
  const left = preferred.filter(({ row }) => row.id !== 'caption' && row.id !== 'author');
  const logoSpace = mark.width + (mark.width && left.length ? gap : 0);
  const split = right.length > 0 && (left.length > 0 || mark.width > 0);
  const available = bounds.width - (split ? gap : 0);
  const desiredLeft = blockSize(left).width + logoSpace;
  const desiredWidth = desiredLeft + blockSize(right).width;
  const leftShare = desiredWidth > 0 ? desiredLeft / desiredWidth : .5;
  const leftWidth = split ? available * Math.max(.4, Math.min(.68, leftShare)) : available;
  const capture = fitLines(ctx, left, { width: leftWidth - logoSpace, height: bounds.height }, minimum, manual);
  const identity = fitLines(ctx, right, { width: split ? available - leftWidth : available, height: bounds.height }, minimum, manual);
  if (capture === 'width' || identity === 'width') return { dimension: 'width' };
  if (capture === 'height' || identity === 'height') return { dimension: 'height' };

  function place(block: FooterBlock, { width, height }: BlockSize, x: number, y: number): FooterRect {
    const position = positions?.[block];
    return { width, height, x: position ? bounds.x + (bounds.width - width) * position.x : x,
      y: position ? bounds.y + (bounds.height - height) * position.y : y };
  }

  const captureSize = blockSize(capture), identitySize = blockSize(identity);
  const middle = bounds.y + bounds.height / 2;
  // The legacy position uses the dimensions of the original fitted stack.
  const group = place('capture', captureSize, bounds.x + logoSpace, middle - captureSize.height / 2);
  const extents = new Map<FooterBlock, FooterRect>();
  let y = group.y;
  const placed: TextPlacement[] = capture.map(line => {
    const block = blockFor(line.row.id);
    const box = { x: group.x, y, width: line.width, height: line.height };
    y += line.height;
    extend(extents, block, box);
    return { line, block, box };
  });
  for (const placement of placed) {
    const { block, box } = placement;
    const by = positionDelta(bounds, extents.get(block), positions?.[block]);
    if (by) placement.box = shift(box, by);
  }
  y = middle - identitySize.height / 2;
  for (const line of identity) {
    const block = line.row.id === 'caption' ? 'caption' : 'author';
    placed.push({ line, block, box: place(block, line, bounds.x + bounds.width - line.width, y) });
    y += line.height;
  }
  const logo = mark.width ? place('logo', mark, bounds.x, middle - mark.height / 2) : undefined;
  return { bounds, text: placed, logo, shrunk: placed.some(({ line }) => line.size < line.row.size),
    contentHeight: Math.max(captureSize.height, identitySize.height, mark.height) };
}

type Part = { id: FooterText; text: string; start: number };
type Point = Pick<FooterRect, 'x' | 'y'>;
type Element = FooterPreview['elements'][number] & { id: FooterText | 'logo'; block: FooterBlock };
type TextStyle = NonNullable<FooterLayout['styles']>[FooterText];
type PlannedPaint = { paint: TextPaint; clip: FooterRect; block?: FooterBlock };

export type TextPaint = Point & { text: string; align: CanvasTextAlign; font: string; clip?: FooterRect; color?: string };
export const groupedCaptureRoles = ['camera', 'lens', 'film'] as const;
type GroupedCaptureRole = typeof groupedCaptureRoles[number];
type CaptureAppearance = Pick<Element, 'textStyle' | 'sizeFitted' | 'fittedSize'>;
export type GroupedCaptureText = Partial<Record<GroupedCaptureRole, Pick<TextPaint, 'text' | 'font' | 'color'> & Point & CaptureAppearance
  & { requestedSize?: number }>>;
export function isGroupedCaptureRole(id: FooterText | 'logo' | 'filmCode'): id is GroupedCaptureRole {
  return id === 'camera' || id === 'lens' || id === 'film';
}

export function setGroupedCaptureTypography(grouped: GroupedCaptureText, id: GroupedCaptureRole, text: string,
  anchor: Point, baseSize: number, inheritedSize: number, font: CaptionFont, weight: number, style?: SlotStyle) {
  const requestedSize = style?.size === undefined ? inheritedSize * 100 / baseSize : clampFrameStyleSize(style.size);
  font = style?.font ?? font;
  weight = style?.weight ?? weight;
  const { x, y } = grouped[id] ?? anchor;
  grouped[id] = { text, x, y, font: `${weight} ${baseSize * requestedSize / 100}px ${captionFontFamily(font)}`,
    color: style?.color, textStyle: { font, weight }, requestedSize };
}
export type SignatureLine = TextPaint & {
  family: string;
  size: number;
  width: number;
  row: { text: string; weight: number; ratio: number; parts?: Part[]; style?: TextStyle };
};

function blockFor(id: FooterText): FooterBlock {
  return id === 'lens' || id === 'settings' || id === 'dateTime' ? 'captureDetails' : id;
}

function isCaptureBlock(block: FooterBlock) {
  return block === 'camera' || block === 'film' || block === 'captureDetails';
}

function union(a: FooterRect, b: FooterRect): FooterRect {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
}

function extend(extents: Map<FooterBlock, FooterRect>, block: FooterBlock, box: FooterRect) {
  const prior = extents.get(block);
  extents.set(block, prior ? union(prior, box) : box);
}

export { intersect } from './captureBlockLayout.ts';

function shift(box: FooterRect, by: Point): FooterRect {
  return { ...box, x: box.x + by.x, y: box.y + by.y };
}

export function positionDelta(bounds: FooterRect, box: FooterRect | undefined, position: Point | undefined): Point | undefined {
  if (!box || !position) return;
  return {
    x: bounds.x + Math.max(0, bounds.width - box.width) * position.x - box.x,
    y: bounds.y + Math.max(0, bounds.height - box.height) * position.y - box.y,
  };
}

function alignFraction(align: CanvasTextAlign) {
  return align === 'center' ? .5 : align === 'right' ? 1 : 0;
}

function inkBox(ctx: CanvasRenderingContext2D, paint: TextPaint, size: number): FooterRect {
  ctx.font = paint.font;
  ctx.textAlign = paint.align;
  const ink = ctx.measureText(paint.text);
  const left = ink.actualBoundingBoxLeft ?? ink.width * alignFraction(paint.align);
  const right = ink.actualBoundingBoxRight ?? ink.width - left;
  const ascent = ink.actualBoundingBoxAscent ?? size * .65;
  const descent = ink.actualBoundingBoxDescent ?? size * .65;
  return { x: paint.x - left, y: paint.y - ascent, width: left + right, height: ascent + descent };
}

/** Canvas can quantize ink metrics when the CSS font size changes. Verify the proportional fit. */
export function fitTextInk(limitAtScale: (scale: number) => number) {
  const initial = Math.min(1, limitAtScale(1));
  if (!(initial > 0) || initial === 1 || limitAtScale(initial) >= 1) return initial;
  let low = 0, high = initial;
  for (let step = 0; step < 16; step++) {
    const scale = (low + high) / 2;
    if (limitAtScale(scale) >= 1) low = scale;
    else high = scale;
  }
  return low;
}

function textSize(font: string) {
  return Number.parseFloat(font.match(/[\d.eE+-]+(?=px)/)?.[0] ?? '') || 1;
}

export function visibleTextInk(ctx: CanvasRenderingContext2D, paint: TextPaint, clip?: FooterRect) {
  const ink = inkBox(ctx, paint, textSize(paint.font));
  const bounds = paint.clip ?? clip;
  return bounds ? intersect(ink, bounds) : ink;
}

export function captureBlockArea(footer: FooterRect, frame: BlockSize, card?: FrameCard) {
  let area = intersect({ x: 0, y: 0, width: frame.width, height: frame.height }, footer);
  if (card) {
    const { rect, radius } = (card.borderColor !== undefined ? frameCardBorderInterior(card) : card) ?? card;
    // Stay inside the rounded corners even when the frame has no side margins.
    area = intersect(area, { ...rect, x: rect.x + radius, width: rect.width - 2 * radius });
  }
  return area;
}

export type CaptureLogoPaint = { box: FooterRect; label: string; draw: (box: FooterRect) => void;
  preferred?: { aspect: number; height: number; sizePercent: number } };
export function paintLegacyCaptureBlock(ctx: CanvasRenderingContext2D, grouped: GroupedCaptureText,
  logo: CaptureLogoPaint | undefined, footer: FooterRect, frame: Pick<FooterRect, 'width' | 'height'>,
  occupied: readonly FooterRect[], shortSide: number, separator: boolean, color: string, capture?: FramePreviewCapture,
  card?: FrameCard, position?: Point, heightPercent?: number) {
  const entries = groupedCaptureRoles.flatMap(id => grouped[id]?.text.trim() ? [{ id, ...grouped[id]! }] : []);
  if (!logo && !entries.length) return;
  const anchor = logo ? { x: logo.box.x, y: logo.box.y + logo.box.height / 2 } : entries[0];
  const logoSize = logo?.preferred ?? (logo && logo.box.width > 0 && logo.box.height > 0
    ? { aspect: logo.box.width / logo.box.height, height: logo.box.height } : undefined);
  const area = captureBlockArea(footer, frame, card);

  ctx.save();
  try {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const sizes = entries.map(entry => {
      ctx.font = entry.font;
      const size = textSize(entry.font);
      const strings = entry.requestedSize === undefined ? [entry.text] : entry.text.split(/\r\n|[\r\n]/);
      const lines = strings.map(text => {
        const ink = ctx.measureText(text);
        const left = ink.actualBoundingBoxLeft ?? 0;
        const ascent = ink.actualBoundingBoxAscent ?? size * .8;
        const descent = ink.actualBoundingBoxDescent ?? size * .2;
        return { text, left, ascent, width: Math.max(.01, left + Math.max(ink.width, ink.actualBoundingBoxRight ?? 0)),
          height: Math.max(.01, ascent + descent, entry.requestedSize === undefined ? 0 : size) };
      });
      return { lines, width: Math.max(...lines.map(line => line.width)),
        height: lines.reduce((sum, line) => sum + line.height, 0) };
    });
    const chosen = planCaptureBlock(area, occupied, sizes, logoSize, separator, shortSide, anchor, heightPercent, position);
    if (!chosen) {
      if (heightPercent !== undefined) throw new Error(captureBlockSpaceMessage);
      return;
    }
    const { layout } = chosen;
    const delta = (heightPercent === undefined ? positionDelta(area, layout.bounds, position) : undefined) ?? chosen.delta;
    const clip = shift(layout.bounds, delta);
    ctx.beginPath(); ctx.rect(clip.x, clip.y, clip.width, clip.height); ctx.clip();
    const normalize = (box: FooterRect) => ({ x: box.x / frame.width, y: box.y / frame.height,
      width: box.width / frame.width, height: box.height / frame.height });
    if (capture) {
      capture.footerLayout ??= { bounds: normalize(footer), elements: [] };
      capture.footerLayout.captureBlock = true;
      capture.footerLayout.captureBlockBounds = normalize(clip);
      capture.footerLayout.captureBlockArea = normalize(area);
      if (chosen.fitLimit) capture.footerLayout.captureBlockFitLimit = chosen.fitLimit;
    }
    const elements = capture?.footerLayout?.elements;
    if (logo && layout.logo) {
      const box = shift(layout.logo, delta);
      logo.draw(box);
      if (capture) capture.logo = logo.label;
      const fittedSize = logo.preferred && logo.preferred.sizePercent * box.height / logo.preferred.height;
      elements?.push({ id: 'logo', block: 'logo', text: logo.label, box: normalize(box),
        ...(fittedSize !== undefined && fittedSize < logo.preferred!.sizePercent - 1e-8 && { sizeFitted: true, fittedSize }) });
    }
    if (layout.divider) {
      const { x, y, width, height } = shift(layout.divider, delta);
      ctx.fillStyle = color; ctx.fillRect(x, y, width, height);
    }
    for (const [index, { box, scale }] of layout.rows.entries()) {
      const entry = entries[index], size = sizes[index];
      ctx.font = entry.font.replace(/[\d.eE+-]+(?=px)/, String(textSize(entry.font) * scale));
      ctx.fillStyle = entry.color ?? color;
      let top = box.y + delta.y, firstBaseline: number | undefined, ink: FooterRect | undefined;
      for (const line of size.lines) {
        const x = box.x + delta.x + line.left * scale, y = top + line.ascent * scale;
        top += line.height * scale;
        if (!line.text.trim()) continue;
        ctx.fillText(line.text, x, y);
        capture?.lines.push({ text: line.text, align: 'left' });
        firstBaseline ??= y / frame.height;
        if (elements) {
          const visible = visibleTextInk(ctx, { x, y, text: line.text, font: ctx.font, align: 'left' }, clip);
          if (visible.width > 0 && visible.height > 0) ink = ink ? union(ink, visible) : visible;
        }
      }
      if (ink) {
        const fittedSize = entry.requestedSize ?? entry.fittedSize;
        const fitted = entry.sizeFitted || scale < 1 - 1e-8;
        elements?.push({ id: entry.id, block: blockFor(entry.id), text: entry.text,
          box: normalize(ink), baseline: firstBaseline, textStyle: entry.textStyle,
          ...(fitted && { sizeFitted: true }),
          ...(fitted && fittedSize !== undefined && { fittedSize: fittedSize * scale }) });
      }
    }
  } finally { ctx.restore(); }
}

export function prepareSignature(ctx: CanvasRenderingContext2D, strips: { lines: SignatureLine[]; clip: FooterRect }[],
  bounds: FooterRect, logo: { box: FooterRect; text: string } | undefined,
  { positions, styles, inheritedFont = 'sans' }: Pick<FooterLayout, 'positions' | 'styles'> & { inheritedFont?: CaptionFont },
  baseSize: number, inheritedSize: number, grouped?: GroupedCaptureText) {
  const elements = new Map<Element['id'], Element>();
  const original = { font: ctx.font, align: ctx.textAlign, baseline: ctx.textBaseline };
  ctx.textBaseline = 'middle';
  const prepared = strips.map(({ lines, clip }) => {
    const offsets = new Map<SignatureLine['row'], number>();
    return lines.flatMap<PlannedPaint>(line => {
      const { row } = line;
      const { parts } = row;
      const offset = row.text.indexOf(line.text, offsets.get(row) ?? 0);
      if (offset === -1 || !parts?.length) return [{ paint: line, clip }];
      offsets.set(row, offset + line.text.length);
      // Keep compact camera and lens fragments on the same movable row.
      const block = blockFor(parts[0].id);
      const fragments = parts.flatMap(part => {
        const from = Math.max(0, part.start - offset);
        const to = Math.min(line.text.length, part.start + part.text.length - offset);
        return from < to ? [{ part, from, to, style: styles?.[part.id] }] : [];
      });
      if (!fragments.length) return [{ paint: line, clip, block }];
      // The signature template keeps these roles in separate rows from date and settings.
      const groupedRow = grouped && parts.every(part => isGroupedCaptureRole(part.id));
      const fraction = alignFraction(line.align);
      const x = line.x - line.width * fraction;
      const prefix = (index: number) => {
        ctx.font = line.font;
        return ctx.measureText(line.text.slice(0, index)).width;
      };
      const slice = (from: number, to: number): TextPaint => {
        if (from === 0 && to === line.text.length) return line;
        const start = from === 0 ? 0 : prefix(from);
        const end = to === line.text.length ? line.width : prefix(to);
        return { ...line, text: line.text.slice(from, to), x: x + start + (end - start) * fraction };
      };
      const styled = (paint: TextPaint, style: TextStyle, weight: number, targetSize: number, from: number, to: number) => {
        const measured = style?.size === undefined || row.style?.size === style.size;
        const size = measured ? line.size : targetSize;
        const family = style?.font === undefined ? line.family : captionFontFamily(style.font);
        const font = (px: number) => `${weight} ${px}px ${family}`;
        const compact = (fragments.length > 1 || (style?.weight !== undefined && parts.length > 1))
          && (from !== 0 || to !== line.text.length);
        const left = compact ? Math.max(bounds.x, x + prefix(from)) : bounds.x;
        const right = compact ? Math.min(bounds.x + bounds.width, x + prefix(to)) : bounds.x + bounds.width;
        if (right <= left || bounds.height <= 0) return { paint, size: line.size };
        const measure = (px: number) => inkBox(ctx, { ...paint, font: font(px) }, px);
        const scale = fitTextInk(scale => {
          const ink = measure(size * scale);
          return Math.min((right - left) / ink.width, bounds.height / ink.height);
        });
        if (!(scale > 0)) return { paint, size: line.size };
        const actualSize = size * scale;
        const ink = measure(actualSize);
        const dx = Math.max(left - ink.x, Math.min(0, right - ink.x - ink.width));
        const dy = Math.max(bounds.y - ink.y, Math.min(0, bounds.y + bounds.height - ink.y - ink.height));
        return { paint: { ...paint, x: paint.x + dx, y: paint.y + dy, font: font(actualSize), clip: bounds }, size: actualSize };
      };

      // A compact line keeps its original draw call unless one of its roles has a style override.
      const replacements: PlannedPaint[] = [];
      let start = 0;
      for (const { part, from, to, style } of fragments) {
        const base = slice(from, to);
        const changed = hasTextTypography(style);
        const textStyle = { font: style?.font ?? row.style?.font ?? inheritedFont, weight: style?.weight ?? row.weight };
        const targetSize = (style?.size === undefined ? inheritedSize : baseSize * clampFrameStyleSize(style.size) / 100) * row.ratio;
        const { paint, size } = changed ? styled(base, style, textStyle.weight, targetSize, from, to) : { paint: base, size: line.size };
        const paintClip = paint.clip ?? clip;
        const box = intersect(inkBox(ctx, paint, size), paintClip);
        if (grouped && isGroupedCaptureRole(part.id)) {
          if (!grouped[part.id] && style?.size !== undefined) {
            setGroupedCaptureTypography(grouped, part.id, part.text, { x: box.x, y: box.y + box.height / 2 },
              baseSize * row.ratio, inheritedSize * row.ratio, textStyle.font, textStyle.weight, style);
          } else {
            grouped[part.id] ??= { text: part.text, font: paint.font, color: style?.color,
              x: box.x, y: box.y + box.height / 2, textStyle,
              ...(size < targetSize * (1 - 1e-9) && { sizeFitted: true, fittedSize: 100 * size / (baseSize * row.ratio) }) };
          }
        }
        if (box.width > 0 && box.height > 0) {
          const prior = elements.get(part.id);
          const element: Element = prior ? { ...prior, box: union(prior.box, box) }
            : { id: part.id, block, text: part.text, box, baseline: paint.y, textStyle };
          if (size < targetSize * (1 - 1e-9)) {
            element.sizeFitted = true;
            element.fittedSize = Math.min(element.fittedSize ?? Infinity, 100 * size / (baseSize * row.ratio));
          }
          elements.set(part.id, element);
        }
        if (changed || style?.color !== undefined) {
          if (start < from) replacements.push({ paint: slice(start, from), clip, block });
          replacements.push({ paint: style?.color === undefined ? paint : { ...paint, color: style.color }, clip: paintClip, block });
          start = to;
        }
      }
      if (groupedRow) return [];
      if (!replacements.length) return [{ paint: line, clip, block }];
      if (start < line.text.length) replacements.push({ paint: slice(start, line.text.length), clip, block });
      return replacements;
    });
  });
  ctx.font = original.font;
  ctx.textAlign = original.align;
  ctx.textBaseline = original.baseline;
  if (logo) elements.set('logo', { ...logo, id: 'logo', block: 'logo' });

  const extents = new Map<FooterBlock, FooterRect>();
  for (const { block, box } of elements.values()) {
    extend(extents, block, box);
    if (isCaptureBlock(block)) extend(extents, 'capture', box);
  }
  // Restore the legacy ink union before mapping each block's own normalized position.
  const legacy = positionDelta(bounds, extents.get('capture'), positions?.capture);
  const deltas = new Map<FooterBlock, Point>();
  for (const [block, box] of extents) {
    if (block === 'capture') continue;
    const inherited = isCaptureBlock(block) ? legacy : undefined;
    const by = positionDelta(bounds, inherited ? shift(box, inherited) : box, positions?.[block]);
    if (by) deltas.set(block, inherited ? { x: inherited.x + by.x, y: inherited.y + by.y } : by);
    else if (inherited) deltas.set(block, inherited);
  }
  if (grouped) for (const id of groupedCaptureRoles) {
    const paint = grouped[id], block = elements.get(id)?.block, by = block && deltas.get(block);
    if (paint && by) grouped[id] = { ...paint, x: paint.x + by.x, y: paint.y + by.y };
  }

  return {
    lines: prepared.map(strip => strip.map(({ paint, clip, block }) => {
      const by = block && deltas.get(block);
      if (!by || (!by.x && !by.y)) return paint;
      // Translate the original clip with its text, so any existing overhang stays clipped.
      return { ...paint, x: paint.x + by.x, y: paint.y + by.y, clip: intersect(shift(clip, by), bounds) };
    })),
    logoShift: deltas.get('logo'),
    elements: Array.from(elements.values()).filter(({ id }) => !grouped || (id !== 'logo' && !isGroupedCaptureRole(id))).map(element => {
      const by = deltas.get(element.block);
      return by ? { ...element, box: shift(element.box, by),
        ...(element.baseline === undefined ? {} : { baseline: element.baseline + by.y }) } : element;
    }),
  };
}
