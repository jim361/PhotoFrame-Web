import { useId, useState } from 'react';
import { capturePresetDraft, presetValuesToSave, readCapturePresets, saveCapturePreset, savedCaptureValues } from './capturePresets';
import { captureValueKeys, captureValueLabel, defaultCaptureValues, hasCaptureValues, validCaptureValues } from './captureValues';
import type { CaptureBatchRequest, CaptureValueKey, CaptureValues } from './captureValues';
import { metadataInputLabels } from './MetadataInput';
import { metadataInputValue } from './metadataOverrides';
import type { DesignFrameSettings, DesignMetadata } from './settings';

function describeValues(values: CaptureValues) {
  return captureValueKeys.flatMap(key => {
    const value = values[key];
    if (value === undefined) return [];
    const label = captureValueLabel(key, metadataInputLabels);
    const text = key === 'filmName' || key === 'author' ? value : metadataInputValue(key, value);
    return [label + ' ' + (text || '비움')];
  }).join(' · ');
}

export function CapturePresetControls({ edit, metadata, openCaptureBatch, multiple }: {
  edit: DesignFrameSettings; metadata?: DesignMetadata;
  multiple: boolean;
  openCaptureBatch?: (request: CaptureBatchRequest) => void;
}) {
  const id = useId();
  const [entries, setEntries] = useState<ReturnType<typeof readCapturePresets>>([]);
  const [selectedKey, setSelectedKey] = useState('');
  const [name, setName] = useState('');
  const [notice, setNotice] = useState('');
  const [storageError, setStorageError] = useState(false);
  const [extras, setExtras] = useState<CaptureValueKey[]>([]);
  const { names, values: draft } = capturePresetDraft(edit, metadata);
  const valid = validCaptureValues(draft);
  const defaults = defaultCaptureValues(draft);
  const optional = captureValueKeys.filter(key => draft[key] !== undefined && defaults[key] === undefined);
  const values = presetValuesToSave(draft, extras);
  const current = valid ? describeValues(values) : '';
  const selected = entries.find(entry => entry.key === selectedKey);
  const saved = selected && describeValues(savedCaptureValues(selected.preset));

  function refresh() {
    try { setEntries(readCapturePresets(localStorage)); setStorageError(false); }
    catch { setStorageError(true); }
  }

  function save() {
    try {
      const key = saveCapturePreset(localStorage, name, names, values);
      refresh();
      setSelectedKey(key);
      setName('');
      setExtras([]);
      setNotice('프리셋을 저장했습니다.');
    } catch (error) {
      setNotice(error instanceof Error && error.message.startsWith('프리셋 이름') ? error.message : '프리셋을 저장하지 못했습니다.');
    }
  }

  function apply() {
    const entry = selected;
    if (!entry) return;
    openCaptureBatch?.({ label: entry.preset.name, values: savedCaptureValues(entry.preset), scope: 'current' });
  }

  function remove() {
    if (!selected) return;
    try {
      localStorage.removeItem(selected.key);
      setSelectedKey('');
      refresh();
      setNotice('프리셋을 삭제했습니다.');
    } catch { setNotice('프리셋을 삭제하지 못했습니다.'); }
  }

  return <section className="frame-style-library" aria-label="촬영 정보 재사용">
    <details className="frame-design-section" open onToggle={event => { if (event.currentTarget.open) refresh(); }}>
      <summary>롤 프리셋</summary>
      {storageError && <p className="frame-warning" role="status">브라우저의 프리셋 저장소를 읽을 수 없습니다.</p>}
      {entries.length > 0 && <label className="frame-design-label frame-inline" htmlFor={`${id}-saved`}>저장한 프리셋
        <select id={`${id}-saved`} value={selected?.key ?? ''} onChange={event => { setSelectedKey(event.target.value); setNotice(''); }}>
          <option value="">프리셋 선택…</option>
          {entries.map(({ key, preset }) => <option key={key} value={key}>{preset.name}</option>)}
        </select>
      </label>}
      {saved && <p className="control-note">{saved}</p>}
      {selected && <div className="frame-metadata-actions">
        <button type="button" disabled={!openCaptureBatch} onClick={apply}>현재 사진에 적용</button>
        {multiple && openCaptureBatch && <button type="button" onClick={() => {
          openCaptureBatch({ label: selected.preset.name, values: savedCaptureValues(selected.preset), scope: 'selected' });
        }}>롤 사진 선택…</button>}
        <button type="button" disabled={storageError} onClick={remove}>선택 프리셋 삭제</button>
      </div>}
      {!valid && <p className="frame-warning">촬영 정보를 확인하세요.</p>}
      {valid && optional.length > 0 && <details className="context-help" open={!hasCaptureValues(defaults)}>
        <summary>추가로 저장할 항목</summary>
        <p className="control-note">값이 있는 카메라·렌즈·원필름은 기본으로 저장합니다. 아래 항목은 선택한 값만 저장합니다.</p>
        {optional.map(key => <label key={key} className="frame-design-check">
          <input type="checkbox" name="capture-preset-extra" value={key} checked={extras.includes(key)}
            onChange={event => {
              const checked = event.target.checked;
              setExtras(keys => checked ? [...keys, key] : keys.filter(item => item !== key));
            }} />
          {describeValues({ [key]: draft[key] })}
        </label>)}
      </details>}
      {current && saved !== current && <p className="control-note">저장할 값 · {current}</p>}
      <div className="frame-style-save">
        <label className="caption-label" htmlFor={`${id}-name`}>새 프리셋 이름
          <input id={`${id}-name`} type="text" maxLength={60} value={name} placeholder="예: Nikon F5 · Portra 400"
            onChange={event => setName(event.target.value)} />
        </label>
        <button type="button" className="frame-action" disabled={storageError || !name.trim() || !valid || !hasCaptureValues(values)} onClick={save}>현재 촬영 정보 저장</button>
      </div>
      {notice && <p className="control-note" role="status">{notice}</p>}
    </details>
  </section>;
}
