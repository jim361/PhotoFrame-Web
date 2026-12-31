import { maxFrameEdge, maxFramePixels } from '../photoLimits.ts';

type FrameOutputColors = { color?: string; borderColor?: string };
type CoverAnchor = { coverAnchor?: 'photo' };
export type StoredFrameOutput = (
  | { mode: 'ratio'; width: number; height: number }
  | { mode: 'print'; widthMm: number; heightMm: number; dpi: number }
) & FrameOutputColors & CoverAnchor;
export type FrameOutput = StoredFrameOutput
  | ({ mode: 'matte'; width: number; height: number; inner?: StoredFrameOutput } & FrameOutputColors & CoverAnchor);

export const defaultMatteColor = '#000000';
export const defaultFrameBorderColor = '#000000';
export const maxPrintDpi = 2400;
const printMmRange = [.1, 2000] as const;
type PrintOutput = Extract<StoredFrameOutput, { mode: 'print' }>;

function printPixels({ widthMm, heightMm, dpi }: PrintOutput) {
  return { width: Math.round(widthMm / 25.4 * dpi), height: Math.round(heightMm / 25.4 * dpi) };
}

const colorKeys = ['color', 'borderColor'] as const;
export const frameRatios = [
  { label: '1:1', width: 1, height: 1 },
  { label: '3:4', width: 3, height: 4 },
  { label: '4:5', width: 4, height: 5 },
  { label: '9:16', width: 9, height: 16 },
] as const;

export const frameQuickRatios = frameRatios.filter(ratio => ratio.label !== '3:4');

export function matchFrameQuickRatio({ width, height }: Pick<Rect, 'width' | 'height'>) {
  return frameQuickRatios.find(ratio => width * ratio.height === height * ratio.width);
}

export function isFrameOutputColor(color: unknown): color is string {
  return typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color);
}

export function hasFrameOutputColors(output?: FrameOutput) {
  return output?.color !== undefined || output?.borderColor !== undefined;
}

export function hasPrintFrameOutput(output?: FrameOutput) {
  return output?.mode === 'print' || (output?.mode === 'matte' && output.inner?.mode === 'print');
}

function frameOutputColors(output: FrameOutputColors) {
  const { color, borderColor } = output;
  return { ...(color !== undefined && { color }), ...(borderColor !== undefined && { borderColor }) };
}

type Rect = { x: number; y: number; width: number; height: number };
export type FrameCard = { rect: Rect; radius: number } & FrameOutputColors;
export type FrameOutputLayout = {
  width: number; height: number; scale: number; x: number; y: number;
  imageWidth: number; imageHeight: number; drawRect: Rect; photoWindow: Rect; footer: Rect;
  contentWidth?: number;
  /** Bounds of the already composed frame inside an export-only outer matte. */
  innerFrame?: Rect;
  /** Inner print bounds for the side band and photo-derived background, before any output matte. */
  sheet?: Rect;
  card?: FrameCard;
};

