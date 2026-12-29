import { informationFooter } from './frame-ui/photoEffects.ts';
import type { FrameOutputLayout } from './frame-ui/output.ts';

type Rect = FrameOutputLayout['footer'];
type Size = Pick<Rect, 'width' | 'height'>;
type Geometry = Parameters<typeof informationFooter>[0];

export function frameMatteBounds(geometry: Geometry, inner = geometry.innerFrame ?? geometry.card?.rect) {
  if (inner && (geometry.width - inner.width >= 1 || geometry.height - inner.height >= 1)) return inner;
}

export function frameFooterBounds(geometry: Geometry): Rect | undefined {
  const footer = informationFooter(geometry);
  if (footer.width <= 0 || footer.height <= 0) return;
  const paper = geometry.card?.rect ?? geometry.innerFrame ?? { x: 0, y: 0, width: geometry.width, height: geometry.height };
  const x = Math.max(0, paper.x, footer.x);
  const y = Math.max(0, paper.y, footer.y - Math.min(3, footer.height * .08));
  const right = Math.min(geometry.width, paper.x + paper.width, footer.x + footer.width);
  const bottom = Math.min(geometry.height, paper.y + paper.height, footer.y + footer.height);
  if (right > x && bottom > y) return { x, y, width: right - x, height: bottom - y };
}

export function frameFooterPixels(footer: Rect, frame: Size, raster: Size): Rect | undefined {
  const sx = raster.width / frame.width, sy = raster.height / frame.height;
  const x = Math.round(footer.x * sx), y = Math.round(footer.y * sy);
  const width = Math.round((footer.x + footer.width) * sx) - x;
  const height = Math.round((footer.y + footer.height) * sy) - y;
  if (width && height) return { x, y, width, height };
}
