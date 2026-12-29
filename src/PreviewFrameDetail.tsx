import { useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { frameFooterPixels } from './previewFrameInspection.ts';

type Props = {
  id: string;
  source: RefObject<HTMLCanvasElement | null>;
  frame: { width: number; height: number } | undefined;
  footer: Parameters<typeof frameFooterPixels>[0] | undefined;
  fittedWidth: number;
};

export default function PreviewFrameDetail({ id, source, frame, footer, fittedWidth }: Props) {
  const targetRef = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const target = targetRef.current, canvas = source.current;
    if (!target || !canvas || !frame || !footer) return;
    const crop = frameFooterPixels(footer, frame, canvas);
    const ctx = target.getContext('2d');
    if (!crop || !ctx) return;
    target.width = crop.width;
    target.height = crop.height;
    ctx.drawImage(canvas, crop.x, crop.y, crop.width, crop.height, 0, 0, crop.width, crop.height);
    return () => { target.width = target.height = 0; };
  }, [source, frame, footer]);

  return <div id={id} className="preview-frame-detail" role="region" aria-label="프레임 하단 확대" tabIndex={footer ? 0 : undefined}>
    {footer ? <canvas ref={targetRef} role="img" aria-label="출력 프레임 하단"
      style={{ width: `max(100%, ${Math.ceil(fittedWidth * 1.25)}px)` }} />
      : <span role="status">프레임 하단 준비 중…</span>}
  </div>;
}
