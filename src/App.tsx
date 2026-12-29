import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { CircleHelp, Download, ImagePlus, Images, LayoutGrid, LoaderCircle, Plus, Redo2, ShieldCheck, Undo2, X } from 'lucide-react';
import { initialEdit, inspectFile } from './editor';
import { Workspace } from './Workspace';
import { Gallery } from './Gallery';
import { HelpDialog, AppliedFrames } from './WorkspaceDialogs';
import { revealFrameControl } from './FrameControls';
import { PhotoLoading } from './Loading';
import type { ImportProgress } from './Loading';
import { reduce, retainedPhotos, session } from './session';
import { release } from './photos';
import type { Photo } from './photos';
import type { FrameView } from './frame-ui/DesignControls';
import CaptureBatchDialog from './frame-ui/CaptureBatchDialog';
import { hasCaptureValues, missingCaptureValues, patchCaptureValues } from './frame-ui/captureValues';
import type { CaptureBatchRequest } from './frame-ui/captureValues';
import { ExportDialog } from './Export';
import { finishFrameInputForSave } from './frame-ui/useFrameTextInput';
import { BatchDialog } from './BatchDialog';
import { PrintViewer } from './PrintViewer';
import { prints, printPatch } from './examples';
import sampleImage from './fronalpstock.jpg';

const sample: Photo = {
  id: 'demo', name:'Fronalpstock.jpg', src:sampleImage, thumbnail:sampleImage, width:1280, height:575,
  sample:true, edit:{ ...initialEdit, frameWidth: 5, caption:'S W I S S   A L P S', captionSize:120,
    frameDesign:{ layoutRevision:1, footerHeights:{ white:11 },
      slotStyles:{ caption:{ weight:400 } }, regionPositions:{ white:{ caption:{ x:.5, y:.5 } } } } },
};
type Modal = 'examples' | 'export' | 'batch' | 'gallery' | 'help' | 'applied' | CaptureBatchRequest;

