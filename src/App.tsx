import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { CircleHelp, Download, ImagePlus, LayoutGrid, LoaderCircle, Plus, Redo2, ShieldCheck, Undo2, X } from 'lucide-react';
import { inspectFile } from './editor';
import { Workspace, blankPreview } from './Workspace';
import { Gallery } from './Gallery';
import { HelpDialog } from './WorkspaceDialogs';
import { revealFrameControl } from './FrameControls';
import { PhotoLoading } from './Loading';
import type { ImportProgress } from './Loading';
import { OutputDraftContext, type OutputDraft } from './frame-ui/OutputControls';
import { SessionProtection } from './SessionProtection';
import './test-workspace.css';
import { reduce, retainedPhotos, session, withSource } from './session';
import { release } from './photos';
import type { Photo } from './photos';
import type { FrameView } from './frame-ui/DesignControls';
import CaptureBatchDialog from './frame-ui/CaptureBatchDialog';
import { hasCaptureValues, missingCaptureValues, patchCaptureValues } from './frame-ui/captureValues';
import type { CaptureBatchRequest } from './frame-ui/captureValues';
import { ExportDialog, type BatchSummary } from './Export';
import { finishFrameInputForSave } from './frame-ui/useFrameTextInput';
import { BatchDialog } from './BatchDialog';
import { newPhotoEdit } from './frameDefaults';

type ExportMode = 'export' | 'galleryExport' | 'applied';
type Modal = ExportMode | 'batch' | 'gallery' | 'help' | CaptureBatchRequest;

