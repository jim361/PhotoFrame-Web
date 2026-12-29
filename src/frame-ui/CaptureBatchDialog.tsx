import { useEffect, useId, useRef, useState } from 'react';
import type { Photo } from '../photos';
import { captureBatchChangeCount, groupCaptureBatchPhotos } from './captureBatchSelection.ts';
import { captureValueKeys, captureValueLabel, validCaptureValues } from './captureValues';
import type { CaptureBatchRequest, CaptureValueKey, CaptureValues } from './captureValues';
import { metadataInputLabels } from './MetadataInput';
import './capture-batch-dialog.css';

const commonFields: readonly CaptureValueKey[] = ['camera', 'lens', 'filmName', 'author', 'iso'];

export default function CaptureBatchDialog({ listImage, request, photos, currentId, initialPhotoIds = [], apply, close }: {
  listImage?: (src: string) => string;
  request: CaptureBatchRequest; photos: Photo[]; currentId: string;
  initialPhotoIds?: readonly string[];
  apply: (ids: string[], values: CaptureValues, show: boolean, fillMissing: boolean) => void; close: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const single = request.scope === 'current';
  const roll = request.scope === 'roll';
  const current = photos.find(photo => photo.id === currentId);
  const filmName = request.values.filmName?.trim();
  const available = captureValueKeys.filter(key => request.values[key] !== undefined);
  const groups = groupCaptureBatchPhotos(roll ? photos.filter(photo => photo.id !== currentId) : photos, filmName);
  // Carry explicit gallery selections into general copy, never into a new roll.
  const [selected, setSelected] = useState<string[]>(() => roll || single ? [] :
    [...groups.same, ...groups.unrecorded].filter(photo => initialPhotoIds.includes(photo.id)).map(photo => photo.id));
  const [fields, setFields] = useState<CaptureValueKey[]>(() => available.filter(key => {
    const value = request.values[key];
    return value !== null && value !== '' && (single || commonFields.includes(key));
  }));
  const [show, setShow] = useState(roll);
  const [overwrite, setOverwrite] = useState(false);
  const [allowProtected, setAllowProtected] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  const protectedCount = groups.different.length + groups.cleared.length;
  const eligible = [...groups.same, ...groups.unrecorded, ...(allowProtected ? [...groups.different, ...groups.cleared] : [])];
  const selectedIds = new Set(selected);
  const selectedPhotos = single ? (current ? [current] : []) : eligible.filter(photo => selectedIds.has(photo.id));
  const values = Object.fromEntries(available.filter(key => fields.includes(key)).map(key => [key, request.values[key]]));
  const valid = validCaptureValues(values);
  const fillMissing = !single && !overwrite;
  const changed = valid ? captureBatchChangeCount(selectedPhotos, values, show, fillMissing) : 0;
  const unchanged = selectedPhotos.length - changed;

  function submit() {
    if (!valid || !changed) return;
    try {
      apply(selectedPhotos.map(photo => photo.id), values, show, fillMissing);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '촬영 정보를 적용하지 못했습니다.');
    }
  }

  function photoGroup(title: string, items: Photo[], disabled = false) {
    if (!items.length) return null;
    return <fieldset className="capture-batch-group">
      <legend>{title} · {items.length}장</legend>
      <div className="capture-batch-photos">
        {items.map(photo => <label key={photo.id}>
          <img src={listImage?.(photo.src) ?? photo.src} alt="" loading="lazy" />
          <span><strong title={photo.name}>{photo.name}</strong><small title={photo.edit.filmName?.trim()}>{photo.edit.filmName?.trim() ||
            (photo.edit.filmName === undefined ? '원필름 미입력' : '원필름 직접 비움')}</small></span>
          <input type="checkbox" name="capture-batch-photo" value={photo.id} disabled={disabled}
            checked={!disabled && selectedIds.has(photo.id)} onChange={event => {
              const checked = event.target.checked;
              setSelected(ids => checked ? [...ids, photo.id] : ids.filter(item => item !== photo.id));
            }} />
        </label>)}
      </div>
    </fieldset>;
  }

  return <dialog className="capture-batch-dialog" ref={dialog} aria-labelledby={id}
    onCancel={event => { event.preventDefault(); close(); }}>
    <header>
      <h2 id={id}>{single ? '촬영 정보 적용' : '촬영 정보 복사'}</h2>
      <button type="button" className="capture-batch-close" onClick={close} aria-label="닫기">×</button>
    </header>
    <div className="capture-batch-body">
      <div className="capture-batch-source">
        <h3>{roll ? '기준 사진' : '적용할 값'}</h3>
        {roll && current ? <>
          <img src={listImage?.(current.src) ?? current.src} alt="" className="capture-batch-reference" />
          <p>{current.name}</p>
        </> : <p>{request.label}</p>}
        <fieldset className="capture-batch-fields">
          <legend>바꿀 항목 · {fields.length}개</legend>
          {available.map(key => <label key={key}>
            <input type="checkbox" name="capture-batch-field" value={key} checked={fields.includes(key)} onChange={event => {
              const checked = event.target.checked;
              setFields(items => checked ? [...items, key] : items.filter(item => item !== key));
            }} />
            <span>{captureValueLabel(key, metadataInputLabels)} · {request.values[key] === '' ? '비움' : request.values[key] ?? '비움'}</span>
          </label>)}
        </fieldset>
        <label><input type="checkbox" name="capture-batch-show" checked={show} onChange={event => setShow(event.target.checked)} />
          {' '}적용한 항목을 프레임에 표시</label>
      </div>
      <div className="capture-batch-targets">
        {single ? <>
          <h3>대상 사진</h3>
          <p>{current?.name ?? '대상 사진이 없습니다.'}</p>
          <p>선택한 항목의 기존 값을 바꿉니다.</p>
        </> : <>
          <h3>복사할 사진</h3>
          <p>{filmName ? <>기준 원필름 <strong>{filmName}</strong></> : '기준 원필름이 입력되어 있지 않습니다.'}</p>
          {groups.unrecorded.length > 0 && <p>원필름 미입력 사진은 같은 롤인지 확인한 뒤 직접 선택하세요.</p>}
          {!eligible.length && !protectedCount && <p>복사할 다른 사진이 없습니다.</p>}
          <div className="capture-batch-actions">
            <button type="button" data-capture-batch-select="same" disabled={!groups.same.length}
              onClick={() => setSelected(groups.same.map(photo => photo.id))}>같은 원필름만 선택 · {groups.same.length}장</button>
            <button type="button" disabled={!selectedPhotos.length} onClick={() => setSelected([])}>선택 해제</button>
          </div>
          {photoGroup('같은 원필름', groups.same)}
          {photoGroup('원필름 미입력', groups.unrecorded)}
          {protectedCount > 0 && <details className="capture-batch-protection">
            <summary>보호된 사진 · {protectedCount}장</summary>
            <label>
              <input type="checkbox" name="capture-batch-allow-protected" checked={allowProtected} onChange={event => {
                const checked = event.target.checked;
                setAllowProtected(checked);
                if (!checked) {
                  const allowed = new Set([...groups.same, ...groups.unrecorded].map(photo => photo.id));
                  setSelected(ids => ids.filter(item => allowed.has(item)));
                }
              }} /> 보호된 사진을 예외로 선택 허용
            </label>
            {photoGroup(filmName ? '다른 원필름' : '원필름 입력됨', groups.different, !allowProtected)}
            {photoGroup('원필름 직접 비움', groups.cleared, !allowProtected)}
          </details>}
          <div className="capture-batch-overwrite">
            <label><input type="checkbox" name="capture-batch-overwrite" checked={overwrite} onChange={event => setOverwrite(event.target.checked)} />
              {' '}선택한 사진의 기존 값 덮어쓰기</label>
            <p>{overwrite ? '선택한 항목의 기존 기록과 직접 비운 값도 바꿉니다.' : '빈 항목만 채웁니다. 기존 기록과 직접 비운 값은 보호합니다.'}</p>
          </div>
        </>}
        {!valid && <p role="alert">적용할 촬영 정보의 형식을 확인해 주세요.</p>}
        {error && <p role="alert">{error}</p>}
      </div>
    </div>
    <footer>
      <p role="status" aria-live="polite" data-capture-batch-summary="">
        {fields.length}개 항목 · {selectedPhotos.length}장 선택 · <strong>{changed}장 변경 예정</strong>
        {unchanged > 0 && ` · ${unchanged}장 그대로`}
      </p>
      <div className="capture-batch-actions">
        <button type="button" onClick={close}>취소</button>
        <button type="button" className="primary-button" disabled={!changed} onClick={submit}>
          {changed ? `${changed}장에 적용` : '적용'}
        </button>
      </div>
    </footer>
  </dialog>;
}
