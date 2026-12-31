import { useContext, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ChevronDown, Plus } from 'lucide-react';
import { addLogos, logoSnapshot, removeLogo, subscribeLogos } from './localLogos.ts';
import { SessionContext } from '../SessionProtection';
import { logoImpact } from '../logoImpact';
import './local-logos.css';

export { initLogos } from './localLogos.ts';

export function LocalLogoLibrary() {
  const session = useContext(SessionContext);
  const impact = useMemo(() => logoImpact(session?.state), [session?.state]);
  const { entries, busy, temporary, note } = useSyncExternalStore(subscribeLogos, logoSnapshot);
  const affected = entries.filter(({ brand }) => impact(brand.id) !== '0장');
  const [open, setOpen] = useState(false);
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const manage = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);

  async function remove(index: number) {
    await removeLogo(entries[index].brand.id);
    const buttons = list.current?.querySelectorAll('button');
    (buttons?.[index] ?? buttons?.[index - 1] ?? manage.current)?.focus();
  }

  return <div className="local-logos" role="group" aria-label="내 로고" data-logo-storage={temporary ? 'memory' : 'indexeddb'}
    onKeyDown={event => {
      if (open && event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        manage.current?.focus();
      }
    }}>
    <div className="local-logos-actions">
      <input ref={input} data-logo-input="" type="file" hidden multiple accept=".png,image/png"
        aria-label="로고 PNG 파일" disabled={busy} onChange={event => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = '';
          void addLogos(files);
        }} />
      <button type="button" className="frame-action" data-logo-add="" disabled={busy}
        aria-describedby={id + '-help'} onClick={() => input.current?.click()}>
        <Plus size={14} aria-hidden="true" />로고 추가
      </button>
      <button type="button" className="frame-action" ref={manage} data-logo-manage=""
        aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        {entries.length ? <>관리<span className="local-logos-count" aria-hidden="true">{entries.length}</span></> : '파일 조건'}
        <ChevronDown size={13} aria-hidden="true" />
      </button>
    </div>
    <p className="control-note" id={id + '-help'}>사용 권한이 있는 PNG를 등록한 뒤 선택하세요. {temporary && '이 탭에서만 유지됩니다.'}
      {!!entries.length && <><br/>같은 이름으로 추가하면 교체됩니다. 교체·삭제는 다른 프레임에도 반영되며 실행 취소할 수 없습니다.</>}
      {!!affected.length && <><br/>현재 작업에서 사용 중인 로고 · {affected.map(({ brand }) => brand.label + ' ' + impact(brand.id)).join(' · ')}</>}
    </p>
    <div role="status" aria-atomic="true">
      {temporary && entries.length > 0 && <p className="frame-warning">새로고침하면 등록한 로고가 사라집니다.</p>}
      {(busy || note) && <p className="control-note">{busy ? '로고 확인 중…' : note}</p>}
    </div>
    <div id={id} hidden={!open} className="local-logos-panel">
      {entries.length ? <ul ref={list} aria-label="등록한 로고">
        {entries.map(({ brand }, index) => <li key={brand.id}>
          <img src={brand.url} alt="" width={38} height={26} />
          <span><bdi>{brand.label}</bdi><br/><small id={id + '-impact-' + index}>삭제 영향 · {impact(brand.id)}</small></span>
          <button type="button" data-logo-remove={brand.id} className="frame-action"
            aria-describedby={id + '-impact-' + index}
            disabled={busy} aria-label={brand.label + ' 로고 삭제'} onClick={() => void remove(index)}>삭제</button>
        </li>)}
      </ul> : null}
      <p className="control-note">정지 PNG · 파일당 1 MiB · 최대 2,048 × 2,048px<br />
        최대 32개 · 합계 4 MiB와 8,388,608픽셀 이내</p>
      {!temporary && <p className="control-note">등록한 로고는 이 브라우저에 저장됩니다.</p>}
    </div>
  </div>;
}
