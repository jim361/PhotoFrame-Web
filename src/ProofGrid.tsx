import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FrameMark } from './Loading';
import { exportError, renderFile } from './exportRender';
import type { FileOptions, Size } from './exportRender';
import type { Photo } from './photos';
import './export.css';

type Proof = Size & { url: string };
type Props = {
  photos: Photo[];
  options?: FileOptions;
  prepared?: Proof;
  issues?: ReadonlyMap<string, string>;
};

const previewOptions: FileOptions = { format: 'png', quality: 100 };

function ProofImage({ photo, options, prepared, zoom, fullSize }: {
  photo: Photo; options: FileOptions; prepared?: Proof; zoom?: boolean; fullSize?: boolean;
}) {
  const holder = useRef<HTMLSpanElement>(null);
  const { format, quality } = options;
  const maxEdge = fullSize ? options.maxEdge : Math.min(options.maxEdge ?? Infinity, zoom ? 1440 : 320);
  const request = useMemo(() => ({ photo, format, quality, maxEdge }), [photo, format, quality, maxEdge]);
  const [result, setResult] = useState<{ request: typeof request; image?: Proof; error?: string; warning?: string }>();
  const current = result?.request === request ? result : undefined;
  const image = prepared ?? current?.image;

  useLayoutEffect(() => {
    const stage = holder.current?.parentElement;
    if (!fullSize || !stage || !image) return;
    stage.scrollLeft = (stage.scrollWidth - stage.clientWidth) / 2;
    stage.scrollTop = (stage.scrollHeight - stage.clientHeight) / 2;
  }, [fullSize, image]);

  useEffect(() => {
    // The single-file proof and the zoom dialog share one decoded image.
    if (prepared) return;
    const abort = new AbortController();
    let url: string | undefined;
    async function draw() {
      try {
        const file = await renderFile(request.photo, request, abort.signal);
        if (abort.signal.aborted) return;
        url = URL.createObjectURL(file.blob);
        setResult({ request, image: { url, width: file.width, height: file.height }, warning: file.warning });
      } catch (error) {
        if (!abort.signal.aborted) setResult({ request, error: exportError(error) });
      }
    }
    // Do not start dozens of original image decodes for offscreen cards.
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer.disconnect();
        void draw();
      }
    });
    if (zoom) void draw();
    else observer.observe(holder.current!);
    return () => {
      observer.disconnect();
      abort.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [request, zoom, prepared]);

  return <span ref={holder} className="proof-image" aria-busy={!image && !current} data-full={fullSize || undefined}>
    {image && !current?.error ? <img src={image.url} alt={zoom ? photo.name + ' 완성 프레임' : prepared ? '내보낼 사진' : photo.name + ' 완성본'}
      width={image.width} height={image.height} draggable={false}
      style={fullSize ? { width: image.width / window.devicePixelRatio } : undefined}
      onError={() => setResult({ request, error: '미리보기를 표시할 수 없습니다.' })} />
      : current?.error ? <small>{current.error}</small>
      : <small className="pending-render"><FrameMark/>미리보기 준비 중</small>}
    {current?.warning && !prepared && <small className="proof-warning" title={current.warning}>{current.warning}</small>}
  </span>;
}

function ProofZoom({ photo, index, count, options, prepared, step, close }: {
  photo: Photo; index: number; count: number; options: FileOptions; prepared?: Proof;
  step: (offset: number) => void; close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [full, setFull] = useState(false);
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  return createPortal(<dialog ref={dialog} className="web-dialog proof-zoom" aria-labelledby={title}
    onCancel={event => { event.preventDefault(); event.stopPropagation(); close(); }}
    onKeyDown={event => {
      event.stopPropagation();
      if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        step(event.key === 'ArrowLeft' ? -1 : 1);
      }
    }}>
    <header>
      <h2 id={title} title={photo.name}>{photo.name}</h2>
      <button type="button" className="secondary-button" aria-label="미리보기 100%" aria-pressed={full}
        onClick={() => setFull(!full)}>100%</button>
      <button type="button" className="secondary-button" aria-label="확대 미리보기 닫기" onClick={close} autoFocus>닫기</button>
    </header>
    <div className="proof-stage" key={photo.id} tabIndex={0} role="group" aria-label="확대된 프레임"
      onDoubleClick={() => setFull(!full)}>
      <ProofImage photo={photo} options={options} prepared={prepared} zoom fullSize={full} />
    </div>
    <footer>
      <button type="button" className="secondary-button" disabled={!index} onClick={() => step(-1)}>이전 사진</button>
      <span aria-live="polite">{index + 1} / {count}장</span>
      <button type="button" className="secondary-button" disabled={index + 1 === count} onClick={() => step(1)}>다음 사진</button>
    </footer>
  </dialog>, document.body);
}

export function ProofGrid({ photos, options = previewOptions, prepared, issues }: Props) {
  const [zoomId, setZoomId] = useState<string>();
  const viewable = photos.filter(photo => !issues?.has(photo.id));
  const index = viewable.findIndex(photo => photo.id === zoomId);
  const zoom = viewable[index];
  const single = photos.length === 1 ? prepared : undefined;

  function step(offset: number) {
    const next = viewable[index + offset];
    if (next) setZoomId(next.id);
  }

  return <>
    <ul className="proof-grid" data-single={!!single || undefined} aria-label="선택한 사진 프레임 미리보기">
      {photos.map(photo => {
        const issue = issues?.get(photo.id);
        return <li key={photo.id}>
          <button type="button" className="proof-card" disabled={!!issue}
            aria-label={photo.name + (issue ? ' 출력 제한' : ' 확대 미리보기')}
            aria-haspopup={issue ? undefined : 'dialog'} onClick={() => setZoomId(photo.id)}>
            {issue ? <span className="proof-image">출력 제한</span>
              : <ProofImage photo={photo} options={options} prepared={single} />}
            <span className="proof-name" title={photo.name}>{photo.name}</span>
          </button>
        </li>;
      })}
    </ul>
    {zoom && <ProofZoom photo={zoom} index={index} count={viewable.length}
      options={options} prepared={single} step={step} close={() => setZoomId(undefined)} />}
  </>;
}
