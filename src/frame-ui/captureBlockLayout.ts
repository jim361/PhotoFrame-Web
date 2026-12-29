import type { Rect } from './frameLayoutSolver.ts';
import type { DesignFrameSettings } from './settings.ts';

export const captureBlockTextRoles = ['camera', 'lens', 'filmName'] as const;
export const captureBlockRoles = [...captureBlockTextRoles, 'logo'] as const;
export type CaptureBlockFitLimit = 'width' | 'height' | 'neighbors';
export const captureBlockSpaceMessage = '촬영 정보 블록을 다른 글자와 겹치지 않게 배치할 공간이 부족합니다. '
  + '블록 높이를 줄이거나, 주변 문구를 옮기거나 짧게 줄여 주세요.';

type Size = Pick<Rect, 'width' | 'height'>;
type LogoSize = { aspect: number; height: number };

export function captureBlockHeight({ frame, frameDesign }: Pick<DesignFrameSettings, 'frame' | 'frameDesign'>) {
  if (frame !== 'none' && frameDesign?.captureBlock) return frameDesign.captureBlockHeights?.[frame];
}

export function intersect(a: Rect, b: Rect): Rect {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
  return { x, y, width: Math.max(0, Math.min(a.x + a.width, b.x + b.width) - x),
    height: Math.max(0, Math.min(a.y + a.height, b.y + b.height) - y) };
}

export function vacantRects(area: Rect, occupied: readonly Rect[]): Rect[] {
  let available = [area];
  for (const box of occupied) {
    available = available.flatMap(rect => {
      const overlap = intersect(rect, box);
      if (overlap.width <= 0 || overlap.height <= 0) return [rect];
      const right = rect.x + rect.width, bottom = rect.y + rect.height;
      return [
        { ...rect, width: overlap.x - rect.x },
        { ...rect, x: overlap.x + overlap.width, width: right - overlap.x - overlap.width },
        { ...rect, height: overlap.y - rect.y },
        { ...rect, y: overlap.y + overlap.height, height: bottom - overlap.y - overlap.height },
      ].filter(({ width, height }) => width > 0 && height > 0);
    });
    available = available.filter((rect, index) => !available.some((other, i) => {
      if (i === index || other.x > rect.x || other.y > rect.y ||
        other.x + other.width < rect.x + rect.width || other.y + other.height < rect.y + rect.height) return false;
      return i < index || other.x < rect.x || other.y < rect.y || other.width > rect.width || other.height > rect.height;
    }));
  }
  return available;
}

function heightCeiling(heights: number[], room: number) {
  const ordered = [...heights].sort((a, b) => a - b);
  for (const [index, height] of ordered.entries()) {
    const ceiling = room / (ordered.length - index);
    if (height >= ceiling) return ceiling;
    room -= height;
  }
  return Infinity;
}