export default function App({ logoRevision }: { logoRevision: number }) {
  const [print, setPrint] = useState(0);
  const applyOnOpen = useRef<number | undefined>(undefined);
  const [state, dispatch] = useReducer(reduce, [sample], photos => session(photos));
  const { photos, selected, back, forward } = state;
  const photo = photos.find(item => item.id === selected)!;
  const [view, setView] = useState<FrameView>('shape');
  const [modal, setModal] = useState<Modal>();
  const [sampleOpen, setSampleOpen] = useState(false);
  const empty = photo.sample && !sampleOpen;
  const [marked, setMarked] = useState<string[]>([]);
  const ids = marked.filter(id => photos.some(p => p.id === id));
  const [action, setAction] = useState<{previous: Photo[]; targets?: string[]; text:string}>();
  const lastChange = action?.previous === back.at(-1)?.photos ? action : undefined;
  const [progress, setProgress] = useState<ImportProgress>();
  const busy = !!progress && progress.phase !== 'done';
  const importing = useRef(false);
  const [notice, setNotice] = useState('');
  const canRestore = lastChange && lastChange.text === notice;
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const load = () => {
    applyOnOpen.current = undefined;
    input.current?.click();
  };
  function showPrint(index: number) {
    const frame = prints[index].style.frame;
    setView(frame === 'magazine' || frame === 'vertical-band' ? 'content' : frame === 'split-signature' ? 'capture' : 'shape');
  }
  const kept = useRef(new Map<string,Photo>());
  useEffect(() => {
    const live = retainedPhotos(state);
    for (const [src,item] of kept.current) if (!live.has(src)) release(item);
    kept.current = live;
  }, [state]);
  useEffect(() => () => { kept.current.forEach(release); }, []);
  useEffect(() => {
    const list = strip.current;
    if (!list) return;
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.shiftKey || e.deltaX || !e.deltaY || list.scrollWidth <= list.clientWidth) return;
      e.preventDefault();
      list.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? list.clientWidth : 1);
    };
    list.addEventListener('wheel',wheel,{passive:false});
    return () => list.removeEventListener('wheel',wheel);
  }, [empty]);
  const close = () => setModal(undefined);
  const locked = busy || !!modal;
  async function openExport() {
    if (locked || empty) return;
    const result = await finishFrameInputForSave(document.activeElement);
    // A pointer click moves focus to the export button before this handler runs.
    const invalid = document.querySelector<HTMLInputElement>('.frame-workspace input[data-frame-draft="invalid"]');
    if (result !== 'ready' || invalid) {
      revealFrameControl(invalid, setView);
      setNotice('편집 중인 값을 확인해 주세요.');
      return;
    }
    if (document.querySelector('[data-output-pending]')) {
      setView('output');
      setNotice('출력 규격을 적용하거나 변경을 취소한 뒤 내보내세요.');
      return;
    }
    setNotice('');
    setModal('export');
  }

  useEffect(() => {
    // The final stroke never delays the editor or a subsequent import.
    if (progress?.phase !== 'done') return;
    const handle = window.setTimeout(() => setProgress(undefined), 440);
    return () => window.clearTimeout(handle);
  }, [progress]);
  useEffect(() => {
    if (!notice || modal === 'applied') return;
    const handle = window.setTimeout(() => setNotice(''), 6500);
    return () => window.clearTimeout(handle);
  }, [notice,modal]);
  useEffect(() => {
    if (action && !lastChange) {
      setNotice(text => text === action.text ? '' : text);
      setAction(undefined);
    }
  }, [action,lastChange]);
  useLayoutEffect(() => {
    strip.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline:'nearest' });
  }, [selected]);

  useEffect(() => {
    function shortcuts(e: KeyboardEvent) {
      if (locked || e.defaultPrevented || e.isComposing) return;
      if (e.key === 'F1') { e.preventDefault(); setModal('help'); return; }
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 's' || (e.shiftKey && e.key.toLowerCase() === 'e'))) { e.preventDefault(); void openExport(); return; }
      if ((e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable]')) return;
      if (e.ctrlKey || e.metaKey) {
        switch (e.key.toLowerCase()) {
          case 'z': e.preventDefault(); dispatch({ type:e.shiftKey ? 'redo' : 'undo' }); break;
          case 'y': e.preventDefault(); dispatch({ type:'redo' }); break;
          case 'o': e.preventDefault(); load(); break;
        }
      } else if (['ArrowLeft','ArrowRight'].includes(e.key) && !(e.target as HTMLElement).closest('.controls-panel,.frame-footer-overlay')) {
        const next = photos[photos.indexOf(photo) + (e.key === 'ArrowRight' ? 1 : -1)];
        if (next) { e.preventDefault(); dispatch({ type: 'select', id: next.id }); }
      }
    }
    window.addEventListener('keydown',shortcuts);
    return () => window.removeEventListener('keydown',shortcuts);
  }, [locked, photos, photo, empty]);

  async function addFiles(files: File[], layout?: number) {
    if (!files.length || modal || importing.current) return;
    importing.current = true;
    const initial = photo.sample;
    setNotice('');
    const added: Photo[] = [], skipped: string[] = [];
    try {
      for (const file of files) {
        setProgress({ phase:initial ? 'initial' : 'add', completed:added.length, total:files.length });
        try {
          const details = await inspectFile(file);
          added.push({ ...details, id:crypto.randomUUID(), name:file.name, src:URL.createObjectURL(file), edit:layout === undefined ? {...initialEdit} : {...initialEdit, ...printPatch(layout,initialEdit)} });
        } catch (e) { skipped.push(file.name+' · '+(e instanceof Error ? e.message : '이미지를 읽을 수 없습니다.')); }
      }
      if (added.length) {
        dispatch({ type:'add', photos:added });
        setSampleOpen(false);
        if (layout === undefined) setView('shape');
        else showPrint(layout);
      }
      setNotice(skipped.length ? (skipped.length > 1 ? skipped.length+'장 건너뜀 · ' : '')+skipped[0] : '');
    } finally {
      importing.current = false;
      setProgress(initial && added.length === files.length
        ? { phase:'done', completed:added.length, total:files.length } : undefined);
    }
  }

  function remove(item: Photo) {
    dispatch({ type:'remove', id:item.id, fallback:sample });
    const text = item.name+' 사진을 작업에서 뺐습니다.';
    setAction({ previous:photos, text });
    setNotice(text);
    if (photos.length === 1) setView('shape');
  }

  function applyBatch(items: Photo[], targets: string[], capture = false) {
    const changed = items.filter((item,i) => targets.includes(item.id) &&
      JSON.stringify(item.edit) !== JSON.stringify(photos[i].edit)).map(item => item.id);
    const label = capture ? '촬영 정보' : '프레임';
    if (!changed.length) { setNotice('변경할 '+label+' 설정이 없습니다.'); return; }
    dispatch({type:'batch',photos:items});
    const text = changed.length+'장에 '+label+(capture ? '를' : '을')+' 적용했습니다.';
    setAction({previous:photos,targets:changed,text});
    setNotice(text);
  }

  return <div className="app" onDragOver={e => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    if (!locked) setDragging(true);
  }} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false); }}
    onDrop={e => { e.preventDefault(); setDragging(false); void addFiles(Array.from(e.dataTransfer.files)); }}>
    <input ref={input} type="file" multiple hidden aria-label="사진 파일" accept=".jpg,.jpeg,.png,image/jpeg,image/png"
      onChange={e => { const files = Array.from(e.target.files ?? []); e.target.value = ''; void addFiles(files, applyOnOpen.current); applyOnOpen.current = undefined; }} />
    <header className="topbar">
      <h1><span className="mark" aria-hidden="true"/>PhotoFrame <span>Web</span></h1>
      <button className="secondary-button add-file" disabled={locked} onClick={load}>
        {busy ? <LoaderCircle className="spin"/> : <ImagePlus/>}{empty || photo.sample ? '사진 열기' : '사진 추가'}</button>
      {!empty && <button className="examples-trigger" aria-label="프레임 예시" title="프레임 예시" disabled={locked} onClick={() => setModal('examples')}>
        <Images/><span>프레임 예시</span>
      </button>}
      <div className="history">
        <button title="실행 취소 (Ctrl+Z)" aria-label="실행 취소" disabled={!back.length || locked} onClick={() => dispatch({ type:'undo' })}><Undo2/></button>
        <button title="다시 실행 (Ctrl+Y)" aria-label="다시 실행" disabled={!forward.length || locked} onClick={() => dispatch({ type:'redo' })}><Redo2/></button>
      </div>
      <div className="privacy" title="사진은 외부로 전송되지 않습니다. 저장한 스타일과 촬영 정보 프리셋은 이 브라우저에 남습니다.">
        <ShieldCheck size={15}/>{photo.sample ? '사진은 이 기기에서만 처리됩니다' : '기기 내 처리'}
      </div>
      <button className="help-trigger" aria-label="작업실 도움말" title="작업실 도움말 (F1)" disabled={locked} onClick={() => setModal('help')}><CircleHelp/>F1</button>
      <button className="primary-button" aria-label="내보내기" title="내보내기 (Ctrl+Shift+E)" disabled={locked || !!empty} onClick={openExport}>
        <span className="export-idle"><Download/>{ids.length ? '선택 '+ids.length+'장 내보내기' : '내보내기'}</span>
        <span className="export-running"><LoaderCircle className="spin"/>내보내는 중</span>
      </button>
    </header>
    <main className="work" inert={busy}>
      {empty ? <PrintViewer index={print} select={setPrint} sample={() => setSampleOpen(true)}
        apply={() => { applyOnOpen.current = print; input.current?.click(); }} /> : <>
      <Workspace logoRevision={logoRevision} locked={locked} key={photo.id} photo={photo} view={view} setView={setView}
        update={patch => dispatch({ type:'patch', id:photo.id, patch })}
        openExport={openExport} openBatch={photos.length > 1 ? () => setModal('batch') : undefined}
        openCapture={setModal} />
      <div className="strip" role="group" aria-label="사진 목록">
        {!photo.sample && <button className="counter" aria-label="사진 모아보기" title="사진 모아보기" onClick={() => setModal('gallery')}>
          <span><LayoutGrid size={15}/> 모아보기</span><strong>{ids.length ? ids.length+'장 선택' : String(photos.indexOf(photo)+1).padStart(2,'0')+' / '+photos.length}</strong></button>}
        <div className="strip-list" ref={strip}>
        {photos.map((item,i) => <div className="strip-item" data-marked={ids.includes(item.id)} key={item.id}>
          <button className="thumb" aria-label={item.name} aria-pressed={item === photo} title={item.name}
            onClick={() => dispatch({type:'select',id:item.id})}>
            <img src={item.thumbnail} alt=""/><span>{item.sample ? '샘플' : String(i+1).padStart(2,'0')}</span></button>
          {!item.sample && <button className="remove" aria-label={item.name+' 목록에서 빼기'} title="목록에서 빼기" onClick={() => remove(item)}><X size={14}/></button>}
        </div>)}
        <button className="add-tile" aria-label="목록에 사진 추가" onClick={load}><Plus size={21}/></button>
        </div>
        {photo.sample && <span className="drop-note">JPG 또는 PNG 사진을 여기에 끌어다 놓으세요.</span>}
      </div>
    </>}
    </main>
    {dragging && <div className="drop-hint"><ImagePlus size={36}/>사진을 놓아 추가하세요</div>}
    {progress && <PhotoLoading {...progress}/>}
    {notice && <div className="toast" role="status">{notice}
      {canRestore && lastChange.targets && <button onClick={() => setModal('applied')}>적용한 {lastChange.targets.length}장 미리보기</button>}
      {canRestore && <button onClick={() => dispatch({type:'undo'})}>{lastChange.targets ? '적용 되돌리기' : '되돌리기'}</button>}
      <button aria-label="알림 닫기" onClick={() => setNotice('')}><X size={16}/></button></div>}
    {modal === 'examples' && <PrintViewer index={print} select={setPrint} close={close} apply={() => {
      dispatch({ type:'patch', id:photo.id, patch:printPatch(print,photo.edit) });
      showPrint(print);
      close();
    }}/>}
    {modal === 'help' && <HelpDialog close={close}/>}
    {modal === 'gallery' && <Gallery current={photo} photos={photos} ids={ids} select={setMarked}
      focusPhoto={id => dispatch({type:'select',id})} close={close}/>}
    {modal === 'applied' && <AppliedFrames photos={photos.filter(item => action?.targets?.includes(item.id))} close={close}/>}
    {modal === 'export' && <ExportDialog current={photo} photos={photos} initialIds={ids} changedIds={lastChange?.targets} close={close}/>}
    {modal === 'batch' && <BatchDialog current={photo} photos={photos} initialIds={ids} close={close} apply={applyBatch}/>}
    {modal && typeof modal === 'object' && <CaptureBatchDialog initialPhotoIds={ids} currentId={selected} request={modal} photos={photos} close={close}
      listImage={src => photos.find(item => item.src === src)?.thumbnail ?? src}
      apply={(ids, values, show, fill) => {
        applyBatch(photos.map(item => {
          if (!ids.includes(item.id)) return item;
          const fields = fill ? missingCaptureValues(item.edit,item.metadata,values) : values;
          return hasCaptureValues(fields) ? { ...item, edit:{ ...item.edit, ...patchCaptureValues(item.edit,fields,show) } } : item;
        }),ids,true);
        close();
      }}/>}
  </div>;
}
