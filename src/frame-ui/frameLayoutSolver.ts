import { arrangeCaptureBlock, captureBlockRoles, captureBlockTextRoles, planCaptureBlock } from './captureBlockLayout.ts';
import type { CaptureBlockFitLimit } from './captureBlockLayout.ts';
import { placeSpacedCaptureBlock } from './studioSolverLayout.ts';
import type { CaptureSpacing } from './studioSolverLayout.ts';

// All preset dimensions are fractions of the oriented, edited photo's short side.
export type Role = 'camera' | 'lens' | 'settings' | 'dateTime' | 'filmName' | 'caption' | 'author' | 'filmCode' | 'logo' | 'subtitle';
export type TextRole = Exclude<Role, 'logo'>;
type ContentRole = Exclude<TextRole, 'filmCode'>;
export type Rect = { x: number; y: number; width: number; height: number };
export type Insets = { top: number; right: number; bottom: number; left: number };
export type Side = keyof Insets;
export type Anchor = { x: 'left' | 'center' | 'right'; y: 'baseline' | 'middle' };
export type Grid = {
  side: Side | 'photo'; safeInsetS: Insets; rowGapS: number; colGapS: number;
  rowWeights: readonly number[]; colWeights: readonly number[];
};
export type Cell = { grid: string; row: number; col: number; rowSpan?: number; colSpan?: number };
export type TextSlot = {
  cell: Cell; anchor: Anchor; fontKey: string; weight: number; baseRatio: number;
  lineGapS: number; opacity: number; trackingEm: number;
};
export type TemplateSpec = {
  id: string; revision: number; family: 'A' | 'B';
  canvas: { mode: 'padding' | 'photo' } | { mode: 'fixed'; aspect: readonly [number, number]; shortSideS: number };
  photo: { fit: 'contain'; alignX: number; alignY: number };
  marginsS: Insets; grids: Readonly<Record<string, Grid>>;
  bottomSizing: 'declared' | 'growToContent';
  moveGroups?: readonly (readonly Role[])[];
  text: Partial<Record<ContentRole, TextSlot>>;
  logo?: { cell: Cell; maxHeightS: number; opacity: number };
  film_code_slot: TextSlot & { defaultVisible: boolean };
};
export type FilmCode = { stock_code: string | null; frame_number: string | null; user_override_visible: boolean | null };
type Point = { x: number; y: number; keepRowSize?: true };
export type LayoutInput = {
  photo: { width: number; height: number }; template: TemplateSpec;
  marginScale: number; sideOverrideS?: Partial<Insets>; fontScale: number;
  fontScaleByRole?: Partial<Record<TextRole, number>>; fontByRole?: Partial<Record<TextRole, string>>;
  positionByRole?: Partial<Record<Role, Point>>;
  content: Partial<Record<ContentRole, string>>; film: FilmCode; logo?: { key: string; aspect: number };
  singleLineRoles?: boolean;
  captureBlock?: { separator: boolean; logoHeightS?: number; heightPercent?: number; spacing?: CaptureSpacing; align?: Anchor['x'] };
};
export type TextPlacement = {
  role: TextRole; lineIndex: number; text: string; runKey: string; slot: Rect; ink: Rect;
  /** Movable extent shared by every line of the role, including advances and explicit blank lines. */
  block: Rect;
  /** Left-aligned alphabetic run origin, including for middle or right anchored slots. */
  x: number; y: number; anchor: Anchor; baselineY: number;
  fontKey: string; weight: number; fontSize: number; opacity: number; trackingEm: number; sizeFitted?: true;
};
export type LayoutPlan = {
  canvas: { width: number; height: number }; photoWindow: Rect; photoRect: Rect;
  textSafeRects: Readonly<Record<string, Rect>>; slots: Partial<Record<Role, Rect>>;
  text: readonly TextPlacement[]; logo?: { key: string; ink: Rect; opacity: number };
  captureBlock?: { bounds: Rect; divider?: Rect; fitLimit?: CaptureBlockFitLimit };
};
type Failure = { ok: false; reason: 'InvalidInput' | 'InvalidSpec' | 'MissingMetrics' | 'NoSpace'; role?: Role; captureBlock?: true };
export type LayoutResult = { ok: true; plan: LayoutPlan } | Failure;
export type ShapingRequest = { text: string; fontKey: string; weight: number; trackingEm: number };
export type ShapedLine = {
  runKey: string; advanceEm: number; inkLeftEm: number; inkRightEm: number; ascentEm: number; descentEm: number;
};
export type FontMetricsSnapshot = {
  readonly revision: string; readonly byShapingKey: Readonly<Record<string, Readonly<ShapedLine>>>;
};
export type FontMetricsProvider = (request: Readonly<ShapingRequest>) => Readonly<ShapedLine> | undefined;

