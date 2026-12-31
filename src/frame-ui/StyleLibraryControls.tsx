import { useId, useRef, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import type { DesignFrameSettings } from './settings';
import { canSavePlace, extractFrameStyle, extractRollStyle, frameStyleLibrary, frameStylePatch, noStyleLocks, styleNameError } from './styleLibrary';
import type { FrameStyle } from './styleLibrary';

let copiedStyle: FrameStyle | undefined;
const serverSnapshot = { entries: [], canWrite: false };
const emptyLibrary = () => serverSnapshot;

function styleDescription(style: FrameStyle) {
  const place = style.place ? `지명·문구 “${style.place}”` : '사진별 문구 유지';
  if (!style.roll) return `프레임 모양 · ${place} · 비율과 촬영 정보 유지`;
  const { output, values } = style.roll;
  const size = !output ? '자동 비율' : output.mode === 'ratio' ? `${output.width}:${output.height}`
    : `${output.widthMm} × ${output.heightMm} mm · ${output.dpi} DPI`;
  return [size, values.camera, values.lens, values.filmName, values.author, place].filter(Boolean).join(' · ');
}

export function StyleLibraryControls({ edit, update, editingPosition, openFrameBatch, photoCaption }: {
  edit: DesignFrameSettings;
  update: (patch: Partial<DesignFrameSettings>) => unknown;
  photoCaption?: ReactNode;
  editingPosition?: boolean;
  openFrameBatch?: () => void;
}) {
  const id = useId();
  const library = useSyncExternalStore(frameStyleLibrary.subscribe, frameStyleLibrary.getSnapshot, emptyLibrary);
  const [selectedId, setSelectedId] = useState('');
  const [includeRoll, setIncludeRoll] = useState(true);
  const [placeSource, setPlaceSource] = useState<DesignFrameSettings>();
  const [placeTarget, setPlaceTarget] = useState<{ edit: DesignFrameSettings; style: FrameStyle }>();
  const includePlace = placeSource === edit;
  const hasPlace = canSavePlace(edit);
  const [name, setName] = useState('');
  const [checkedName, setCheckedName] = useState(false);
  const [composing, setComposing] = useState(false);
  const [canPaste, setCanPaste] = useState(!!copiedStyle);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();
  const composition = useRef(false);
  const running = useRef(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const select = useRef<HTMLSelectElement>(null);
  const selected = library.entries.find(entry => entry.id === selectedId);
  const applyPlace = placeTarget?.edit === edit && placeTarget.style === selected?.style;
  const nameError = !composing && (name || checkedName) ? styleNameError(name) : '';
  const blocked = busy || !library.canWrite;

  function report(error: unknown) {
    setNotice({ text: error instanceof Error ? error.message : '프레임 스타일 작업을 완료하지 못했습니다.', error: true });
  }

  async function persist(action: () => Promise<void>, success: string) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setNotice(undefined);
    try {
      await action();
      setNotice({ text: success });
    } catch (error) {
      report(error);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  function currentStyle() {
    return includeRoll ? extractRollStyle(edit, includePlace) : extractFrameStyle(edit, includePlace);
  }

  function save() {
    if (composition.current) return;
    if (styleNameError(name)) {
      setCheckedName(true);
      nameInput.current?.focus();
      return;
    }
    void persist(async () => {
      setSelectedId(await frameStyleLibrary.add(name, currentStyle()));
      setName(current => current === name ? '' : current);
      setCheckedName(false);
      if (!editingPosition) select.current?.focus();
    }, [includeRoll ? '프레임·출력 규격·촬영 정보' : '프레임 모양', includePlace && hasPlace && '지명·문구']
      .filter(Boolean).join(' · ') + ' 저장 완료');
  }

  function apply(style: FrameStyle, success: string) {
    try {
      if (update(frameStylePatch(style, edit)) === false) {
        setNotice({ text: '스타일을 적용하지 못했습니다. 기존 편집을 유지했습니다.', error: true });
        return;
      }
      setNotice({ text: success });
    } catch (error) { report(error); }
  }

  return <details className="frame-style-library frame-design-section" data-position-editing={editingPosition || undefined} aria-label="프레임 스타일 재사용">
      <summary>내 프레임 스타일</summary>
      {(library.error || !library.canWrite) && <p className="frame-warning" role="status">{library.error ?? noStyleLocks}</p>}
      <div className="frame-style-use" hidden={editingPosition}>
      <label className="frame-design-label frame-inline" htmlFor={`${id}-saved`}>저장한 스타일
        <select ref={select} id={`${id}-saved`} value={selected?.id ?? ''} onChange={event => {
            const next = library.entries.find(entry => entry.id === event.target.value);
            setSelectedId(event.target.value);
            setIncludeRoll(!next || !!next.style.roll);
            setPlaceSource(undefined);
            setPlaceTarget(undefined);
            setNotice(undefined);
          }}>
          <option value="">{library.entries.length ? '선택…' : '저장한 스타일 없음'}</option>
          {library.entries.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select>
      </label>
      <div className="frame-metadata-actions">
        <button type="button" disabled={!selected} onClick={() => {
          if (!selected) return;
          const { place: _place, ...withoutPlace } = selected.style;
          apply(applyPlace ? selected.style : withoutPlace, applyPlace
            ? '저장한 지명·문구를 함께 적용했습니다.'
            : '스타일을 적용하고 이 사진의 문구를 유지했습니다.');
          setPlaceTarget(undefined);
        }}>적용</button>
      </div>
      </div>
      {!editingPosition && selected?.style.place && <label className="frame-design-check">
        <input type="checkbox" checked={applyPlace} onChange={event =>
          setPlaceTarget(event.target.checked ? { edit, style: selected.style } : undefined)} />
        저장한 지명·문구 함께 적용 (기존 문구 대체 {edit.caption.trim() && edit.caption !== selected.style.place ? 1 : 0}장)
      </label>}
      {!editingPosition && selected && <p className="control-note frame-style-description">{styleDescription(selected.style)}</p>}
      {!editingPosition && photoCaption}
      {notice && <p className={notice.error ? 'frame-warning' : 'control-note'} role="status">{notice.text}</p>}
      <label className="frame-design-check frame-style-include">
        <input type="checkbox" checked={includeRoll} onChange={event => setIncludeRoll(event.target.checked)} />
        출력 규격과 촬영 정보 함께 저장
      </label>
      {edit.frame !== 'none' && edit.frame !== 'magazine' && <label className="frame-design-check frame-place-include">
        <input type="checkbox" checked={includePlace && hasPlace} disabled={!hasPlace}
          onChange={event => setPlaceSource(event.target.checked ? edit : undefined)} />
        지명·문구 함께 저장
      </label>}
      <p className="control-note">
        {includeRoll && '출력 설정과 입력한 카메라·렌즈·필름·작가명을 저장합니다. '}
        {edit.frame === 'magazine' ? '표지 제목과 부제목은 사진별로 유지합니다.'
          : includePlace && hasPlace ? '저장한 문구는 적용할 때 따로 선택할 수 있습니다.'
          : '지명을 저장하지 않으면 적용할 사진의 문구를 유지합니다.'}
      </p>
      <div className="frame-style-save">
        <label className="caption-label" htmlFor={`${id}-name`}>새 스타일 이름
          <input ref={nameInput} type="text" id={`${id}-name`} value={name} placeholder="예: 흑백 전시"
            aria-invalid={!!nameError || undefined} aria-describedby={nameError ? `${id}-name-error` : undefined}
            onChange={event => setName(event.target.value)}
            onCompositionStart={() => { composition.current = true; setComposing(true); }}
            onCompositionEnd={event => { composition.current = false; setComposing(false); setName(event.currentTarget.value); }}
            onPaste={event => {
              const text = event.clipboardData.getData('text'), input = event.currentTarget;
              if (!/[\r\n]/.test(text)) return;
              event.preventDefault();
              setName(input.value.slice(0, input.selectionStart ?? 0) + text + input.value.slice(input.selectionEnd ?? input.value.length));
            }} />
        </label>
        <button type="button" className="frame-action" disabled={blocked || composing} onClick={save}>현재 스타일 저장</button>
      </div>
      {nameError && <p className="frame-warning" id={`${id}-name-error`} role="status">{nameError}</p>}
      {openFrameBatch && <button type="button" className="frame-action frame-batch-action" onClick={openFrameBatch}>프레임 일괄 적용…</button>}
    <details className="frame-design-section frame-style-manage" hidden={editingPosition}>
      <summary>스타일 관리</summary>
      <p className="control-note">덮어쓸 때도 위 저장 옵션을 따릅니다. 프레임 모양만 복사하면 각 사진의 문구와 촬영 정보는 유지됩니다.</p>
      <div className="frame-metadata-actions">
        <button type="button" disabled={blocked || !selected} onClick={() => {
          if (selected) void persist(() => frameStyleLibrary.replace(selected.id, currentStyle()), '현재 설정으로 스타일을 덮어썼습니다.');
        }}>현재 설정으로 덮어쓰기</button>
        <button type="button" disabled={blocked || !selected} onClick={() => {
          if (selected) void persist(async () => {
            await frameStyleLibrary.remove(selected.id);
            setSelectedId('');
            setIncludeRoll(true);
            select.current?.focus();
          }, '스타일을 삭제했습니다.');
        }}>삭제</button>
        {library.deletedName !== undefined && <button type="button" disabled={blocked} onClick={() => {
          void persist(async () => {
            const restored = await frameStyleLibrary.restore();
            setSelectedId(restored);
            const style = frameStyleLibrary.getSnapshot().entries.find(entry => entry.id === restored)?.style;
            setIncludeRoll(!!style?.roll);
            setPlaceSource(undefined);
            setPlaceTarget(undefined);
            select.current?.focus();
          }, '직전에 삭제한 스타일을 복구했습니다.');
        }} title={library.deletedName}>직전 삭제 복구</button>}
      </div>
    <div className="frame-metadata-actions" role="group" aria-label="프레임 모양만 복사 및 붙여넣기">
      <button type="button" className="frame-action" onClick={() => {
        try {
          copiedStyle = extractFrameStyle(edit);
          setCanPaste(true);
          setNotice({ text: '프레임 모양을 복사했습니다. 다른 사진에서 붙여넣을 수 있습니다.' });
        } catch (error) { report(error); }
      }}>프레임 복사</button>
      <button type="button" className="frame-action" disabled={!canPaste} onClick={() => {
        if (copiedStyle) apply(copiedStyle, '복사한 프레임 모양을 적용했습니다.');
      }}>붙여넣기</button>
    </div>
    </details>
  </details>;
}
