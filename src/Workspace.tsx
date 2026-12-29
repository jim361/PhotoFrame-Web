import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Columns2, Expand, LoaderCircle, Maximize, Minus, Move, PanelBottom, Plus } from 'lucide-react';
import { Inspector } from './Inspector';
import PreviewFrameDetail from './PreviewFrameDetail';
import { frameFooterBounds, frameMatteBounds } from './previewFrameInspection';
import { usePreview } from './usePreview';
import { usePlacement } from './usePlacement';
import type { Photo } from './photos';
import type { FrameView } from './frame-ui/DesignControls';
import type { CaptureBatchRequest } from './frame-ui/captureValues';

type Point = {x:number; y:number};
export function Workspace({ logoRevision, photo, view, setView, update, openExport, openBatch, openCapture, locked }: {
  logoRevision: number; photo: Photo; view: FrameView; setView: (view: FrameView) => void; locked: boolean;
  update: (patch: Partial<Photo['edit']>) => void; openExport: () => void;
  openBatch?: () => void; openCapture: (request:CaptureBatchRequest) => void;
}) {
  const { host, source, result, fresh } = usePreview(photo, logoRevision);
  const [before, setBefore] = useState(false);
  const [pixel, setPixel] = useState(false);
  const [inside, setInside] = useState(false);
  const captureOpen = view === 'capture';
  const [footerOpen,setFooterOpen] = useState(captureOpen);
  const [moving, setMoving] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [expanded, setExpanded] = useState(false);
  const [scale, setScale] = useState(devicePixelRatio || 1);
  const [space, setSpace] = useState([0,0]);
  const viewport = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLDivElement>(null);
  const drag = useRef<Point>(undefined);
  const anchor = useRef<{pointer:Point; fraction:Point}>(undefined);
  const editing = moving && view === 'content' && photo.edit.frame !== 'none';
  useEffect(() => { if (view !== 'content') setMoving(false); }, [view]);
  const { inspector, overlay, clearSelection } = usePlacement(photo, update, result?.capture, fresh, editing);
  function editPosition(value: boolean) {
    setMoving(value);
    clearSelection();
    if (value) { setBefore(false); setExpanded(false); setPixel(false); setView('content'); }
  }
  const original = before || pixel;
  const geometry = result?.geometry;
  const output = photo.edit.frameOutput;
  const matte = !original && geometry && output ? frameMatteBounds(geometry) : undefined;
  const cropped = inside ? matte : undefined;
  const footer = !original && geometry && !['none','vertical-band'].includes(photo.edit.frame) ? frameFooterBounds(geometry) : undefined;
  const margin = matte && geometry && (geometry.width-matte.width > geometry.height-matte.height
    ? '좌우 여백 '+Math.round(100*(1-matte.width/geometry.width))+'%'
    : '상하 여백 '+Math.round(100*(1-matte.height/geometry.height))+'%');
  const {width:w,height:h} = cropped ?? (!original && geometry ? geometry : photo);
  const fit = Math.min(Math.max(1,space[0]-40)/w,Math.max(1,space[1]-32)/h);
  const width = pixel ? w/scale : Math.max(1,Math.round(w*fit*zoom));
  const height = pixel ? h/scale : Math.max(1,Math.round(h*fit*zoom));
  function fitPhoto() { setPixel(false); setZoom(1); }
  function inspect() { setMoving(false); setBefore(false); setPixel(v => !v); setZoom(1); }
  function compare() { setMoving(false); setPixel(false); setBefore(v => !v); }
  function changeZoom(step:number, pointer?:Point) {
    if (pixel) return;
    const area = viewport.current!.getBoundingClientRect(), rect = picture.current!.getBoundingClientRect();
    const at = pointer ?? {x:area.left+area.width/2,y:area.top+area.height/2};
    const next = Math.max(.5,Math.min(4,Math.round((zoom+step)*100)/100));
    if (next === zoom) return;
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
  useEffect(() => { setMoving(false); fitPhoto(); setBefore(false); }, [photo.edit.frame,photo.src]);
  useEffect(() => { setFooterOpen(captureOpen); }, [captureOpen]);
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
      if (!e.ctrlKey || e.altKey || e.shiftKey || e.buttons || !e.deltaY) return;
      e.preventDefault();
      const delta=e.deltaY*(e.deltaMode===1?18:e.deltaMode===2?box.clientHeight:1);
      const step=(delta<0?.25:-.25);
      changeZoom(step,{x:e.clientX,y:e.clientY});
    }
    function key(e: KeyboardEvent) {
      if (e.isComposing || e.defaultPrevented || document.querySelector('dialog[open]') ||
          (e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable]')) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        switch(e.key) {
          case '0': fitPhoto(); break;
          case '1': inspect(); break;
          case '+': case '=': changeZoom(.25); break;
          case '-': changeZoom(-.25); break;
          default: return;
        }
      } else if (!e.altKey && !e.shiftKey) {
        if (e.key === 'Escape') {
          if (expanded) setExpanded(false);
          else if (before) setBefore(false);
          else if (editing) setMoving(false);
          else fitPhoto();
        } else if (e.key.toLowerCase() === 'f') setExpanded(v=>!v);
        else if (e.code === 'Backslash') compare();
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
  }, [expanded,before,pixel,editing,locked,zoom]);
  const message = result?.capture.error || result?.warnings[0] || (result?.capture.footerOverflow && '글자나 로고가 프레임을 벗어납니다.');
  return <>
    <section className="viewer" data-expanded={expanded} aria-label="사진 미리보기">
      <div className="meta"><strong title={photo.name}>{photo.name}</strong>
        {photo.sample && <a target="_blank" rel="noreferrer" href="https://commons.wikimedia.org/wiki/File:Fronalpstock_big.jpg">Hannes Röst · CC BY-SA 3.0</a>}
        {!photo.sample && <span className="refresh-note">새로고침하면 사진과 편집 이력이 사라집니다.</span>}
        {margin && output && <span className="matte-size">{output.mode !== 'print' && output.width+':'+output.height+' · '}{margin}</span>}
        <span>{photo.width} × {photo.height} px</span>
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
        <div className="surface">
          <div className="picture" ref={picture} style={{ width, height, overflow:cropped?'hidden':undefined }} aria-busy={!fresh}>
            <div className="composed" hidden={original} style={cropped && geometry ? {
              position:'absolute',left:-width*cropped.x/cropped.width,top:-height*cropped.y/cropped.height,
              width:width*geometry.width/cropped.width,height:height*geometry.height/cropped.height,
            } : undefined}>
              <div className="render" ref={host}/>{!original && overlay}
            </div>
            {original && <img src={photo.src} draggable="false" alt="원본" style={{imageRendering:pixel?'pixelated':undefined}}/>}
          </div>
        </div>
      </div>
      {footerOpen && footer && <PreviewFrameDetail id="footer-detail" source={source} frame={geometry} footer={footer} fittedWidth={w*fit}/>}
      {!fresh && !original && <div role="status" className="pending-render"><LoaderCircle size={17} className="spin"/>미리보기 준비 중</div>}
      {fresh && message && !original && <div className="preview-notice" role="alert">{message}</div>}
      <div className="tools">
        <button aria-label="원본 보기" title="프레임 없는 원본 보기" aria-pressed={before} onClick={compare}><Columns2/><span>원본 보기</span></button>
        <button aria-label={editing ? '배치 완료' : '위치 편집'} title="글·로고 배치" aria-pressed={editing} disabled={photo.edit.frame === 'none'}
          onClick={() => editPosition(!editing)}><Move/><span>{editing ? '배치 완료' : '글·로고 배치'}</span></button>
        {footer && <button className="preview-frame-detail-toggle" aria-pressed={footerOpen} aria-controls={footerOpen?'footer-detail':undefined}
          onClick={()=>setFooterOpen(!footerOpen)}><PanelBottom/>{footerOpen?'하단 닫기':'하단 확대'}</button>}
        {matte && <div className="preview-frame-views" role="group" aria-label="출력 매트 미리보기">
          <button aria-pressed={!inside} onClick={()=>{setInside(false);fitPhoto();}}>전체 보기</button>
          <button aria-pressed={inside} onClick={()=>{setInside(true);fitPhoto();}}>인화 영역</button>
        </div>}
        <div className="zoom">
          <button aria-label="축소" disabled={pixel || zoom <= (.5)} onClick={() => changeZoom(-.25)}><Minus/></button>
          <button title="화면에 맞추기 (Ctrl+0)" aria-label="화면에 맞추기" onClick={fitPhoto}>{zoom === 1 ? '맞춤' : '×'+zoom}</button>
          <button aria-label="확대" disabled={pixel || zoom >= 4} onClick={() => changeZoom(.25)}><Plus/></button>
          <button aria-label="원배율 1:1" title="사진만 원배율로 보기 (Ctrl+1)" aria-pressed={pixel} onClick={inspect}>사진 1:1</button>
          <button title={expanded ? '작업실로 돌아가기' : '미리보기 확장'} aria-pressed={expanded}
            onClick={() => setExpanded(!expanded)}>{expanded ? <Maximize/> : <Expand/>}<span>{expanded?'도구 열기':'도구 숨김'}</span></button>
        </div>
      </div>
    </section>
    <Inspector view={view} setView={setView} edit={photo.edit} photoSize={{width:photo.width,height:photo.height}}
      update={update} metadata={photo.metadata} preview={result?.capture}
      openExport={openExport} footerEditor={inspector}
      openFooterEditor={photo.edit.frame !== 'none' ? () => editPosition(true) : undefined}
      closeFooterEditor={() => editPosition(false)} openFrameBatch={openBatch} openCaptureBatch={openCapture} />
  </>;
}