// A snapshot fixes shaping language, direction, features and resolved font/fallback revisions.
// Metrics already include tracking between shaped clusters. runKey identifies the exact paint run.
export function shapingKey({ text, fontKey, weight, trackingEm }: Readonly<ShapingRequest>): string {
  return JSON.stringify([fontKey, weight, trackingEm, text]);
}

const contentRoles = ['camera', 'lens', 'settings', 'dateTime', 'filmName', 'caption', 'author'] as const satisfies readonly ContentRole[];
const layoutContentRoles: readonly ContentRole[] = [...contentRoles, 'subtitle'];
const textRoles: readonly TextRole[] = [...contentRoles, 'filmCode', 'subtitle'];
const roles: readonly Role[] = [...textRoles, 'logo'];
const sides: readonly Side[] = ['top', 'right', 'bottom', 'left'];
const insets = (top: number, right: number, bottom = top, left = right): Insets => ({ top, right, bottom, left });
const exifCells: Role[][] = [['camera', 'caption', 'logo'], ['lens', 'filmName', 'author'], ['settings', 'dateTime', 'filmCode']];
const splitCells: Role[][] = [['settings', 'caption', 'camera'], ['dateTime', 'logo', 'lens'], ['filmCode', 'filmName', 'author']];
const matteCells: Role[][] = [['camera', 'caption', 'logo'], ['lens', 'author', 'filmName'], ['settings', 'dateTime', 'filmCode']];
const baseRatios = { camera: .026, caption: .028, lens: .020, author: .020, settings: .016, filmName: .016, dateTime: .016 };
type PresetId = 'exif-bar' | 'split-signature' | 'gallery' | 'instant' | 'white';

function preset(id: PresetId, family: 'A' | 'B', cells: Role[][], marginsS: Insets,
  code: { defaultVisible: boolean; baseRatio: number; opacity: number; trackingEm: number }): TemplateSpec {
  const grid: Grid = { side: 'bottom', safeInsetS: insets(id === 'white' ? .003 : .010, .025),
    rowGapS: id === 'white' ? .002 : .006, colGapS: .012, rowWeights: [1, 1, 1], colWeights: [.42, .33, .25] };
  const cellFor = (role: Role): Cell => {
    const row = cells.findIndex(line => line.includes(role));
    return { grid: 'footer', row, col: cells[row].indexOf(role) };
  };
  const slotFor = (role: TextRole, baseRatio: number): TextSlot => {
    const cell = cellFor(role);
    return { cell, baseRatio, anchor: { x: (['left', 'center', 'right'] as const)[cell.col], y: 'baseline' },
      fontKey: 'sans', weight: role === 'caption' || role === 'camera' ? 600 : 400,
      lineGapS: .004, opacity: 1, trackingEm: 0 };
  };
  return { id, revision: 1, family, marginsS, grids: { footer: grid },
    canvas: id === 'instant' ? { mode: 'fixed', aspect: [54, 86], shortSideS: 1.12 } : { mode: 'padding' },
    photo: { fit: 'contain', alignX: .5, alignY: .5 }, bottomSizing: id === 'gallery' ? 'growToContent' : 'declared',
    ...(id === 'split-signature' && { moveGroups: [['camera', 'filmName'] as const] }),
    text: Object.fromEntries(contentRoles.map(role => [role, slotFor(role, baseRatios[role])])),
    logo: { cell: cellFor('logo'), maxHeightS: .034, opacity: 1 },
    film_code_slot: { ...slotFor('filmCode', code.baseRatio), ...code } };
}

export function magazinePreset(coverHeightS?: number): TemplateSpec {
  // The example uses a full-width line below the heading. Size the top rows
  // from the shorter photo edge, leaving the extra height in the empty middle.
  const cell = (row: number, col: number, colSpan = 1): Cell =>
    ({ grid: 'overlay', row: coverHeightS && row > 0 ? row + 1 : row, col, colSpan });
  const inset = .05, gap = .01;
  const rows = coverHeightS ? [.21, .06, 0, .06, .06, .06, .08] : [16, 63, 5, 5, 5, 6];
  if (coverHeightS) rows[2] = coverHeightS - 2 * inset - gap * (rows.length - 1) - rows.reduce((a, b) => a + b);
  const slot = (cell: Cell, baseRatio: number, x: Anchor['x'] = 'left'): TextSlot => ({
    cell, baseRatio, anchor: { x, y: 'middle' }, fontKey: 'sans', weight: 400,
    lineGapS: .008, opacity: 1, trackingEm: 0,
  });
  return {
    id: 'magazine', revision: 1, family: 'A', canvas: { mode: 'photo' },
    photo: { fit: 'contain', alignX: .5, alignY: .5 }, marginsS: insets(0, 0), bottomSizing: 'declared',
    grids: { overlay: { side: 'photo', safeInsetS: insets(inset, inset), rowGapS: gap, colGapS: .02,
      rowWeights: rows, colWeights: [.43, .34, .23] } },
    text: {
      caption: { ...slot(cell(0, 0, 3), .12), weight: 700 },
      camera: coverHeightS ? slot({ grid: 'overlay', row: 1, col: 0, colSpan: 3 }, .05)
        : { ...slot(cell(2, 0), .022), weight: 600 },
      dateTime: slot(cell(2, 1), .018, 'center'),
      lens: slot(cell(3, 0), .018),
      filmName: slot(cell(3, 1), .018, 'center'),
      settings: slot(cell(4, 0, 2), .018),
      author: { ...slot(cell(5, 0, 3), .034), weight: 600 },
    },
    logo: { cell: { ...cell(2, 2), rowSpan: 2 }, maxHeightS: .045, opacity: 1 },
    film_code_slot: { ...slot(cell(4, 2), .014, 'right'), defaultVisible: false },
  };
}

