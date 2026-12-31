import { capturePanelEdit, hasCaptureSelection } from './captureValues';
import { useId } from 'react';
import { useFrameTextInput } from './useFrameTextInput';
import { frameMetadataState, metadataInputValue, parseMetadataInput } from './metadataOverrides';
import type { MetadataOverrideKey, FrameMetadataOverrides } from './metadataOverrides';
import type { DesignFrameSettings, DesignMetadata, InformationField } from './settings';
import { designOptions } from './settings';

export const metadataInputLabels: Record<MetadataOverrideKey, string> = {
  camera: '카메라 표시 이름', lens: '렌즈명', iso: 'ISO', aperture: '조리개', shutter: '셔터 속도',
  focalLength: '실제 초점거리 (mm)', focalLength35mm: '35mm 환산 초점거리 (mm)', date: '촬영 날짜', time: '촬영 시간',
};
const placeholders: Record<MetadataOverrideKey, string> = {
  camera: '예: Leica M6', lens: '예: Summicron 50mm', iso: '예: 400', aperture: '예: 2.8', shutter: '예: 1/125',
  focalLength: '예: 33', focalLength35mm: '예: 50', date: 'YYYY-MM-DD', time: 'HH:mm:ss',
};

export function metadataEditPatch(edit: DesignFrameSettings, field: MetadataOverrideKey, text: string, metadata?: DesignMetadata): Partial<DesignFrameSettings> {
  const parsed = parseMetadataInput(field, text);
  if ('error' in parsed) throw new Error(parsed.error);
  const previous = frameMetadataState(edit, metadata)[field];
  const initialSelection = !hasCaptureSelection(edit);
  edit = capturePanelEdit(edit);
  const design = { ...edit.frameDesign, metadataOverrides: { ...edit.frameDesign?.metadataOverrides, [field]: parsed.value } as FrameMetadataOverrides };
  const selected = designOptions(edit).fields;
  if (design.fields) design.fields = [...design.fields];
  const visibleField: InformationField = field === 'focalLength35mm' ? 'focalLength' : field;
  if (initialSelection && !previous.manual && previous.value === undefined && parsed.value !== null
    && (typeof parsed.value !== 'string' || parsed.value.trim()) && !selected.includes(visibleField)) {
    design.fields = [...selected, visibleField];
  }
  if (field === 'focalLength35mm' && parsed.value !== null) design.focalLength = 'equivalent';
  if (field === 'focalLength' && parsed.value !== null) design.focalLength = 'actual';
  return { frameDesign: design };
}

export function metadataRestorePatch(edit: DesignFrameSettings, field: MetadataOverrideKey): Partial<DesignFrameSettings> {
  const design = { ...capturePanelEdit(edit).frameDesign }, overrides = { ...design.metadataOverrides };
  delete overrides[field];
  if (Object.keys(overrides).length) design.metadataOverrides = overrides;
  else delete design.metadataOverrides;
  if (field === 'camera') delete design.cameraLabel;
  return { frameDesign: design };
}

export function MetadataInput({ edit, metadata, field, update, sourceDescriptionId, displayLabel }: {
  edit: DesignFrameSettings; metadata?: DesignMetadata; field: MetadataOverrideKey;
  update: (patch: Partial<DesignFrameSettings>) => void;
  sourceDescriptionId?: string; displayLabel?: string;
}) {
  const id = useId(), state = frameMetadataState(edit, metadata)[field], label = metadataInputLabels[field];
  const value = metadataInputValue(field, state.value), original = metadataInputValue(field, state.original);
  const input = useFrameTextInput(edit, 'metadata', value, text => update(metadataEditPatch(edit, field, text, metadata)), {
    maxLength: field === 'camera' ? 100 : field === 'lens' ? 200 : 40,
    commitOnBlur: field !== 'camera' && field !== 'lens',
    error: text => { const result = parseMetadataInput(field, text); return 'error' in result ? result.error : ''; },
  });
  return <div className="frame-metadata-input">
    <label className="caption-label" htmlFor={id}>{displayLabel ?? label}
      <input {...input.input} id={id} data-frame-input={field} type="text" aria-label={label} placeholder={placeholders[field]}
        title={field === 'lens' ? input.input.value : undefined} inputMode={field === 'iso' ? 'numeric' : undefined}
        aria-describedby={`${sourceDescriptionId ?? id + '-source'}${input.error ? ` ${id}-error` : ''}`} />
    </label>
    {!sourceDescriptionId && <><div className="frame-metadata-source">
      <span id={`${id}-source`}>{state.manual ? value ? '직접 입력' : '직접 비움' : original ? 'EXIF 자동 입력' : '원본 정보 없음 · 직접 입력 가능'}</span>
      {state.manual && <button type="button" className="frame-action" aria-label={`${label} 원본 값으로 복원`}
        onClick={() => { update(metadataRestorePatch(edit, field)); input.input.ref.current?.focus(); }}>원본 값으로 복원</button>}
    </div>
    {state.manual && <p className="control-note">원본: {original || '정보 없음'}</p>}</>}
    {input.error && <p className="frame-warning" role="status" id={`${id}-error`}>{input.error}</p>}
    {input.recover && <button className="frame-action" type="button" onClick={input.recover}>{label}의 제어 문자 제거</button>}
  </div>;
}
