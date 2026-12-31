import type { ReactNode } from 'react';
import { captionFonts, clampFrameStyleSize, frameStyleSizeMax, frameStyleSizeMin, windowsCaptionFontName } from '../frameText.ts';
import type { CaptionFont } from '../frameText.ts';
import { InstalledCaptionFonts } from './InstalledCaptionFonts';
import { FramePercentInput } from './FramePercentInput';
import { footerElementLabels } from './footerElementLabels.ts';
import { fittedPercentLabel } from './previewCapture.ts';
import type { FooterElement, FooterPreview } from './previewCapture.ts';
import type { SlotStyle } from './settings.ts';

export function FooterStyleControls({ custom, measuring, showGuides, setShowGuides, arrangeTools, paletteEditor,
  moveGroup, grouped, autoPlaced, toggleGroupMember, clearGroup, canStyleText, canResizeText, shortcuts, select, position, canMove,
  setPosition, selected, text, sizeFitted, fittedSize, renderedStyle, override, defaultFont, defaultSize, defaultColor,
  logoSize, setLogoSize, onApplyLogoSize, restore, applyStyle }: {
  custom: boolean; measuring?: boolean; selected?: FooterElement; text?: string;
  showGuides: boolean; setShowGuides: (visible: boolean) => void;
  arrangeTools?: ReactNode;
  paletteEditor?: ReactNode;
  moveGroup: readonly FooterElement[]; grouped: boolean; toggleGroupMember?: () => void; clearGroup: () => void;
  canStyleText: boolean; canResizeText?: boolean; autoPlaced?: boolean;
  shortcuts: readonly FooterElement[]; select: (element: FooterElement) => void;
  position?: { x: number; y: number }; canMove?: { x: boolean; y: boolean }; setPosition: (axis: 'x' | 'y', value: number) => void;
  sizeFitted?: boolean; fittedSize?: number; renderedStyle?: FooterPreview['elements'][number]['textStyle']; override?: SlotStyle;
  defaultFont?: CaptionFont; defaultSize?: number; defaultColor: string;
  logoSize: number; setLogoSize: (size: number) => void;
  onApplyLogoSize?: () => void;
  restore: () => void;
  applyStyle: (id: Exclude<FooterElement, 'logo' | 'palette'>, patch: SlotStyle) => void;
}) {
  const logo = selected === 'logo';
  const palette = selected === 'palette';
  const size = clampFrameStyleSize(logo ? logoSize : override?.size ?? defaultSize ?? 100);
  const sizeLabel = logo ? '선택한 로고 크기' : '선택한 문구 크기';
  const font = override?.font ?? renderedStyle?.font ?? defaultFont ?? 'sans';
  const installed = windowsCaptionFontName(font);
  const weight = override?.weight ?? renderedStyle?.weight;
  const coverContrast = renderedStyle?.coverContrast;
  const recommendation = measuring ? undefined : coverContrast?.recommendation;

  function changeSize(next: number) {
    if (!selected || selected === 'palette' || !Number.isFinite(next)) return;
    const percent = clampFrameStyleSize(Math.round(next));
    if (selected === 'logo') setLogoSize(percent);
    else applyStyle(selected, { size: percent });
  }

  const sizeControls = <div className="frame-type-size">
    <label>{logo ? '로고 크기' : '크기'}
      <FramePercentInput key={selected} label={`${sizeLabel} 직접 입력`} value={size}
        min={frameStyleSizeMin} max={frameStyleSizeMax} step={1} onCommit={changeSize} />%</label>
    <input type="range" min={frameStyleSizeMin} max={frameStyleSizeMax} step={1} value={size}
      aria-label={sizeLabel} aria-valuetext={`${size}%`} onChange={event => changeSize(Number(event.target.value))} />
    {sizeFitted && !measuring && <div className="frame-size-fit" role="status">
      <small>{fittedSize === undefined ? `설정 ${size}% · 영역에 맞춰 축소됨`
        : `설정 ${size}% · 실제 ${fittedPercentLabel(fittedSize)}`}</small>
      {autoPlaced && <p className="control-note">{logo ? '촬영 정보 이름이나 표시 항목을 줄여 로고 공간을 확보해 보세요.'
        : '긴 이름을 짧게 줄이거나 표시할 촬영 항목을 줄여 주세요.'}</p>}
    </div>}
  </div>;

  return <section className="frame-footer-settings" aria-label="프레임 요소 배치 설정">
    <label className="frame-design-check"><input type="checkbox" checked={showGuides}
      onChange={event => setShowGuides(event.target.checked)} />정렬선 표시</label>
    {shortcuts.length > 0 && <div className="frame-footer-elements" role="group" aria-label="배치할 요소">
      {shortcuts.map(element => <button key={element} type="button"
        className="frame-action" aria-pressed={selected === element}
        onClick={() => select(element)}>{element === 'caption' ? '문구 선택' : element === 'logo' ? '로고 선택' : footerElementLabels[element]}</button>)}
    </div>}
    <details className="frame-position-details" open={!!selected}>
      <summary>{palette ? '팔레트 위치' : '위치·함께 이동'}</summary>
      {selected && position && <div className="frame-footer-position" aria-busy={measuring}>
        <label>가로 위치 <FramePercentInput key={selected + '-x'} label={palette ? '팔레트 가로 위치' : '선택한 요소 가로 위치'}
          value={position.x * 100} readOnly={measuring} disabled={canMove?.x === false} onCommit={value => setPosition('x', value)} />%</label>
        <label>세로 위치 <FramePercentInput key={selected + '-y'} label={palette ? '팔레트 세로 위치' : '선택한 요소 세로 위치'}
          value={position.y * 100} readOnly={measuring} disabled={canMove?.y === false} onCommit={value => setPosition('y', value)} />%</label>
      </div>}
      {palette && position && <p className="control-note">이동 범위의 왼쪽·위쪽 끝이 0%, 오른쪽·아래쪽 끝이 100%입니다.</p>}
      {selected && canMove && !canMove.x && !canMove.y && <p className="control-note">선택한 요소가 이동 영역 양쪽 끝에 닿아 있습니다.</p>}
      {arrangeTools}
      {autoPlaced && <p className="control-note">로고나 글자를 옮기면 촬영 정보 블록 전체가 함께 이동합니다.</p>}
      {!!shortcuts.length && !palette && !autoPlaced && <div className="frame-footer-group" role="group" aria-label="함께 이동할 요소">
        <span aria-live="polite">{moveGroup.length
          ? `이동 묶음 · ${moveGroup.map(id => footerElementLabels[id]).join(' + ')}` : '개별 이동'}</span>
        {toggleGroupMember && <button type="button" className="frame-action" onClick={toggleGroupMember}>
          {grouped ? '이동 묶음에서 빼기' : '함께 이동할 묶음에 추가'}</button>}
        {!!moveGroup.length && <button type="button" className="frame-action" onClick={clearGroup}>묶음 해제</button>}
      </div>}
      {custom && !palette && <button type="button" className="frame-action frame-footer-reset" onClick={restore}>위치·묶음 초기화</button>}
    </details>
    {selected && selected !== 'logo' && selected !== 'palette' && canStyleText ? <div className="frame-footer-style">
      <strong>{footerElementLabels[selected]}</strong>
      <label>글꼴<select aria-label="선택한 문구 글꼴" value={font}
        onChange={event => applyStyle(selected, { font: event.target.value as CaptionFont })}>
        {Object.entries(captionFonts).map(([key, font]) => <option key={key} value={key}>{font.label}</option>)}
        {installed && <option value={font}>{installed}</option>}
      </select></label>
      {sizeControls}
      <div className="frame-footer-elements" role="group" aria-label="선택한 요소 굵기">
        <span>굵기 </span>
        <button type="button" className="frame-action" aria-pressed={weight === 400} onClick={() => applyStyle(selected, { weight: 400 })}>보통</button>
        <button type="button" className="frame-action" aria-pressed={weight === 700} onClick={() => applyStyle(selected, { weight: 700 })}>굵게</button>
        {(weight === 500 || weight === 600) && <small>{weight === 500 ? '현재 중간 굵기 (500)' : '현재 반굵게 (600)'}</small>}
      </div>
      <label>글자색<select aria-label="선택 요소 글자색 방식" value={override?.color === undefined ? 'inherit' : 'custom'}
        onChange={event => applyStyle(selected, { color: event.target.value === 'custom' ? defaultColor : undefined })}>
        <option value="inherit">공통 글자색 따르기</option>
        <option value="custom">직접 선택</option>
      </select></label>
      {override?.color !== undefined && <label>직접 고른 글자색
        <input key={selected} type="color" aria-label="선택 요소 글자색" value={override.color.toLowerCase()}
          onChange={event => applyStyle(selected, { color: event.target.value })} />
      </label>}
      {(selected === 'caption' || selected === 'author') && coverContrast !== undefined && <>
        <p className="control-note" data-cover-contrast={selected} role="status">
          {measuring ? '배경 대비 측정 중…' : coverContrast
            ? `배경 대비 약 ${coverContrast.currentRatio.toFixed(1)}:1${coverContrast.currentRatio < 4.5 ? ' · 낮음' : ''}`
            : '배경 대비를 측정할 수 없습니다.'}
        </p>
        {recommendation && <button type="button" className="frame-action" data-cover-contrast-apply={selected}
          onClick={() => applyStyle(selected, { color: recommendation.color })}>
          {recommendation.color === '#000000' ? '검정' : '흰색'} 적용 · 약 {recommendation.ratio.toFixed(1)}:1
        </button>}
      </>}
      <InstalledCaptionFonts key={selected} value={font} caption={text ?? ''}
        onSelect={font => applyStyle(selected, { font })} />
      <button type="button" className="frame-action frame-style-default" disabled={!override?.font && override?.size === undefined
        && override?.weight === undefined && override?.color === undefined}
        onClick={() => applyStyle(selected, { font: undefined, size: undefined, weight: undefined, color: undefined })}>이 요소 서식 초기화</button>
    </div> : selected && selected !== 'logo' && selected !== 'palette' && canResizeText ? <div className="frame-footer-style">
      <strong>{footerElementLabels[selected]}</strong>
      {sizeControls}
      <p className="control-note" role="status">
        {measuring ? '글자 위치의 대비를 측정하고 있습니다.' : renderedStyle?.blurRatio === undefined
          ? '글자 위치의 배경 대비를 측정할 수 없습니다.'
          : `이 위치의 대비 약 ${renderedStyle.blurRatio.toFixed(1)}:1${renderedStyle.blurRatio < 4.5 ? ' · 낮음' : ''} · 공통 글자 서식에서 전체 글자색을 비교하세요.`}
      </p>
      <button type="button" className="frame-action frame-style-default" disabled={override?.size === undefined}
        onClick={() => applyStyle(selected, { size: undefined })}>공통 글자 크기 따르기</button>
    </div> : selected === 'logo' ? <div className="frame-footer-style">
      {sizeControls}
      {sizeFitted && !measuring && onApplyLogoSize && <button type="button" className="frame-action" onClick={onApplyLogoSize}>설정한 로고 크기 적용</button>}
    </div> : palette ? <>{paletteEditor}<p className="control-note">팔레트는 드래그하거나 방향키로 옮기세요.</p></>
      : selected ? <p className="control-note">{footerElementLabels[selected]} · 드래그하거나 방향키로 옮기세요.</p>
      : <p className="control-note">사진이나 목록에서 옮길 항목을 고르세요.</p>}
  </section>;
}