function freezePreset<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezePreset(child);
    Object.freeze(value);
  }
  return value;
}

export const frameLayoutPresets: Readonly<Record<PresetId | 'magazine', TemplateSpec>> = freezePreset({
  'exif-bar': preset('exif-bar', 'A', exifCells, insets(0, 0, .14), { defaultVisible: true, baseRatio: .014, opacity: .85, trackingEm: .04 }),
  'split-signature': preset('split-signature', 'A', splitCells, insets(0, 0, .16), { defaultVisible: true, baseRatio: .014, opacity: .80, trackingEm: .06 }),
  gallery: preset('gallery', 'B', matteCells, insets(.12, .12, .20), { defaultVisible: false, baseRatio: .011, opacity: .55, trackingEm: .06 }),
  instant: preset('instant', 'B', matteCells, insets(.07, .06, .20), { defaultVisible: true, baseRatio: .010, opacity: .42, trackingEm: .08 }),
  white: preset('white', 'B', matteCells, insets(.06, .06), { defaultVisible: false, baseRatio: .010, opacity: .50, trackingEm: .06 }),
  magazine: magazinePreset(),
});

const positive = (n: number) => Number.isFinite(n) && n > 0;
const nonnegative = (n: number) => Number.isFinite(n) && n >= 0;
const fraction = (n: number) => nonnegative(n) && n <= 1;
const named = (s: unknown) => typeof s === 'string' && s.trim().length > 0;
const object = (v: unknown) => typeof v === 'object' && v !== null && !Array.isArray(v);

function validMap<K extends string, T>(map: Partial<Record<K, T>> | undefined, keys: readonly K[], valid: (v: T) => boolean) {
  return map === undefined || (object(map) && Object.entries<T>(map as Record<string, T>).every(
    ([key, value]) => keys.includes(key as K) && (value === undefined || valid(value))));
}

function validInput(input: Readonly<LayoutInput>) {
  return input && positive(input.photo?.width) && positive(input.photo?.height) && positive(input.fontScale)
    && nonnegative(input.marginScale) && validMap(input.sideOverrideS, sides, nonnegative)
    && validMap(input.fontScaleByRole, textRoles, positive) && validMap(input.fontByRole, textRoles, named)
    && validMap(input.positionByRole, roles, p => !!p && fraction(p.x) && fraction(p.y)
      && (p.keepRowSize === undefined || p.keepRowSize === true))
    && object(input.content) && validMap(input.content, layoutContentRoles, s => typeof s === 'string')
    && input.film && [input.film.stock_code, input.film.frame_number].every(s => s === null || typeof s === 'string')
    && (input.film.user_override_visible === null || typeof input.film.user_override_visible === 'boolean')
    && (input.logo === undefined || (named(input.logo?.key) && positive(input.logo.aspect)))
    && (input.captureBlock === undefined || (!!input.captureBlock && typeof input.captureBlock.separator === 'boolean'
      && (input.captureBlock.logoHeightS === undefined || positive(input.captureBlock.logoHeightS))
      && (input.captureBlock.heightPercent === undefined
        || (input.captureBlock.heightPercent >= 10 && input.captureBlock.heightPercent <= 100))));
}

function validInsets(p: Insets) { return p && sides.every(side => nonnegative(p[side])); }
function validWeights(weights: readonly number[]) {
  return Array.isArray(weights) && weights.length > 0 && Array.from(weights).every(positive)
    && positive(weights.reduce((a, b) => a + b, 0));
}
function validTextSlot(slot: TextSlot) {
  return !!slot && named(slot.fontKey) && positive(slot.weight) && positive(slot.baseRatio)
    && nonnegative(slot.lineGapS) && fraction(slot.opacity) && Number.isFinite(slot.trackingEm)
    && ['left', 'center', 'right'].includes(slot.anchor?.x) && ['baseline', 'middle'].includes(slot.anchor?.y);
}
function declaration(template: TemplateSpec, role: Role) {
  if (role === 'filmCode') return template.film_code_slot;
  if (role === 'logo') return template.logo;
  return template.text[role];
}
function validCell(cell: Cell, grid: Grid, grow: boolean) {
  const rows = cell.rowSpan ?? 1, cols = cell.colSpan ?? 1;
  return [cell.row, cell.col, rows, cols].every(Number.isSafeInteger) && cell.row >= 0 && cell.col >= 0
    && rows > 0 && cols > 0 && cell.row + rows <= grid.rowWeights.length && cell.col + cols <= grid.colWeights.length
    && (!grow || grid.side !== 'bottom' || rows === 1);
}
function intersectCells(a: Cell, b: Cell) {
  return a.grid === b.grid && a.row < b.row + (b.rowSpan ?? 1) && b.row < a.row + (a.rowSpan ?? 1)
    && a.col < b.col + (b.colSpan ?? 1) && b.col < a.col + (a.colSpan ?? 1);
}

