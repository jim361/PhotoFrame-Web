import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import type { FooterRect } from './frame-ui/footerSnap.ts';
import { frameFooterDisplay, frameFooterPixels, frameFooterScroll } from './previewFrameInspection.ts';

type Size = { width: number; height: number };
type Props = {
  id: string;
  source: RefObject<HTMLCanvasElement | null>;
  frame: Size | undefined;
  display: Size;
  footer: FooterRect | undefined;
  raster: Size | undefined;
  overlay?: (crop: FooterRect) => ReactNode;
};

export default function PreviewFrameDetail({ id, source, frame, display, footer, raster, overlay }: Props) {
  const targetRef = useRef<HTMLCanvasElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [fit, setFit] = useState(false);
  const [dragging, setDragging] = useState(false);
  const crop = useMemo(() => footer && frame && raster && frameFooterPixels(footer, frame, raster),
    [footer, frame, raster]);
  const strip = crop && raster && frameFooterDisplay(crop, raster, display, viewport, fit);
  useLayoutEffect(() => {
    const box = scrollRef.current!;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setViewport({ width, height });
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, []);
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

  const previous = useRef<{ id?: string; x: number; y: number; width: number; height: number }>(undefined);
  useLayoutEffect(() => {
    const box = scrollRef.current!;
    previous.current = undefined;
    box.scrollTop = Math.max(0, (box.scrollHeight - box.clientHeight) / 2);
  }, [viewport.width, viewport.height, strip?.width, strip?.height]);
  useLayoutEffect(() => {
    if (!strip || !viewport.width || dragging) return;
    const box = scrollRef.current!;
    if (fit || !overlay) { previous.current = undefined; return; }
    const handle = box.querySelector<HTMLElement>('[data-frame-selected="true"]')
      ?? (box.querySelectorAll('.frame-footer-hit').length === 1 ? box.querySelector<HTMLElement>('.frame-footer-hit') : null);
    if (!handle) return;
    const rect = handle.getBoundingClientRect(), area = box.getBoundingClientRect();
    const x = rect.left - area.left + box.scrollLeft, y = rect.top - area.top + box.scrollTop;
    const id = handle.dataset.frameElement;
    const last = previous.current;
    if (last && last.id === id && last.x === x && last.y === y && last.width === rect.width && last.height === rect.height) return;
    const center = !last || last.id !== id;
    previous.current = { id, x, y, width: rect.width, height: rect.height };
    box.scrollLeft = frameFooterScroll(box.scrollLeft, box.scrollWidth, box.clientWidth, x, rect.width, center);
    box.scrollTop = frameFooterScroll(box.scrollTop, box.scrollHeight, box.clientHeight, y, rect.height, center);
  });

  return <div id={id} className="preview-frame-detail" role="region" aria-label="프레임 하단 확대"
    onKeyDown={event => { if (event.key.startsWith('Arrow')) event.stopPropagation(); }}>
    <div ref={scrollRef} className="preview-frame-scroll" data-fit={fit} tabIndex={strip ? 0 : undefined}
      aria-label="하단 보기 이동" role="group"
      onPointerDownCapture={event => {
        if (event.isPrimary && event.button === 0 && (event.target as HTMLElement).closest('.frame-footer-hit')) setDragging(true);
      }}
      onPointerUpCapture={() => setDragging(false)} onPointerCancelCapture={() => setDragging(false)}
      onLostPointerCaptureCapture={() => setDragging(false)}>
      {strip ? <div className="preview-frame-crop" style={{ width: strip.width, height: strip.height }}>
        <canvas ref={targetRef} role="img" aria-label="출력 프레임 하단" />
        {overlay?.(strip.projection)}
      </div> : <span role="status">프레임 하단 준비 중…</span>}
    </div>
    <div className="preview-frame-scale" role="group" aria-label="하단 보기 방식">
      <button type="button" aria-pressed={!fit} onClick={() => setFit(false)}>선택 확대</button>
      <button type="button" aria-pressed={fit} onClick={() => setFit(true)}>폭 맞춤</button>
    </div>
  </div>;
}
