import type { StudioOptions } from './studio';

export type ToneSource = { width: number; height: number; samples: Uint16Array | Uint8ClampedArray };
export type RGB = [number, number, number];

export const defaultPaletteCount = 5;
export const blurredPrintTones = { blur: 50, brightness: 100, saturation: 100 } as const;

type Grid = { width: number; height: number; data: Float32Array };
type Lab = { l: number; a: number; b: number };
type Swatch = Lab & { weight: number };
type Tap = { pixel: number; weight: number };

const GRID_EDGE = 49;
const BACKDROP_EDGE = 144;
const LINEAR = Float64Array.from({ length: 256 }, (_, byte) => {
  const value = byte / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
});

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

function toByte(linear: number): number {
  const value = clamp(linear, 0, 1);
  const srgb = value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055;
  return Math.round(srgb * 255);
}

function mix(from: number, to: number, amount: number): number {
  return from + (to - from) * amount;
}

function smoothstep(value: number): number {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

function axisTaps(size: number, cells: number, salt: number): Tap[][] {
  const span = size / cells;
  return Array.from({ length: cells }, (_, cell) => {
    const start = cell * span;
    const end = (cell + 1) * span;
    const taps: Tap[] = [];
    if (span <= 8) {
      // Integrate pixel coverage exactly when the footprint is small.
      for (let pixel = Math.floor(start); pixel < Math.min(size, Math.ceil(end)); pixel++) {
        const overlap = Math.min(end, pixel + 1) - Math.max(start, pixel);
        taps.push({ pixel, weight: overlap / span });
      }
    } else {
      // Jitter six strata deterministically to avoid locking onto a repeated pixel pattern.
      const strata = 6;
      for (let i = 0; i < strata; i++) {
        let hash = Math.imul(cell + 1, salt) ^ Math.imul(i + 1, 0x9e3779b1);
        hash = Math.imul(hash ^ (hash >>> 16), 0x7feb352d);
        const jitter = ((hash ^ (hash >>> 15)) >>> 0) / 0x100000000;
        const position = clamp(start + (i + jitter) * span / strata - 0.5, 0, size - 1);
        const pixel = Math.floor(position);
        const blend = position - pixel;
        taps.push({ pixel, weight: (1 - blend) / strata });
        if (blend > 0) taps.push({ pixel: pixel + 1, weight: blend / strata });
      }
    }
    return taps;
  });
}

function sampleGrid({ width, height, samples }: ToneSource): Grid {
  const is16 = samples.BYTES_PER_ELEMENT === 2;
  const channels = is16 ? 3 : 4;
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1
    || samples.length !== width * height * channels) {
    throw new RangeError('Photo dimensions do not match its sample buffer');
  }

  const gridWidth = Math.min(width, GRID_EDGE);
  const gridHeight = Math.min(height, GRID_EDGE);
  const xTaps = axisTaps(width, gridWidth, 0x85ebca6b);
  const yTaps = axisTaps(height, gridHeight, 0xc2b2ae35);
  const data = new Float32Array(gridWidth * gridHeight * 4);
  const linearAt = (index: number) => {
    const sample = samples[index];
    if (!is16) return LINEAR[sample];
    const byte = sample / 257;
    const base = Math.floor(byte);
    return mix(LINEAR[base], LINEAR[Math.min(255, base + 1)], byte - base);
  };

  // Premultiplied linear sRGB keeps transparent pixels and high contrast edges from tinting averages.
  for (let y = 0; y < gridHeight; y++) {
    for (let x = 0; x < gridWidth; x++) {
      let red = 0, green = 0, blue = 0, alpha = 0;
      for (const row of yTaps[y]) {
        for (const column of xTaps[x]) {
          const src = (row.pixel * width + column.pixel) * channels;
          const weight = row.weight * column.weight * (is16 ? 1 : samples[src + 3] / 255);
          red += weight * linearAt(src);
          green += weight * linearAt(src + 1);
          blue += weight * linearAt(src + 2);
          alpha += weight;
        }
      }
      const offset = (y * gridWidth + x) * 4;
      data[offset] = red;
      data[offset + 1] = green;
      data[offset + 2] = blue;
      data[offset + 3] = alpha;
    }
  }
  return { width: gridWidth, height: gridHeight, data };
}