function validSpec(t: TemplateSpec) {
  if (!t || !named(t.id) || !Number.isSafeInteger(t.revision) || t.revision <= 0 || !['A', 'B'].includes(t.family)
    || !['declared', 'growToContent'].includes(t.bottomSizing) || t.photo?.fit !== 'contain'
    || !fraction(t.photo.alignX) || !fraction(t.photo.alignY) || !validInsets(t.marginsS)
    || !object(t.text) || !validMap(t.text, layoutContentRoles, validTextSlot) || !object(t.grids)
    || !validTextSlot(t.film_code_slot) || typeof t.film_code_slot.defaultVisible !== 'boolean'
    || (t.logo !== undefined && (!positive(t.logo?.maxHeightS) || !fraction(t.logo.opacity)))) return false;
  if (t.canvas?.mode === 'fixed') {
    if (t.bottomSizing === 'growToContent' || !positive(t.canvas.shortSideS) || !Array.isArray(t.canvas.aspect)
      || t.canvas.aspect.length !== 2 || !t.canvas.aspect.every(positive)) return false;
  } else if (t.canvas?.mode === 'photo') {
    if (t.bottomSizing === 'growToContent') return false;
  } else if (t.canvas?.mode !== 'padding') return false;
  const occupiedSides = new Set<Grid['side']>();
  for (const [name, grid] of Object.entries(t.grids)) {
    if (!named(name) || !grid || (grid.side !== 'photo' && !sides.includes(grid.side))
      || occupiedSides.has(grid.side) || !validInsets(grid.safeInsetS)
      || !nonnegative(grid.rowGapS) || !nonnegative(grid.colGapS)
      || !validWeights(grid.rowWeights) || !validWeights(grid.colWeights)) return false;
    occupiedSides.add(grid.side);
  }
  if (t.bottomSizing === 'growToContent' && !occupiedSides.has('bottom')) return false;
  const cells: Cell[] = [];
  for (const role of roles) {
    const slot = declaration(t, role);
    if (!slot) continue;
    const cell = slot.cell;
    if (!cell || !Object.hasOwn(t.grids, cell.grid) || !validCell(cell, t.grids[cell.grid], t.bottomSizing === 'growToContent')
      || cells.some(other => intersectCells(cell, other))) return false;
    cells.push(cell);
  }
  return t.moveGroups === undefined || (Array.isArray(t.moveGroups) && t.moveGroups.every(group =>
    Array.isArray(group) && group.length >= 2 && new Set(group).size === group.length
    && group.every(role => roles.includes(role) && declaration(t, role))));
}

const rect = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height });
function photoGeometry(w: number, h: number, t: TemplateSpec, m: Insets) {
  let width = w + m.left + m.right, height = h + m.top + m.bottom;
  let innerW = w, innerH = h;
  if (t.canvas.mode === 'fixed') {
    const [a, b] = t.canvas.aspect, q = t.canvas.shortSideS / Math.min(a, b);
    width = a * q;
    height = b * q;
    innerW = width - m.left - m.right;
    innerH = height - m.top - m.bottom;
  }
  const fit = Math.min(1, innerW / w, innerH / h);
  const photoWindow = rect(m.left, m.top, innerW, innerH);
  const photoRect = rect(m.left + (innerW - w * fit) * t.photo.alignX, m.top + (innerH - h * fit) * t.photo.alignY,
    w * fit, h * fit);
  return { width, height, photoWindow, photoRect };
}

function safeRect(side: Grid['side'], m: Insets, geometry: ReturnType<typeof photoGeometry>, pad: Insets) {
  const { width, photoWindow: p } = geometry;
  const areas: Record<Grid['side'], Rect> = {
    top: rect(0, 0, width, m.top), bottom: rect(0, p.y + p.height, width, m.bottom),
    left: rect(0, p.y, m.left, p.height), right: rect(p.x + p.width, p.y, m.right, p.height),
    photo: geometry.photoRect,
  };
  const band = areas[side];
  return rect(band.x + Math.min(pad.left, band.width), band.y + Math.min(pad.top, band.height),
    Math.max(0, band.width - pad.left - pad.right), Math.max(0, band.height - pad.top - pad.bottom));
}

