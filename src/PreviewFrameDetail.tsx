import { useLayoutEffect, useMemo, useRef } from 'react';
import type { ReactNode, RefObject } from 'react';
import type { FooterRect } from './frame-ui/footerSnap.ts';
import { frameFooterPixels } from './previewFrameInspection.ts';

type Size = { width: number; height: number };
type Props = {
  id: string;
  source: RefObject<HTMLCanvasElement | null>;
  frame: Size | undefined;
  footer: FooterRect | undefined;
  raster: Size | undefined;
  overlay?: (crop: FooterRect) => ReactNode;
};

export default function PreviewFrameDetail({ id, source, frame, footer, raster, overlay }: Props) {
  const targetRef = useRef<HTMLCanvasElement>(null);
  const crop = useMemo(() => footer && frame && raster && frameFooterPixels(footer, frame, raster),
    [footer, frame, raster]);
  useLayoutEffect(() => {
    const target = targetRef.current, canvas = source.current;
    if (!target || !canvas || !crop) return;
    const ctx = target.getContext('2d');
    if (!ctx) return;
    target.width = crop.width;
    target.height = crop.height;
    ctx.drawImage(canvas, crop.x, crop.y, crop.width, crop.height, 0, 0, crop.width, crop.height);
    return () => { target.width = target.height = 0; };
  }, [source, crop]);

  return <div id={id} className="preview-frame-detail" role="region" aria-label="프레임 하단 확대" tabIndex={crop ? 0 : undefined}>
    {crop && raster ? <div className="preview-frame-crop"
      style={{ maxWidth: `calc(clamp(76px, 13vh, 130px) * ${crop.width / crop.height})` }}>
      <canvas ref={targetRef} role="img" aria-label="출력 프레임 하단" />
      {overlay?.({ x: crop.x / raster.width, y: crop.y / raster.height,
        width: crop.width / raster.width, height: crop.height / raster.height })}
    </div> : <span role="status">프레임 하단 준비 중…</span>}
  </div>;
}