function toLab(r: number, g: number, b: number): Lab {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return {
    l: 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  };
}

function toLinear({ l, a, b }: Lab): RGB {
  const long = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const medium = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const short = (l - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  return [
    4.0767416621 * long - 3.3077115913 * medium + 0.2309699292 * short,
    -1.2684380046 * long + 2.6097574011 * medium - 0.3413193965 * short,
    -0.0041960863 * long - 0.7034186147 * medium + 1.7076147010 * short,
  ];
}

function labToRGB(color: Lab): RGB {
  // Preserve lightness and hue when spreading tones puts a saturated color outside sRGB.
  const inGamut = (rgb: RGB) => rgb.every(channel => channel >= 0 && channel <= 1);
  let linear = toLinear(color);
  if (!inGamut(linear)) {
    linear = toLinear({ l: color.l, a: 0, b: 0 });
    let low = 0;
    let high = 1;
    for (let i = 0; i < 12; i++) {
      const scale = (low + high) / 2;
      const candidate = toLinear({ l: color.l, a: color.a * scale, b: color.b * scale });
      if (inGamut(candidate)) {
        low = scale;
        linear = candidate;
      } else {
        high = scale;
      }
    }
  }
  return [toByte(linear[0]), toByte(linear[1]), toByte(linear[2])];
}

function distanceSquared(left: Lab, right: Lab): number {
  return (left.l - right.l) ** 2 + (left.a - right.a) ** 2 + (left.b - right.b) ** 2;
}

function accumulate(sum: Swatch, color: Lab, weight: number): void {
  sum.l += color.l * weight;
  sum.a += color.a * weight;
  sum.b += color.b * weight;
  sum.weight += weight;
}

function mean({ l, a, b, weight }: Swatch): Lab {
  return { l: l / weight, a: a / weight, b: b / weight };
}

function emptySwatch(): Swatch {
  return { l: 0, a: 0, b: 0, weight: 0 };
}

function nearest(color: Lab, centers: Lab[]): number {
  let best = 0;
  let closest = distanceSquared(color, centers[0]);
  for (let i = 1; i < centers.length; i++) {
    const distance = distanceSquared(color, centers[i]);
    if (distance < closest) {
      best = i;
      closest = distance;
    }
  }
  return best;
}

function highlight(colors: Swatch[], totalWeight: number): Lab {
  let bright = colors[colors.length - 1].l;
  let tail = totalWeight * 0.02;
  for (let i = colors.length - 1; i >= 0 && tail > 0; i--) {
    bright = colors[i].l;
    tail -= colors[i].weight;
  }
  // Favor chroma near the bright end, where pale areas would otherwise dominate the accent.
  const ranked = colors.map(color => {
    const nearPeak = smoothstep((color.l - bright + 0.28) / 0.28);
    return { color, score: color.l + 1.55 * nearPeak * Math.hypot(color.a, color.b) };
  }).sort((a, b) => b.score - a.score);
  const sum = emptySwatch();
  let remaining = totalWeight * 0.015;
  for (const { color } of ranked) {
    const weight = Math.min(color.weight, remaining);
    accumulate(sum, color, weight);
    remaining -= weight;
    if (remaining <= 0) break;
  }
  return mean(sum);
}

function tonalCenters(colors: Swatch[], totalWeight: number, count: number): Lab[] {
  const bands = Array.from({ length: count }, emptySwatch);
  const bandWeight = totalWeight / bands.length;
  let band = 0;
  let remaining = bandWeight;
  // Average equal-area lightness bands so a small shift in sample positions cannot swap whole seeds.
  for (const color of colors) {
    let weight = color.weight;
    while (band < bands.length - 1 && weight >= remaining) {
      accumulate(bands[band], color, remaining);
      weight -= remaining;
      band++;
      remaining = bandWeight;
    }
    accumulate(bands[band], color, weight);
    remaining -= weight;
  }
  return bands.map(mean);
}

function paletteCenters(grid: Grid, count: number): Lab[] {
  const colors: Swatch[] = [];
  let totalWeight = 0;
  for (let i = 0; i < grid.data.length; i += 4) {
    const weight = grid.data[i + 3];
    if (weight === 0) continue;
    const color = toLab(grid.data[i] / weight, grid.data[i + 1] / weight, grid.data[i + 2] / weight);
    colors.push({ ...color, weight });
    totalWeight += weight;
  }
  if (colors.length === 0) {
    const gray = LINEAR[128];
    return Array<Lab>(count).fill(toLab(gray, gray, gray));
  }
  colors.sort((a, b) => a.l - b.l);

  const centers = [highlight(colors, totalWeight), ...tonalCenters(colors, totalWeight, count - 1)];
  for (let pass = 0; pass < 8; pass++) {
    const sums = centers.map(emptySwatch);
    for (const color of colors) accumulate(sums[nearest(color, centers)], color, color.weight);
    // Keep the accent anchored while the remaining centers follow the photo's larger color regions.
    for (let i = 1; i < centers.length; i++) {
      if (sums[i].weight > 0) centers[i] = mean(sums[i]);
    }
  }
  return centers;
}

function luminance([r, g, b]: RGB): number {
  return 0.2126 * LINEAR[r] + 0.7152 * LINEAR[g] + 0.0722 * LINEAR[b];
}

export function photoPalette(source: ToneSource, count: number = defaultPaletteCount): RGB[] {
  const size = Number.isFinite(count) ? clamp(Math.round(count), 3, 7) : defaultPaletteCount;
  const ordered = paletteCenters(sampleGrid(source), size).sort((a, b) => a.l - b.l);
  const gap = 0.10;
  const lighter: number[] = [];
  const darker: number[] = [];
  for (let i = 0; i < ordered.length; i++) {
    const last = ordered.length - 1 - i;
    lighter[i] = i === 0 ? ordered[i].l : Math.max(ordered[i].l, lighter[i - 1] + gap);
    darker[last] = i === 0 ? ordered[last].l : Math.min(ordered[last].l, darker[last + 1] - gap);
  }
  return ordered.map((color, i) => {
    const l = clamp((lighter[i] + darker[i]) / 2, 0.12 + i * gap, 0.98 - (ordered.length - 1 - i) * gap);
    return labToRGB({ ...color, l });
  }).sort((a, b) => luminance(a) - luminance(b));
}

function dimensions(aspect: number, edge: number) {
  return aspect >= 1
    ? { width: edge, height: Math.max(1, Math.round(edge / aspect)) }
    : { width: Math.max(1, Math.round(edge * aspect)), height: edge };
}

function interpolate(grid: Grid, u: number, v: number, target: Float32Array, offset: number): void {
  const x = clamp(u * grid.width - 0.5, 0, grid.width - 1);
  const y = clamp(v * grid.height - 0.5, 0, grid.height - 1);
  const left = Math.floor(x);
  const top = Math.floor(y);
  const right = Math.min(grid.width - 1, left + 1);
  const bottom = Math.min(grid.height - 1, top + 1);
  const topLeft = (top * grid.width + left) * 4;
  const topRight = (top * grid.width + right) * 4;
  const bottomLeft = (bottom * grid.width + left) * 4;
  const bottomRight = (bottom * grid.width + right) * 4;
  for (let channel = 0; channel < 4; channel++) {
    const upper = mix(grid.data[topLeft + channel], grid.data[topRight + channel], x - left);
    const lower = mix(grid.data[bottomLeft + channel], grid.data[bottomRight + channel], x - left);
    target[offset + channel] = mix(upper, lower, y - top);
  }
}

function blurAxis(grid: Grid, horizontal: boolean, strength: number): Grid {
  const { width, height, data } = grid;
  const length = horizontal ? width : height;
  if (length === 1 || strength === 0) return grid;
  const sigma = length * 0.09 * strength;
  const radius = Math.ceil(3 * sigma);
  const kernel = Array.from({ length: 2 * radius + 1 }, (_, i) => Math.exp(-0.5 * ((i - radius) / sigma) ** 2));
  const total = kernel.reduce((sum, weight) => sum + weight, 0);
  const blurred = new Float32Array(data.length);
  const stride = horizontal ? 4 : width * 4;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const axis = horizontal ? x : y;
      const offset = (y * width + x) * 4;
      for (let channel = 0; channel < 4; channel++) {
        let sum = 0;
        for (let tap = -radius; tap <= radius; tap++) {
          const step = clamp(axis + tap, 0, length - 1) - axis;
          sum += data[offset + channel + step * stride] * kernel[tap + radius];
        }
        blurred[offset + channel] = sum / total;
      }
    }
  }
  return { width, height, data: blurred };
}