export function validateFrameOutput(value: unknown, allowMatte: false): value is StoredFrameOutput;
export function validateFrameOutput(value: unknown, allowMatte?: boolean): value is FrameOutput;
export function validateFrameOutput(value: unknown, allowMatte = true): value is FrameOutput {
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) return false;
  const mode = Object.getOwnPropertyDescriptor(value, 'mode');
  if (!mode?.enumerable || !('value' in mode)) return false;
  const colorFields = colorKeys.flatMap(key => Object.getOwnPropertyDescriptor(value, key) ?? []);
  if (!colorFields.every(field => field.enumerable && 'value' in field && isFrameOutputColor(field.value))) return false;
  const coverAnchor = Object.getOwnPropertyDescriptor(value, 'coverAnchor');
  if (coverAnchor && (!coverAnchor.enumerable || !('value' in coverAnchor) || coverAnchor.value !== 'photo')) return false;
  const sizeKeyCount = Reflect.ownKeys(value).length - colorFields.length - Number(coverAnchor !== undefined);
  if (mode.value === 'matte') {
    if (!allowMatte) return false;
    const inner = Object.getOwnPropertyDescriptor(value, 'inner');
    if (sizeKeyCount !== (inner ? 4 : 3)) return false;
    if (!['width', 'height'].every(key => {
      const field = Object.getOwnPropertyDescriptor(value, key);
      return field?.enumerable && 'value' in field && Number.isSafeInteger(field.value) && field.value > 0;
    })) return false;
    if (!inner) return true;
    if (!inner.enumerable || !('value' in inner)) return false;
    if (inner.value === undefined) return true;
    if (!validateFrameOutput(inner.value, false)) return false;
    const innerOutput = inner.value;
    return !hasFrameOutputColors(innerOutput) || colorKeys.every(key =>
      innerOutput[key]?.toLowerCase() === Object.getOwnPropertyDescriptor(value, key)?.value.toLowerCase());
  }
  if (!['ratio', 'print'].includes(mode.value)) return false;
  const ranges = mode.value === 'ratio' ? { width: [.01, 100], height: [.01, 100] }
    : { widthMm: printMmRange, heightMm: printMmRange, dpi: [1, maxPrintDpi] };
  const keys = Object.keys(ranges);
  if (sizeKeyCount !== keys.length + 1) return false;
  for (const key of keys) {
    const field = Object.getOwnPropertyDescriptor(value, key);
    const [min, max] = ranges[key as keyof typeof ranges]!;
    if (!field?.enumerable || !('value' in field) || typeof field.value !== 'number' || !Number.isFinite(field.value)
      || field.value < min || field.value > max || (key === 'dpi' && !Number.isInteger(field.value))) return false;
  }
  if (mode.value === 'print') {
    const { width, height } = printPixels(value as PrintOutput);
    if (width < 1 || height < 1) return false;
  }
  return true;
}

export const validFrameOutput = validateFrameOutput;

export function frameOutputPixels(output: PrintOutput) {
  if (!validateFrameOutput(output, false) || output.mode !== 'print') throw new Error('출력 mm·DPI 규격이 올바르지 않습니다.');
  return printPixels(output);
}

// Search rounded pixel sizes, including narrow sheets whose first few DPIs round to zero.
function highestPrintDpi(output: PrintOutput) {
  let low = 1, high = maxPrintDpi;
  let best: number | undefined;
  while (low <= high) {
    const dpi = Math.floor((low + high) / 2);
    const { width, height } = printPixels({ ...output, dpi });
    if (width < 1 || height < 1) low = dpi + 1;
    else if (validFinishedFrameSize(width, height)) {
      best = dpi;
      low = dpi + 1;
    } else high = dpi - 1;
  }
  return best;
}

// Older work can still open and preview an oversized sheet. Only new edits must fit at full size.
export function inspectPrintOutput(output: PrintOutput) {
  const { widthMm, heightMm, dpi } = output;
  if (![widthMm, heightMm].every(mm => mm >= printMmRange[0] && mm <= printMmRange[1])) {
    return { warning: '가로와 세로를 각각 0.1~2000 mm 사이로 입력해 주세요.' };
  }
  if (!Number.isInteger(dpi) || dpi < 1 || dpi > maxPrintDpi) {
    return { warning: `DPI는 1~${maxPrintDpi} 사이의 정수여야 합니다.`, suggestedDpi: highestPrintDpi(output) };
  }
  const pixels = printPixels(output);
  const { width, height } = pixels;
  if (width < 1 || height < 1) {
    return { warning: '계산한 각 변은 1 px 이상이어야 합니다.', suggestedDpi: highestPrintDpi(output) };
  }
  if (validFinishedFrameSize(width, height)) return { pixels };

  const edge = Math.max(width, height);
  const total = width * height;
  const limits = [];
  if (edge > maxFrameEdge) limits.push(`긴 변 ${edge.toLocaleString('ko-KR')}px(한도 ${maxFrameEdge.toLocaleString('ko-KR')}px)`);
  if (total > maxFramePixels) limits.push(`총 ${total.toLocaleString('ko-KR')}화소(한도 ${maxFramePixels.toLocaleString('ko-KR')}화소)`);
  const warning = `출력 한도를 초과했습니다. ${limits.join(' · ')}.`;
  // Offer a conservative tenth of a millimetre at the current DPI when one side alone can fix it.
  const shortenWidth = edge > maxFrameEdge ? width >= height : width < height;
  const fixed = shortenWidth ? height : width;
  const allowed = Math.min(maxFrameEdge, Math.floor(maxFramePixels / fixed));
  const mm = Math.floor(allowed * 254 / dpi) / 10;
  const sizeHint = fixed <= maxFrameEdge && mm >= printMmRange[0]
    ? ` ${dpi} DPI를 유지하려면 ${shortenWidth ? '가로' : '세로'}를 ${mm} mm로 줄여 주세요.` : '';
  return { pixels, warning: warning + sizeHint, suggestedDpi: highestPrintDpi(output) };
}

