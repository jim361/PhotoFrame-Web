import { clampFrameStyleSize } from '../frameText.ts';
import { arrangeCaptureBlock, intersect } from './captureBlockLayout.ts';
import { decorationDelta, offsetDecoration } from './decorationPlacement.ts';
import { slotRole } from './footerSnap.ts';
import { blurredPrintDefaults, verticalAccentArea, verticalBandArea, verticalInformationArea } from './photoEffects.ts';
import { designOptions, frameLogoSize, frameTextColor, inheritedFrameTextColor, isSocialFrame } from './settings.ts';
import { studioOptions } from './studio.ts';
import type { StudioOptions } from './studio';
import type { DesignFrameSettings } from './settings';
import type { frameContent } from './content';
import type { FrameOutputLayout } from './output';
import type { FooterText, FramePreviewCapture } from './previewCapture';
import { captureBlurContrast } from './previewCapture.ts';

type Rect = FrameOutputLayout['drawRect'];
type Point = Pick<Rect, 'x' | 'y'>;
type Content = ReturnType<typeof frameContent>;
type Part = { id: FooterText; text: string };
type Run = { text: string; x: number; y: number; size: number; font: string; align: CanvasTextAlign; maxWidth: number };
type QuarterTurn = { origin: Point; direction: 1 | -1 };
// The renderer can provide the logo's actual image and badge footprint inside its square.
type SocialLogoPaint = ((bounds: Rect) => void) & { measure?: (bounds: Rect) => Rect };
const stationary = { x: 0, y: 0 };
const alignFraction = (align: CanvasTextAlign) => align === 'center' ? .5 : align === 'right' ? 1 : 0;
const hasMoved = ({ x, y }: Point) => Math.abs(x) > 1e-8 || Math.abs(y) > 1e-8;

// Decorations are also painted before the export worker has the photo pixels.
export function blurredPrintUsesDarkInk({ autoInk, brightness = blurredPrintDefaults.brightness }: StudioOptions) {
  return autoInk === true && brightness >= 150;
}

function inkBounds(boxes: Rect[]): Rect | undefined {
  if (!boxes.length) return;
  const x = Math.min(...boxes.map(box => box.x)), y = Math.min(...boxes.map(box => box.y));
  return { x, y, width: Math.max(...boxes.map(box => box.x + box.width)) - x,
    height: Math.max(...boxes.map(box => box.y + box.height)) - y };
}

