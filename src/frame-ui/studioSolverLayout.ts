import { arrangeCaptureBlock, intersect, vacantRects } from './captureBlockLayout.ts';
import type { Anchor, Rect, Role, TemplateSpec, TextSlot } from './frameLayoutSolver.ts';
import type { StudioOptions } from './studio.ts';

type Signature = NonNullable<StudioOptions['signature']>;
type Alignment = Anchor['x'];
type Point = Pick<Rect, 'x' | 'y'>;
type Size = Pick<Rect, 'width' | 'height'>;
type LogoSize = { aspect: number; height: number };

const signatureRows: Record<Exclude<Signature, 'free'>, (Role | null)[][]> = {
  line: [['caption', 'author', 'settings', 'dateTime', 'filmCode', 'logo', 'camera', 'lens', 'filmName']],
  split: [['caption', 'camera'], ['author', 'lens'], ['settings', 'filmName'], ['dateTime', 'logo'], ['filmCode', null]],
  center: [[null, 'caption', null], ['camera', 'logo', 'lens'], ['settings', 'filmName', 'dateTime'],
    ['filmCode', 'author', null]],
  double: [['caption', 'author', 'logo', 'camera', 'lens'], ['settings', 'dateTime', 'filmCode', 'filmName', null]],
};
const signatureColumns = {
  line: [.17, .09, .15, .10, .09, .08, .12, .10, .10],
  split: [.5, .5],
  center: [1, 1, 1],
  double: [.24, .18, .16, .21, .21],
};
const mirrored = { left: 'right', center: 'center', right: 'left' } as const;

export function studioSignatureTemplate(preset: TemplateSpec, mode: Signature | undefined, flip: boolean, align?: Alignment) {
  if (!mode && !flip && align === undefined) return { ...preset };
  const rows = mode && mode !== 'free' ? signatureRows[mode] : undefined;
  const footer = preset.grids.footer;
  const grid = rows && mode && mode !== 'free'
    ? { ...footer, rowWeights: rows.map(() => 1), colWeights: signatureColumns[mode],
      colGapS: mode === 'line' ? .006 : footer.colGapS }
    : footer;
  const cell = (role: Role, original: TextSlot['cell']) => {
    const row = rows?.findIndex(roles => roles.includes(role)) ?? -1;
    const placed = row < 0 ? original : { ...original, row, col: rows![row].indexOf(role) };
    return flip ? { ...placed, col: grid.colWeights.length - placed.col - (placed.colSpan ?? 1) } : placed;
  };
  const textSlot = <T extends TextSlot>(role: Role, slot: T): T => {
    const placed = cell(role, slot.cell);
    const x = mode === 'split' ? (placed.col === 0 ? 'left' : 'right')
      : rows ? 'center' : flip ? mirrored[slot.anchor.x] : slot.anchor.x;
    return { ...slot, cell: placed, anchor: { ...slot.anchor, x: align ?? x } };
  };
  return { ...preset, grids: { ...preset.grids, footer: flip ? { ...grid, colWeights: [...grid.colWeights].reverse() } : grid },
    text: Object.fromEntries(Object.entries(preset.text).map(([role, slot]) => [role, textSlot(role as Role, slot)])),
    logo: preset.logo && { ...preset.logo, cell: cell('logo', preset.logo.cell) },
    film_code_slot: textSlot('filmCode', preset.film_code_slot),
  };
}

export function centeredDivider(rect: Rect, length: number | undefined, horizontal = false): Rect {
  if (length === undefined || length === 100) return rect;
  const fraction = length / 100;
  return horizontal
    ? { ...rect, x: rect.x + rect.width * (1 - fraction) / 2, width: rect.width * fraction }
    : { ...rect, y: rect.y + rect.height * (1 - fraction) / 2, height: rect.height * fraction };
}

export type CaptureSpacing = { gapS?: number; dividerWidthS?: number; flip?: boolean; useNeighborSpace?: boolean };
type CaptureLayout = NonNullable<ReturnType<typeof arrangeCaptureBlock>>;
type CapturePlacement = { layout: CaptureLayout; delta: Point; fitLimit?: 'neighbors' | 'width' | 'height' };