/** Use one coordinate space for the available rectangle, measured rows and photo short side. */
export function arrangeCaptureBlock(area: Rect, rows: readonly Size[], logo: LogoSize | undefined,
  separator: boolean, shortSide: number, fixedHeight = false) {
  if (!(area.width > 0 && area.height > 0) || (!rows.length && !logo)) return;
  const mixed = !!logo && rows.length > 0;
  const gap = mixed ? Math.min(shortSide * .012, area.width * .08) : 0;
  const dividerWidth = mixed && separator ? Math.min(shortSide * .0015, area.width * .01) : 0;
  const spacing = dividerWidth ? gap * 2 + dividerWidth : gap;
  const width = area.width - spacing;
  const logoRequestedWidth = logo ? Math.min(logo.height, area.height) * logo.aspect : 0;
  const logoRoom = !mixed ? width : fixedHeight
    ? width - Math.min(Math.max(...rows.map(row => row.width)), Math.max(width / 2, width - logoRequestedWidth))
    : width * .46;
  const logoHeight = logo ? Math.min(logo.height, area.height, logoRoom / logo.aspect) : 0;
  const logoWidth = logo ? logo.aspect * logoHeight : 0;
  const textX = area.x + logoWidth + spacing;
  const textWidth = area.width - logoWidth - spacing;
  const rowGap = Math.min(shortSide * .004, area.height / (4 * Math.max(1, rows.length)));
  const gaps = rowGap * Math.max(0, rows.length - 1);
  const widthFits = rows.map(row => row.width > textWidth ? textWidth / row.width : 1);
  const heights = rows.map((row, index) => row.height * widthFits[index]);
  const naturalHeight = heights.reduce((sum, height) => sum + height, 0);
  const heightFit = naturalHeight > area.height - gaps ? (area.height - gaps) / naturalHeight : 1;
  // Limit the tallest rows first so an enlarged row cannot shrink a smaller one unnecessarily.
  const ceiling = fixedHeight && heightFit < 1 ? heightCeiling(heights, area.height - gaps) : Infinity;
  const scales = widthFits.map((fit, index) => fixedHeight
    ? heights[index] > ceiling ? ceiling / rows[index].height : fit
    : fit * heightFit);
  const textHeight = fixedHeight ? gaps + heights.reduce((sum, height) => sum + Math.min(height, ceiling), 0)
    : naturalHeight * heightFit + gaps;
  const contentHeight = Math.max(textHeight, logoHeight);
  const height = fixedHeight ? area.height : contentHeight;
  const center = area.y + area.height / 2;
  let y = center - textHeight / 2;
  const textWidthUsed = Math.max(0, ...rows.map((row, index) => row.width * scales[index]));
  return {
    contentHeight,
    widthLimited: widthFits.some(fit => fit < 1 - 1e-8) || logoHeight < Math.min(logo?.height ?? 0, area.height) * (1 - 1e-8),
    bounds: { x: area.x, y: center - height / 2, width: logoWidth + spacing + textWidthUsed, height },
    logo: logo && { x: area.x, y: center - logoHeight / 2, width: logoWidth, height: logoHeight },
    divider: dividerWidth ? { x: area.x + logoWidth + gap, y: center - height / 2, width: dividerWidth, height } : undefined,
    rows: rows.map((row, index) => {
      const scale = scales[index];
      const height = row.height * scale;
      const box = { x: textX, y, width: fixedHeight ? textWidthUsed : textWidth, height };
      y += height + rowGap;
      return { box, scale };
    }),
  };
}

type Point = Pick<Rect, 'x' | 'y'>;
type BlockLayout = NonNullable<ReturnType<typeof arrangeCaptureBlock>>;
type Placement = { layout: BlockLayout; delta: Point; quality: number; distance: number; fitLimit?: CaptureBlockFitLimit };

function fitQuality(layout: BlockLayout, logo?: LogoSize) {
  return Math.min(1, ...layout.rows.map(row => row.scale), layout.logo && logo ? layout.logo.height / logo.height : 1);
}

