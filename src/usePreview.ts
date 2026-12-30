import { useEffect, useMemo, useRef, useState } from 'react';
import { loadImage, renderFrame } from './editor';
import type { PreviewSource } from './photos';
import type { FramePreviewCapture } from './frame-ui/previewCapture';

type Result = { photo: PreviewSource; raster?: { width:number; height:number }; logoRevision: number; capture: FramePreviewCapture; warnings: string[]; geometry?: Awaited<ReturnType<typeof renderFrame>>['geometry'] };

export function usePreview(photo: PreviewSource, logoRevision: number) {
  const source = useRef<HTMLCanvasElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const [result, setResult] = useState<Result>();
  const image = useMemo(() => loadImage(photo.src), [photo.src]);
  useEffect(() => {
    let live = true;
    const slot = host.current!;
    function fail(reason: unknown) {
      if (!live) return;
      const error = reason instanceof Error ? reason.message : '미리보기를 만들지 못했습니다.';
      source.current = null;
      slot.replaceChildren();
      setResult({ photo, logoRevision, capture: { lines: [], error }, warnings: [] });
    }
    const request = requestAnimationFrame(() => {
      image.then(async imageElement => {
        if (!live) return;
        const {canvas, capture, warnings, geometry} = await renderFrame(imageElement, photo.edit, photo.metadata, 2200);
        if (!live) { canvas.width = canvas.height = 0; return; }
        canvas.setAttribute('aria-label', '프레임 미리보기');
        const previous = slot.querySelector('canvas');
        slot.replaceChildren(canvas);
        source.current = canvas;
        if (previous) previous.width = previous.height = 0;
        setResult({ photo, logoRevision, capture, warnings, geometry, raster: { width:canvas.width, height:canvas.height } });
      }).catch(fail);
    });
    image.catch(fail);
    return () => { live = false; cancelAnimationFrame(request); };
  }, [photo, image, logoRevision]);
  return { host, source, result, fresh: photo === result?.photo && logoRevision === result.logoRevision };
}