function spacedCaptureBlock(area: Rect, rows: readonly Size[], logo: LogoSize | undefined,
  separator: boolean, spacing: CaptureSpacing, fixed: boolean) {
  if (!logo || !rows.length) {
    const layout = arrangeCaptureBlock(area, rows, logo, separator, 1, fixed);
    return layout && { ...layout, rows: layout.rows.map(row => ({ ...row, box: { ...row.box, width: layout.bounds.width } })) };
  }
  const width = separator ? Math.min(spacing.dividerWidthS ?? .0015, area.width * (spacing.dividerWidthS === undefined ? .01 : .12)) : 0;
  const defaultGap = Math.min(.012, area.width * .08);
  const separation = spacing.gapS === undefined ? (width ? 2 * defaultGap + width : defaultGap)
    : Math.max(width, Math.min(spacing.gapS, area.width * .80));
  const usableWidth = area.width - separation;
  // The existing fitter adds min(.012, width * .08) between rows and logo.
  // Compensate for that gap before fitting, then place the rows at the requested distance.
  const fittingWidth = Math.min(usableWidth + .012, usableWidth / .92);
  const layout = arrangeCaptureBlock({ ...area, width: fittingWidth }, rows, logo, false, 1, fixed);
  if (!layout?.logo) return;
  const delta = separation - (fittingWidth - usableWidth);
  const bounds = { ...layout.bounds, width: layout.bounds.width + delta };
  const rowWidth = bounds.width - layout.logo.width - separation;
  const mirror = (box: Rect) => spacing.flip ? { ...box, x: 2 * bounds.x + bounds.width - box.x - box.width } : box;
  return { ...layout, bounds, logo: mirror(layout.logo), rows: layout.rows.map(row =>
    ({ ...row, box: mirror({ ...row.box, x: row.box.x + delta, width: rowWidth }) })),
    divider: width ? mirror({ x: layout.logo.x + layout.logo.width + (separation - width) / 2,
      y: bounds.y, width, height: bounds.height }) : undefined };
}

const clamp = (value: number, start: number, end: number) => Math.max(start, Math.min(end, value));

export function placeSpacedCaptureBlock(area: Rect, occupied: readonly Rect[], rows: readonly Size[], logo: LogoSize | undefined,
  separator: boolean, spacing: CaptureSpacing, anchor: Point, heightPercent?: number, position?: Point): CapturePlacement | undefined {
  const height = heightPercent === undefined ? undefined : area.height * heightPercent / 100;
  const qualityOf = (layout: CaptureLayout) =>
    Math.min(1, ...layout.rows.map(row => row.scale), layout.logo && logo ? layout.logo.height / logo.height : 1);
  const candidates = vacantRects(area, occupied).flatMap(vacancy => {
    const layout = spacedCaptureBlock({ ...vacancy, height: Math.min(vacancy.height, height ?? Infinity) },
      rows, logo, separator, spacing, height !== undefined);
    if (!layout) return [];
    const { bounds, divider, contentHeight } = layout;
    const blockHeight = height ?? bounds.height;
    const targetX = position ? area.x + (area.width - bounds.width) * position.x : anchor.x - (spacing.flip ? bounds.width : 0);
    const targetY = position ? area.y + (area.height - blockHeight) * position.y : anchor.y - blockHeight / 2;
    const x = clamp(targetX, vacancy.x, vacancy.x + vacancy.width - bounds.width);
    const minY = Math.max(area.y, vacancy.y + contentHeight - blockHeight);
    const maxY = Math.min(area.y + area.height - blockHeight, vacancy.y + vacancy.height - contentHeight);
    if (minY > maxY + 1e-9) return [];
    const y = clamp(targetY, minY, maxY);
    const contentY = clamp(y + (blockHeight - contentHeight) / 2, Math.max(y, vacancy.y),
      Math.min(y + blockHeight, vacancy.y + vacancy.height) - contentHeight);
    const shift = contentY - y - (bounds.height - contentHeight) / 2;
    const delta = { x: x - bounds.x, y: y - bounds.y };
    const shifted = (box: Rect) => ({ ...box, y: box.y + shift });
    const actual = {
      ...layout, bounds: { ...bounds, height: blockHeight }, logo: layout.logo && shifted(layout.logo),
      rows: layout.rows.map(row => ({ ...row, box: shifted(row.box) })),
      divider: divider && { ...divider, height: blockHeight },
    };
    const collision = (box: Rect) => occupied.some(obstacle => {
      const overlap = intersect(obstacle, { ...box, x: box.x + delta.x, y: box.y + delta.y });
      return overlap.width > 1e-9 && overlap.height > 1e-9;
    });
    const contentBounds = { ...bounds, y: contentY - delta.y, height: contentHeight };
    if (collision(contentBounds) || (actual.divider && collision(actual.divider))) return [];
    return [{ layout: actual, delta, quality: qualityOf(layout), distance: Math.hypot(x - targetX, y - targetY) }];
  });
  const best = candidates.sort((a, b) => Math.abs(a.quality - b.quality) > 1e-8 ? b.quality - a.quality : a.distance - b.distance)[0];
  if (!best) return;
  if (height === undefined || best.quality >= 1 - 1e-8) return best;
  const unrestricted = spacedCaptureBlock({ ...area, height }, rows, logo, separator, spacing, true);
  const fitLimit = unrestricted && qualityOf(unrestricted) > best.quality + 1e-8 ? 'neighbors'
    : unrestricted?.widthLimited ? 'width' : 'height';
  return { ...best, fitLimit };
}