function comparePlacements(a: Placement, b: Placement) {
  return Math.abs(a.quality - b.quality) < 1e-8 ? a.distance - b.distance : b.quality - a.quality;
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function fixedPlacement(layout: BlockLayout, area: Rect, vacancy: Rect, outer: Rect, height: number,
  occupied: readonly Rect[], anchor: Point, position: Point | undefined, epsilon: number) {
  const { bounds, contentHeight, divider } = layout;
  const targetX = position ? area.x + (area.width - bounds.width) * position.x : anchor.x;
  const targetY = position ? area.y + (area.height - height) * position.y : anchor.y - height / 2;
  const minX = vacancy.x, maxX = vacancy.x + vacancy.width - bounds.width;
  // The content must fit inside both the free rectangle and the user-sized block.
  const minY = Math.max(outer.y, vacancy.y + contentHeight - height);
  const maxY = Math.min(outer.y + outer.height - height, vacancy.y + vacancy.height - contentHeight);
  if (maxY < minY - epsilon) return;
  const x0 = clamp(targetX, minX, maxX), y0 = clamp(targetY, minY, maxY);
  let closest = { x: x0, y: y0, distance: Math.hypot(x0 - targetX, y0 - targetY) };
  if (divider && occupied.length) {
    const left = divider.x - bounds.x, right = left + divider.width;
    closest = { ...closest, distance: Infinity };
    // The nearest legal position is either the target or touches an obstacle edge.
    const ys = [y0, ...occupied.flatMap(box => [box.y - height, box.y + box.height])];
    for (const edge of ys) {
      const y = clamp(edge, minY, maxY);
      const blockers = occupied.filter(box => box.y < y + height - epsilon && box.y + box.height > y + epsilon);
      const xs = [x0, ...blockers.flatMap(box => [box.x - right, box.x + box.width - left])];
      for (const edge of xs) {
        const x = clamp(edge, minX, maxX);
        const distance = Math.hypot(x - targetX, y - targetY);
        if (distance >= closest.distance || blockers.some(box => box.x < x + right - epsilon && box.x + box.width > x + left + epsilon)) continue;
        closest = { x, y, distance };
      }
    }
    if (!Number.isFinite(closest.distance)) return;
  }
  const { x, y, distance } = closest;
  const top = clamp(y + (height - contentHeight) / 2, Math.max(y, vacancy.y),
    Math.min(y + height, vacancy.y + vacancy.height) - contentHeight);
  const shiftY = top - y - (bounds.height - contentHeight) / 2;
  const shiftContent = (box: Rect) => ({ ...box, y: box.y + shiftY });
  return { distance, delta: { x: x - bounds.x, y: y - bounds.y }, layout: {
    ...layout, bounds: { ...bounds, height },
    logo: layout.logo && shiftContent(layout.logo),
    divider: divider && { ...divider, height },
    rows: layout.rows.map(row => ({ ...row, box: shiftContent(row.box) })),
  } };
}

export function planCaptureBlock(area: Rect, occupied: readonly Rect[], rows: readonly Size[], logo: LogoSize | undefined,
  separator: boolean, shortSide: number, anchor: Point, heightPercent?: number, position?: Point): Placement | undefined {
  const vacancies = vacantRects(area, occupied);
  if (heightPercent !== undefined) {
    const height = area.height * heightPercent / 100, epsilon = shortSide * 1e-9;
    const candidate = (vacancy: Rect, outer: Rect, obstacles: readonly Rect[]) => {
      const layout = arrangeCaptureBlock({ ...vacancy, height: Math.min(height, vacancy.height) }, rows, logo, separator, shortSide, true);
      if (!layout) return;
      const placed = fixedPlacement(layout, area, vacancy, outer, height, obstacles, anchor, position, epsilon);
      return placed && [{ ...placed, quality: fitQuality(layout, logo) }];
    };
    // Keep the established placement when the full-height block fits at the requested size.
    const strict = vacancies.flatMap(rect => rect.height + epsilon < height ? [] : candidate(rect, rect, []) ?? [])
      .sort(comparePlacements)[0];
    if (strict && strict.quality >= 1 - 1e-8 && (!position || strict.distance <= epsilon)) return strict;
    const obstacles = occupied.filter(box => box.width > 0 && box.height > 0);
    const flexible = vacancies.flatMap(rect => candidate(rect, area, obstacles) ?? []).sort(comparePlacements)[0];
    const best = flexible && (!strict || comparePlacements(flexible, strict) < 0) ? flexible : strict;
    if (!best || best.quality >= 1 - 1e-8) return best;
    const unrestricted = arrangeCaptureBlock({ ...area, height }, rows, logo, separator, shortSide, true)!;
    const fitLimit = fitQuality(unrestricted, logo) > best.quality + 1e-8 ? 'neighbors'
      : unrestricted.widthLimited ? 'width' : 'height';
    return { ...best, fitLimit };
  }
  const candidates = (vacancies.length ? vacancies : [area]).flatMap(rect => {
    const layout = arrangeCaptureBlock(rect, rows, logo, separator, shortSide);
    if (!layout) return [];
    const { bounds } = layout;
    const x = Math.max(rect.x, Math.min(rect.x + rect.width - bounds.width, anchor.x));
    const anchorBox = layout.logo ?? layout.rows[0].box;
    const anchorOffset = anchorBox.y + anchorBox.height / 2 - bounds.y;
    const y = Math.max(rect.y, Math.min(rect.y + rect.height - bounds.height, anchor.y - anchorOffset));
    const quality = fitQuality(layout, logo);
    return [{ layout, delta: { x: x - bounds.x, y: y - bounds.y }, quality,
      distance: Math.hypot(x - anchor.x, y + anchorOffset - anchor.y) }];
  });
  return candidates.sort(comparePlacements)[0];
}
