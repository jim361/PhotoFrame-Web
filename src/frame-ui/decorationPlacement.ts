import { captionFontFamily, clampFrameStyleSize } from '../frameText.ts';
import { fitTextInk, hasTextTypography, isGroupedCaptureRole, setGroupedCaptureTypography } from './footerRenderer.ts';
import type { GroupedCaptureText, TextPaint } from './footerRenderer.ts';
import type { FooterRect } from './footerSnap.ts';
import type { FooterPreview, FooterText, FramePreviewCapture } from './previewCapture.ts';
import { isDecorationText } from './settings.ts';
import type { DecorationPositions, DecorationTextRole, DesignFrameSettings, SlotStyle } from './settings.ts';

type Point = Pick<FooterRect, 'x' | 'y'>;
type TextLine = TextPaint;
type RowPart = { id: FooterText; text: string; start: number };
type Row = { text: string; parts?: RowPart[] };
type FrameSize = Pick<FooterRect, 'width' | 'height'>;
type DecorationEdit = Pick<DesignFrameSettings, 'frameDesign' | 'captionFont' | 'captionSize'>;
type Appearance = Pick<FooterPreview['elements'][number], 'textStyle' | 'sizeFitted' | 'fittedSize'>;
type Fragment = { index: number; line: TextLine; inline: boolean; baseSize?: number };

function normalizeDecoration(frame: FrameSize, rect: FooterRect): FooterRect {
  return { x: rect.x / frame.width, y: rect.y / frame.height, width: rect.width / frame.width, height: rect.height / frame.height };
}

export function decorationDelta(bounds: FooterRect, box: FooterRect, position?: Point): Point {
  if (!position) return { x: 0, y: 0 };
  return { x: bounds.x + Math.max(0, bounds.width - box.width) * position.x - box.x,
    y: bounds.y + Math.max(0, bounds.height - box.height) * position.y - box.y };
}

export function offsetDecoration(box: FooterRect, delta: Point): FooterRect {
  return { ...box, x: box.x + delta.x, y: box.y + delta.y };
}

export function captureFooterBounds(capture: FramePreviewCapture, frame: FrameSize, bounds: FooterRect) {
  if (bounds.width > 0 && bounds.height > 0) capture.footerLayout ??= { bounds: normalizeDecoration(frame, bounds), elements: [] };
}

export function addDecorationHandle(capture: FramePreviewCapture | undefined, frame: FrameSize,
  bounds: FooterRect, id: DecorationTextRole | 'logo', text: string, box: FooterRect, appearance?: Appearance) {
  if (!capture || box.width <= 0 || box.height <= 0) return;
  captureFooterBounds(capture, frame, bounds);
  capture.footerLayout?.elements.push({ id, block: id, text, box: normalizeDecoration(frame, box), ...appearance });
}

function decorationTextBox(context: CanvasRenderingContext2D, lines: readonly TextLine[], clip?: FooterRect): FooterRect | undefined {
  if (!lines.length) return;
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  context.save();
  try {
    context.textBaseline = 'middle';
    for (const line of lines) {
      context.textAlign = line.align;
      context.font = line.font;
      const ink = context.measureText(line.text);
      const anchor = line.align === 'center' ? .5 : line.align === 'right' || line.align === 'end' ? 1 : 0;
      const fallbackHeight = textSize(line) / 2;
      left = Math.min(left, line.x - (ink.actualBoundingBoxLeft ?? ink.width * anchor));
      right = Math.max(right, line.x + (ink.actualBoundingBoxRight ?? ink.width * (1 - anchor)));
      top = Math.min(top, line.y - (ink.actualBoundingBoxAscent ?? fallbackHeight));
      bottom = Math.max(bottom, line.y + (ink.actualBoundingBoxDescent ?? fallbackHeight));
    }
  } finally { context.restore(); }
  const x = clip ? Math.max(left, clip.x) : left, y = clip ? Math.max(top, clip.y) : top;
  const width = (clip ? Math.min(right, clip.x + clip.width) : right) - x;
  const height = (clip ? Math.min(bottom, clip.y + clip.height) : bottom) - y;
  if (width > 0 && height > 0) return { x, y, width, height };
}