/** Fit the existing design into the finished canvas, never enlarge the photo or crop the design. */
export function applyFrameOutput(layout: FrameOutputLayout, output: FrameOutput, maxEdge: number): FrameOutputLayout {
  if (!validateFrameOutput(output)) throw new Error('완성본 비율·mm·DPI 규격이 올바르지 않습니다.');
  if (!(maxEdge >= 1) || (maxEdge !== Infinity && !Number.isFinite(maxEdge))) throw new Error('출력 긴 변이 올바르지 않습니다.');
  const result = fitFrameOutput(layout, output, maxEdge);
  checkFinishedFrameSize(result.width, result.height);
  return result;
}

function fitFrameOutput(layout: FrameOutputLayout, output: FrameOutput, maxEdge: number): FrameOutputLayout {
  const quick = output.mode === 'ratio' && hasFrameOutputColors(output) ? matchFrameQuickRatio(output) : undefined;
  if (output.mode === 'matte' || quick) {
    const aspect = output.mode === 'matte' ? output : quick!;
    const inner = output.mode === 'matte' && output.inner ? fitFrameOutput(layout, output.inner, Infinity) : layout;
    let a = aspect.width, b = aspect.height;
    while (b) [a, b] = [b, a % b];
    const w = aspect.width / a, h = aspect.height / a;
    const units = Math.min(Math.ceil(Math.max(inner.width / w, inner.height / h)), Math.floor(maxEdge / Math.max(w, h)));
    if (units < 1) throw new Error(`선택한 비율에는 출력 긴 변이 최소 ${Math.max(w, h)}px 필요합니다.`);
    const width = w * units, height = h * units;
    const scale = Math.min(1, width / inner.width, height / inner.height);
    const cardWidth = Math.min(width, inner.width * scale), cardHeight = Math.min(height, inner.height * scale);
    const rect = { x: (width - cardWidth) / 2, y: (height - cardHeight) / 2, width: cardWidth, height: cardHeight };
    // An additional matte extends the saved color. Keep its border on the original card.
    const savedCard = inner.card?.rect;
    const borderRect = savedCard ? { x: rect.x + savedCard.x * scale, y: rect.y + savedCard.y * scale,
      width: savedCard.width * scale, height: savedCard.height * scale } : rect;
    return { ...transformOutput(inner, width, height, rect.x, rect.y, scale),
      ...(output.mode === 'matte' && { innerFrame: rect }), contentWidth: (inner.contentWidth ?? inner.width) * scale,
      card: { rect: borderRect, radius: 0, ...frameOutputColors(output) } };
  }
  return applyStoredFrameOutput(layout, output, maxEdge);
}

function applyStoredFrameOutput(layout: FrameOutputLayout, output: StoredFrameOutput, maxEdge: number) {
  let width: number, height: number;
  if (output.mode === 'print') ({ width, height } = frameOutputPixels(output));
  else {
    const ratio = output.width / output.height;
    width = Math.ceil(Math.max(layout.width, layout.height * ratio) - 1e-9);
    height = Math.ceil(Math.max(layout.height, layout.width / ratio) - 1e-9);
  }
  const fit = Math.min(1, width / layout.width, height / layout.height);
  const reduction = Math.min(1, Math.floor(maxEdge) / Math.max(width, height));
  const scale = fit * reduction;
  const x = (width - layout.width * fit) / 2 * reduction;
  const y = (height - layout.height * fit) / 2 * reduction;
  width = Math.max(1, Math.ceil(width * reduction - 1e-9));
  height = Math.max(1, Math.ceil(height * reduction - 1e-9));
  const result = transformOutput(layout, width, height, x, y, scale);
  if (!hasFrameOutputColors(output)) return result;
  const rect = { x, y, width: layout.width * scale, height: layout.height * scale };
  return { ...result, card: { rect, radius: 0, ...frameOutputColors(output) } };
}

