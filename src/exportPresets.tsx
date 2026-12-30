import { useState } from 'react';
import type { ExportSettings } from './exportRender';
import { frameRatios } from './frame-ui/output';
import { maxFrameEdge } from './photoLimits';

type Preset = ExportSettings & { name: string };
const key = 'photoframe-web-preview-export-presets-v1';

export function validEdge(value: number) {
  return Number.isInteger(value) && value >= 1 && value <= maxFrameEdge;
}

export function minimumEdge(outerRatio: string) {
  const ratio = frameRatios.find(item => item.label === outerRatio);
  return ratio ? Math.max(ratio.width, ratio.height) : 1;
}

// Only these fields can travel between a download and browser storage.
function preset({ name, format, quality, outerRatio, maxEdge }: Preset): Preset {
  if (typeof name !== 'string' || !name.trim() || name.length > 48 ||
      (format !== 'jpeg' && format !== 'png') || !Number.isInteger(quality) || quality < 50 || quality > 100 ||
      (outerRatio !== '' && !frameRatios.some(item => item.label === outerRatio)) ||
      (maxEdge !== undefined && (!validEdge(maxEdge) || maxEdge < minimumEdge(outerRatio))))
    throw new Error('올바르지 않은 출력 설정입니다.');
  return { name: name.trim(), format, quality, outerRatio, maxEdge };
}

function read(): Preset[] | null {
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? '[]');
    if (!Array.isArray(stored)) return null;
    const values = stored.map(preset);
    return new Set(values.map(item => item.name)).size === values.length ? values : null;
  } catch { return null; }
}

export function ExportPresets({ settings, apply }: {
  settings?: ExportSettings; apply: (value: ExportSettings) => void;
}) {
  const [presets, setPresets] = useState(read);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  if (!presets) return <p>저장한 출력 설정을 읽을 수 없습니다. 직접 설정해 주세요.</p>;

  function update(remove?: string) {
    const current = read();
    if (!current) return setError('저장한 출력 설정을 읽을 수 없습니다.');
    if (!remove && current.some(item => item.name === name.trim())) return setError('이미 사용 중인 이름입니다.');
    try {
      if (!remove && settings) current.push(preset({ ...settings, name }));
      const next = current.filter(item => item.name !== remove);
      localStorage.setItem(key, JSON.stringify(next));
      setPresets(next);
      if (!remove) setName('');
      setError('');
    } catch { setError('출력 설정을 저장하지 못했습니다. 브라우저 저장 공간을 확인하세요.'); }
  }

  return <details className="export-presets">
    <summary>내 출력 설정 · {presets.length}개</summary>
    {presets.map(item => <div key={item.name}>
      <button type="button" className="secondary-button" onClick={() => { apply(item); setError(''); }}>
        {item.name} · {item.format.toUpperCase()} · {item.maxEdge ? item.maxEdge + 'px' : '원본'}
        {item.outerRatio && ' · ' + item.outerRatio}{item.format === 'jpeg' && ' · 품질 ' + item.quality}
      </button>
      <button type="button" aria-label={item.name + ' 설정 삭제'} onClick={() => update(item.name)}>삭제</button>
    </div>)}
    <div>
      <input aria-label="출력 설정 이름" placeholder="예시  A4 출력용" maxLength={48} value={name}
        onChange={event => { setName(event.target.value); setError(''); }} />
      <button type="button" className="secondary-button" disabled={!name.trim() || !settings} onClick={() => update()}>현재 설정 저장</button>
    </div>
    <p>형식, 품질, 긴 변과 바깥 여백 비율을 이 브라우저에 저장합니다.</p>
    {error && <p className="frame-warning" role="alert">{error}</p>}
  </details>;
}
