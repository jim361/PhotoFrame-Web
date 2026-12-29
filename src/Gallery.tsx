import { useEffect, useId, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { frameNames } from './editor';
import { frameTitle } from './frame-ui/frameMenu';
import { usePhotoSearch } from './gallerySearch';
import type { Photo } from './photos';
import { ProofGrid } from './ProofGrid';
import './gallery.css';

export function Gallery({ photos, current, ids, select, focusPhoto, close }: {
  photos: Photo[]; current: Photo; ids: string[]; select: (ids: string[]) => void;
  focusPhoto: (id: string) => void; close: () => void;
}) {
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const anchor = useRef<string>(undefined);
  const previewButton = useRef<HTMLButtonElement>(null);
  const [preview, setPreview] = useState(false);
  const { query, setQuery, search, shown, shownIds } = usePhotoSearch(photos);
  const selected = new Set(ids);
  const chosen = photos.filter(photo => selected.has(photo.id));

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    searchInput.current?.focus();
    return () => element.close();
  }, []);

  function toggle(id: string, checked: boolean, range: boolean) {
    const start = range && anchor.current ? shownIds.indexOf(anchor.current) : -1;
    const end = shownIds.indexOf(id);
    const targets = start < 0 ? [id] : shownIds.slice(Math.min(start, end), Math.max(start, end) + 1);
    const next = new Set(ids);
    for (const target of targets) {
      if (checked) next.add(target);
      else next.delete(target);
    }
    anchor.current = id;
    select([...next]);
  }

  return <dialog ref={dialog} className="photo-gallery" aria-labelledby={title}
    onCancel={event => {
      if (event.target !== event.currentTarget) return;
      event.preventDefault();
      if (!preview) return close();
      setPreview(false);
      previewButton.current?.focus();
    }}>
    <header>
      <h2 id={title}>{preview ? '선택한 완성본 모아보기' : '사진 모아보기'}</h2>
      <button type="button" onClick={close} aria-label="사진 모아보기 닫기"><X size={20}/></button>
    </header>
    <div className="photo-gallery-tools" hidden={preview}>
      <label><Search size={16} aria-hidden="true"/>
        <input ref={searchInput} type="search" aria-label="사진 파일명 검색" placeholder="사진 파일명 검색" value={query}
          onChange={event => { anchor.current = undefined; setQuery(event.target.value); }}/>
      </label>
      <button type="button" className="secondary-button" disabled={!shown.length}
        onClick={() => select([...new Set([...ids, ...shownIds])])}>{search ? '검색 결과 선택' : '모두 선택'}</button>
      {search && <button type="button" className="secondary-button" disabled={!shownIds.some(id => selected.has(id))}
        onClick={() => {
          anchor.current = undefined;
          const removed = new Set(shownIds);
          select(ids.filter(id => !removed.has(id)));
        }}>검색 결과 해제</button>}
      <button type="button" className="secondary-button" disabled={!chosen.length}
        onClick={() => { anchor.current = undefined; select([]); }}>전체 선택 해제</button>
    </div>
    <div className="photo-gallery-body" hidden={preview}>
      {shown.length ? <ul className="photo-gallery-grid">{shown.map(({ photo, index }) => {
        const active = photo.id === current.id;
        const checked = selected.has(photo.id);
        return <li key={photo.id} data-current={active} data-checked={checked}>
          <button type="button" aria-label={`${photo.name} 편집`} aria-current={active ? 'true' : undefined}
            onClick={() => { focusPhoto(photo.id); close(); }}>
            <img src={photo.thumbnail} alt="" loading="lazy" decoding="async"/>
          </button>
          <label title={photo.name}>
            <input type="checkbox" checked={checked} onChange={event =>
              toggle(photo.id, event.currentTarget.checked, (event.nativeEvent as MouseEvent).shiftKey)}/>
            <span><small>{String(index + 1).padStart(2, '0')}</small> {photo.name}</span>
          </label>
          <p>{active && '현재 · '}프레임 {frameTitle(photo.edit, frameNames[photo.edit.frame])}</p>
        </li>;
      })}</ul> : <p>파일명과 일치하는 사진이 없습니다.</p>}
    </div>
    {preview && <div className="photo-gallery-body"><ProofGrid photos={chosen}/></div>}
    <footer>
      <span role="status">{chosen.length}장 선택{!preview && search && ` · 검색 결과 ${shown.length}장`}</span>
      <button ref={previewButton} type="button" className="secondary-button" disabled={!chosen.length}
        onClick={() => setPreview(!preview)}>{preview ? '사진 목록으로 돌아가기' : '선택한 완성본 모아보기'}</button>
      <button type="button" className="primary-button" onClick={close}>완료</button>
    </footer>
  </dialog>;
}