/** Plan in print coordinates so export bands and previews agree. */
export function paintSocialFrame(ctx: CanvasRenderingContext2D, geometry: FrameOutputLayout,
  edit: DesignFrameSettings, content: Content, family: string, paintLogo?: SocialLogoPaint, capture?: FramePreviewCapture) {
  const sheet = geometry.sheet;
  if (!sheet) throw new Error('프레임 안쪽 출력 영역이 없습니다.');
  const vertical = edit.frame === 'vertical-band', photo = geometry.drawRect;
  const studio = studioOptions(edit);
  const bounds = vertical ? verticalBandArea(sheet, photo, studio) : geometry.footer;
  if (vertical ? bounds.width < 1 : bounds.height < 1) return [];
  const side = Math.min(photo.width, photo.height);
  const options = designOptions(edit);
  const darkInk = !vertical && blurredPrintUsesDarkInk(studio);
  const ink = vertical && studio.paperColor ? inheritedFrameTextColor(edit)
    : options.textColor === 'auto' && darkInk ? '#151515' : frameTextColor(edit.frame, options);
  const scale = clampFrameStyleSize(edit.captionSize ?? 100) / 100;
  const textSizes = vertical ? undefined : studio.blurTextSizes;
  const textScale = (id: FooterText) => (textSizes?.[id] ?? scale * 100) / 100;
  const logoSide = side * .089 * frameLogoSize(edit) / 100;
  const maxBlurLogoWidth = sheet.width * .23;
  const positions = isSocialFrame(edit.frame) ? edit.frameDesign?.socialPositions?.[edit.frame] : undefined;
  const title = content.caption;
  let fitted = false;

  const normalized = (box: Rect) => ({
    x: box.x / geometry.width, y: box.y / geometry.height,
    width: box.width / geometry.width, height: box.height / geometry.height,
  });
  if (capture) capture.footerLayout = { bounds: normalized(bounds), elements: [] };
  const blurFields: Parameters<typeof captureBlurContrast>[3][number][] = [];
  const pendingText: { run: Run; delta: Point }[] | undefined = capture && !vertical ? [] : undefined;

  function withClip(slot: Rect, paint: () => void) {
    ctx.save();
    try {
      ctx.beginPath();
      ctx.rect(slot.x, slot.y, slot.width, slot.height);
      ctx.clip();
      paint();
      if (pendingText && capture?.footerLayout) {
        // Read all fields before even the first glyph or its shadow can affect another field.
        captureBlurContrast(ctx, capture.footerLayout, edit, blurFields, ink);
        for (const { run, delta } of pendingText) paintText(run, delta);
      }
    } finally { ctx.restore(); }
  }

  function position(id: FooterText | 'logo', box: Rect, slot: Rect) {
    const delta = decorationDelta(slot, box, positions?.[slotRole(id)]);
    return hasMoved(delta) ? delta : stationary;
  }

  function handle(id: FooterText | 'logo', text: string, box: Rect, slot: Rect, delta: Point, actualScale?: number, weight = 400) {
    if (!capture?.footerLayout) return;
    const visible = intersect(slot, offsetDecoration(box, delta));
    if (visible.width <= 0 || visible.height <= 0) return;
    const block = id === 'lens' || id === 'settings' || id === 'dateTime' ? 'captureDetails' : id;
    const reduced = id !== 'logo' && actualScale !== undefined && actualScale < textScale(id) * .995;
    const elements = capture.footerLayout.elements;
    elements.push({ id, text, block, box: normalized(visible), slot: normalized(slot),
      ...(reduced && { sizeFitted: true, fittedSize: actualScale * 100 }) });
    if (!vertical && id !== 'logo') blurFields.push({ id, box: visible, weight, element: elements[elements.length - 1] });
  }

  function fit(text: string, box: Rect, size: number, weight: number, align: CanvasTextAlign, factor = scale): Run {
    const preferred = size * factor;
    ctx.font = weight + ' ' + preferred + 'px ' + family;
    const width = ctx.measureText(text).width;
    const ratio = Math.min(1, box.width / Math.max(.01, width), box.height / (preferred * 1.25));
    if (ratio < .995) fitted = true;
    size = preferred * ratio;
    return { text, size, font: weight + ' ' + size + 'px ' + family, align, maxWidth: box.width,
      x: box.x + box.width * alignFraction(align), y: box.y + box.height / 2 };
  }

  function textStyle(run: Run) {
    ctx.font = run.font;
    ctx.textBaseline = 'middle';
    ctx.textAlign = run.align;
  }

  function textBox(run: Run): Rect {
    textStyle(run);
    const metrics = ctx.measureText(run.text);
    const compression = Math.min(1, run.maxWidth / Math.max(.01, metrics.width));
    const left = metrics.actualBoundingBoxLeft ?? metrics.width * alignFraction(run.align);
    const right = metrics.actualBoundingBoxRight ?? metrics.width - left;
    const ascent = metrics.actualBoundingBoxAscent ?? run.size * .5;
    const descent = metrics.actualBoundingBoxDescent ?? run.size * .5;
    return { x: run.x - left * compression, y: run.y - ascent, width: (left + right) * compression, height: ascent + descent };
  }

  function draw(run: Run, delta = stationary) {
    if (pendingText) pendingText.push({ run, delta });
    else paintText(run, delta);
  }

  function paintText(run: Run, delta: Point) {
    textStyle(run);
    ctx.fillText(run.text, run.x + delta.x, run.y + delta.y, run.maxWidth);
  }

  function textRow(parts: Part[], separator: string, line: Rect, size: number, weight: number,
    align: CanvasTextAlign, slot: Rect, turn?: QuarterTurn) {
    if (line.width <= 0 || line.height <= 0) return;
    const text = parts.map(part => part.text).join(separator);
    const run = fit(text, line, size, weight, align);
    const paint = (part: Run, delta?: Point) => {
      capture?.lines.push({ text: part.text, align });
      draw(part, delta);
    };
    if (!capture && !parts.some(({ id }) => positions?.[slotRole(id)])) {
      draw(run);
      return;
    }

    textStyle(run);
    const width = ctx.measureText(text).width;
    const compression = Math.min(1, run.maxWidth / Math.max(.01, width));
    function slice(start: number, end: number): Run {
      if (start === 0 && end === text.length) return run;
      const fragment = text.slice(start, end);
      const fragmentWidth = ctx.measureText(fragment).width;
      const before = ctx.measureText(text.slice(0, start)).width;
      return { ...run, text: fragment,
        x: run.x + (before + (fragmentWidth - width) * alignFraction(align)) * compression,
        maxWidth: compression === 1 ? run.maxWidth : Math.max(.01, fragmentWidth * compression) };
    }

    let start = 0;
    const fragments = parts.map(({ id, text }) => {
      const end = start + text.length;
      const fragment = slice(start, end);
      const local = textBox(fragment);
      // Undo the quarter-turn for handles and saved positions.
      const box = !turn ? local : turn.direction === 1 ? {
        x: turn.origin.x - local.y - local.height, y: turn.origin.y + local.x, width: local.height, height: local.width,
      } : {
        x: turn.origin.x + local.y, y: turn.origin.y - local.x - local.width, width: local.height, height: local.width,
      };
      const delta = position(id, box, slot);
      handle(id, text, box, slot, delta, undefined, weight);
      const item = { start, end, fragment, delta };
      start = end + separator.length;
      return item;
    });
    if (fragments.every(({ delta }) => delta === stationary)) {
      paint(run);
      return;
    }

    for (let i = 0; i < fragments.length; i++) {
      const { start, fragment, delta } = fragments[i];
      if (delta !== stationary) {
        paint(fragment, turn ? { x: turn.direction * delta.y, y: -turn.direction * delta.x } : delta);
      } else {
        // Keep a separator only between consecutive fields that still share the original line.
        while (fragments[i + 1]?.delta === stationary) i++;
        paint(slice(start, fragments[i].end));
      }
    }
  }

  function placeTitle(slot: Rect) {
    const fill = studio.showAccent ?? !!title;
    if (fill) {
      ctx.fillStyle = studio.accentColor ?? '#a53221';
      ctx.fillRect(slot.x, slot.y, slot.width, slot.height);
    }
    if (!title) return;
    ctx.fillStyle = studio.accentTextColor ?? (fill ? '#fff9ea' : ink);
    if (studio.titleDirection === 'clockwise' || studio.titleDirection === 'counterclockwise') {
      const direction = studio.titleDirection === 'clockwise' ? 1 : -1;
      const origin = { x: slot.x + (direction === 1 ? slot.width : 0), y: slot.y + (direction === -1 ? slot.height : 0) };
      const pad = Math.min(slot.height * .1, slot.width * .15);
      ctx.translate(origin.x, origin.y);
      ctx.rotate(direction * Math.PI / 2);
      textRow([{ id: 'caption', text: title }], '', { x: pad, y: 0, width: slot.height - pad * 2, height: slot.width },
        slot.width * .34, 400, 'center', slot, { origin, direction });
      return;
    }
    const letters = Array.from(title);
    const cell = Math.min((slot.height - Math.min(slot.width * .3, slot.height * .3)) / letters.length, slot.width * .55 * scale);
    if (cell <= 0) return;
    const y = slot.y + (slot.height - letters.length * cell) / 2;
    capture?.lines.push({ text: title, align: 'center' });
    const runs = letters.map((letter, i) => fit(letter, { ...slot, y: y + i * cell, height: cell }, slot.width * .34, 400, 'center'));
    let delta = stationary;
    if (capture || positions?.caption) {
      const box = inkBounds(runs.filter(({ text }) => text.trim()).map(textBox).filter(box => box.width > 0 && box.height > 0));
      if (box) {
        delta = position('caption', box, slot);
        handle('caption', title, box, slot, delta);
      }
    }
    for (const run of runs) draw(run, delta);
  }

  function logo(area: Rect, slot: Rect, anchored = false) {
    if (!paintLogo) return 0;
    const size = Math.min(logoSide, area.width, area.height);
    if (size < logoSide - .01) fitted = true;
    if (size <= 0) return 0;
    const defaultBox = { x: area.x + (area.width - size) / 2, y: area.y + (area.height - size) / 2, width: size, height: size };
    const box = paintLogo.measure?.(defaultBox) ?? defaultBox;
    const delta = anchored ? stationary : position('logo', box, slot);
    paintLogo(offsetDecoration(defaultBox, delta));
    handle('logo', capture?.logo ?? '로고', box, anchored ? intersect(slot, box) : slot, delta);
    return size;
  }

  const parts = (...ids: FooterText[]) => ids.map(id => ({ id, text: content[id] })).filter(({ text }) => text);
  const detail = parts('settings', 'dateTime');

  // With individual sizes, measure each field at its own size before fitting the whole line.
  function blurTextRow(fields: Part[], separator: string, line: Rect, base: number, weight: number,
    align: CanvasTextAlign, slot: Rect) {
    if (line.width <= 0 || line.height <= 0) return;
    const measure = (text: string, factor: number) => {
      const size = Math.min(base * factor, line.height / 1.25);
      ctx.font = weight + ' ' + size + 'px ' + family;
      return { size, width: ctx.measureText(text).width };
    };
    const gap = measure(separator, scale);
    const metrics = fields.map(({ id, text }) => measure(text, textScale(id)));
    const natural = metrics.reduce((sum, item) => sum + item.width, gap.width * (fields.length - 1));
    const ratio = Math.min(1, line.width / Math.max(.01, natural));
    let x = line.x + (line.width - natural * ratio) * alignFraction(align);
    const run = (text: string, metric: typeof gap): Run => {
      const width = Math.max(.01, metric.width * ratio);
      const size = metric.size * ratio;
      const center = x + width / 2;
      x += width;
      return { text, size, font: weight + ' ' + size + 'px ' + family, align: 'center', maxWidth: width,
        x: center, y: line.y + line.height / 2 };
    };
    let previousMoved = false;
    fields.forEach(({ id, text }, index) => {
      const join = index ? run(separator, gap) : undefined;
      const item = run(text, metrics[index]);
      const box = textBox(item);
      const delta = position(id, box, slot);
      if (join && !previousMoved && delta === stationary) draw(join);
      previousMoved = delta !== stationary;
      fitted ||= item.size < base * textScale(id) * .995;
      handle(id, text, box, slot, delta, item.size / base, weight);
      capture?.lines.push({ text, align });
      draw(item, delta);
    });
  }

  function blurRows(rows: { fields: Part[]; separator: string }[], first: Part[], lane: Rect, slot: Rect) {
    if (!rows.length) return;
    if (rows.some(row => row.fields.some(({ id }) => textSizes?.[id] !== undefined))) {
      const heights = rows.map(({ fields }) => side * .079 * Math.max(...fields.map(({ id }) => textScale(id))));
      const total = heights.reduce((sum, height) => sum + height, 0);
      const ratio = Math.min(1, lane.height * .86 / total);
      let y = lane.y + (lane.height - total * ratio) / 2;
      rows.forEach(({ fields, separator }, index) => {
        const height = heights[index] * ratio;
        blurTextRow(fields, separator, { ...lane, y, height }, side * (fields === first ? .052 : .038),
          fields === first ? 600 : 400, edit.captionAlign ?? 'center', slot);
        y += height;
      });
      return;
    }
    const rowHeight = Math.min(lane.height * .86 / rows.length, side * .079 * scale);
    const top = lane.y + (lane.height - rowHeight * rows.length) / 2;
    rows.forEach(({ fields, separator }, i) => textRow(fields, separator,
      { x: lane.x, y: top + rowHeight * i, width: lane.width, height: rowHeight },
      side * (fields === first ? .052 : .038), fields === first ? 600 : 400, edit.captionAlign ?? 'center', slot));
  }

  function blurredCapture(slot: Rect) {
    const fields = parts('camera', 'lens', 'film');
    const first = parts('caption', 'author');
    const rows = [{ fields: first, separator: '  ·  ' }, { fields: detail, separator: ' · ' }]
      .filter(({ fields }) => fields.length);
    if (!fields.length && !paintLogo) {
      blurRows(rows, first, slot, slot);
      return;
    }

    const gap = rows.length ? Math.min(side * .03, slot.width * .08) : 0;
    const lane = { ...slot, width: rows.length ? (slot.width - gap) * .54 : slot.width };
    const size = side * .038;
    const sizes = fields.map(({ id, text }) => {
      const preferred = size * textScale(id);
      ctx.font = '400 ' + preferred + 'px ' + family;
      return { width: ctx.measureText(text).width, height: preferred * 1.25 };
    });
    const brand = paintLogo ? { aspect: 1, height: Math.min(logoSide, slot.height * .78, maxBlurLogoWidth) } : undefined;
    const layout = arrangeCaptureBlock(lane, sizes, brand, false, side);

    if (layout) {
      fitted ||= layout.rows.some(row => row.scale < .995) || (layout.logo?.height ?? 0) < (brand?.height ?? 0) - .01;
      const runs = layout.rows.map(({ box, scale }, i) =>
        fit(fields[i].text, box, size * scale, 400, 'left', textScale(fields[i].id)));
      const logoBox = layout.logo && (paintLogo?.measure?.(layout.logo) ?? layout.logo);
      const boxes = runs.map(textBox);
      if (logoBox) boxes.push(logoBox);
      const block = inkBounds(boxes.filter(box => box.width > 0 && box.height > 0));
      if (block) {
        const saved = edit.frameDesign?.captureBlockPositions?.['blurred-print'];
        const delta = saved ? decorationDelta(slot, block, saved) : {
          x: Math.max(slot.x, Math.min(slot.x + slot.width - block.width, block.x)) - block.x,
          y: Math.max(slot.y, Math.min(slot.y + slot.height - block.height, block.y)) - block.y,
        };
        const visible = intersect(slot, offsetDecoration(block, delta));
        if (capture?.footerLayout) {
          capture.footerLayout.captureBlock = true;
          capture.footerLayout.captureBlockArea = normalized(slot);
          capture.footerLayout.captureBlockBounds = normalized(visible);
        }
        if (layout.logo && logoBox && paintLogo) {
          paintLogo(offsetDecoration(layout.logo, delta));
          handle('logo', capture?.logo ?? '로고', logoBox, slot, delta);
        }
        ctx.fillStyle = ink;
        runs.forEach((run, i) => {
          capture?.lines.push({ text: run.text, align: run.align });
          draw(run, delta);
          handle(fields[i].id, run.text, boxes[i], slot, delta, run.size / size);
        });
      }
    }
    const x = lane.x + lane.width + gap;
    blurRows(rows, first, { ...slot, x, width: slot.x + slot.width - x }, slot);
  }

  if (vertical) {
    const { width: w, height: h } = bounds;
    const slot = verticalInformationArea(bounds, !!title, studio);
    const accent = verticalAccentArea(bounds, !!title, studio);
    if (accent) {
      const width = w * ((studio.accentWidth ?? 100) / 100);
      // Keep the original top title geometry, including its floating-point rounding.
      const height = !studio.accentPosition || studio.accentPosition === 'top' ? h - slot.height : accent.height;
      const titleSlot = { ...accent, x: accent.x + (w - width) / 2, width, height };
      if (height > 0) withClip(titleSlot, () => placeTitle(titleSlot));
    }
    withClip(slot, () => {
      let pad = w * .23;
      let markSide = Math.min(logoSide, w * .84);
      if (studio.bandWidth !== undefined || studio.accentHeight !== undefined || studio.accentPosition === 'middle') {
        pad = Math.min(pad, slot.height * .23);
        markSide = Math.min(markSide, slot.height - pad * 2);
      }
      const markAtTop = studio.bandLogo === 'top';
      const bottom = studio.accentPosition === 'bottom' ? slot.y + slot.height : bounds.y + h;
      const markY = markAtTop ? slot.y + pad : bottom - pad - markSide;
      const mark = logo({ x: bounds.x + w * .08, y: markY, width: w * .84, height: markSide }, slot,
        markAtTop || studio.bandLogo === 'bottom');
      const reserve = mark ? mark + pad : 0;
      const length = slot.height - pad * 2 - reserve;
      if (studio.bandLine === 'vertical' || studio.bandLine === 'horizontal') {
        const thickness = Math.min(w, slot.height, Math.max(1, side * .0035));
        ctx.fillStyle = ink;
        if (studio.bandLine === 'vertical') {
          const x = studio.bandSide === 'right' ? slot.x : slot.x + w - thickness;
          ctx.fillRect(x, slot.y + pad, thickness, slot.height - 2 * pad);
        } else {
          const y = studio.accentPosition === 'bottom' ? slot.y + slot.height - thickness : slot.y;
          ctx.fillRect(slot.x + w * .09, y, w * .82, thickness);
        }
      }
      const rows = [
        { fields: parts('camera', 'author'), separator: '   ·   ' },
        { fields: parts('film', 'lens'), separator: '   ·   ' },
        { fields: detail, separator: ' · ' },
      ].filter(({ fields }) => fields.length);
      if (!rows.length) return;
      const direction = studio.infoDirection === 'up' ? -1 : 1;
      const top = slot.y + pad + (markAtTop ? reserve : 0);
      const origin = direction === 1 ? { x: bounds.x + w, y: top } : { x: bounds.x, y: top + length };
      ctx.translate(origin.x, origin.y);
      ctx.rotate(direction * Math.PI / 2);
      ctx.fillStyle = ink;
      rows.forEach(({ fields, separator }, i) => textRow(fields, separator,
        { x: 0, y: w * (.09 + .82 * i / rows.length), width: length, height: w * .82 / rows.length },
        side * .038, i === 0 ? 600 : 400, edit.captionAlign ?? 'left', slot, { origin, direction }));
    });
  } else {
    withClip(bounds, () => {
      let slot = bounds;
      if (studio.divider) {
        const inset = Math.min(side * .012, bounds.height * .08);
        const thickness = Math.min(studio.dividerWidth ?? 1, bounds.height * .5);
        const width = photo.width * ((studio.dividerLength ?? 100) / 100);
        ctx.fillStyle = studio.dividerColor ?? ink;
        ctx.fillRect(photo.x + (photo.width - width) / 2, bounds.y + inset, width, thickness);
        const space = inset * 2 + thickness;
        slot = { ...bounds, y: bounds.y + space, height: bounds.height - space };
      }
      if (slot.height <= 0) return;
      if (studio.shadow) {
        const density = ctx.getTransform?.().d ?? 1;
        ctx.shadowColor = 'rgba(0,0,0,.65)';
        ctx.shadowBlur = side * .01 * density;
        ctx.shadowOffsetY = side * .003 * density;
      }
      if (studio.blurBlock) {
        ctx.fillStyle = ink;
        blurredCapture(slot);
        return;
      }
      const h = slot.height, pad = side * .03;
      const first = parts('caption', 'author');
      const rows = [
        { fields: first, separator: '  ·  ' },
        { fields: parts('camera', 'lens', 'film'), separator: ' · ' },
        { fields: detail, separator: ' · ' },
      ].filter(({ fields }) => fields.length);
      const markWidth = paintLogo ? Math.min(logoSide, h * .78, maxBlurLogoWidth) : 0;
      const left = photo.x + (markWidth && rows.length ? markWidth + pad : 0);
      logo({ x: rows.length ? photo.x : sheet.x + (sheet.width - markWidth) / 2,
        y: slot.y, width: markWidth, height: h }, slot);
      ctx.fillStyle = ink;
      blurRows(rows, first, { ...slot, x: left, width: photo.x + photo.width - left }, slot);
    });
  }
  return fitted ? ['내용이 겹치지 않도록 글자 또는 로고를 프레임에 맞춰 줄였습니다.'] : [];
}
