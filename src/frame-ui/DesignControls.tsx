import { useId, useRef, useState } from 'react';
import { frameStyleSizeMax, frameStyleSizeMin } from '../frameText';
import { FramePercentInput } from './FramePercentInput';
import { PaletteControls } from './PaletteControls';
import { studioOptions, studioPatch } from './studio';
import type { ReactNode } from 'react';
import { LocalLogoLibrary } from './LocalLogoLibrary';
import { brandCatalog, resolveCaptureBrand, missingLogo } from './brandCatalog';
import { availableInformation, frameContent } from './content';
import { designOptions, filmTokenLimit, frameBackgrounds, frameLogoSize, frameTextColor, informationFields, informationLabels, instantFitLabels, isDesignedFrame, isInstantFrame, isSocialFrame, setCaptureBlockHeight, solverTemplate, validFilmToken, withFrameLogoSize, withoutPalettePosition } from './settings';
import type { DesignFrameSettings, DesignMetadata, FilmCode, FrameDesign, InformationField } from './settings';
import { useFrameTextInput } from './useFrameTextInput';
import { effectiveFrameLayout } from './layoutControls';
import { MetadataInput, metadataEditPatch, metadataRestorePatch } from './MetadataInput';
import { capturePanelEdit, captureValues, hasCaptureValues, rollCaptureValues } from './captureValues';
import type { CaptureBatchRequest } from './captureValues';
import { footerElementLabels } from './footerElementLabels.ts';
import { frameCaptureMetadata, frameMetadataState, metadataInputValue, parseMetadataInput } from './metadataOverrides';
import type { MetadataOverrideKey } from './metadataOverrides';
import { fittedCaptureElements, fittedPercentLabel } from './previewCapture.ts';
import type { FooterPreview } from './previewCapture.ts';

const numericFields: readonly InformationField[] = ['iso', 'focalLength', 'aperture', 'shutter'];
const textPositions = [
  { key: 'textPositionX', control: 'text-position-x', label: '글자 묶음 가로 위치', axis: 'x' },
  { key: 'textPositionY', control: 'text-position-y', label: '글자 묶음 세로 위치', axis: 'y' },
] as const;
const logoPositions = [
  { key: 'logoPositionX', control: 'logo-position-x', label: '로고 가로 위치', axis: 'x' },
  { key: 'logoPositionY', control: 'logo-position-y', label: '로고 세로 위치', axis: 'y' },
] as const;

export type FrameView = 'shape' | 'capture' | 'content' | 'output';