// Prefix edges are shared. An empty, collapsed grid can still expose bounded empty slots.
function tracks(start: number, length: number, weights: readonly number[], gap: number) {
  const gapCount = weights.length - 1;
  const usedGap = gapCount ? Math.min(gap, length / gapCount) : 0;
  const available = Math.max(0, length - usedGap * gapCount);
  const weightSum = weights.reduce((a, b) => a + b, 0);
  let cumulative = 0;
  return weights.map((weight, index) => {
    const from = start + available * (cumulative / weightSum) + index * usedGap;
    cumulative += weight;
    return { from, to: start + available * (cumulative / weightSum) + index * usedGap };
  });
}

function makeGrid(grid: Grid, safe: Rect) {
  return { safe, rows: tracks(safe.y, safe.height, grid.rowWeights, grid.rowGapS),
    cols: tracks(safe.x, safe.width, grid.colWeights, grid.colGapS) };
}
function cellBox(cell: Cell, grid: ReturnType<typeof makeGrid>) {
  const x = grid.cols[cell.col].from, y = grid.rows[cell.row].from;
  return rect(x, y, grid.cols[cell.col + (cell.colSpan ?? 1) - 1].to - x, grid.rows[cell.row + (cell.rowSpan ?? 1) - 1].to - y);
}
function filmText(film: FilmCode, slot: TemplateSpec['film_code_slot']) {
  if (!(film.user_override_visible ?? slot.defaultVisible)) return '';
  return [film.stock_code?.trim(), film.frame_number?.trim()].filter(Boolean).join(' · ');
}

type Line = { text: string; lineIndex: number; metrics: Readonly<ShapedLine>; fromEm: number; widthEm: number };
type Block = {
  role: TextRole; slot: TextSlot; fontKey: string; lines: Line[]; firstAscent: number; below: number;
  // Baseline offsets, font size and typographic extents are in normalized photo units after width fitting.
  offsets: number[]; size: number; targetSize: number; width: number; shared: boolean;
};
type Row = { above: number; below: number; independent: number; height: number };

function validRun(m: Readonly<ShapedLine> | undefined): m is Readonly<ShapedLine> {
  return !!m && named(m.runKey) && nonnegative(m.advanceEm) && Number.isFinite(m.inkLeftEm) && Number.isFinite(m.inkRightEm)
    && m.inkRightEm >= m.inkLeftEm && Number.isFinite(m.ascentEm) && Number.isFinite(m.descentEm)
    && nonnegative(m.ascentEm + m.descentEm);
}
function measureBlock(input: LayoutInput, role: TextRole, slot: TextSlot, text: string,
  width: number, measure: FontMetricsProvider): Block | Failure {
  const fontKey = input.fontByRole?.[role] ?? slot.fontKey;
  const linesOfText = text.split(/\r\n|[\r\n]/);
  const strings = input.singleLineRoles ? [linesOfText.map(line => line.trim()).filter(Boolean).join(' ')] : linesOfText;
  const lines: Line[] = [];
  let maxWidthEm = 0, maxAscent = 0, maxDescent = 0;
  for (const [lineIndex, value] of strings.entries()) {
    if (!value.trim()) continue;
    const metrics = measure({ text: value, fontKey, weight: slot.weight, trackingEm: slot.trackingEm });
    if (!validRun(metrics)) return { ok: false, reason: 'MissingMetrics', role };
    const fromEm = Math.min(0, metrics.inkLeftEm);
    const widthEm = Math.max(metrics.advanceEm, metrics.inkRightEm) - fromEm;
    maxWidthEm = Math.max(maxWidthEm, widthEm);
    maxAscent = Math.max(maxAscent, metrics.ascentEm);
    maxDescent = Math.max(maxDescent, metrics.descentEm);
    lines.push({ text: value, lineIndex, metrics, fromEm, widthEm });
  }
  const target = slot.baseRatio * (input.fontScaleByRole?.[role] ?? input.fontScale);
  const size = maxWidthEm > 0 ? Math.min(target, width / maxWidthEm) : target;
  if (!positive(size) || !positive(target)) return { ok: false, reason: 'NoSpace', role };
  const gap = slot.lineGapS * (size / target);
  // Interior blank lines keep a line box without issuing an empty draw operation.
  const ascents = strings.map(() => maxAscent), descents = strings.map(() => maxDescent);
  for (const { lineIndex, metrics } of lines) {
    ascents[lineIndex] = metrics.ascentEm;
    descents[lineIndex] = metrics.descentEm;
  }
  let blockHeight = 0;
  const offsets = ascents.map((ascent, i) => {
    const baseline = blockHeight + ascent * size;
    blockHeight += (ascent + descents[i]) * size + (i + 1 < strings.length ? gap : 0);
    return baseline;
  });
  const position = input.positionByRole?.[role];
  const shared = slot.anchor.y === 'baseline' && (!position || position.keepRowSize === true);
  return { role, slot, fontKey, lines, offsets, firstAscent: offsets[0], below: blockHeight - offsets[0],
    width: maxWidthEm * size, size, targetSize: target, shared };
}

