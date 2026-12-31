import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Columns2, Expand, ImagePlus, LoaderCircle, Maximize, Minus, Move, PanelBottom, Plus } from 'lucide-react';
import { Inspector } from './Inspector';
import PreviewFrameDetail from './PreviewFrameDetail';
import { frameFooterBounds, frameMatteBounds } from './previewFrameInspection';
import { usePreview } from './usePreview';
import { usePlacement } from './usePlacement';
import type { PreviewSource } from './photos';
import type { FrameView } from './frame-ui/DesignControls';
import type { CaptureBatchRequest } from './frame-ui/captureValues';

type Point = {x:number; y:number};
const zoomStep = 0.25;
function wheelStep(delta: number, mode: number) {
  const steps = mode === 1 ? delta / 3 : mode === 2 ? delta : delta / 100;
  return -Math.max(-1, Math.min(1, steps)) * zoomStep;
}

// Render the actual frame against a neutral drafting surface. It never enters the photo list.
const blank = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="1000">
  <defs><pattern id="dots" width="32" height="32" patternUnits="userSpaceOnUse">
    <circle cx="16" cy="16" r="1.4" fill="#515255"/>
  </pattern></defs>
  <rect width="100%" height="100%" fill="#27282a"/>
  <rect width="100%" height="100%" fill="url(#dots)"/>
  <path d="M44 108V44H108 M1392 44H1456V108 M1456 892V956H1392 M108 956H44V892"
    fill="none" stroke="#727478" stroke-width="3"/>