function textSize(line: TextLine) {
  return Number.parseFloat(line.font.match(/[\d.eE+-]+(?=px)/)?.[0] ?? '') || 1;
}

function textWeight(line: TextLine) {
  return Number(line.font.match(/^(\d+)\s/)?.[1] ?? 400);
}

function fittedDecoration(ctx: CanvasRenderingContext2D, fragments: Fragment[], source: readonly TextLine[],
  clip: FooterRect, style: SlotStyle, edit: DecorationEdit, moved: boolean) {
  const font = style.font ?? edit.captionFont ?? 'sans';
  const weight = style.weight ?? textWeight(fragments[0].line);
  const inherited = clampFrameStyleSize(edit.captionSize ?? 100);
  const requested = clampFrameStyleSize(style.size ?? inherited);
  const targetSize = ({ line, baseSize }: Fragment) => style.size === undefined ? textSize(line)
    : (baseSize ?? textSize(line) * 100 / inherited) * requested / 100;
  const ratio = targetSize(fragments[0]) / textSize(fragments[0].line);
  const first = fragments[0].line.y, last = fragments[fragments.length - 1].line.y;
  const middle = (first + last) / 2;
  let top = clip.y, bottom = clip.y + clip.height;
  if (!moved) {
    for (const line of source) {
      if (line.y >= first && line.y <= last) continue;
      const box = decorationTextBox(ctx, [line], clip);
      if (!box) continue;
      if (line.y < first) top = Math.max(top, box.y + box.height);
      else bottom = Math.min(bottom, box.y);
    }
  }
  if (bottom <= top) {
    const old = decorationTextBox(ctx, fragments.map(({ line }) => line), clip);
    if (!old) return;
    top = old.y;
    bottom = old.y + old.height;
  }
  const lanes = fragments.map(({ line, inline }) => {
    const box = !inline || moved ? undefined : decorationTextBox(ctx, [line], clip);
    return box ? { left: box.x, width: box.width } : { left: clip.x, width: clip.width };
  });
  const family = captionFontFamily(font);
  const scaled = (factor: number) => fragments.map(fragment => ({ ...fragment.line,
    y: middle + (fragment.line.y - middle) * ratio * factor,
    font: `${weight} ${targetSize(fragment) * factor}px ${family}`,
  }));
  const factor = fitTextInk(scale => {
    const lines = scaled(scale);
    const block = decorationTextBox(ctx, lines);
    if (!block) return 1;
    return Math.min((bottom - top) / block.height, ...lines.map((line, index) => {
      const ink = decorationTextBox(ctx, [line]);
      return ink ? lanes[index].width / ink.width : 1;
    }));
  });
  if (!(factor > 0)) return;
  const lines = scaled(factor);
  const fitted = decorationTextBox(ctx, lines);
  if (!fitted) return;
  const dy = Math.max(top - fitted.y, Math.min(0, bottom - fitted.y - fitted.height));
  const paints = lines.map((line, index) => {
    const ink = decorationTextBox(ctx, [line]);
    const { left, width } = lanes[index];
    const dx = ink ? Math.max(left - ink.x, Math.min(0, left + width - ink.x - ink.width)) : 0;
    return { ...line, x: line.x + dx, y: line.y + dy, clip };
  });
  const base = fragments[0].baseSize;
  const actual = base === undefined ? requested * factor : textSize(paints[0]) * 100 / base;
  const appearance: Appearance = { textStyle: { font, weight },
    ...(actual < requested - 1e-8 && { sizeFitted: true, fittedSize: actual }) };
  return { paints, appearance };
}