function averageColor(grid: Grid): RGB {
  let red = 0, green = 0, blue = 0, alpha = 0;
  for (let i = 0; i < grid.data.length; i += 4) {
    red += grid.data[i];
    green += grid.data[i + 1];
    blue += grid.data[i + 2];
    alpha += grid.data[i + 3];
  }
  if (alpha === 0) return [LINEAR[128], LINEAR[128], LINEAR[128]];
  return [red / alpha, green / alpha, blue / alpha];
}

export function photoBackdrop(source: ToneSource, aspect: number,
  { blur = blurredPrintTones.blur, brightness = blurredPrintTones.brightness, saturation = blurredPrintTones.saturation }:
    Pick<StudioOptions, 'blur' | 'brightness' | 'saturation'> = {},
): { width: number; height: number; data: Uint8ClampedArray } {
  if (!Number.isFinite(aspect) || aspect <= 0) throw new RangeError('Photo backdrop aspect must be positive and finite');
  const grid = sampleGrid(source);
  const average = averageColor(grid);
  const photoAspect = source.width / source.height;
  const crop = dimensions(aspect, GRID_EDGE);
  const cropped = { ...crop, data: new Float32Array(crop.width * crop.height * 4) };
  const zoom = 1.08;
  const spanX = Math.min(1, aspect / photoAspect) / zoom;
  const spanY = Math.min(1, photoAspect / aspect) / zoom;
  for (let y = 0; y < crop.height; y++) {
    const v = 0.5 + ((y + 0.5) / crop.height - 0.5) * spanY;
    for (let x = 0; x < crop.width; x++) {
      const u = 0.5 + ((x + 0.5) / crop.width - 0.5) * spanX;
      interpolate(grid, u, v, cropped.data, (y * crop.width + x) * 4);
    }
  }

  const strength = blur / blurredPrintTones.blur;
  const light = brightness / 100;
  const chroma = saturation / 100;
  const blurred = blurAxis(blurAxis(cropped, true, strength), false, strength);
  const { width, height } = dimensions(aspect, BACKDROP_EDGE);
  const data = new Uint8ClampedArray(width * height * 4);
  const pixel = new Float32Array(4);
  for (let y = 0; y < height; y++) {
    const position = height === 1 ? 1 : y / (height - 1);
    const exposure = 0.48 + 0.15 * smoothstep(position / 0.30) - 0.52 * smoothstep((position - 0.30) / 0.54);
    for (let x = 0; x < width; x++) {
      interpolate(blurred, (x + 0.5) / width, (y + 0.5) / height, pixel, 0);
      const offset = (y * width + x) * 4;
      const uncovered = 1 - clamp(pixel[3], 0, 1);
      const red = pixel[0] + uncovered * average[0];
      const green = pixel[1] + uncovered * average[1];
      const blue = pixel[2] + uncovered * average[2];
      const gray = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
      data[offset] = toByte(light * (0.004 + exposure * (chroma === 1 ? red : mix(gray, red, chroma))));
      data[offset + 1] = toByte(light * (0.004 + exposure * (chroma === 1 ? green : mix(gray, green, chroma))));
      data[offset + 2] = toByte(light * (0.004 + exposure * (chroma === 1 ? blue : mix(gray, blue, chroma))));
      data[offset + 3] = 255;
    }
  }
  return { width, height, data };
}