type GridLayout = ReturnType<typeof makeGrid>;
function rowDemands(t: TemplateSpec, blocks: Block[], grids: Map<string, GridLayout>, logo: LayoutInput['logo']) {
  const rows = new Map<string, Row[]>();
  for (const [name, grid] of grids) rows.set(name, grid.rows.map(() => ({ above: 0, below: 0, independent: 0, height: Infinity })));
  for (const block of blocks) {
    const cell = block.slot.cell;
    const row = rows.get(cell.grid)![cell.row];
    if (block.shared) {
      row.above = Math.max(row.above, block.firstAscent);
      row.below = Math.max(row.below, block.below);
      row.height = Math.min(row.height, cellBox(cell, grids.get(cell.grid)!).height);
    } else row.independent = Math.max(row.independent, block.firstAscent + block.below);
  }
  if (logo && t.logo) {
    const { cell, maxHeightS } = t.logo;
    const row = rows.get(cell.grid)![cell.row];
    row.independent = Math.max(row.independent, Math.min(maxHeightS, cellBox(cell, grids.get(cell.grid)!).width / logo.aspect));
  }
  return rows;
}

function fitHeight(height: number, required: number) { return required > height ? height / required : 1; }
const horizontal = { left: 0, center: .5, right: 1 };
function placeText(block: Block, box: Rect, row: Row | undefined, position: Point | undefined, short: number, maxFit = 1): TextPlacement[] {
  const { slot, firstAscent, below } = block;
  const fit = Math.min(maxFit, row && block.shared
    ? fitHeight(row.height, row.above + row.below) : fitHeight(box.height, firstAscent + below));
  const size = block.size * fit;
  const firstBaseline = row && block.shared && !position
    ? box.y + (row.height - fit * (row.above + row.below)) / 2 + row.above * fit
    : box.y + (box.height - (firstAscent + below) * fit) * (position?.y ?? .5) + firstAscent * fit;
  const align = horizontal[slot.anchor.x];
  const blockX = box.x + (box.width - block.width * fit) * (position?.x ?? align);
  const bounds = scaleRect(rect(blockX, firstBaseline - firstAscent * fit,
    block.width * fit, (firstAscent + below) * fit), short);
  return block.lines.map(({ text, lineIndex, metrics, fromEm, widthEm }) => {
    const x = blockX + (block.width * fit - widthEm * size) * align - fromEm * size;
    const y = firstBaseline + (block.offsets[lineIndex] - firstAscent) * fit;
    return { role: block.role, lineIndex, text, runKey: metrics.runKey, fontKey: block.fontKey, weight: slot.weight,
      fontSize: size * short, x: x * short, y: y * short, baselineY: y * short, anchor: { ...slot.anchor },
      slot: scaleRect(box, short), block: bounds, opacity: slot.opacity, trackingEm: slot.trackingEm,
      ...(size < block.targetSize * (1 - 1e-9) && { sizeFitted: true }),
      ink: scaleRect(rect(x + metrics.inkLeftEm * size, y - metrics.ascentEm * size,
        (metrics.inkRightEm - metrics.inkLeftEm) * size, (metrics.ascentEm + metrics.descentEm) * size), short) };
  });
}

function scaleRect(r: Rect, scale: number) { return rect(r.x * scale, r.y * scale, r.width * scale, r.height * scale); }
function finiteRect(r: Rect) { return Object.values(r).every(Number.isFinite); }

type CaptureSpace = (plan: LayoutPlan) => { area: Rect; occupied: Rect[]; position?: Point };