// Measure a field at its position in the original shaped, aligned line.
function sliceLine(ctx: CanvasRenderingContext2D, line: TextLine, start: number, end: number): TextLine {
  if (start === 0 && end === line.text.length) return line;
  ctx.font = line.font;
  const fraction = line.align === 'center' ? .5 : line.align === 'right' || line.align === 'end' ? 1 : 0;
  const text = line.text.slice(start, end);
  const x = line.x + ctx.measureText(line.text.slice(0, start)).width
    + fraction * (ctx.measureText(text).width - ctx.measureText(line.text).width);
  return { ...line, text, x };
}

export function placeDecorationText(ctx: CanvasRenderingContext2D, lines: (TextLine & { row: Row; baseSize?: number })[],
  frame: FrameSize, footer: FooterRect, positions?: DecorationPositions, capture?: FramePreviewCapture, clip?: FooterRect,
  edit?: DecorationEdit, grouped?: GroupedCaptureText): TextLine[] {
  const styles = edit?.frameDesign?.decorationStyles;
  if (!grouped && !capture && !styles && !positions?.caption && !positions?.author && !positions?.camera && !positions?.film) return lines;
  const fields = new Map<DecorationTextRole, { text: string; fragments: Fragment[] }>();
  const offsets = new Map<Row, number>();
  const starts = lines.map((line, index) => {
    const { row } = line;
    // A wrapped physical line can start inside a field, including a repeated word.
    const start = row.text.indexOf(line.text, offsets.get(row) ?? 0);
    if (start < 0) return start;
    offsets.set(row, start + line.text.length);
    for (const part of row.parts ?? []) {
      const from = Math.max(0, part.start - start), to = Math.min(line.text.length, part.start + part.text.length - start);
      if (to <= from) continue;
      if (!isDecorationText(part.id)) {
        if (grouped && isGroupedCaptureRole(part.id) && !grouped[part.id]) {
          const fragment = sliceLine(ctx, line, from, to);
          const box = decorationTextBox(ctx, [fragment], clip ?? footer);
          grouped[part.id] = { text: part.text, font: line.font, x: box?.x ?? fragment.x, y: fragment.y,
            textStyle: { font: edit?.captionFont ?? 'sans', weight: textWeight(line) } };
        }
        continue;
      }
      if (!(grouped && isGroupedCaptureRole(part.id)) && !capture && !positions?.[part.id] && !styles?.[part.id]) continue;
      const group = fields.get(part.id) ?? { text: part.text, fragments: [] };
      group.fragments.push({ index, line: sliceLine(ctx, line, from, to), baseSize: line.baseSize,
        inline: from !== 0 || to !== line.text.length });
      fields.set(part.id, group);
    }
    return start;
  });

  const moves = new Map<FooterText, { delta: Point; clip: FooterRect }>();
  const replacements = new Map<FooterText, Map<number, TextLine>>();
  for (const [id, field] of fields) {
    const style = styles?.[id];
    const area = positions?.[id] && style?.size !== undefined ? footer : clip ?? footer;
    const styled = style && edit && hasTextTypography(style)
      && fittedDecoration(ctx, field.fragments, lines, area, style, edit, !!positions?.[id]);
    const paints = styled ? styled.paints : field.fragments.map(({ line }) => line);
    const box = decorationTextBox(ctx, paints, area);
    const hidden = grouped && isGroupedCaptureRole(id);
    const delta = box ? decorationDelta(footer, box, positions?.[id]) : { x: 0, y: 0 };
    if (grouped && isGroupedCaptureRole(id)) {
      const first = paints[0];
      const anchor = { x: (box?.x ?? first.x) + delta.x, y: first.y + delta.y };
      if (style?.size !== undefined && edit) {
        const fragment = field.fragments[0], inherited = clampFrameStyleSize(edit.captionSize ?? 100);
        const base = fragment.baseSize ?? textSize(fragment.line) * 100 / inherited;
        setGroupedCaptureTypography(grouped, id, field.text, anchor, base, base * inherited / 100,
          edit.captionFont ?? 'sans', textWeight(fragment.line), style);
      } else {
        grouped[id] = { text: field.text, font: first.font, color: style?.color, ...anchor,
          ...(styled ? styled.appearance : { textStyle: { font: edit?.captionFont ?? 'sans', weight: textWeight(first) } }) };
      }
    }
    if (!box) continue;
    const color = style?.color;
    if (styled || color !== undefined) {
      replacements.set(id, new Map(field.fragments.map(({ index }, i) => [
        index, color === undefined ? paints[i] : { ...paints[i], color },
      ])));
    }
    const base = field.fragments[0].baseSize;
    const actual = base === undefined ? undefined : textSize(paints[0]) * 100 / base;
    addDecorationHandle(hidden ? undefined : capture, frame, footer, id, field.text, offsetDecoration(box, delta),
      styled ? styled.appearance : edit && {
        textStyle: { font: edit.captionFont ?? 'sans', weight: textWeight(paints[0]) },
        ...(actual !== undefined && actual < clampFrameStyleSize(edit.captionSize ?? 100) - 1e-8
          && { sizeFitted: true, fittedSize: actual }),
      });
    // Legacy basic captions with a stored position always clip to the footer.
    const clipCaption = id === 'caption' && positions?.caption && !clip;
    // A normalized placement can round-trip a few ulps away from its original ink.
    if (!clipCaption && Math.abs(delta.x) < 1e-8 && Math.abs(delta.y) < 1e-8) continue;
    let movedClip = footer;
    if (clip) {
      const shifted = offsetDecoration(area, delta);
      const x = Math.max(footer.x, shifted.x), y = Math.max(footer.y, shifted.y);
      movedClip = { x, y, width: Math.min(footer.x + footer.width, shifted.x + shifted.width) - x,
        height: Math.min(footer.y + footer.height, shifted.y + shifted.height) - y };
    }
    moves.set(id, { delta, clip: movedClip });
  }

  // Capture alone must leave the original Canvas shaping and draw calls intact.
  if (!grouped && !moves.size && !replacements.size) return lines;
  const hidden = (id: FooterText) => !!grouped && isGroupedCaptureRole(id);
  return lines.flatMap((line, index) => {
    const parts = line.row.parts, start = starts[index];
    if (!parts || start < 0) return [line];
    const paints: TextLine[] = [];
    if (parts.some(part => replacements.get(part.id)?.has(index))) {
      let cursor = 0;
      const append = (from: number, to: number) => { if (from < to) paints.push(sliceLine(ctx, line, from, to)); };
      for (const [i, part] of parts.entries()) {
        const move = moves.get(part.id), replacement = replacements.get(part.id)?.get(index);
        const removed = hidden(part.id);
        if (!move && !replacement && !removed) continue;
        const from = Math.max(0, part.start - start), to = Math.min(line.text.length, part.start + part.text.length - start);
        if (from >= to) continue;
        const previous = parts[i - 1], next = parts[i + 1];
        append(cursor, (move || removed) && previous ? Math.max(0, previous.start + previous.text.length - start) : from);
        if (!removed) {
          const paint = replacement ?? sliceLine(ctx, line, from, to);
          paints.push(move ? { ...paint, x: paint.x + move.delta.x, y: paint.y + move.delta.y, clip: move.clip } : paint);
        }
        cursor = (move || removed) && next ? Math.min(line.text.length, next.start - start) : to;
      }
      append(cursor, line.text.length);
      return paints;
    }
    if (!parts.some(part => moves.has(part.id) || hidden(part.id))) return [line];
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i], move = moves.get(part.id);
      if (hidden(part.id)) continue;
      // Keep separators only within contiguous stationary fields.
      while (!move && i + 1 < parts.length && !moves.has(parts[i + 1].id) && !hidden(parts[i + 1].id)) i++;
      const last = parts[i];
      const from = Math.max(0, part.start - start), to = Math.min(line.text.length, last.start + last.text.length - start);
      if (from >= to && (line.text.length || parts.length > 1)) continue;
      const paint = sliceLine(ctx, line, from, to);
      paints.push(move ? { ...paint, x: paint.x + move.delta.x, y: paint.y + move.delta.y, clip: move.clip } : paint);
    }
    return paints;
  });
}