function luminance(hex: string) {
  return [0.2126, 0.7152, 0.0722].reduce((sum, weight, index) => {
    const channel = Number.parseInt(hex.slice(1 + 2 * index, 3 + 2 * index), 16) / 255;
    return sum + weight * (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  }, 0);
}

function useFilmTokenInput(edit: DesignFrameSettings, value: string | null, commit: (value: string | null) => void) {
  return useFrameTextInput(edit, 'metadata', value ?? '', text => commit(text || null), {
    maxLength: filmTokenLimit, error: text => validFilmToken(text) ? '' : '줄바꿈과 제어 문자를 제거해 주세요.',
  });
}

function mergeFrameDesign(design: FrameDesign | undefined, patch: Partial<FrameDesign>): FrameDesign {
  const next = { ...design, ...patch };
  if (next.fields) next.fields = [...next.fields];
  return next;
}

function renderInstantPhotoPlacement(id: string, options: ReturnType<typeof designOptions>,
  layout: ReturnType<typeof effectiveFrameLayout>, change: (patch: Partial<FrameDesign>) => void) {
  return <>
    <label className="frame-design-label" htmlFor={`${id}-fit`}>사진 배치
      <select id={`${id}-fit`} aria-label="사진 배치" value={options.fit}
        onChange={event => change({ fit: event.target.value as FrameDesign['fit'] })}>
        <option value="photo">{instantFitLabels.photo} · 사진 비율에 맞춰 프레임 조정</option>
        <option value="contain">{instantFitLabels.contain} · 고정 창에 사진 전체 표시</option>
        <option value="cover">{instantFitLabels.cover} · 사진 일부 잘림</option>
      </select>
    </label>
    <details className="context-help">
      <summary>즉석사진 창과 자르기</summary>
      <p>{options.fit === 'photo' ? '자르기 후의 사진 전체를 감싸도록 창과 외곽 크기를 조정합니다.'
        : `사진 창 비율은 고정됩니다. ${options.fit === 'cover' ? '창 밖으로 나간 사진은 잘립니다.' : '남는 공간에는 프레임 색이 보입니다.'}`} 기존 보정의 자르기는 유지됩니다.</p>
    </details>
    {options.fit === 'cover' && layout && <p className="control-note">{!layout.positionX && !layout.positionY
      ? '사진과 창의 비율이 같아 위치 조절이 필요 없습니다.'
      : `사진이 잘리는 ${layout.positionX ? '가로' : '세로'} 방향만 조절할 수 있습니다.`}</p>}
    {options.fit === 'cover' && (['positionX', 'positionY'] as const).map((key, index) => (!layout || layout[key]) && <label key={key} className="slider-control" htmlFor={`${id}-${key}`}>
      <span className="slider-heading"><span>{index === 0 ? '사진 가로 위치' : '사진 세로 위치'}</span><output htmlFor={`${id}-${key}`}>{Math.round(options[key] * 100)}%</output></span>
      <input id={`${id}-${key}`} type="range" aria-label={index === 0 ? '사진 가로 위치' : '사진 세로 위치'} min={0} max={1} step={0.01} value={options[key]}
        onChange={event => change({ [key]: Number(event.target.value) })} />
      <span className="slider-extremes"><span>{index === 0 ? '왼쪽' : '위'}</span><span>{index === 0 ? '오른쪽' : '아래'}</span></span>
    </label>)}
  </>;
}

function renderCaptureBlockHeight({ edit, update, measuredBlockHeight, blockLayout }: {
  edit: DesignFrameSettings; update: (patch: Partial<DesignFrameSettings>) => void;
  measuredBlockHeight?: number; blockLayout?: FooterPreview;
}) {
  const { frame, frameDesign } = edit;
  if (frame === 'none' || !frameDesign?.captureBlock) return null;
  const height = frameDesign.captureBlockHeights?.[frame];
  const fitLimit = height !== undefined && measuredBlockHeight !== undefined && Math.abs(height - measuredBlockHeight) < 1e-8
    ? blockLayout?.captureBlockFitLimit : undefined;
  const fitted = fitLimit ? fittedCaptureElements(blockLayout).map(({ id, fittedSize }) =>
    `${footerElementLabels[id]}${fittedSize === undefined ? '' : ` ${fittedPercentLabel(fittedSize)}`}`) : [];
  let fitHint: string | undefined;
  if (fitLimit === 'neighbors') fitHint = '주변 문구를 옮기거나 짧게 줄여 주세요.';
  if (fitLimit === 'width') fitHint = blockLayout?.elements.some(({ id }) => id === 'logo')
    ? '긴 촬영 정보 이름이나 로고 크기를 줄여 주세요.' : '카메라·렌즈·원필름 중 긴 이름을 짧게 줄여 주세요.';
  if (fitLimit === 'height') fitHint = height !== 100 ? '블록 높이를 늘리거나 표시할 촬영 항목을 줄여 주세요.'
    : edit.frame === 'magazine' ? '표시할 촬영 항목을 줄이거나 선택한 요소의 글자 크기를 낮춰 주세요.'
      : '프레임의 하단 높이를 늘리거나 표시할 촬영 항목을 줄여 주세요.';
  return <div className="frame-design-section">
    <label className="slider-control">
      <span className="slider-heading">구분선 길이 · 블록 높이 <output>{height !== undefined ? `${height}%`
        : measuredBlockHeight !== undefined ? `자동 · ${Math.round(measuredBlockHeight)}%` : '자동'}</output></span>
      <input type="range" aria-label="촬영 정보 블록 구분선 길이" min={10} max={100} step={1}
        value={height ?? Math.max(10, Math.min(100, Math.round(measuredBlockHeight ?? 50)))}
        onChange={event => update({ frameDesign: setCaptureBlockHeight(frameDesign, frame, Number(event.target.value)) })} />
    </label>
    <small>100%는 블록을 옮길 수 있는 영역의 전체 높이입니다.</small>
    {fitted.length > 0 && <p className="frame-warning" role="status">공간에 맞춰 축소됨 · {fitted.join(', ')}. {fitHint}</p>}
    <button type="button" className="frame-action" disabled={height === undefined}
      onClick={() => update({ frameDesign: setCaptureBlockHeight(frameDesign, frame) })}>자동 길이로 복원</button>
  </div>;
}

export function DesignControls({ edit, update, metadata, photoSize, measuredBlockHeight, blockLayout,
  view, viewId, appearance, advanced, advancedLabel = '고급 설정', caption, formatting, basicLogo, position,
  paletteInInspector, afterRoll, afterCapture, openCaptureBatch, allowRoll, appliedLook, embedded, editingPosition }: {
  edit: DesignFrameSettings; update: (patch: Partial<DesignFrameSettings>) => void; metadata?: DesignMetadata;
  photoSize?: { width: number; height: number }; measuredBlockHeight?: number; blockLayout?: FooterPreview;
  view: FrameView; viewId: string;
  appearance?: ReactNode; advanced?: ReactNode; advancedLabel?: string; caption?: ReactNode; formatting?: ReactNode;
  basicLogo?: ReactNode; position?: ReactNode; afterRoll?: ReactNode; afterCapture?: ReactNode;
  paletteInInspector?: boolean; appliedLook?: string; embedded?: boolean; editingPosition?: boolean;
  openCaptureBatch?: (request: CaptureBatchRequest) => void;
  allowRoll?: boolean;
}) {
  const id = useId();
  const textModeRef = useRef<HTMLSelectElement>(null);
  const [showFormatting, setShowFormatting] = useState(false);
  const designed = isDesignedFrame(edit.frame);
  const magazine = edit.frame === 'magazine';
  const social = isSocialFrame(edit.frame);
  const solver = solverTemplate(edit);
  const customFooter = !solver && edit.frame === 'split-signature' && edit.frameDesign?.footerLayout !== undefined;
  const templateFooter = !solver && edit.frame === 'split-signature' && (!customFooter || edit.frameDesign?.footerLayout?.base === 'template');
  const captureEdit = capturePanelEdit(edit);
  const captureOptions = designOptions(captureEdit);
  const options = designOptions(edit);
  const { paperColor, paletteCount } = studioOptions(edit);
  const instant = isInstantFrame(edit.frame);
  const layout = designed && !solver && !social ? effectiveFrameLayout(edit, photoSize) : undefined;
  const available = availableInformation(captureEdit, metadata);
  const selected = captureOptions.fields;
  const visibleCount = selected.filter(field => available.includes(field)).length;
  const remaining = available.filter(field => !selected.includes(field));
  const content = frameContent(captureEdit, metadata);
  const eligibleMetadata = frameCaptureMetadata(edit.frameDesign?.acceptScannerExif, metadata);
  const details = eligibleMetadata?.details;
  const inputValues = frameMetadataState(captureEdit, metadata);
  const rollValues = rollCaptureValues(edit, metadata);
  const selectionValues = captureValues(edit, metadata);
  function applyCapture(button: HTMLButtonElement, scope: 'roll' | 'selected') {
    const pending = button.closest('[data-frame-roll]')?.querySelector<HTMLInputElement>(
      'input[data-frame-draft="invalid"], input[data-frame-draft="composing"]');
    if (pending) { pending.focus(); return; }
    openCaptureBatch?.(scope === 'roll'
      ? { label: '현재 사진의 필름 정보', values: rollValues, scope }
      : { label: '현재 사진', values: selectionValues, scope });
  }
  const legacySummary = !!eligibleMetadata?.settings?.trim() && ![
    details?.iso, details?.focalLength, details?.focalLength35mm, details?.fNumber, details?.exposureTime,
  ].some(value => value !== undefined);
  const manualNumeric = ['iso', 'focalLength', 'focalLength35mm', 'aperture', 'shutter'].some(field => inputValues[field as MetadataOverrideKey].manual);
  const summaryShown = !manualNumeric && numericFields.every(field => selected.includes(field)) && captureOptions.focalLength === 'actual';
  const manualCamera = inputValues.camera.manual ? String(inputValues.camera.value ?? '') : undefined;
  const automaticBrandId = resolveCaptureBrand(metadata, edit.frameDesign?.acceptScannerExif, manualCamera);
  const automaticBrand = brandCatalog.find(brand => brand.id === automaticBrandId);
  const logo = edit.frame === 'white' ? edit.frameDesign?.whiteLogo : edit.frame === 'instant' ? edit.frameDesign?.instantLogo : options.logo;
  const hasLogo = logo === 'auto' ? !!automaticBrand : brandCatalog.some(item => item.id === logo);
  const resizeLogo = (size: number) => update({ frameDesign: withFrameLogoSize(edit, size) });
  function change(patch: Partial<FrameDesign>) {
    update({ frameDesign: mergeFrameDesign(edit.frameDesign, patch) });
  }
  function selectBackground(background: keyof typeof frameBackgrounds) {
    const design = paperColor ? studioPatch(edit, { paperColor: undefined }).frameDesign : edit.frameDesign;
    update({ frameDesign: mergeFrameDesign(design, designed ? { background } : { basicBackground: background }) });
  }
  const filmCode = edit.frameDesign?.filmCode ?? { stock_code: null, frame_number: null, user_override_visible: null };
  function changeFilmCode(patch: Partial<FilmCode>) {
    change({ filmCode: { ...filmCode, ...patch } });
  }
  const stockCode = useFilmTokenInput(edit, filmCode.stock_code, stock_code => changeFilmCode({ stock_code }));
  const frameNumber = useFilmTokenInput(edit, filmCode.frame_number, frame_number => changeFilmCode({ frame_number }));
  function positionSlider({ key, control, label, axis }: (typeof textPositions | typeof logoPositions)[number]) {
    const value = options[key];
    return <label key={key} className="slider-control" htmlFor={`${id}-${key}`}>
      <span className="slider-heading"><span>{label}</span><output htmlFor={`${id}-${key}`}>{value === undefined ? '기본' : `${Math.round(value * 100)}%`}</output></span>
      <input id={`${id}-${key}`} type="range" aria-label={label} data-frame-control={control}
        aria-valuetext={value === undefined ? '프레임 기본 위치' : undefined} min={0} max={1} step={0.01} value={value ?? .5}
        onChange={event => change({ [key]: Number(event.target.value) })} />
      <span className="slider-extremes"><span>{axis === 'x' ? '왼쪽' : '위'}</span><span>{axis === 'x' ? '오른쪽' : '아래'}</span></span>
    </label>;
  }
  function captureDesign(patch: Partial<FrameDesign>): FrameDesign {
    return mergeFrameDesign(captureEdit.frameDesign, patch);
  }
  function changeCapture(patch: Partial<FrameDesign>) {
    update({ frameDesign: captureDesign(patch) });
  }
  function toggleScannerCandidate() {
    const { acceptScannerExif, ...design } = captureEdit.frameDesign ?? {};
    update({ frameDesign: acceptScannerExif ? design : { ...design, acceptScannerExif: true } });
  }
  const author = useFrameTextInput(edit, 'author', captureOptions.author, value => changeCapture({ author: value }));
  const camera = useFrameTextInput(edit, 'metadata', metadataInputValue('camera', inputValues.camera.value), value => update(metadataEditPatch(edit, 'camera', value, metadata)), {
    maxLength: 100, error: text => { const parsed = parseMetadataInput('camera', text); return 'error' in parsed ? parsed.error : ''; },
  });
  const film = useFrameTextInput(edit, 'filmName', edit.filmName ?? '', value => update({ filmName: value,
    frameDesign: captureDesign(value.trim() && edit.filmName === undefined && !selected.includes('film')
      ? { fields: [...selected, 'film'] } : {}) }));
  const hasText = [content.caption, content.author, content.camera, content.lens, content.film, content.settings, content.dateTime].some(line => line.trim());
  const background = edit.frame === 'blurred-print' ? frameBackgrounds.black : paperColor ?? frameBackgrounds[options.background];
  const autoTextColor = frameTextColor(edit.frame, { background: options.background, textColor: 'auto' });
  const textColor = options.textColor === 'auto' ? autoTextColor : options.textColor;
  const levels = [luminance(textColor), luminance(background)];
  const lowContrast = !magazine && options.textColor !== 'auto' && hasText
    && (Math.max(...levels) + .05) / (Math.min(...levels) + .05) < 4.5;
  const cameraHidden = !!inputValues.camera.value && !selected.includes('camera');
  const authorOnly = !content.caption;
  const cameraOnly = !content.caption && !content.author;
  const dateEffective = selected.includes('date') && !!inputValues.date.value;
  const focalAvailable = inputValues.focalLength.value != null || inputValues.focalLength35mm.value != null
    || (legacySummary && numericFields.every(field => selected.includes(field)));
  const authorField = <div>
    <label className="caption-label" htmlFor={`${id}-author`}>{customFooter ? '아이디' : '작가명'}
      <input {...author.input} id={`${id}-author`} type="text" aria-label={customFooter ? '아이디' : '작가명'}
        placeholder={customFooter ? '예: photo_id' : '예: 김하늘'} aria-describedby={author.error ? `${id}-author-error` : undefined} />
    </label>
    {author.error && <p className="frame-warning" role="status" id={`${id}-author-error`}>{author.error}</p>}
    {author.recover && <button className="frame-action" type="button" onClick={author.recover}>작가명의 제어 문자 제거</button>}
  </div>;
  const legacyHidden = [designed && !!edit.captureFields?.length && '기존 촬영 정보 선택'].filter(Boolean);

  function visibility(field: InformationField) {
    const checked = selected.includes(field), present = available.includes(field);
    return <label key={field} className={'frame-capture-visibility' + (!present ? ' unavailable' : '')}>
      <input type="checkbox" aria-label={`${informationLabels[field]} 표시`} aria-describedby={`${id}-info-${field}`}
        checked={checked} disabled={!present && !checked}
        onChange={event => changeCapture({ fields: event.target.checked ? [...selected, field] : selected.filter(item => item !== field) })} />
      <span><strong>{informationLabels[field]}</strong><span id={`${id}-info-${field}`}>{present
        ? field === 'film' || inputValues[field === 'focalLength' && captureOptions.focalLength === 'equivalent' ? 'focalLength35mm' : field as MetadataOverrideKey]?.manual ? '직접 입력' : '원본에서 자동'
        : legacySummary && numericFields.includes(field) ? checked
          ? '개별 값 없음 · 이전 요약의 선택 항목'
          : '개별 값 없음 · 이전 촬영값 요약 스위치로 함께 표시'
        : checked ? '정보 없음 · 선택은 보관 중' : '정보 없음'}</span></span>
    </label>;
  }

  function panel(key: FrameView) {
    return {
      id: `${viewId}-${key}`, 'data-frame-view': key, hidden: view !== key,
      role: embedded ? undefined : 'tabpanel', 'aria-labelledby': embedded ? undefined : `${viewId}-tab-${key}`,
    };
  }

  function displaySwitch(field: 'camera' | 'lens' | 'film') {
    const checked = selected.includes(field);
    const present = available.includes(field);
    const status = present ? checked ? '표시' : '숨김' : checked ? '입력 시 표시' : '정보 없음';
    return <label className="capture-switch" title={`${informationLabels[field]} · ${status}`}>
      <span className="sr-only" id={`${id}-info-${field}`}>{!present ? '정보 없음'
        : field === 'film' || inputValues[field].manual ? '직접 입력' : '원본에서 자동'}</span>
      <input type="checkbox" aria-label={`${informationLabels[field]} 표시`} aria-describedby={`${id}-info-${field}`} checked={checked} disabled={!present && !checked}
        onChange={event => changeCapture({ fields: event.target.checked ? [...selected, field] : selected.filter(item => item !== field) })} />
    </label>;
  }

  const canPositionText = hasText && !solver && !customFooter && !edit.frameDesign?.decorationPositions?.caption;
  const canPositionLogo = designed && hasLogo && !solver && !customFooter && !edit.frameDesign?.decorationPositions?.logo;
  const hasAdvancedPosition = !social && (templateFooter || canPositionText || canPositionLogo);
  const heightControl = !social && renderCaptureBlockHeight({ edit, update, measuredBlockHeight, blockLayout });
  const arrangement = edit.frame !== 'none' && <section className="frame-panel-section frame-content-position" aria-label="위치 편집">
      <h3>글·로고 배치</h3>
      {position}
      {view === 'content' && heightControl}
      {hasAdvancedPosition && <details className="frame-design-section" data-frame-layout>
        <summary>위치 세부 설정</summary>
        {templateFooter && <>
          <label className="frame-design-label" htmlFor={`${id}-layout`}>정보 배치
            <select id={`${id}-layout`} aria-label="정보 배치" value={options.layout}
              onChange={event => change({ layout: event.target.value as FrameDesign['layout'] })}>
              <option value="compact">간결하게</option><option value="detailed">상세하게 · 촬영값과 카메라</option>
            </select>
          </label>
          <label className="frame-design-check"><input type="checkbox" aria-label="좌우 교환" checked={options.swapSides}
            onChange={event => change({ swapSides: event.target.checked })} />좌우 교환</label>
          <label className="frame-design-check"><input type="checkbox" aria-label="구분선 표시" checked={options.separator}
            onChange={event => change({ separator: event.target.checked })} />로고 옆 구분선</label>
        </>}
        {canPositionText && textPositions.map(positionSlider)}
        {canPositionLogo && logoPositions.map(positionSlider)}
      </details>}
    </section>;

  const typeSettings = edit.frame !== 'none' && <details className="frame-design-section">
    <summary>공통 글자 서식</summary>
    {instant && <p className="control-note">이 프레임의 글에는 아래 공통 글꼴과 크기를 적용합니다.</p>}
    {formatting}
    {designed && <div className="frame-primary">
      <label className="frame-design-label frame-inline" htmlFor={`${id}-text-mode`}>글자 색
        <select ref={textModeRef} id={`${id}-text-mode`} aria-label="글자 색 방식" value={options.textColor === 'auto' ? 'auto' : 'custom'}
          onChange={event => change({ textColor: event.target.value === 'auto' ? 'auto' : autoTextColor })}>
          <option value="auto">{magazine ? '표지 기본색 · 흰색' : '배경에 맞춰 자동'}</option><option value="custom">직접 선택</option>
        </select>
      </label>
      {options.textColor !== 'auto' && <label className="frame-design-label frame-inline" htmlFor={`${id}-text-color`}>직접 고른 글자 색
        <input id={`${id}-text-color`} type="color" aria-label="글자 색" value={options.textColor}
          onChange={event => change({ textColor: event.target.value })} />
      </label>}
      {lowContrast && <div className="frame-inline-notice">
        <p className="frame-warning" role="status">글자와 프레임 색이 비슷해 읽기 어려울 수 있습니다.</p>
        <button type="button" className="frame-action" onClick={() => {
          change({ textColor: 'auto' });
          textModeRef.current?.focus();
        }}>글자 색 자동으로 복구</button>
      </div>}
    </div>}
  </details>;

  return <>
    <div {...panel('shape')}>
      {appearance}
      {social && <p className="control-note">{edit.frame === 'vertical-band'
        ? '표시 내용 → 글·로고에서 지명을 입력하고 띠지 안의 요소를 옮길 수 있습니다.'
        : '표시 내용 → 글·로고에서 사진 아래의 요소를 옮길 수 있습니다.'}</p>}
      {edit.frame !== 'none' && !social && <label className="frame-design-check">
        <input type="checkbox" aria-label="촬영 정보 블록" aria-description="로고와 카메라, 렌즈, 필름을 모아 표시" checked={edit.frameDesign?.captureBlock === true}
          onChange={event => {
            const design = { ...edit.frameDesign };
            if (event.target.checked) design.captureBlock = true;
            else delete design.captureBlock;
            update({ frameDesign: Object.keys(design).length ? design : undefined });
          }} />
        로고와 촬영 정보 묶기
      </label>}
      {view === 'shape' && heightControl}
      {edit.frame !== 'none' && !magazine && edit.frame !== 'blurred-print' && <fieldset className="frame-background-options">
        <legend>프레임 색</legend>
        {(['white', 'black', 'ivory'] as const).map((background, index) => <label key={background}>
          <input type="radio" style={{ backgroundColor: frameBackgrounds[background] }} name={`${id}-background`} aria-label={`프레임 색 ${['화이트', '블랙', '아이보리'][index]}`}
            checked={!paperColor && options.background === background} onChange={() => selectBackground(background)} />
          {['화이트', '블랙', '아이보리'][index]}
        </label>)}
      </fieldset>}
      {edit.frame !== 'none' && <details key={advancedLabel} className="frame-design-section frame-advanced">
        <summary>{advancedLabel}</summary>
        {advanced}
        {instant && renderInstantPhotoPlacement(id, options, layout, change)}
      </details>}
    </div>
    <div {...panel('content')} className="content-inspector" data-moving={!!editingPosition}>
      {editingPosition ? arrangement : <h3 className="sr-only">문구와 작가명</h3>}
      <div className="frame-content-names">{caption}{authorField}</div>
      {!editingPosition && typeSettings}
      {editingPosition && <button type="button" className="frame-action frame-more-formatting"
        aria-controls={`${id}-format-controls`} aria-expanded={showFormatting}
        onClick={() => setShowFormatting(value => !value)}>
        {showFormatting ? '로고·팔레트·공통 서식 접기' : '로고·팔레트·공통 서식 보기'}
      </button>}
      <div className="content-format" id={`${id}-format-controls`} hidden={editingPosition && !showFormatting}>
        {edit.frame !== 'none' && <h3>{designed || basicLogo ? '로고와 팔레트' : '팔레트'}</h3>}
        {designed ? (
          <div className="frame-primary">
            <label className="frame-design-label frame-inline" htmlFor={`${id}-logo`}>카메라 로고
              <select id={`${id}-logo`} aria-label="표시할 로고" value={options.logo}
                aria-describedby={options.logo === 'auto' ? `${id}-logo-help` : undefined}
                onChange={event => change({ logo: event.target.value as FrameDesign['logo'] })}>
                <option value="auto">자동 · {automaticBrand?.label ?? (metadata?.review === 'scanner' ? '수동 카메라 우선' : '원본 카메라 기준')}</option><option value="none">로고 없음</option>
                {missingLogo(options.logo) && <option value={options.logo}>{missingLogo(options.logo)} · 파일 없음</option>}
                {brandCatalog.map(brand => <option key={brand.id} value={brand.id}>{brand.label}</option>)}
              </select>
            </label>
            {options.logo === 'auto' && <p className={automaticBrand || !brandCatalog.length ? 'sr-only' : 'control-note'} id={`${id}-logo-help`}>{metadata?.review === 'scanner' ? '촬영 정보의 자동 대응' : '원본 정보의 자동 대응'}: {automaticBrand?.label
              ?? '대응하는 브랜드 없음 · 로고가 표시되지 않아 크기를 조절할 수 없습니다.'}</p>}
          </div>
        ) : basicLogo}
        {(designed || basicLogo) && <LocalLogoLibrary />}
        {edit.frame !== 'none' && hasLogo && <div className="frame-type-size">
          <label>로고 크기
            <FramePercentInput label="로고 크기 직접 입력" value={frameLogoSize(edit)} min={frameStyleSizeMin}
              max={frameStyleSizeMax} step={1} onCommit={resizeLogo} />%
          </label>
          <input type="range" aria-label="로고 크기" min={frameStyleSizeMin} max={frameStyleSizeMax} step={1}
            value={frameLogoSize(edit)} onChange={event => resizeLogo(Number(event.target.value))} />
        </div>}
        {edit.frame === 'none' && <p className="frame-disabled-note">문구와 촬영 정보 설정은 보관 중입니다.</p>}
        <section className="frame-panel-section" aria-label="색상 장식">
          <div className="frame-design-section">
            <label className="frame-design-label frame-inline">컬러 팔레트
              <select aria-label="컬러 팔레트" value={edit.frameDesign?.palette ?? 'off'} onChange={event => {
                const { palette: _, ...rest } = edit.frameDesign ?? {};
                const palette = event.target.value;
                if (palette === 'strip' || palette === 'chips') change({ palette });
                else update({ frameDesign: Object.keys(rest).length ? rest : undefined });
              }}>
                <option value="off">표시 안 함</option>
                <option value="strip">색 띠</option>
                <option value="chips">색 조각{paletteCount ? ` · ${paletteCount}개` : ''}</option>
              </select>
            </label>
            {view === 'content' && options.palette && !paletteInInspector && <details>
              <summary>팔레트 세부 설정</summary>
              <PaletteControls edit={edit} update={update} />
            {edit.frame !== 'none' && <p className="control-note">{edit.frame === 'magazine'
              ? '팔레트를 켜면 표지 하단에 여백이 생깁니다. 위치 편집에서 팔레트를 옮길 수 있습니다.'
              : edit.frame === 'vertical-band' ? '위치 편집에서 띠지 안의 팔레트 위치를 조절할 수 있습니다.'
              : '위치 편집에서 하단 촬영 정보 여백 안의 팔레트 위치를 조절할 수 있습니다.'}</p>}
            </details>}
            {options.palette && edit.frame !== 'none' && edit.frameDesign?.palettePositions?.[edit.frame] &&
              <button className="frame-action" type="button" onClick={() =>
                update({ frameDesign: withoutPalettePosition(edit.frameDesign ?? {}, edit.frame) })}>팔레트 위치 초기화</button>}
          </div>
        </section>
        {editingPosition && typeSettings}
      </div>
      {!editingPosition && arrangement}
      {afterRoll}
    </div>
    <div {...panel('capture')} className="capture-inspector">
      <section aria-label="촬영 정보">
        <div className="capture-heading">
          <h3>표시 항목</h3>
          {edit.frame !== 'none' && <span>{visibleCount}개 표시 가능</span>}
        </div>
        {metadata?.review === 'scanner' && <details className="scan-source">
          <summary><strong>스캐너 정보 · {edit.frameDesign?.acceptScannerExif ? 'EXIF 사용 중' : '자동 입력 제외'}</strong>
            <span>{[metadata.camera, metadata.lens, metadata.date].filter(Boolean).join(' · ')}</span>
          </summary>
          <div className="frame-inline-notice" role="group" aria-label="스캐너 촬영 정보 확인">
            <p className="control-note">{edit.frameDesign?.acceptScannerExif ? '스캔 파일의 EXIF 사용 중' : '스캐너로 추정되는 정보 · 확인 전에는 표시하지 않습니다.'}</p>
            <button type="button" className="frame-action" onClick={toggleScannerCandidate}>
              {edit.frameDesign?.acceptScannerExif ? '스캐너 EXIF 채택 취소' : '감지한 EXIF 채택'}
            </button>
          </div>
        </details>}
        <section className="frame-design-section frame-roll" data-frame-roll aria-label="필름 정보 입력">
          {edit.frame === 'none' && <p className="control-note">입력값을 작업에 저장합니다. 사진에 표시하려면 프레임을 선택하세요.</p>}
          <div className="frame-roll-fields capture-names">
            <div className="capture-name">
              <label className="caption-label" htmlFor={`${id}-camera`}>카메라
                <input {...camera.input} id={`${id}-camera`} data-frame-input="camera" type="text" aria-label="카메라 표시 이름"
                  placeholder="예: Leica M6" title={camera.input.value}
                  aria-describedby={[`${id}-camera-source`, camera.error && `${id}-camera-error`, cameraHidden && `${id}-camera-hidden`].filter(Boolean).join(' ')} />
              </label>
              {displaySwitch('camera')}
              {camera.error && <p className="frame-warning" role="status" id={`${id}-camera-error`}>{camera.error}</p>}
              {camera.recover && <button className="frame-action" type="button" onClick={camera.recover}>카메라명의 제어 문자 제거</button>}
            </div>
            <div className="capture-name">
              <MetadataInput edit={edit} metadata={metadata} update={update} field="lens"
                sourceDescriptionId={`${id}-lens-source`} displayLabel="렌즈" />
              {displaySwitch('lens')}
            </div>
            <div className="capture-name">
              <label className="caption-label" htmlFor={`${id}-film`}>원필름
                <input {...film.input} id={`${id}-film`} data-frame-input="film" type="text" aria-label="원필름 이름" placeholder="예: Kodak Portra 400"
                  title={film.input.value} aria-describedby={`${id}-film-source${film.error ? ` ${id}-film-error` : ''}`} />
              </label>
              {displaySwitch('film')}
              {film.error && <p className="frame-warning" role="status" id={`${id}-film-error`}>{film.error}</p>}
              {film.recover && <button className="frame-action" type="button" onClick={film.recover}>필름명의 제어 문자 제거</button>}
            </div>
          </div>
          {appliedLook && <div className="capture-look">
            <span>적용 룩</span><strong>{appliedLook}</strong>
          </div>}
          <span className="sr-only" id={`${id}-film-source`}>촬영에 사용한 필름 이름입니다. 선택한 룩과 별도로 기록합니다.</span>
          {openCaptureBatch && <details className="capture-apply">
            <summary>다른 사진에 적용</summary>
            {allowRoll && <button type="button" disabled={!hasCaptureValues(rollValues)}
              onClick={event => applyCapture(event.currentTarget, 'roll')}>
              <span>같은 롤의 사진…</span><small>카메라, 렌즈, 원필름</small>
            </button>}
            <button type="button" disabled={!hasCaptureValues(selectionValues)}
              onClick={event => applyCapture(event.currentTarget, 'selected')}>
              <span>선택한 사진…</span><small>전달할 촬영 항목 선택</small>
            </button>
          </details>}
          <details className="context-help">
            <summary>원본 값과 표시 상태</summary>
            <div className="frame-metadata-source">
              <span id={`${id}-camera-source`}>{inputValues.camera.manual ? inputValues.camera.value ? '카메라 · 직접 입력' : '카메라 · 직접 비움'
                : inputValues.camera.original ? '카메라 · EXIF 자동 입력' : '카메라 정보 없음'}</span>
              {inputValues.camera.manual && <button type="button" className="frame-action" aria-label="카메라 표시 이름 원본 값으로 복원"
                onClick={() => { update(metadataRestorePatch(edit, 'camera')); camera.input.ref.current?.focus(); }}>원본 값으로 복원</button>}
            </div>
            {inputValues.camera.manual && <p className="control-note">원본 촬영 정보: {inputValues.camera.original || '카메라 정보 없음'}</p>}
            {cameraHidden && <div className="frame-inline-notice">
              <p className="control-note" id={`${id}-camera-hidden`}>입력한 이름은 현재 숨겨져 있습니다.</p>
              <button className="frame-action" type="button" onClick={() => {
                changeCapture({ fields: [...selected, 'camera'] });
                camera.input.ref.current?.focus();
              }}>카메라명 표시</button>
            </div>}
            <div className="frame-metadata-source">
              <span id={`${id}-lens-source`}>{inputValues.lens.original ? '렌즈 원본: ' + inputValues.lens.original : '렌즈 원본 정보 없음'}</span>
              {inputValues.lens.manual && <button type="button" className="frame-action" aria-label="렌즈명 원본 값으로 복원"
                onClick={event => {
                  update(metadataRestorePatch(edit, 'lens'));
                  event.currentTarget.closest('[data-frame-roll]')?.querySelector<HTMLInputElement>('[data-frame-input="lens"]')?.focus();
                }}>원본 값으로 복원</button>}
            </div>
            {!!edit.filmName?.trim() && !selected.includes('film') && <div className="frame-inline-notice">
              <p className="control-note">입력한 필름명은 현재 숨겨져 있습니다.</p>
              <button className="frame-action" type="button" onClick={() => changeCapture({ fields: [...selected, 'film'] })}>필름명 표시</button>
            </div>}
          </details>
        </section>
        {afterCapture}
        {solver && <details className="frame-design-section" aria-label="사진별 필름 코드">
          <summary>필름 코드 · 프레임 번호</summary>
          <div className="frame-roll-fields">
            {([['필름 종목 코드', stockCode], ['프레임 번호', frameNumber]] as const).map(([label, field]) => <div key={label}>
              <label className="caption-label">{label}<input {...field.input} type="text" aria-label={label} /></label>
              {field.error && <p className="frame-warning" role="status">{field.error}</p>}
            </div>)}
            <label className="frame-design-label">필름 코드 표시
              <select aria-label="필름 코드 표시" value={String(filmCode.user_override_visible ?? 'default')}
                onChange={event => changeFilmCode({ user_override_visible: event.target.value === 'default' ? null : event.target.value === 'true' })}>
                <option value="default">프레임 기본값 · {solver.film_code_slot.defaultVisible ? '표시' : '숨김'}</option><option value="true">표시</option><option value="false">숨김</option>
              </select>
            </label>
          </div>
        </details>}
        <section aria-label="촬영 정보·이름">

          <details className="frame-design-section">
            <summary>촬영 정보 세부 설정</summary>

            <div className="frame-capture-group" role="group" aria-label="촬영 정보 자동 표기">
              <h4>촬영 정보 자동 표기 <span className="frame-section-status">원본 기준</span></h4>
              <MetadataInput edit={edit} metadata={metadata} update={update} field="date" />
              {visibility('date')}
              <div className="frame-metadata-actions frame-name-actions" role="group" aria-label="이름 중심으로 표시">
                <button type="button" disabled={!content.author} onClick={() => changeCapture({ fields: [], logo: 'none' })}>
                  {authorOnly ? '작가명만' : '작가명과 문구'}</button>
                <button type="button" disabled={!available.includes('camera')} onClick={() => changeCapture({ fields: ['camera'], logo: 'none' })}>
                  {cameraOnly ? '카메라명만' : !content.caption ? '카메라명과 작가명' : '카메라명과 기존 문구'}</button>
              </div>
              <details className="context-help">
                <summary>이름만 표시할 때 숨기는 항목</summary>
                <p>다른 촬영 정보와 로고를 숨깁니다.{!cameraOnly && ' 입력한 문구와 작가명은 유지됩니다.'}</p>
              </details>
              {legacyHidden.length > 0 && <p className="control-note frame-retained-note">{legacyHidden.join('과 ')}은 보관 중이며 이 프레임에는 표시되지 않습니다.</p>}
              <section aria-label="표시할 항목">
                <h5 className="frame-capture-edit-title">표시할 항목 <span className="frame-section-status">{selected.length}개 선택</span></h5>
                {selected.length !== visibleCount && <p className="control-note">선택한 {selected.length}개 중 {visibleCount}개 표시 가능</p>}
                {legacySummary && <div role="group" aria-label="이전 촬영값 요약">
                  <label className="frame-design-check">
                    <input type="checkbox" aria-label="이전 촬영값 요약 표시" checked={summaryShown} aria-describedby={`${id}-legacy-summary-help`}
                      disabled={manualNumeric}
                      onChange={event => change(event.target.checked
                        ? { fields: [...selected, ...numericFields.filter(field => !selected.includes(field))], focalLength: 'actual' }
                        : { fields: selected.filter(field => !numericFields.includes(field)) })} />
                    이전 촬영값 요약 표시 · {summaryShown ? '표시 중' : '숨김'}
                  </label>
                  <p className="control-note" id={`${id}-legacy-summary-help`}>이전 촬영값은 한 줄 요약으로만 보관되어 개별 값으로 나누어 선택할 수 없습니다.</p>
                  <details className="context-help">
                    <summary>이전 촬영값 요약의 표시 방식</summary>
                    <p>ISO·초점거리·조리개·셔터 속도를 함께 선택하거나 해제합니다. 요약을 켜면 초점거리 기준은 실제 값으로 돌아가며, 요약은 저장된 문구 그대로 표시합니다.</p>
                  </details>
                  <p className="control-note">보관된 요약: {eligibleMetadata?.settings}</p>
                  {manualNumeric && <p className="control-note">직접 수정한 촬영값을 사용 중입니다. 촬영값을 모두 원본으로 복원하면 이전 요약을 다시 표시할 수 있습니다.</p>}
                </div>}
                {(!metadata || metadata.status === 'missing' || metadata.status === 'unreadable') && <p className="control-note">{!metadata
                  ? '이 작업에 보관된 촬영 정보가 없습니다.'
                  : metadata.status === 'unreadable' ? '이 파일의 촬영 정보를 읽지 못했습니다.' : '이 파일에는 표시할 촬영 정보가 없습니다.'} 카메라·렌즈·필름명과 촬영값을 직접 입력할 수 있습니다.</p>}
                <div className="frame-metadata-actions">
                  <button type="button" disabled={remaining.length === 0} onClick={() => changeCapture({ fields: [...selected, ...remaining] })}>있는 정보 모두 선택</button>
                  <button type="button" aria-label="촬영 정보 선택 해제" disabled={selected.length === 0} onClick={() => changeCapture({ fields: [] })}>선택 해제</button>
                </div>
                <div className="capture-info-options">{informationFields.filter(field => !['camera', 'lens', 'date', 'film'].includes(field)).map(visibility)}</div>
                <h5 className="frame-capture-edit-title">촬영값 직접 수정</h5>
                <p className="control-note">원본 촬영 정보는 유지됩니다. 촬영값은 Enter를 누르거나 입력칸을 벗어나면 적용됩니다.</p>
                <div className="frame-capture-inputs">
                  {(['iso', 'aperture', 'shutter', 'focalLength', 'focalLength35mm', 'time'] as const).map(field =>
                    <MetadataInput key={field} field={field} edit={edit} metadata={metadata} update={update} />)}
                </div>
                <label className="frame-design-label" htmlFor={`${id}-focal`}>초점거리 기준
                  <select id={`${id}-focal`} aria-label="초점거리 기준" value={captureOptions.focalLength} disabled={!focalAvailable}
                    onChange={event => changeCapture({ focalLength: event.target.value as FrameDesign['focalLength'] })}>
                    <option value="actual">실제 초점거리</option><option value="equivalent">35mm 환산 초점거리</option>
                  </select>
                  {!focalAvailable && <span className="frame-field-help">확인된 초점거리가 없어 현재 적용되지 않습니다.</span>}
                  {focalAvailable && !selected.includes('focalLength') && <span className="frame-field-help">초점거리 표시를 켜면 적용됩니다.</span>}
                </label>
                <label className="frame-design-label" htmlFor={`${id}-date`}>날짜 구분자
                  <select id={`${id}-date`} aria-label="날짜 구분자" value={captureOptions.dateStyle} disabled={!dateEffective}
                    onChange={event => changeCapture({ dateStyle: event.target.value as FrameDesign['dateStyle'] })}>
                    <option value="slashes">슬래시 · 2026/11/05</option><option value="dots">점 · 2026.11.05</option>
                  </select>
                  {!dateEffective && <span className="frame-field-help">{selected.includes('date')
                    ? '형식을 바꿀 수 있는 날짜가 없습니다.' : '촬영 날짜 표시를 켜면 적용할 수 있습니다.'}</span>}
                </label>
                {content.warnings.length > 0 && <div className="frame-design-warnings" role="status">{content.warnings.map(warning => <p key={warning}>{warning}</p>)}</div>}
              </section>
            </div>
          </details>
        </section>
      </section>
    </div>
  </>;
}