export default function App({ logoRevision }: { logoRevision: number }) {
  const [state, dispatch] = useReducer(reduce, undefined, () => session());
  const { photos, selected, back, forward } = state;
  const photo = photos.find(item => item.id === selected);
  const [view, setView] = useState<FrameView>('shape');
  const [modal, setModal] = useState<Modal>();
  const empty = !photo;
  const preview = useMemo(() => photo ?? blankPreview(state.draft ?? newPhotoEdit()), [photo, state.draft]);
  const slot = photo?.id ?? 'blank';
  const [drafts, setDrafts] = useState(new Map<string, OutputDraft>());
  const pendingIds = photos.filter(p => drafts.has(p.id) && drafts.get(p.id)?.value === p.edit.frameOutput).map(p => p.id);
  const pending = pendingIds.length > 0 || (empty && drafts.has(slot));
  function changeDraft(next?: OutputDraft) {
    setDrafts(previous => {
      const map = new Map(previous);
      if (next) map.set(slot, next); else map.delete(slot);
      return map;
    });
  }
  const [marked, setMarked] = useState<string[]>([]);
  const ids = marked.filter(id => photos.some(p => p.id === id));
  const chosenNames = photos.filter(p => ids.includes(p.id)).map(p => p.name);
  const selectionLabel = photo && chosenNames.length ? '현재 ' + photo.name + ' · 저장 대상 ' +
    chosenNames.slice(0, 4).join(', ') + (chosenNames.length > 4 ? ' 외 ' + (chosenNames.length - 4) + '장' : '') : '사진 모아보기';
  const [action, setAction] = useState<{previous: Photo[]; text:string}>();
  const lastChange = action?.previous === back.at(-1)?.photos ? action : undefined;
  const [batch, setBatch] = useState<BatchSummary & { photos: Photo[] }>();
  const activeBatch = batch?.photos === photos ? batch : undefined;
  const matchingBatch = activeBatch && activeBatch.targets.every(id => ids.includes(id)) &&
    ids.every(id => id === activeBatch.sourceId || activeBatch.targets.includes(id)) ? activeBatch : undefined;
  const [progress, setProgress] = useState<ImportProgress>();
  const busy = !!progress && progress.phase !== 'done';
  const importing = useRef(false);
  const [notice, setNotice] = useState('');
  const [readingNotice, setReadingNotice] = useState(false);
  const canRestore = lastChange && lastChange.text === notice;
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const load = () => input.current?.click();
  const kept = useRef(new Map<string,Photo>());
  useEffect(() => {
    const live = retainedPhotos(state);
    for (const [src,item] of kept.current) if (!live.has(src)) release(item);
    kept.current = live;
    setDrafts(previous => {
      if (!previous.size) return previous;
      const reachable = new Set([state, ...state.back, ...state.forward].flatMap(entry => entry.photos.map(photo => photo.id)));
      const remaining = new Map(previous);
      for (const [id, draft] of previous) {
        const target = photos.find(p => p.id === id);
        if (id === 'blank' ? photos.length || draft.value !== state.draft?.frameOutput
            : !reachable.has(id) || (target && target.edit.frameOutput !== draft.value)) remaining.delete(id);
      }
      return remaining.size === previous.size ? previous : remaining;
    });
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
  function resolveDraft(ids: string[]) {
    const id = ids.find(id => pendingIds.includes(id) || (id === 'blank' && drafts.has(id)));
    if (!id) return false;
    close();
    if (id !== slot) dispatch({ type: 'select', id });
    setView('output');
    setNotice('출력 규격을 적용하거나 변경을 취소하세요.');
    return true;
  }
  async function requestExport(destination: ExportMode) {
    if (busy || empty || (destination === 'galleryExport' ? modal !== 'gallery' : !!modal)) return;
    if (destination === 'applied' && !activeBatch?.changed.length) return;
    const result = await finishFrameInputForSave(document.activeElement);
    // A pointer click moves focus to the export button before this handler runs.
    const invalid = document.querySelector<HTMLInputElement>('.frame-workspace input[data-frame-draft="invalid"]');
    if (result !== 'ready' || invalid) {
      close();
      revealFrameControl(invalid, setView);
      setNotice('편집 중인 값을 확인해 주세요.');
      return;
    }
    if (resolveDraft(destination === 'applied' ? activeBatch?.changed ?? [] : ids.length ? ids : [slot])) return;
    if ((destination === 'applied' ? activeBatch?.changed.includes(slot) : !ids.length || ids.includes(slot)) && document.querySelector('[data-output-pending]')) {
      close();
      setView('output');
      setNotice('출력 규격을 적용하거나 변경을 취소하세요.');
      return;
    }
    if (destination !== 'applied') setNotice('');
    setModal(destination);
  }
  function travel(type: 'undo' | 'redo') {
    const target = (type === 'undo' ? back : forward).at(-1);
    if (!target) return;
    const affected = pendingIds.filter(id => {
      const next = target.photos.find(p => p.id === id);
      return next && next.edit.frameOutput !== drafts.get(id)?.value;
    });
    if (empty && drafts.has(slot) && target.draft?.frameOutput !== drafts.get(slot)?.value) affected.push(slot);
    if (!resolveDraft(affected)) dispatch({ type });
  }

  function downloadRequested(text: string) {
    // Downloading a batch leaves its edit history intact. Keep the same undo action with the new notice.
    if (modal === 'applied' && lastChange && activeBatch) setAction({ ...lastChange, text });
    setNotice(text);
  }
  const openExport = () => requestExport('export');
  const exporting = modal === 'export' || modal === 'galleryExport' || modal === 'applied';
  useEffect(() => {
    if (batch && batch.photos !== photos) setBatch(undefined);
  }, [batch, photos]);

  useEffect(() => {
    // The final stroke never delays the editor or a subsequent import.
    if (progress?.phase !== 'done') return;
    const handle = window.setTimeout(() => setProgress(undefined), 440);
    return () => window.clearTimeout(handle);
  }, [progress]);
  useEffect(() => {
    if (!notice || modal || readingNotice) return;
    const handle = window.setTimeout(() => setNotice(''), /^\d+장을 열었습니다\.$/.test(notice) ? 2600 : 6500);
    return () => window.clearTimeout(handle);
  }, [notice,modal,readingNotice]);
  useEffect(() => { if (!notice || modal) setReadingNotice(false); }, [notice, modal]);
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
          case 'z': e.preventDefault(); travel(e.shiftKey ? 'redo' : 'undo'); break;
          case 'y': e.preventDefault(); travel('redo'); break;
          case 'o': e.preventDefault(); load(); break;
        }
      } else if (photo && ['ArrowLeft','ArrowRight'].includes(e.key) && !(e.target as HTMLElement).closest('.controls-panel,.frame-footer-overlay')) {
        const next = photos[photos.indexOf(photo) + (e.key === 'ArrowRight' ? 1 : -1)];
        if (next) { e.preventDefault(); dispatch({ type: 'select', id: next.id }); }
      }
    }
    window.addEventListener('keydown',shortcuts);
    return () => window.removeEventListener('keydown',shortcuts);
  }, [locked, photos, photo, empty, drafts, marked, activeBatch, back, forward]);

  async function addFiles(files: File[]) {
    if (!files.length || importing.current || modal) return;
    if (empty && resolveDraft([slot])) return;
    importing.current = true;
    const initial = empty;
    setNotice('');
    const added: Photo[] = [], skipped: string[] = [];
    try {
      for (const file of files) {
        setProgress({ phase:initial ? 'initial' : 'add', completed:added.length + skipped.length, total:files.length });
        try {
          const details = await inspectFile(file);
          const edit = newPhotoEdit();
          added.push(withSource({ ...details, id:crypto.randomUUID(), name:file.name, src:URL.createObjectURL(file), edit },file));
        } catch (e) { skipped.push(file.name+' · '+(e instanceof Error ? e.message : '이미지를 읽을 수 없습니다.')); }
      }
      if (added.length) {
        dispatch({ type:'add', photos:added });
        if (!initial) setView('shape');
      }
      const opened = added.length ? added.length+'장을 열었습니다.' : '';
      const errors = skipped.length ? skipped.length+'장 건너뜀 · '+skipped[0] : '';
      setNotice([opened, errors].filter(Boolean).join(' '));
    } finally {
      importing.current = false;
      setProgress(initial && added.length === files.length
        ? { phase:'done', completed:added.length, total:files.length } : undefined);
    }
  }

  function remove(item: Photo) {
    dispatch({ type:'remove', id:item.id });
    const text = item.name+' 사진을 작업에서 뺐습니다.';
    setAction({ previous:photos, text });
    setNotice(text);
    if (photos.length === 1) setView('shape');
  }

  function applyBatch(items: Photo[], targets: string[], options:
    { kind: 'frame'; roll: boolean; place: boolean; output: boolean } |
    { kind: 'capture'; scope: CaptureBatchRequest['scope']; fill: boolean }) {
    if (options.kind === 'frame' && options.output && resolveDraft(targets)) return;
    // A style can replace matte colors even when size copying is off. Keep an unfinished output edit intact.
    if (options.kind === 'frame' && !options.output && pendingIds.length) {
      items = items.map((item, i) => pendingIds.includes(item.id) && targets.includes(item.id) && item.edit.frameOutput !== photos[i].edit.frameOutput
        ? { ...item, edit: { ...item.edit, frameOutput: photos[i].edit.frameOutput } } : item);
    }
    const changed = items.filter((item,i) => item !== photos[i] && targets.includes(item.id) &&
      JSON.stringify(item.edit) !== JSON.stringify(photos[i].edit)).map(item => item.id);
    const frame = options.kind === 'frame';
    const preserveSource = frame || options.scope === 'roll';
    if (changed.length && (frame || options.scope !== 'current')) {
      setMarked(preserveSource && selected && ids.includes(selected) ? [selected, ...targets] : targets);
    }
    setBatch({ photos: changed.length ? items : photos, sourceId: frame ? selected : undefined, targets, changed });
    if (!changed.length) {
      setAction(undefined);
      setNotice(frame
        ? options.roll || options.place || options.output ? '선택한 사진에 이미 같은 설정이 적용되어 있습니다.' : '선택한 사진에 이미 같은 프레임 모양이 적용되어 있습니다.'
        : options.fill ? '선택한 사진에 채울 수 있는 빈 항목이 없습니다.' : '선택한 사진에 이미 같은 촬영 정보가 적용되어 있습니다.');
      return;
    }
    dispatch({ type:'batch', photos:items, focusId: frame ? changed[0] : undefined });
    const label = !frame ? '촬영 정보' : ['프레임 모양', options.output && '출력 규격', options.roll && '촬영 정보·작가명',
      options.place && '지명·제목·부제목'].filter(Boolean).join(' · ');
    const text = changed.length+'장 적용 완료 · '+label;
    setAction({previous:photos,text});
    setNotice(text);
  }

  return <SessionProtection state={state} dispatch={dispatch} pending={pending}>
  <div className="app" onDragOver={e => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    if (!locked) setDragging(true);
  }} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false); }}
    onDrop={e => { e.preventDefault(); setDragging(false); void addFiles(Array.from(e.dataTransfer.files)); }}>
    <input ref={input} type="file" multiple hidden aria-label="사진 파일" accept=".jpg,.jpeg,.png,image/jpeg,image/png"
      onChange={e => { const files = Array.from(e.target.files ?? []); e.target.value = ''; void addFiles(files); }} />
    <header className="topbar">
      <h1><span className="mark" aria-hidden="true"/>PhotoFrame <span>Web</span></h1>
      <button className="secondary-button add-file" disabled={locked} onClick={load}>
        {busy ? <LoaderCircle className="spin"/> : <ImagePlus/>}{empty ? '사진 열기' : '사진 추가'}</button>
      <div className="history">
        <button title="실행 취소 (Ctrl+Z)" aria-label="실행 취소" disabled={!back.length || locked} onClick={() => travel('undo')}><Undo2/></button>
        <button title="다시 실행 (Ctrl+Y)" aria-label="다시 실행" disabled={!forward.length || locked} onClick={() => travel('redo')}><Redo2/></button>
      </div>
      <div className="privacy" title="사진은 외부로 전송되지 않습니다. 스타일과 프리셋은 이 브라우저에 저장됩니다.">
        <ShieldCheck size={15}/>기기 내 처리
      </div>
      <button className="help-trigger" aria-label="작업실 도움말" title="작업실 도움말 (F1)" disabled={locked} onClick={() => setModal('help')}><CircleHelp/>F1</button>
      <button className="primary-button" aria-label="내보내기" title="내보내기 (Ctrl+Shift+E)" disabled={locked || empty} onClick={openExport}>
        <span className="export-idle"><Download/>{ids.length ? '선택 '+ids.length+'장 내보내기' : '내보내기'}</span>
        <span className="export-running"><LoaderCircle className="spin"/>내보내는 중</span>
      </button>
    </header>
    <main className="work" inert={busy}>
      <OutputDraftContext.Provider value={{draft:drafts.get(slot), change:changeDraft}}>
      <Workspace logoRevision={logoRevision} locked={locked} key={photo?.id ?? 'blank'} photo={preview} view={view} setView={setView}
        selectPhoto={empty ? load : undefined}
        update={patch => dispatch(photo ? { type:'patch', id:photo.id, patch } : { type:'draft', patch })}
        openExport={empty ? undefined : openExport} openBatch={photos.length > 1 ? () => setModal('batch') : undefined}
        openCapture={photo ? setModal : request => dispatch({ type:'draft', patch:patchCaptureValues(preview.edit,request.values,'keep') })} />
      </OutputDraftContext.Provider>
      <div className="strip" role="group" aria-label="사진 목록">
        <button className="counter" disabled={empty} aria-label="사진 모아보기" aria-describedby="strip-index" title={selectionLabel} onClick={() => setModal('gallery')}>
          <span><LayoutGrid size={15}/> 모아보기</span>
          <span id="strip-index" aria-live="polite">
            <strong>{empty ? '0장' : String(photos.indexOf(photo)+1).padStart(2,'0')+' / '+photos.length}</strong>
            {!!ids.length && <><small>{ids.length}장 선택</small><small>현재 {selected && ids.includes(selected) ? '포함' : '제외'}</small></>}
          </span>
        </button>
        <div className="strip-list" ref={strip}>
        {empty && <span className="strip-empty">{state.draft || pending ? '새로고침하면 이 탭의 편집이 사라집니다.' : '처음 여는 사진에는 같은 배치가 적용됩니다.'}</span>}
        {photos.map((item,i) => <div className="strip-item" data-marked={ids.includes(item.id)} key={item.id}>
          <button className="thumb" aria-label={item.name} aria-pressed={item === photo} title={item.name}
            onClick={() => dispatch({type:'select',id:item.id})}>
            <img src={item.thumbnail} alt=""/>{pendingIds.includes(item.id) && <small className="pending-size">규격 미적용</small>}<span>{String(i+1).padStart(2,'0')}</span></button>
          <button className="remove" aria-label={item.name+' 목록에서 빼기'} title="목록에서 빼기" onClick={() => remove(item)}><X size={14}/></button>
        </div>)}
        <button className="add-tile" aria-label="목록에 사진 추가" onClick={load}><Plus size={21}/></button>
        </div>
      </div>
    </main>
    {dragging && <div className="drop-hint"><ImagePlus size={36}/>사진을 놓아 추가하세요</div>}
    {progress && <PhotoLoading {...progress}/>}
    {notice && !modal && <div className="toast" role="status" data-action={!!canRestore}
      onPointerEnter={() => setReadingNotice(true)} onPointerLeave={() => setReadingNotice(false)}
      onFocus={() => setReadingNotice(true)} onBlur={() => setReadingNotice(false)}><span>{notice}</span>
      {canRestore && activeBatch && <button onClick={() => requestExport('applied')}>적용한 {activeBatch.changed.length}장 미리보기</button>}
      {canRestore && <button onClick={() => travel('undo')}>{activeBatch ? '적용 되돌리기' : '되돌리기'}</button>}
      <button aria-label="알림 닫기" onClick={() => setNotice('')}><X size={16}/></button></div>}
    {modal === 'help' && <HelpDialog close={close}/>}
    {photo && modal === 'gallery' && <Gallery current={photo} photos={photos} ids={ids} select={setMarked} previewSelection={() => requestExport('galleryExport')}
      focusPhoto={id => dispatch({type:'select',id})} close={close}/>}
    {photo && exporting && <ExportDialog onRequested={downloadRequested} pendingIds={pendingIds} current={photo} photos={photos} initialIds={ids} summary={matchingBatch}
      previewIds={modal === 'galleryExport' ? ids : modal === 'applied' ? activeBatch?.changed : undefined} close={close}/>}
    {photo && modal === 'batch' && <BatchDialog current={photo} photos={photos} initialIds={ids} close={close}
      apply={(items, targets, roll, place, output) => applyBatch(items, targets, {kind:'frame', roll, place, output})}/>}
    {photo && modal && typeof modal === 'object' && <CaptureBatchDialog initialPhotoIds={ids} currentId={photo.id} request={modal} photos={photos} close={close}
      listImage={src => photos.find(item => item.src === src)?.thumbnail ?? src}
      apply={(ids, values, show, fill) => {
        applyBatch(photos.map(item => {
          if (!ids.includes(item.id)) return item;
          const fields = fill ? missingCaptureValues(item.edit,item.metadata,values) : values;
          return hasCaptureValues(fields) ? { ...item, edit:{ ...item.edit, ...patchCaptureValues(item.edit,fields,show) } } : item;
        }),ids,{kind:'capture',scope:modal.scope,fill});
        close();
      }}/>}
  </div></SessionProtection>;
}
