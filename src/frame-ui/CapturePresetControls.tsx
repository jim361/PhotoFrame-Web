import { useId, useState } from 'react';
import { capturePresetDraft, readCapturePresets, saveCapturePreset, savedCaptureValues } from './capturePresets';
import { captureValueKeys, captureValueLabel, hasCaptureValues, validCaptureValues } from './captureValues';
import type { CaptureBatchRequest, CaptureValues } from './captureValues';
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
  const { names, values } = capturePresetDraft(edit, metadata);
  const valid = validCaptureValues(values);
  const current = valid ? describeValues(values) || '촬영 정보를 입력해 주세요.' : '촬영 정보의 입력값을 확인해 주세요.';
  const selected = entries.find(entry => entry.key === selectedKey);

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
      setNotice('현재 촬영 정보를 프리셋으로 저장했습니다.');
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
      setNotice('프리셋 목록에서 삭제했습니다.');
    } catch { setNotice('프리셋을 삭제하지 못했습니다.'); }
  }

  return <section className="frame-style-library" aria-label="촬영 정보 재사용">
    <details className="frame-design-section" onToggle={event => { if (event.currentTarget.open) refresh(); }}>
      <summary>롤 프리셋</summary>
      {storageError && <p className="frame-warning" role="status">브라우저의 프리셋 저장소를 읽을 수 없습니다.</p>}
      <label className="frame-design-label frame-inline" htmlFor={`${id}-saved`}>저장한 프리셋
        <select id={`${id}-saved`} value={selected?.key ?? ''} onChange={event => { setSelectedKey(event.target.value); setNotice(''); }}>
          <option value="">{entries.length ? '선택…' : '저장한 프리셋 없음'}</option>
          {entries.map(({ key, preset }) => <option key={key} value={key}>{preset.name}</option>)}
        </select>
      </label>
      {selected && <p className="control-note">{describeValues(savedCaptureValues(selected.preset))}</p>}
      <div className="frame-metadata-actions">
        <button type="button" disabled={!selected || !openCaptureBatch} onClick={apply}>현재 사진에 적용</button>
        {multiple && openCaptureBatch && <button type="button" disabled={!selected} onClick={() => {
          if (selected) openCaptureBatch({ label: selected.preset.name, values: savedCaptureValues(selected.preset), scope: 'selected' });
        }}>롤 사진 선택…</button>}
        <button type="button" disabled={!selected || storageError} onClick={remove}>선택 프리셋 삭제</button>
      </div>
      <p className="control-note">저장할 값 · {current}</p>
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