function placeCaptureBlock(input: Readonly<LayoutInput>, plan: LayoutPlan, measure: FontMetricsProvider, short: number,
  captureSpace?: CaptureSpace): LayoutResult {
  const options = input.captureBlock!;
  const blocks: Block[] = [];
  for (const role of captureBlockTextRoles) {
    const text = input.content[role];
    const declaration = input.template.text[role];
    if (!text?.trim() || !declaration) continue;
    const slot: TextSlot = { ...declaration, anchor: { x: options.align ?? (options.spacing?.flip ? 'right' : 'left'), y: 'middle' } };
    const block = measureBlock(input, role, slot, text, Infinity, measure);
    if ('ok' in block) return block;
    blocks.push(block);
  }
  const logo = input.logo && input.template.logo && { aspect: input.logo.aspect,
    height: options.logoHeightS ?? input.template.logo.maxHeightS };
  if (!blocks.length && !logo) return { ok: true, plan };
  // In the original presets, the camera and lens share an unobstructed column.
  const { camera, lens } = plan.slots;
  const fixed = options.heightPercent !== undefined;
  if (!fixed && (!camera || !lens)) return { ok: false, reason: 'NoSpace', role: 'camera' };
  const grid = (blocks[0]?.slot ?? input.template.logo)!.cell.grid;
  const safe = scaleRect(plan.textSafeRects[grid], 1 / short);
  let area = safe;
  if (camera && lens) {
    const left = Math.max(camera.x, lens.x), top = Math.min(camera.y, lens.y);
    const right = Math.min(camera.x + camera.width, lens.x + lens.width);
    area = scaleRect(options.spacing?.useNeighborSpace && right <= left ? camera
      : rect(left, top, right - left, Math.max(camera.y + camera.height, lens.y + lens.height) - top), 1 / short);
  }
  const sizes = blocks.map(block => ({ width: block.width, height: Math.max(block.size, block.firstAscent + block.below) }));
  const useNeighbors = options.spacing?.useNeighborSpace;
  const space = fixed || useNeighbors ? captureSpace?.(plan) : undefined;
  const blockArea = space ? scaleRect(space.area, 1 / short) : useNeighbors || fixed ? safe : area;
  const occupied = space?.occupied ?? (options.spacing?.useNeighborSpace
    ? plan.text.filter(line => !captureBlockTextRoles.some(role => role === line.role)).map(line => line.ink) : []);
  const neighbors = occupied.map(box => scaleRect(box, 1 / short));
  const anchor = { x: options.spacing?.flip ? area.x + area.width : area.x, y: area.y + area.height / 2 };
  const chosen = options.spacing
    ? placeSpacedCaptureBlock(blockArea, neighbors, sizes, logo, options.separator, options.spacing, anchor, options.heightPercent,
      fixed ? space?.position : undefined)
    : fixed ? planCaptureBlock(blockArea, neighbors, sizes, logo, options.separator, 1, anchor, options.heightPercent, space?.position)
      : undefined;
  const layout = fixed || options.spacing ? chosen?.layout : arrangeCaptureBlock(area, sizes, logo, options.separator, 1);
  if (!layout) return { ok: false, reason: 'NoSpace', role: 'camera', ...(fixed && { captureBlock: true }) };
  const slots = { ...plan.slots };
  for (const role of captureBlockRoles) delete slots[role];
  const text = plan.text.filter(line => !captureBlockTextRoles.some(role => role === line.role));
  const shifted = (box: Rect) => chosen ? { ...box, x: box.x + chosen.delta.x, y: box.y + chosen.delta.y } : box;
  for (const [index, block] of blocks.entries()) {
    const { box, scale } = layout.rows[index];
    const placed = shifted(box);
    slots[block.role] = scaleRect(placed, short);
    text.push(...placeText(block, placed, undefined, undefined, short, scale));
  }
  const source = input.logo && input.template.logo && { key: input.logo.key, opacity: input.template.logo.opacity };
  const mark = source && layout.logo && { ...source, ink: scaleRect(shifted(layout.logo), short) };
  if (mark) slots.logo = mark.ink;
  return { ok: true, plan: { ...plan, slots, text, logo: mark, captureBlock: { bounds: scaleRect(shifted(layout.bounds), short),
    ...(layout.divider && { divider: scaleRect(shifted(layout.divider), short) }),
    ...(chosen?.fitLimit && { fitLimit: chosen.fitLimit }) } } };
}

