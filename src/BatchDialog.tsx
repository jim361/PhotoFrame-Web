import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { previewFrameBatch } from './batch';
import type { Photo } from './photos';
import { canSavePlace, coverText } from './frame-ui/styleLibrary';
import { usePhotoSearch } from './gallerySearch';
import { ProofGrid } from './ProofGrid';
import './gallery.css';

export function BatchDialog({ current, photos, initialIds = [], apply, close }: {
  current: Photo; photos: Photo[]; initialIds?: string[];
  apply: (photos: Photo[], ids: string[], roll: boolean, place: boolean, output: boolean) => void; close: () => void;
}) {
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const candidates = useMemo(() => photos.filter(photo => photo.id !== current.id), [photos, current.id]);
  const [selected, setSelected] = useState(() => {
    const initial = new Set(initialIds);
    return new Set(candidates.filter(photo => initial.has(photo.id)).map(photo => photo.id));
  });
  const targets = useMemo(() => candidates.filter(photo => selected.has(photo.id)), [candidates, selected]);
  const { query, setQuery, search, shown, shownIds } = usePhotoSearch(candidates);
  const outsideSearch = search ? targets.length - shownIds.filter(id => selected.has(id)).length : 0;
  const [roll, setRoll] = useState(false);
  const [output, setOutput] = useState(false);
  const [copyPlace, setCopyPlace] = useState(false);
  const cover = current.edit.frame === 'magazine';
  const text = cover ? coverText(current.edit) : { caption: canSavePlace(current.edit) ? current.edit.caption : undefined, subtitle: undefined };
  const hasPlace = !!(text.caption || text.subtitle);
  const place = hasPlace && copyPlace;
  const replaced = targets.filter(({ edit }) => {
    const subtitle = edit.frameDesign?.studio?.magazine?.subtitle;
    return (text.caption && edit.caption.trim() && edit.caption !== text.caption)
      || (text.subtitle && subtitle?.trim() && subtitle !== text.subtitle);
  }).length;
  const [error, setError] = useState('');
  const preview = useMemo(() => {
    if (!targets.length) return;
    try {
      return { photos: previewFrameBatch(current, targets, roll, place, output) };
    } catch (reason) {
      return { error: reason instanceof Error ? reason.message : '적용 전 프레임을 준비하지 못했습니다.' };
    }
  }, [current, targets, roll, place, output]);

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);

  function submit() {
    if (!preview?.photos) return;
    try {
      const byId = new Map(preview.photos.map(photo => [photo.id, photo]));
      apply(photos.map(photo => byId.get(photo.id) ?? photo), [...byId.keys()], roll, place, output);
      close();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '프레임을 적용할 수 없습니다.');
    }
  }

  return <dialog className="frame-batch-dialog" ref={dialog} aria-labelledby={title}
    onCancel={event => {
      if (event.target !== event.currentTarget) return;
      event.preventDefault();
      close();
    }}>
    <header><h2 id={title}>선택한 사진에 프레임 적용</h2><button type="button" onClick={close}>닫기</button></header>
    <div className="frame-batch-body">
      <p>기준 사진 · <strong>{current.name}</strong></p>
      <p>프레임 모양·위치는 기본으로 복사합니다.</p>
      <label><input type="checkbox" checked={output} onChange={event => setOutput(event.target.checked)} /> 비율·인쇄 규격</label>
      <label><input type="checkbox" checked={roll} onChange={event => setRoll(event.target.checked)} /> 촬영 정보·작가명</label>
      {roll && <p>직접 입력한 카메라·렌즈·원필름·작가명과 표시 설정을 복사합니다.</p>}
      {hasPlace && <label className="frame-batch-place">
        <input type="checkbox" checked={place} onChange={event => setCopyPlace(event.target.checked)} />
        {cover ? [text.caption && '표지 제목', text.subtitle && '부제목'].filter(Boolean).join('·') : '지명·문구'} “{[text.caption, text.subtitle].filter(Boolean).join(' / ')}”
      </label>}
      {place && <p className={replaced ? 'frame-warning' : undefined} role="status">
        선택한 사진 중 {replaced}장의 기존 문구를 바꿉니다. 기준 사진에서 비어 있는 항목은 복사하지 않습니다.
      </p>}
      <fieldset>
        <legend>적용할 사진 · {targets.length}장</legend>
        <div className="batch-choices">
          <input type="search" aria-label="롤 사진 파일명 검색" placeholder="롤 이름 또는 파일명 검색"
            value={query} onChange={event => setQuery(event.target.value)}/>
          <button type="button" disabled={!shown.length} onClick={() => setSelected(new Set(shownIds))}>
            {search ? '검색 결과만 선택' : '전체 선택'}
          </button>
          <button type="button" disabled={!targets.length} onClick={() => setSelected(new Set())}>선택 해제</button>
        </div>
        {search && <p role="status">검색 결과 {shown.length}장{outsideSearch > 0 && ` · 검색 범위 밖 ${outsideSearch}장도 선택됨`}</p>}
        <div className="frame-batch-photos">{shown.map(({ photo }) => <label key={photo.id}>
          <input type="checkbox" checked={selected.has(photo.id)} onChange={event => {
            const next = new Set(selected);
            if (event.target.checked) next.add(photo.id);
            else next.delete(photo.id);
            setSelected(next);
          }}/>
          <img src={photo.thumbnail} alt="" loading="lazy"/><span>{photo.name}</span>
        </label>)}</div>
      </fieldset>
      {preview && <section className="frame-batch-preview" aria-label="적용 전 완성 프레임">
        <h3>적용 전 완성 프레임</h3>
        {preview.photos ? <ProofGrid photos={preview.photos}/> : <p role="alert">{preview.error}</p>}
      </section>}
    </div>
    {error && <p role="alert">{error}</p>}
    <footer><button type="button" onClick={close}>취소</button>
      <button type="button" className="primary-button" disabled={!preview?.photos} onClick={submit}>{targets.length}장에 적용</button></footer>
  </dialog>;
}