function nearestInk(logo: Rect, ink: readonly Rect[]) {
  return ink.flatMap(box => ([false, true] as const).flatMap(horizontal => {
    const [axis, extent, cross, span] = horizontal
      ? ['y', 'height', 'x', 'width'] as const : ['x', 'width', 'y', 'height'] as const;
    const crossGap = Math.max(0, box[cross] - logo[cross] - logo[span], logo[cross] - box[cross] - box[span]);
    const after = box[axis] >= logo[axis] + logo[extent];
    const space = after ? box[axis] - logo[axis] - logo[extent] : logo[axis] - box[axis] - box[extent];
    if (space < -1e-8) return [];
    return [{ axis, extent, cross, span, after, horizontal, box, space, distance: Math.hypot(space, crossGap) }];
  })).sort((a, b) => a.distance - b.distance)[0];
}

export function studioLogoSeparation(logo: Rect, ink: readonly Rect[], region: Rect, studio: StudioOptions,
  sourceShortEdge: number, scale: number, manuallyPlaced: boolean) {
  const relation = nearestInk(logo, ink);
  if (!relation) return {};
  const { axis, extent, cross, span, after, horizontal, box, space } = relation;
  const explicitWidth = studio.dividerWidth !== undefined ? studio.dividerWidth * scale : sourceShortEdge * scale * .0015;
  const gap = studio.logoGap === undefined || manuallyPlaced ? space : studio.logoGap * sourceShortEdge * scale / 1000;
  const desired = Math.max(gap, studio.divider ? explicitWidth : 0);
  let min = region[axis], max = region[axis] + region[extent] - logo[extent];
  for (const text of ink) {
    if (text[cross] >= logo[cross] + logo[span] || text[cross] + text[span] <= logo[cross]) continue;
    if (text[axis] >= logo[axis] + logo[extent]) max = Math.min(max, text[axis] - logo[extent]);
    if (text[axis] + text[extent] <= logo[axis]) min = Math.max(min, text[axis] + text[extent]);
  }
  const requested = after ? box[axis] - desired - logo[extent] : box[axis] + box[extent] + desired;
  const placed = !manuallyPlaced && studio.logoGap !== undefined ? { ...logo, [axis]: clamp(requested, min, max) } : logo;
  const start = after ? placed[axis] + placed[extent] : box[axis] + box[extent];
  const end = after ? box[axis] : placed[axis];
  const width = Math.min(explicitWidth, end - start);
  const crossStart = Math.max(region[cross], Math.min(box[cross], placed[cross]));
  const crossEnd = Math.min(region[cross] + region[span], Math.max(box[cross] + box[span], placed[cross] + placed[span]));
  const dividerRect = horizontal ? { x: crossStart, y: (start + end - width) / 2, width: crossEnd - crossStart, height: width }
    : { x: (start + end - width) / 2, y: crossStart, width, height: crossEnd - crossStart };
  return { logo: placed, divider: studio.divider && width > 0 && crossEnd > crossStart
    ? centeredDivider(dividerRect, studio.dividerLength, horizontal) : undefined };
}
