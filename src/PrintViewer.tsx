import { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, ImagePlus, X } from 'lucide-react';
import { prints } from './examples';
import './prints.css';

const files = import.meta.glob<string>('../docs/assets/readme/*.jpg', { eager: true, import: 'default' });
const url = (file: string) => files[`../docs/assets/readme/${file}.jpg`];
const number = (index: number) => String(index + 1).padStart(2, '0');

type Props = {
  index: number;
  select: (index: number) => void;
  apply: () => void;
  sample?: () => void;
  close?: () => void;
};

export function PrintViewer({index, select, apply, sample, close}: Props) {
  const current = prints[index];
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const next = (step: number) => select((index + prints.length + step) % prints.length);
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);
  useEffect(() => {
    list.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest', inline:'nearest'});
  }, [index]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey || e.isComposing) return;
      if (!close && document.querySelector('dialog[open],main[inert]')) return;
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      next(e.key === 'ArrowLeft' ? -1 : 1);
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const viewer = <div className="prints">
    <figure>
      <img src={url(current.file)} alt={current.subject + ' · ' + current.title} />
      <button aria-label="이전 예시" onClick={() => next(-1)}><ChevronLeft/></button>
      <button aria-label="다음 예시" onClick={() => next(1)}><ChevronRight/></button>
      <figcaption aria-live="polite"><b>{number(index)} / {number(prints.length-1)}</b>{current.subject}<span>{current.title}</span></figcaption>
    </figure>
    <aside>
      <div className="prints-heading">
        <div><h2>Tokyo on film</h2><span>Photography by y_stone02</span></div>
        {close && <button aria-label="닫기" onClick={close}><X size={18}/></button>}
      </div>
      <h3>프레임 예시</h3>
      <div className="prints-list" ref={list} role="group" aria-label="프레임 예시">
        {prints.map((item, i) => <button key={item.file} aria-pressed={i === index}
          aria-label={item.title + ' 예시'} onClick={() => select(i)}>
          <img src={url(item.file)} alt=""/>
          <span>{item.title}<small>{item.subject}</small></span>
          <b>{number(i)}</b>
        </button>)}
      </div>
      <div className="prints-actions">
        {close ? <button className="primary-button" onClick={apply}>현재 사진에 프레임 적용</button> : <>
          <button className="primary-button" onClick={apply}><ImagePlus size={17}/>이 프레임으로 사진 열기</button>
          <button className="secondary-button" onClick={sample}>알프스 샘플 열기</button>
          <small>JPG · PNG 파일을 끌어 놓으면 기본 테두리로 열립니다.</small>
        </>}
      </div>
    </aside>
  </div>;
  return close
    ? <dialog aria-label="프레임 예시" ref={dialog} className="prints-dialog" onCancel={close}>{viewer}</dialog>
    : <section className="empty-workspace" aria-label="프레임 예시">{viewer}</section>;
}
