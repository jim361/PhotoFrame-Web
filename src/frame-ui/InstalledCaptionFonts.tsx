import { useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { captionFontFamily, windowsCaptionFont, windowsCaptionFontName } from '../frameText.ts';
import type { CaptionFont, WindowsCaptionFont } from '../frameText.ts';

const alphabetic = new Intl.Collator('ko', { sensitivity: 'base' });
const pageSize = 8;
type FontFamily = { name: string; koreanName?: string };
type LocalFonts = Window & { queryLocalFonts?: () => Promise<{ family:string }[]> };
type FontChoice = FontFamily & { font: WindowsCaptionFont };
const searchKey = (name: string) => name.normalize('NFC').toLowerCase().replace(/\s+/gu, '');

function FontSample({ font, text }: { font: WindowsCaptionFont; text: string }) {
  return <span className="frame-installed-font-sample" aria-hidden="true" data-caption={text ? true : undefined}
    style={{ fontFamily: captionFontFamily(font) }}>
    {text || <><span lang="ko">한글</span><span lang="en">Aa</span></>}
  </span>;
}

export function InstalledCaptionFonts({ value, caption, onSelect }: {
  value?: CaptionFont; caption: string; onSelect: (font: WindowsCaptionFont) => void;
}) {
  const browser = window as LocalFonts;
  const family = windowsCaptionFontName(value);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(pageSize);
  const [largeSample, setLargeSample] = useState(false);
  const [catalog, setCatalog] = useState<FontChoice[] | 'error'>();
  const [pending,setPending] = useState(false);
  const rows = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const focusNext = useRef<number | undefined>(undefined);

  // Browser permission is requested only from the explicit button, never on restore.
  async function requestFonts() {
    if (pending || !browser.queryLocalFonts) return;
    setPending(true);
    try {
      const entries = await browser.queryLocalFonts();
      const names = [...new Set(entries.map(row => row.family))].sort(alphabetic.compare);
      const choices = names.flatMap(name => {
        const font = windowsCaptionFont(name);
        return font ? [{name,font}] : [];
      });
      setCatalog(choices.length ? choices : 'error');
    } catch { setCatalog('error'); }
    finally { setPending(false); }
  }

  useLayoutEffect(() => {
    if (focusNext.current === undefined) return;
    rows.current?.querySelectorAll('button')[focusNext.current]?.focus();
    focusNext.current = undefined;
  }, [visibleLimit]);

  const installed = Array.isArray(catalog) ? catalog : undefined;
  const filter = searchKey(query);
  const sample = caption.trim();
  const current = family ? installed?.find(item => item.name.toLowerCase() === family.toLowerCase()) : undefined;
  const matches = open && installed ? installed.filter(item => searchKey(item.name).includes(filter)
    || (item.koreanName && searchKey(item.koreanName).includes(filter))) : [];
  const visible = matches.slice(0, visibleLimit);

  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    const buttons = [...event.currentTarget.querySelectorAll('button')];
    const focused = buttons.findIndex(button => button === event.target);
    if (focused < 0) return;
    const next = focused + (event.key === 'ArrowUp' ? -1 : 1);
    event.preventDefault();
    if (next === buttons.length) more.current?.focus();
    else buttons[next]?.focus();
  }

  return <>
    <details className="frame-design-section frame-installed-fonts" data-large-sample={largeSample || undefined}
      onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>Windows 설치 글꼴{family ? ` · ${current?.koreanName ?? family}` : ''}</summary>
      {!installed ? <div className="frame-inline-notice">
        <p className="control-note" role="status">{!browser.queryLocalFonts ? '이 브라우저에서는 설치 글꼴 목록을 읽을 수 없습니다. 위의 기본 글꼴을 사용하세요.'
          : catalog === 'error' ? '글꼴 목록을 읽지 못했습니다. 브라우저에서 로컬 글꼴 접근을 허용하거나 기본 글꼴을 사용하세요.'
          : '브라우저에서 허용하면 이 PC의 글꼴 이름을 읽어 견본을 보여 줍니다. 글꼴 목록은 이 탭에서만 사용합니다.'}</p>
        {browser.queryLocalFonts && <button type="button" className="frame-action" disabled={pending} onClick={requestFonts}>
          {pending ? '글꼴 읽는 중…' : catalog === 'error' ? '다시 읽기' : '설치 글꼴 불러오기'}</button>}
      </div> : open && <>
        <div className="frame-installed-tools">
          <label className="caption-label">글꼴 검색
            <input type="search" value={query} placeholder="예: 맑은 고딕, Batang" onChange={event => {
              setQuery(event.target.value);
              setVisibleLimit(pageSize);
            }} />
          </label>
          <button type="button" className="frame-action frame-installed-size" aria-pressed={largeSample}
            onClick={() => setLargeSample(value => !value)}>견본 확대</button>
        </div>
        {current && !visible.includes(current) && <div className="frame-installed-current">
          <span className="frame-installed-name"><small>현재 적용</small>{current.koreanName ?? current.name}</span>
          <FontSample font={current.font} text={sample} />
        </div>}
        {matches.length ? <div ref={rows} className="frame-installed-list" role="group" aria-label="설치 글꼴 선택" onKeyDown={moveFocus}>
          {visible.map(item => {
            const label = item.koreanName ? `${item.koreanName} (${item.name})` : item.name;
            return <button type="button" className="frame-installed-option" key={item.name} value={item.name}
              aria-label={label} aria-pressed={current === item} onClick={() => { if (current !== item) onSelect(item.font); }}>
              <span className="frame-installed-name">{item.koreanName ?? item.name}
                {item.koreanName && <small lang="en">{item.name}</small>}
              </span>
              <FontSample font={item.font} text={sample} />
            </button>;
          })}
        </div> : <p className="control-note" role="status">검색 결과가 없습니다.</p>}
        {visible.length < matches.length && <button ref={more} type="button" className="frame-action frame-installed-more"
          onClick={event => {
            if (event.detail === 0) focusNext.current = visible.length;
            setVisibleLimit(limit => limit + pageSize);
          }}>글꼴 더 보기 ({visible.length} / {matches.length})</button>}
      </>}
    </details>
    {family && installed && !current && <p className="frame-warning" role="status">{family} 글꼴을 찾을 수 없어 대체 글꼴로 표시될 수 있습니다.</p>}
  </>;
}
