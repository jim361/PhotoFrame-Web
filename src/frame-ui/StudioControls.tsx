import { useState } from 'react';
import { FramePercentInput } from './FramePercentInput';
import { frameBackgroundColor, inheritedFrameTextColor } from './settings.ts';
import type { DesignFrameSettings } from './settings';
import { resetCoverPositions, studioOptions, studioPatch } from './studio.ts';
import { withFooterPositions } from './footerPlacement.ts';
import { footerPosition } from './footerSnap.ts';
import type { StudioOptions } from './studio';
import type { FramePreviewCapture } from './previewCapture';
import { blurredPrintDefaults, printPhotoBorderDefaults } from './photoEffects.ts';
import './studio.css';

type Props = {
  edit: DesignFrameSettings;
  update: (patch: Partial<DesignFrameSettings>) => void;
  preview?: FramePreviewCapture;
};

type NumberKey = { [K in keyof StudioOptions]-?: StudioOptions[K] extends number | undefined ? K : never }[keyof StudioOptions];
type FlagKey = { [K in keyof StudioOptions]-?: StudioOptions[K] extends boolean | undefined ? K : never }[keyof StudioOptions];
type ColorKey = 'accentColor' | 'accentTextColor' | 'paperColor' | 'dividerColor' | 'borderColor';
type ChoiceKey = 'bandSide' | 'accentPosition' | 'bandLogo' | 'bandLine' | 'infoDirection' | 'titleDirection' | 'coverTitleMode';
const edges = ['marginTop', 'marginRight', 'marginBottom', 'marginLeft'] as const;
const blurInsets = { marginTop: 9.5, marginRight: 24, marginBottom: 25.5, marginLeft: 24 };