export function solveFrameLayout(input: Readonly<LayoutInput>, metrics: FontMetricsSnapshot | FontMetricsProvider,
  captureSpace?: CaptureSpace): LayoutResult {
  if (!validInput(input)) return { ok: false, reason: 'InvalidInput' };
  const t = input.template;
  if (!validSpec(t)) return { ok: false, reason: 'InvalidSpec' };
  if (typeof metrics !== 'function' && (!named(metrics?.revision) || !object(metrics.byShapingKey))) {
    return { ok: false, reason: 'MissingMetrics' };
  }
  const measure: FontMetricsProvider = typeof metrics === 'function' ? metrics : req => metrics.byShapingKey[shapingKey(req)];
  const short = Math.min(input.photo.width, input.photo.height);
  const w = input.photo.width / short, h = input.photo.height / short;
  const fullBleed = t.canvas.mode === 'photo';
  const m = insets(0, 0);
  if (!fullBleed) for (const side of sides) m[side] = input.sideOverrideS?.[side] ?? t.marginsS[side] * input.marginScale;
  let geometry = photoGeometry(w, h, t, m);
  if (!positive(geometry.photoRect.width) || !positive(geometry.photoRect.height)
    || !positive(geometry.width * short) || !positive(geometry.height * short)) return { ok: false, reason: 'NoSpace' };
  const grids = new Map<string, GridLayout>();
  for (const name of Object.keys(t.grids).sort()) {
    const grid = t.grids[name];
    grids.set(name, makeGrid(grid, safeRect(grid.side, m, geometry, grid.safeInsetS)));
  }
  const blocks: Block[] = [];
  const active = new Set<Role>();
  const fixedBlock = input.captureBlock?.heightPercent !== undefined;
  const captured = (role: Role) => fixedBlock && captureBlockRoles.some(member => member === role);
  for (const role of textRoles) {
    const text = role === 'filmCode' ? filmText(input.film, t.film_code_slot) : input.content[role];
    if (!text?.trim()) continue;
    const slot = role === 'filmCode' ? t.film_code_slot : t.text[role];
    if (!slot) return { ok: false, reason: 'NoSpace', role };
    const box = cellBox(slot.cell, grids.get(slot.cell.grid)!);
    if (!positive(box.width)) {
      if (captured(role)) continue;
      return { ok: false, reason: 'NoSpace', role };
    }
    // Use the inherited size for the ordinary grid footprint. The block measures its requested sizes separately.
    const block = measureBlock(captured(role) ? { ...input, fontScaleByRole: undefined } : input, role, slot, text, box.width, measure);
    if ('ok' in block) return block;
    blocks.push(block);
    active.add(role);
  }
  if (input.logo) {
    if (!t.logo) return { ok: false, reason: 'NoSpace', role: 'logo' };
    active.add('logo');
  }
  let rows = rowDemands(t, blocks, grids, input.logo);
  if (t.bottomSizing === 'growToContent') {
    const [name, grid] = Object.entries(t.grids).find(([, grid]) => grid.side === 'bottom')!;
    const sum = grid.rowWeights.reduce((a, b) => a + b);
    const required = rows.get(name)!.reduce((max, row, i) => Math.max(max,
      Math.max(row.above + row.below, row.independent) * sum / grid.rowWeights[i]), 0);
    if (required > 0) {
      const bottom = grid.safeInsetS.top + grid.safeInsetS.bottom + grid.rowGapS * (grid.rowWeights.length - 1) + required;
      if (bottom > m.bottom) {
        m.bottom = bottom;
        geometry = photoGeometry(w, h, t, m);
        grids.set(name, makeGrid(grid, safeRect('bottom', m, geometry, grid.safeInsetS)));
        rows = rowDemands(t, blocks, grids, input.logo);
      }
    }
  }

  const slots: LayoutPlan['slots'] = {};
  const text: TextPlacement[] = [];
  let logo: LayoutPlan['logo'];
  for (const role of roles) {
    const entry = declaration(t, role);
    if (!entry) continue;
    const { cell } = entry, grid = grids.get(cell.grid)!, spec = t.grids[cell.grid];
    const box = cellBox(cell, grid);
    slots[role] = scaleRect(box, short);
    if (!active.has(role)) continue;
    if (!positive(box.width) || !positive(box.height) || grid.safe.width <= (spec.colWeights.length - 1) * spec.colGapS
      || grid.safe.height <= (spec.rowWeights.length - 1) * spec.rowGapS) {
      if (captured(role)) continue;
      return { ok: false, reason: 'NoSpace', role };
    }
    const position = input.positionByRole?.[role];
    if (role === 'logo') {
      const { key, aspect } = input.logo!, { maxHeightS, opacity } = t.logo!;
      const height = Math.min(box.height, maxHeightS, box.width / aspect), width = height * aspect;
      logo = { key, opacity, ink: scaleRect(rect(box.x + (box.width - width) * (position?.x ?? .5),
        box.y + (box.height - height) * (position?.y ?? .5), width, height), short) };
      if (!positive(logo.ink.width) || !positive(logo.ink.height)) return { ok: false, reason: 'NoSpace', role };
    } else {
      const block = blocks.find(block => block.role === role)!;
      for (const placement of placeText(block, box, rows.get(cell.grid)![cell.row], position, short)) {
        if (!positive(placement.fontSize) || !Number.isFinite(placement.x) || !Number.isFinite(placement.y)
          || !finiteRect(placement.ink)) return { ok: false, reason: 'NoSpace', role };
        text.push(placement);
      }
    }
  }
  const canvas = fullBleed ? { width: input.photo.width, height: input.photo.height }
    : { width: geometry.width * short, height: geometry.height * short };
  if (!positive(canvas.width) || !positive(canvas.height)) return { ok: false, reason: 'NoSpace' };
  const photoWindow = fullBleed ? rect(0, 0, canvas.width, canvas.height) : scaleRect(geometry.photoWindow, short);
  const photoRect = fullBleed ? { ...photoWindow } : scaleRect(geometry.photoRect, short);
  const plan: LayoutPlan = { canvas, photoRect, photoWindow,
    textSafeRects: Object.fromEntries(Array.from(grids, ([name, grid]) => [name, scaleRect(grid.safe, short)])),
    slots, text, ...(logo && { logo }) };
  return input.captureBlock ? placeCaptureBlock(input, plan, measure, short, captureSpace) : { ok: true, plan };
}