export function validFinishedFrameSize(width: number, height: number, maxPixels = maxFramePixels) {
  return Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0
    && Math.max(width, height) <= maxFrameEdge && width * height <= maxPixels;
}

export function checkFinishedFrameSize(width: number, height: number) {
  if (!validFinishedFrameSize(width, height))
    throw new Error(`프레임 포함 출력은 1억 2,800만 화소·긴 변 ${maxFrameEdge}px까지 지원합니다. 규격을 줄여 주세요.`);
}

function transformOutput(layout: FrameOutputLayout, width: number, height: number, x: number, y: number, scale: number): FrameOutputLayout {
  const transform = (rect: Rect): Rect => ({ x: x + rect.x * scale, y: y + rect.y * scale, width: rect.width * scale, height: rect.height * scale });
  const drawRect = transform(layout.drawRect);
  return { width, height, scale: layout.scale * scale, x: drawRect.x, y: drawRect.y,
    imageWidth: drawRect.width, imageHeight: drawRect.height, drawRect, photoWindow: transform(layout.photoWindow), footer: transform(layout.footer), contentWidth: layout.width * scale };
}

export function roundedFrameCard({ width, height, card }: { width: number; height: number; card?: FrameCard }, percent = 2): FrameCard {
  const rect = card?.rect ?? { x: 0, y: 0, width, height };
  return { ...card, rect, radius: Math.min(rect.width, rect.height) * (percent / 100) };
}

/** The outline occupies one output pixel inside the finished card. */
export function frameCardBorderInterior({ rect, radius }: FrameCard): FrameCard | undefined {
  const { x, y, width, height } = rect;
  if (width <= 2 || height <= 2) return;
  return { rect: { x: x + 1, y: y + 1, width: width - 2, height: height - 2 },
    radius: Math.max(0, Math.min(radius, width / 2, height / 2) - 1) };
}

export function paintFrameCard(context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, card?: FrameCard, density = 1) {
  if (!card) return;
  const paintOutside = (shape: FrameCard | undefined, color: string) => {
    context.beginPath();
    context.rect(0, 0, context.canvas.width, context.canvas.height);
    if (shape) {
      const { rect: { x, y, width, height }, radius } = shape;
      if (radius) context.roundRect(x * density, y * density, width * density, height * density, radius * density);
      else context.rect(x * density, y * density, width * density, height * density);
    }
    context.fillStyle = color;
    context.fill('evenodd');
  };
  context.save();
  context.resetTransform();
  if (card.borderColor !== undefined) paintOutside(frameCardBorderInterior(card), card.borderColor);
  paintOutside(card, card.color ?? defaultMatteColor);
  context.restore();
}

/** Preview may shrink; an explicit print export must retain its requested pixel dimensions. */
export function checkFrameOutputExport(output: FrameOutput | undefined, maxEdge?: number, maxPixels = maxFramePixels) {
  if (output === undefined) return;
  if (!validateFrameOutput(output)) throw new Error('완성본 출력 규격이 올바르지 않습니다.');
  if (output.mode !== 'print') return;
  const { width, height } = frameOutputPixels(output);
  if (!validFinishedFrameSize(width, height, maxPixels))
    throw new Error(`지정한 출력 규격이 긴 변 ${maxFrameEdge}px·${maxPixels / 10_000}만 화소 한도를 넘습니다. mm 또는 DPI를 줄여 주세요.`);
  if (maxEdge !== undefined && Math.max(width, height) > maxEdge)
    throw new Error('지정한 mm·DPI 규격보다 출력 긴 변이 작습니다. 원본 크기 출력을 선택하거나 출력 규격을 줄여 주세요.');
}