export function StudioControls({ edit, update, preview }: Props) {
  const [linked, setLinked] = useState(false);
  const s = studioOptions(edit);
  const { frame } = edit;
  const signature = frame === 'exif-bar' || frame === 'split-signature';
  const paper = frame === 'white' || frame === 'instant' || frame === 'gallery';
  const blur = frame === 'blurred-print';
  const apply = (values: Partial<StudioOptions>) => {
    if (values.coverTitleMode === 'separate' && s.subtitleY === undefined) {
      const anchor = edit.frameDesign?.regionPositions?.magazine?.caption;
      if (anchor) {
        const y = Math.round(anchor.y * 100);
        values = { ...values, subtitleX: s.subtitleX ?? Math.round(anchor.x * 100), subtitleY: y <= 65 ? y + 30 : y - 30 };
      }
    }
    const patch = studioPatch(edit, values);
    if (signature && ['signature', 'flip', 'logoGap', 'divider', 'dividerColor', 'dividerLength', 'dividerWidth'].some(k => Object.hasOwn(values, k))) {
      patch.frameDesign = { ...patch.frameDesign, layoutRevision: 1 };
    }
    update(patch);
  };
  function slider(key: NumberKey, label: string, fallback: number, min: number, max: number,
    unit = '%', step: 1 | 0.1 = 1, commit = (value: number) => apply({ [key]: value })) {
    return rangeControl(key, label, s[key] ?? fallback, min, max, unit, step, commit);
  }
  function rangeControl(key: string, label: string, current: number, min: number, max: number,
    unit: string, step: 1 | 0.1, commit: (value: number) => void) {
    return <div className="studio-slider" key={key}>
      <div><span>{label}</span><span>
        <FramePercentInput label={label + ' 직접 입력'} value={current} min={min} max={max} step={step} onCommit={commit} />{unit}
      </span></div>
      <input type="range" aria-label={label} value={current} min={min} max={max} step={step}
        onChange={event => commit(event.currentTarget.valueAsNumber)} />
    </div>;
  }
  function toggle(key: FlagKey, label: string, fallback = false) {
    return <label className="frame-design-check"><input type="checkbox" checked={s[key] ?? fallback}
      onChange={event => apply({ [key]: event.target.checked })} />{label}</label>;
  }
  function select<K extends ChoiceKey>(key: K, label: string, fallback: NonNullable<StudioOptions[K]> | '',
    options: [NonNullable<StudioOptions[K]> | '', string][]) {
    return <label className="frame-design-label frame-inline">{label}
      <select aria-label={label} value={s[key] ?? fallback} onChange={event => apply({ [key]: event.target.value || undefined })}>
        {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
      </select>
    </label>;
  }
  function color(key: ColorKey, label: string, fallback: string) {
    return <div className="studio-color"><label>{label}
      <input type="color" aria-label={label} value={s[key] ?? fallback}
        onChange={event => apply({ [key]: event.currentTarget.value, ...(key === 'accentColor' && { showAccent: true }) })} /></label>
      <button className="frame-action" type="button" disabled={s[key] === undefined} aria-label={label + ' 초기화'}
        onClick={() => apply({ [key]: undefined })}>초기화</button>
    </div>;
  }
  function linkedInsets(value: number) {
    apply({ marginTop: value, marginLeft: value, marginRight: value, marginBottom: value });
  }
  function coverPositions() {
    const layout = preview?.footerLayout;
    const box = layout?.elements.find(item => item.id === 'caption')?.box;
    const saved = edit.frameDesign?.regionPositions?.magazine?.caption;
    const point = saved ?? (box && layout?.region ? footerPosition(layout.region.bounds, box) : { x: .5, y: .05 });
    const label = s.coverTitleMode === 'linked' ? '제목과 부제목' : '표지 제목';
    return <details>
      <summary>제목·부제목 위치</summary>
      {select('coverTitleMode', '표지 문구 배치', '', [['', '기본 배치'], ['linked', '함께 이동'], ['separate', '따로 배치']])}
      {edit.caption.trim() && (['x', 'y'] as const).map(axis => rangeControl(axis,
        label + (axis === 'x' ? ' 가로 위치' : ' 세로 위치'), Math.round(point[axis] * 1000) / 10, 0, 100, '%', .1,
        value => update({ frameDesign: withFooterPositions(edit, { caption: { ...point, [axis]: value / 100 } }) })))}
      {s.coverTitleMode === 'separate' && <>
        {slider('subtitleX', '부제목 가로 위치', 50, 0, 100)}
        {slider('subtitleY', '부제목 세로 위치', 30, 0, 100)}
      </>}
      <p className="control-note">표지 안에서 0%는 왼쪽·위쪽, 100%는 오른쪽·아래쪽입니다.</p>
      <button type="button" className="frame-action" onClick={() => update(resetCoverPositions(edit))}>제목·부제목 위치 초기화</button>
    </details>;
  }
  const border = blur ? blurredPrintDefaults : printPhotoBorderDefaults;
  const divider = s.divider ?? (signature && !!edit.frameDesign?.captureBlock && edit.frameDesign.separator !== false);
  return <div className="studio-controls">
    {signature && <>
      {s.signature && <button type="button" className="frame-action" onClick={() => apply({ signature: undefined })}>기본 위치로 복원</button>}
      {s.signature === 'free' && <p className="control-note">미리보기에서 글자와 로고를 끌어서 원하는 위치에 놓으세요.</p>}
      {toggle('flip', '정보 좌우 바꾸기')}
      {slider('logoGap', '로고 간격', 14, 0, 100, '‰')}
    </>}
    {paper && <>
      {edit.frameDesign?.roundedCorners && slider('radius', '모서리 둥글기', 2, 0, 20, '%', .1)}
    </>}
    {(paper || signature || frame === 'vertical-band') && color('paperColor',
      frame === 'vertical-band' ? '띠지 바탕색' : '사용자 지정 배경색', frameBackgroundColor(edit))}
    {frame === 'vertical-band' && <>
      {select('bandSide', '띠지 위치', 'left', [['left', '왼쪽'], ['right', '오른쪽']])}
      {slider('bandWidth', '띠지 너비', 20.8, 8, 60, '%', .1)}
      {toggle('showAccent', '포인트 색면 표시', !!edit.caption.trim())}
      {s.accentHeight === 0 && <p role="status" className="frame-warning">색면 높이가 0%라 지명도 보이지 않습니다. 글자만 남기려면 높이를 복원하고 색면 표시를 끄세요.</p>}
      {s.accentHeight === 0 && <button type="button" className="frame-action" onClick={() => apply({ accentHeight: 35, showAccent: false })}>지명만 보이기</button>}
      {color('accentColor', '포인트 색상', '#a53221')}
      {!!preview?.accentColors?.length && <div className="studio-tones" role="group" aria-label="사진 대표색">
        {preview.accentColors.map((value, i) => <button key={i} type="button" aria-label={'대표색 ' + (i + 1) + ' ' + value}
          title={value} style={{ backgroundColor: value }} aria-pressed={s.accentColor === value}
          onClick={() => apply({ accentColor: value, showAccent: true })} />)}
      </div>}
      <details><summary>색면과 세로 글자</summary>
        {select('accentPosition', '색면 위치', 'top', [['top', '위'], ['middle', '가운데'], ['bottom', '아래']])}
        {slider('accentHeight', '색면 높이', 35, 0, 80)}
        {slider('accentWidth', '색면 너비', 100, 10, 100)}
        {color('accentTextColor', '지명 글자색', '#fff9ea')}
        {select('titleDirection', '지명 방향', 'stack', [['stack', '세로쓰기'], ['clockwise', '시계 방향'], ['counterclockwise', '반시계 방향']])}
        {select('infoDirection', '촬영 정보 방향', 'down', [['down', '위에서 아래'], ['up', '아래에서 위']])}
        {select('bandLine', '띠지 구분선', 'none', [['none', '없음'], ['vertical', '세로선'], ['horizontal', '가로선']])}
        {select('bandLogo', '띠지 로고 위치', 'free', [['top', '상단'], ['bottom', '하단'], ['free', '자유 배치']])}
      </details>
    </>}
    {blur && <>
      <details open><summary>사진과 배경 사이 여백</summary>
        <label className="frame-design-check"><input type="checkbox" checked={linked} onChange={event => {
          setLinked(event.target.checked);
          if (event.target.checked) linkedInsets(s.marginTop ?? blurInsets.marginTop);
        }} />네 변 함께 조절</label>
        {edges.map((key, i) => slider(key, ['위 여백', '오른쪽 여백', '하단 정보 여백', '왼쪽 여백'][i],
          blurInsets[key], 0, 60, '%', .1, linked ? linkedInsets : undefined))}
        {s.marginBottom !== undefined && s.marginBottom < 8 && <p className="control-note">
          하단이 좁으면 촬영 정보가 작아집니다. 팔레트를 켜면 최소 8%를 확보합니다.</p>}
      </details>
      <details><summary>배경 보정</summary>
        {slider('blur', '배경 흐림', blurredPrintDefaults.blur, 0, 100)}
        {slider('brightness', '배경 밝기', blurredPrintDefaults.brightness, 0, 200)}
        {slider('saturation', '배경 채도', blurredPrintDefaults.saturation, 0, 200)}
        {toggle('autoInk', '배경 밝기에 따라 자동 글자색 변경')}
        {toggle('shadow', '글자 그림자')}
      </details>
      {toggle('blurBlock', '촬영 정보 블록 · 로고와 카메라·렌즈·필름')}
    </>}
    {(paper || blur) && <details><summary>사진 경계선</summary>
      {slider('borderWidth', '경계선 두께', border.borderWidth, 0, 40, '‰', .1)}
      {color('borderColor', '사진 경계선 색상', border.borderColor)}
      <p className="control-note">사진 바깥 여백에 표시합니다. 두께 0은 선을 숨기고, 1‰는 사진 짧은 변의 0.1%입니다.</p>
    </details>}
    {(signature || blur) && <>
      {toggle('divider', '정보 구분선', divider)}
      {divider && <details open><summary>구분선 설정</summary>
        {slider('dividerLength', '구분선 길이', 100, 10, 100)}
        {slider('dividerWidth', '구분선 두께', 1, 1, 12, 'px')}
        {color('dividerColor', '구분선 색상', inheritedFrameTextColor(edit))}
      </details>}
    </>}
    {frame === 'magazine' && <>
      {slider('headingSize', '표지 제목 크기', edit.frameDesign?.slotStyles?.caption?.size ?? edit.captionSize ?? 100, 10, 400)}
      {toggle('coverInfoLine', '제목 아래에 카메라와 필름 한 줄로 표시')}
      <label className="frame-design-label">표지 부제목
        <input type="text" maxLength={120} value={s.subtitle ?? ''} placeholder="부제목 입력"
          onChange={event => apply({ subtitle: event.currentTarget.value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '') || undefined })} />
      </label>
      {s.subtitle && slider('subtitleSize', '부제목 크기', 100, 10, 400)}
      {coverPositions()}
      {toggle('shadow', '글자 그림자')}
      {slider('coverMargin', '표지 하단 여백', edit.frameDesign?.palette ? 8 : 0, 0, 60)}
      {edit.frameDesign?.palette && <p className="control-note">팔레트를 켜면 하단 여백을 최소 8% 확보합니다.</p>}
    </>}
  </div>;
}