</svg>`);

export function blankPreview(edit: PreviewSource['edit']): PreviewSource {
  return { name:'프레임 미리보기', width:1500, height:1000, src:blank, edit };
}

export function Workspace({ logoRevision, photo, view, setView, update, openExport, openBatch, openCapture, locked, selectPhoto }: {
  logoRevision: number; photo: PreviewSource; view: FrameView; setView: (view: FrameView) => void; locked: boolean;
  update: (patch: Partial<PreviewSource['edit']>) => void; openExport?: () => void; selectPhoto?: () => void;
  openBatch?: () => void; openCapture: (request:CaptureBatchRequest) => void;
}) {
  const { host, source, result, fresh } = usePreview(photo, logoRevision);
  const [before, setBefore] = useState(false);
  const [pixel, setPixel] = useState(false);
  const [inside, setInside] = useState(false);
  const [footerOpen, setFooterOpen] = useState(() => {
    try { return localStorage.getItem('photoframe-web-footer-expanded') === 'on'; }
    catch { return false; }
  });
  function toggleFooter() {
    setFooterOpen(!footerOpen);
    try { localStorage.setItem('photoframe-web-footer-expanded', footerOpen ? 'off' : 'on'); }
    catch { /* Keep the toggle usable when browser storage is disabled. */ }
  }
  const previousView = useRef<FrameView>('content');
  const [zoom, setZoom] = useState(1);
  const latestZoom = useRef(1);
  const [expanded, setExpanded] = useState(false);
  const [scale, setScale] = useState(devicePixelRatio || 1);
  const [space, setSpace] = useState([0,0]);
  const viewport = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLDivElement>(null);
  const drag = useRef<Point>(undefined);
  const anchor = useRef<{pointer:Point; fraction:Point}>(undefined);
  const editing = view === 'placement' && photo.edit.frame !== 'none';
  const hasElements = !!result?.capture.footerLayout?.elements.length;
  const showPlacement = editing && hasElements;
  const { inspector, overlay, footerSelection, clearSelection } = usePlacement(photo, update, result?.capture, fresh, editing);
  function changeView(next: FrameView) {
    if (next === 'placement' && view !== next) {
      previousView.current = view;
      clearSelection();
      setBefore(false);
      setExpanded(false);
      setPixel(false);
    }
    setView(next);
  }
  function finishPlacement() {
    if (view === 'placement') setView(previousView.current);
  }
  const original = before || pixel;
  const geometry = result?.geometry;
  const windowRect = geometry?.photoWindow;
  const invite = windowRect && geometry ? {
    left: (windowRect.x + windowRect.width / 2) / geometry.width * 100 + '%',
    top: (windowRect.y + windowRect.height / 2) / geometry.height * 100 + '%',
  } : undefined;
  const output = photo.edit.frameOutput;
  const matte = !original && geometry && output ? frameMatteBounds(geometry) : undefined;
  const cropped = inside ? matte : undefined;
  const hasContent = hasElements || !!result?.capture.lines.length || !!result?.capture.logo;
  const footer = useMemo(() => !original && geometry && hasContent && !['none','vertical-band'].includes(photo.edit.frame)
    ? frameFooterBounds(geometry) : undefined, [original, geometry, hasContent, photo.edit.frame]);
  const margin = matte && geometry && (geometry.width-matte.width > geometry.height-matte.height
    ? '좌우 여백 '+Math.round(100*(1-matte.width/geometry.width))+'%'
    : '상하 여백 '+Math.round(100*(1-matte.height/geometry.height))+'%');
  const {width:w,height:h} = cropped ?? (!original && geometry ? geometry : photo);
  const fit = Math.min(Math.max(1,space[0]-40)/w,Math.max(1,space[1]-32)/h);
  const width = pixel ? w/scale : Math.max(1,Math.round(w*fit*zoom));
  const height = pixel ? h/scale : Math.max(1,Math.round(h*fit*zoom));
  const display = cropped && geometry
    ? { width: width * geometry.width / cropped.width, height: height * geometry.height / cropped.height }
    : { width, height };
  // Leave room for pointer anchoring even on the shorter side of a portrait.
  const panSpace = !pixel && zoom > 1 ? {
    paddingInline: Math.max(40, (space[0] - w*fit) / 2),
    paddingBlock: Math.max(40, (space[1] - h*fit) / 2),
  } : undefined;
  const zoomLabel = zoom === 1 ? '맞춤' : '×'+Number(zoom.toFixed(2));
  function resetZoom() { latestZoom.current = 1; anchor.current = undefined; setZoom(1); }
  function fitPhoto() { setPixel(false); resetZoom(); }
  function inspect() { finishPlacement(); setBefore(false); setPixel(v => !v); resetZoom(); }
  function compare() { finishPlacement(); setPixel(false); setBefore(v => !v); }
  function changeZoom(step:number, pointer?:Point) {
    if (pixel || !step || drag.current) return;
    const area = viewport.current!.getBoundingClientRect(), rect = picture.current!.getBoundingClientRect();
    const at = pointer ?? {x:area.left+area.width/2,y:area.top+area.height/2};
    const next = Math.max(1, Math.min(4, Math.round((latestZoom.current+step)*10000)/10000));
    if (next === latestZoom.current) return;
    latestZoom.current = next;
    anchor.current = next === 1 ? undefined : {pointer:at,fraction:{x:(at.x-rect.left)/rect.width,y:(at.y-rect.top)/rect.height}};
    setZoom(next);
  }
  useLayoutEffect(() => {
    const box = viewport.current!;
    const observer = new ResizeObserver(([entry]) => setSpace([entry.contentRect.width, entry.contentRect.height]));
    observer.observe(box);
    let media: MediaQueryList;
    function dpi() {
      media?.removeEventListener('change',dpi);
      setScale(devicePixelRatio || 1);
      media = matchMedia('(resolution: '+devicePixelRatio+'dppx)');
      media.addEventListener('change',dpi);
    }
    dpi();
    return () => { observer.disconnect(); media.removeEventListener('change',dpi); };
  }, []);
  useEffect(() => { fitPhoto(); setBefore(false); }, [photo.edit.frame,photo.src]);
  useEffect(() => { if(!output || (fresh && geometry && !frameMatteBounds(geometry)))setInside(false); }, [output,fresh,geometry]);
  useLayoutEffect(() => {
    const box = viewport.current!, at = anchor.current;
    if (at) {
      const rect = picture.current!.getBoundingClientRect();
      box.scrollBy(rect.left + at.fraction.x * rect.width - at.pointer.x,rect.top + at.fraction.y * rect.height - at.pointer.y);
      anchor.current = undefined;
    } else {
      box.scrollLeft = (box.scrollWidth-box.clientWidth)/2;
      box.scrollTop = (box.scrollHeight-box.clientHeight)/2;
    }
  }, [zoom, before, pixel, inside, width, height, space]);
  useEffect(() => {
    if (locked) return;
    const box = viewport.current!;
    function wheel(e: WheelEvent) {
      if (!e.ctrlKey || e.altKey || e.shiftKey || e.metaKey || e.defaultPrevented) return;
      e.preventDefault();
      if (e.buttons || pixel || !geometry) return;
      changeZoom(wheelStep(e.deltaY, e.deltaMode), {x:e.clientX,y:e.clientY});
    }
    function key(e: KeyboardEvent) {
      if (e.isComposing || e.defaultPrevented || document.querySelector('dialog[open]') ||
          (e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable]')) return;
      // After undo or a toolbar click the selection can outlive focus on the handle.
      if (footerSelection && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
        && !(e.target as HTMLElement).closest('.controls-panel,.frame-footer-overlay,.preview-frame-detail')) {
        e.preventDefault();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        switch(e.key) {
          case '0': fitPhoto(); break;
          case '1': if (selectPhoto) return; inspect(); break;
          case '+': case '=': changeZoom(zoomStep); break;
          case '-': changeZoom(-zoomStep); break;
          default: return;
        }
      } else if (!e.altKey && !e.shiftKey) {
        if (e.key === 'Escape') {
          if (expanded) setExpanded(false);
          else if (before) setBefore(false);
          else if (view === 'placement') finishPlacement();
          else fitPhoto();
        } else if (e.key.toLowerCase() === 'f') setExpanded(v=>!v);
        else if (e.code === 'Backslash' && !selectPhoto) compare();
        else if (pixel && e.key.startsWith('Arrow') && !(e.target as HTMLElement).closest('.controls-panel')) {
          box.scrollBy(e.key === 'ArrowLeft' ? -48 : e.key === 'ArrowRight' ? 48 : 0,
            e.key === 'ArrowUp' ? -48 : e.key === 'ArrowDown' ? 48 : 0);
        } else return;
      } else return;
      e.preventDefault();
    }
    box.addEventListener('wheel',wheel,{passive:false});
    window.addEventListener('keydown',key,true);
    return () => { box.removeEventListener('wheel',wheel); window.removeEventListener('keydown',key,true); };
  }, [expanded,before,pixel,editing,locked,geometry,view,footerSelection]);
  const message = result?.capture.error || result?.warnings[0] || (result?.capture.footerOverflow && '글자나 로고가 프레임을 벗어납니다.');
  return <>
    <section className={selectPhoto ? 'viewer empty-workspace' : 'viewer'} data-expanded={expanded} aria-label="사진 미리보기">
      <div className="meta"><strong title={photo.name}>{photo.name}</strong>
        {!selectPhoto && <span className="refresh-note">새로고침하면 사진과 편집 이력이 사라집니다.</span>}
        {margin && output && <span className="matte-size" title="현재 구도를 유지하고 바깥 여백으로 비율을 맞춥니다.">{output.mode !== 'print' && output.width+':'+output.height+' · '}{margin}</span>}
        {!selectPhoto && <span>{photo.width+' × '+photo.height+' px'}</span>}
      </div>
      <div className="stage" ref={viewport} data-zoomed={pixel || zoom > 1} onDoubleClick={fitPhoto}
        onPointerDown={e => {
          if (e.button !== 0 || (!pixel && zoom <= 1) || (e.target as HTMLElement).closest('button')) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x:e.clientX+e.currentTarget.scrollLeft, y:e.clientY+e.currentTarget.scrollTop };
        }} onPointerMove={e => {
          if (!drag.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
          e.currentTarget.scrollLeft = drag.current.x - e.clientX;
          e.currentTarget.scrollTop = drag.current.y - e.clientY;
        }} onLostPointerCapture={() => { drag.current = undefined; }}>
        <div className="surface" style={panSpace}>
          <div className="picture" ref={picture} style={{ width, height, overflow:cropped?'hidden':undefined }} aria-busy={!fresh}>
            <div className="composed" hidden={original} style={cropped && geometry ? {
              position:'absolute',left:-width*cropped.x/cropped.width,top:-height*cropped.y/cropped.height,
              ...display,
            } : undefined}>
              <div className="render" ref={host}/>{!original && showPlacement && !locked && overlay()}
              {selectPhoto && !showPlacement && <div className="photo-invite" style={invite}>
                <button className="primary-button" onClick={selectPhoto} disabled={locked}><ImagePlus size={18}/>내 사진 선택</button>
                <span>JPG·PNG 파일을 여기에 놓으세요</span>
              </div>}
            </div>
            {original && <img src={photo.src} draggable="false" alt="원본" style={{imageRendering:pixel?'pixelated':undefined}}/>}
          </div>
        </div>
      </div>
      {(pixel || before) && <span className="view-badge">{pixel
        ? '1:1 · 사진만 · '+photo.width+' × '+photo.height : '원본 보기 · 프레임 숨김'}</span>}
      {(pixel || zoom > 1) && <span className="stage-corner">{pixel
        ? '원배율 고정 · 드래그·방향키로 이동 · Esc 맞춤' : '드래그로 이동 · 두 번 클릭해 맞춤'}</span>}
      {footerOpen && footer && <PreviewFrameDetail id="footer-detail" source={source} frame={geometry} footer={footer}
        raster={result?.raster} display={display} overlay={showPlacement && !locked ? overlay : undefined}/>}
      {!fresh && !original && <div role="status" className="pending-render"><LoaderCircle size={17} className="spin"/>미리보기 준비 중</div>}
      {fresh && message && !original && <div className="preview-notice" role="alert">{message}</div>}
      <div className="tools">
        <button aria-label="원본 보기" title="프레임 없는 원본 보기" aria-pressed={before} disabled={!!selectPhoto} onClick={compare}><Columns2/><span>원본 보기</span></button>
        <button aria-label={editing ? '배치 완료' : '위치 편집'} title={editing?'배치 완료':'글·로고 배치'} aria-pressed={editing} disabled={photo.edit.frame === 'none'}
          onClick={editing ? finishPlacement : () => changeView('placement')}><Move/><span>{editing ? '배치 완료' : '글·로고 배치'}</span></button>
        {footer && <button className="preview-frame-detail-toggle" aria-label={footerOpen?'하단 닫기':'하단 확대'} aria-pressed={footerOpen} aria-controls={footerOpen?'footer-detail':undefined} title={footerOpen?'하단 닫기':'하단 확대'}
          onClick={toggleFooter}><PanelBottom/><span>{footerOpen?'하단 닫기':'하단 확대'}</span></button>}
        {matte && <div className="preview-frame-views" role="group" aria-label="출력 매트 미리보기">
          <button aria-pressed={!inside} onClick={()=>{setInside(false);fitPhoto();}}>전체 보기</button>
          <button aria-pressed={inside} onClick={()=>{setInside(true);fitPhoto();}}>출력 영역</button>
        </div>}
        <div className="zoom">
          <button aria-label="축소" title="축소 (Ctrl+−)" aria-keyshortcuts="Control+-" disabled={pixel || zoom <= 1} onClick={() => changeZoom(-zoomStep)}><Minus/></button>
          <button title="화면에 맞추기 (Ctrl+0)" aria-label="화면에 맞추기" aria-keyshortcuts="Control+0" aria-description={pixel ? '사진 원배율' : zoomLabel} onClick={fitPhoto}>{zoomLabel}</button>
          <button aria-label="확대" title="확대 (Ctrl++)" aria-keyshortcuts="Control+Plus Control+=" disabled={pixel || zoom >= 4} onClick={() => changeZoom(zoomStep)}><Plus/></button>
          <button aria-label="원배율 1:1" aria-keyshortcuts="Control+1" title="사진만 원배율로 보기 (Ctrl+1)" aria-pressed={pixel} disabled={!!selectPhoto} onClick={inspect}>사진 1:1</button>
          <button title={expanded ? '작업실로 돌아가기' : '미리보기 확장'} aria-pressed={expanded}
            onClick={() => setExpanded(!expanded)}>{expanded ? <Maximize/> : <Expand/>}<span>{expanded?'도구 열기':'도구 숨김'}</span></button>
        </div>
      </div>
    </section>
    <Inspector view={view} setView={changeView} edit={photo.edit} photoSize={{width:photo.width,height:photo.height}}
      update={update} metadata={photo.metadata} preview={result?.capture}
      openExport={openExport} footerEditor={inspector}
      openFrameBatch={openBatch} openCaptureBatch={openCapture} />
  </>;
}
