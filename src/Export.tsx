import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Download, X } from 'lucide-react';
import { FrameMark } from './Loading';
import { ProofGrid } from './ProofGrid';
import { ExportPresets, minimumEdge, validEdge } from './exportPresets';
import { download, exportError, makeZip, measureOutput, outputPhotos, renderFile } from './exportRender';
import type { ExportSettings, RenderedFile, Size } from './exportRender';
import { frameRatios } from './frame-ui/output';
import { maxFrameEdge, maxFramePixels } from './photoLimits';
import { outputName } from './photos';
import type { Photo } from './photos';
import './export.css';

export type BatchSummary = {
  sourceId?: string;
  targets: string[];
  changed: string[];
};

type Props = {
  current: Photo;
  photos: Photo[];
  initialIds?: string[];
  summary?: BatchSummary;
  previewIds?: string[];
  close: () => void;
};
type Scope = 'current' | 'gallery' | 'changed' | 'all' | 'custom';
type Check = {
  photos: Photo[];
  settings: ExportSettings;
  sizes: Map<string, Size>;
  issues: Map<string, string>;
  warnings: Map<string, string>;
  prepared?: RenderedFile & { url: string };
};

function useOutputCheck(photos: Photo[], settings?: ExportSettings) {
  const [checked, setChecked] = useState<Check>();
  useEffect(() => {
    setChecked(undefined);
    if (!settings || !photos.length) return;
    const abort = new AbortController();
    const { signal } = abort;
    let url: string | undefined;
    const timer = window.setTimeout(async () => {
      const result: Check = { photos, settings, sizes: new Map(), issues: new Map(), warnings: new Map() };
      for (const photo of photos) {
        try {
          const size = await measureOutput(photo, settings.maxEdge, signal);
          // For one photo show the actual encoded file and reuse it on download.
          if (photos.length === 1) {
            const output = await renderFile(photo, settings, signal);
            if (signal.aborted) return;
            url = URL.createObjectURL(output.blob);
            result.prepared = { ...output, url };
          }
          const file = result.prepared ?? size;
          result.sizes.set(photo.id, file);
          if (file.warning) result.warnings.set(photo.id, file.warning);
        } catch (error) {
          result.issues.set(photo.id, exportError(error));
        }
        if (signal.aborted) return;
      }
      setChecked(result);
    }, 120);
    return () => {
      abort.abort();
      window.clearTimeout(timer);
      if (url) URL.revokeObjectURL(url);
    };
  }, [photos, settings]);
  return checked?.photos === photos && checked.settings === settings ? checked : undefined;
}

function selectedIds(photos: Photo[], ids: string[]) {
  const selected = new Set(ids);
  return photos.filter(item => selected.has(item.id)).map(item => item.id);
}

export function ExportDialog({ current, photos, initialIds, summary, previewIds, close }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const saving = useRef<AbortController | null>(null);
  const [completed, setCompleted] = useState<number>();
  const [cancelling, setCancelling] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [format, setFormat] = useState<ExportSettings['format']>('jpeg');
  const [quality, setQuality] = useState(95);
  const [outerRatio, setOuterRatio] = useState('');
  const [size, setSize] = useState('original');
  const [custom, setCustom] = useState('3000');
  const gallery = selectedIds(photos, initialIds ?? []);
  const changed = summary?.changed;
  const sourceCount = summary?.sourceId && gallery.includes(summary.sourceId) ? 1 : 0;
  const [selection, setSelection] = useState<{ scope: Scope; ids: Set<string> }>(() => {
    if (previewIds) {
      const matches = (group: string[]) => group.length === previewIds.length && group.every(id => previewIds.includes(id));
      const scope = changed && matches(changed) ? 'changed' : matches(gallery) ? 'gallery' : 'custom';
      return { scope, ids: new Set(previewIds) };
    }
    return gallery.length ? { scope: 'gallery', ids: new Set(gallery) } : { scope: 'current', ids: new Set([current.id]) };
  });
  const chosen = useMemo(() => outputPhotos(photos.filter(item => selection.ids.has(item.id)), outerRatio),
    [photos, selection.ids, outerRatio]);
  const maxEdge = size === 'original' ? undefined : Number(size === 'custom' ? custom : size);
  const edgeError = maxEdge === undefined ? '' : !validEdge(maxEdge)
    ? `출력 긴 변은 1~${maxFrameEdge}px의 정수로 입력해 주세요.`
    : maxEdge < minimumEdge(outerRatio) ? `선택한 비율에는 출력 긴 변이 최소 ${minimumEdge(outerRatio)}px 필요합니다.` : '';
  const settings = useMemo(() => edgeError ? undefined : { format, quality, outerRatio, maxEdge },
    [format, quality, outerRatio, maxEdge, edgeError]);
  const checked = useOutputCheck(chosen, settings);
  const prepared = checked?.prepared;
  const blocked = !chosen.length || !checked || !!checked.issues.size;
  const busy = completed !== undefined;
  const zip = chosen.length > 1;

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => {
      saving.current?.abort();
      saving.current = null;
      element.close();
    };
  }, []);
  useEffect(() => { setError(''); setNotice(''); }, [chosen, settings]);

  function choose(scope: Scope, ids: string[]) {
    setSelection({ scope, ids: new Set(ids) });
  }
  function toggle(id: string) {
    const ids = new Set(selection.ids);
    if (ids.has(id)) ids.delete(id);
    else ids.add(id);
    setSelection({ scope: 'custom', ids });
  }
  function apply(preset: ExportSettings) {
    setFormat(preset.format);
    setQuality(preset.quality);
    setOuterRatio(preset.outerRatio);
    const edge = preset.maxEdge;
    setSize(edge === undefined ? 'original' : edge === 2048 || edge === 4096 ? String(edge) : 'custom');
    if (edge !== undefined) setCustom(String(edge));
  }
  function cancel() {
    if (!saving.current) return close();
    saving.current.abort();
    setCancelling(true);
  }
  async function save() {
    if (blocked || !settings || saving.current) return;
    const abort = new AbortController();
    saving.current = abort;
    setError('');
    setNotice('');
    setCompleted(0);
    let index = 0;
    try {
      if (zip) {
        const archive = await makeZip(chosen, settings, abort.signal, count => {
          index = count;
          // The last progress update would otherwise be batched with closing the dialog.
          if (count === chosen.length) flushSync(() => setCompleted(count));
          else setCompleted(count);
        });
        abort.signal.throwIfAborted();
        download(archive, 'PhotoFrame.zip');
      } else if (prepared) {
        download(prepared.blob, outputName(chosen[0].name, format));
      }
      close();
    } catch (reason) {
      if (saving.current !== abort) return;
      if (abort.signal.aborted) setNotice('출력을 취소했습니다. 다운로드한 파일이 없습니다.');
      else setError((chosen[index] ? chosen[index].name + ' · ' : '') + exportError(reason));
    } finally {
      if (saving.current === abort) {
        saving.current = null;
        setCompleted(undefined);
        setCancelling(false);
      }
    }
  }

  return <dialog className="web-dialog export-dialog" ref={dialog} aria-labelledby="download-title"
    onCancel={event => { event.preventDefault(); cancel(); }}>
    <header>
      <h2 id="download-title">사진 내보내기</h2>
      <span className="export-count">{chosen.length}장</span>
      <button onClick={close} disabled={busy} aria-label="닫기"><X size={20}/></button>
    </header>
    <div className="export-body">
      <fieldset className="export-scopes" disabled={busy}>
        <legend className="sr-only">저장 범위</legend>
        <button aria-pressed={selection.scope === 'current'} onClick={() => choose('current', [current.id])}>현재 사진 <span aria-hidden="true">1장</span></button>
        {!!gallery.length && <button aria-pressed={selection.scope === 'gallery'} onClick={() => choose('gallery', gallery)}>
          모아보기 선택 <span aria-hidden="true">{gallery.length}장</span></button>}
        {changed && <button aria-pressed={selection.scope === 'changed'} disabled={!changed.length}
          title="직전 일괄 적용에서 변경된 사진"
          onClick={() => choose('changed', changed)}>{summary.sourceId ? '프레임' : '촬영 정보'} 변경만 <span aria-hidden="true">{changed.length}장</span></button>}
        {photos.length > 1 && <button aria-pressed={selection.scope === 'all'} onClick={() => choose('all', photos.map(item => item.id))}>
          전체 {photos.length}장 · ZIP</button>}
        <button className="export-clear" onClick={() => choose('custom', [])}>선택 해제</button>
      </fieldset>
      {summary?.sourceId && <p className="batch-summary">
        <strong>프레임 일괄 적용</strong>{' '}
        선택 {summary.targets.length + sourceCount}장 · 기준 {sourceCount}장 · 이미 동일 {summary.targets.length - summary.changed.length}장 · 변경 {summary.changed.length}장
      </p>}
      <div className="export-columns">
        <fieldset disabled={busy} className="export-settings">
          <legend>파일 설정</legend>
          <div className="export-fields">
            <div>파일 형식
              <div className="frame-segments" role="group" aria-label="파일 형식">
                {(['jpeg', 'png'] as const).map(item => <button key={item} aria-pressed={item === format}
                  onClick={() => setFormat(item)}>{item.toUpperCase()}</button>)}
              </div>
            </div>
            <label>바깥 여백 비율
              <select id="export-outer-ratio" value={outerRatio} onChange={event => setOuterRatio(event.target.value)}>
                <option value="">현재 프레임 비율</option>
                {frameRatios.map(({ label }) => <option key={label} value={label}>{label}</option>)}
              </select>
            </label>
            {outerRatio && <p>이번 출력에만 여백을 더합니다. 지정한 색과 경계선이 없으면 마지막 설정을 씁니다.</p>}
            <div className="export-edge">
              <label>긴 변 최대 크기 (프레임 포함)
                <select id="export-long-edge" value={size} onChange={event => setSize(event.target.value)}>
                  <option value="2048">2048px</option><option value="4096">4096px</option>
                  <option value="original">원본 크기</option><option value="custom">직접 입력</option>
                </select>
              </label>
              {size === 'custom' && <label>긴 변 (px)
                <input type="number" min={1} max={maxFrameEdge} step={1} value={custom} aria-invalid={!settings}
                  aria-describedby={!settings ? 'export-invalid-edge' : undefined} onChange={event => setCustom(event.target.value)} />
              </label>}
            </div>
            {edgeError && <p id="export-invalid-edge" role="alert" className="frame-warning">{edgeError}</p>}
            {format === 'jpeg' && <div className="export-quality">
              <label htmlFor="quality">JPEG 품질</label>
              <input type="range" min={50} max={100} id="quality" value={quality} onChange={event => setQuality(Number(event.target.value))} />
              <span>{quality}%</span>
            </div>}
            <p>작은 사진은 원래 크기를 유지합니다.</p>
            <ExportPresets settings={chosen.length && blocked ? undefined : settings} apply={apply}/>
            <details>
              <summary>형식과 크기 안내</summary>
              <p>JPEG는 손실 압축, PNG는 무손실 압축입니다. 원본 EXIF는 복사하지 않습니다.</p>
              <p>프레임 포함 긴 변 {maxFrameEdge.toLocaleString('ko-KR')}px, {(maxFramePixels / 10000).toLocaleString('ko-KR')}만 화소까지 지원합니다. ZIP에 담을 파일 합계는 256MiB까지입니다.</p>
            </details>
          </div>
        </fieldset>
        <fieldset disabled={busy} className="export-photos">
          <legend>사진 선택 <span aria-live="polite">{chosen.length} / {photos.length}</span></legend>
          <div className="export-list">
            {photos.map(photo => {
              const dimensions = checked?.sizes.get(photo.id);
              const issue = checked?.issues.get(photo.id);
              const warning = checked?.warnings.get(photo.id);
              return <label key={photo.id} title={photo.name}>
                <input type="checkbox" checked={selection.ids.has(photo.id)} aria-label={photo.name} onChange={() => toggle(photo.id)} />
                <img src={photo.thumbnail} alt="" loading="lazy" decoding="async" />
                <span className="export-name">{photo.name}</span>
                {dimensions && <small>{dimensions.width} × {dimensions.height} px</small>}
                {(issue || warning) && <span className="frame-warning" role={issue ? 'alert' : undefined}>{issue || warning}</span>}
              </label>;
            })}
          </div>
        </fieldset>
        <section className="export-preview">
          <h3>미리보기</h3>
          <div className="export-previews">
            {!chosen.length ? <p>저장할 사진을 선택하세요.</p>
              : !settings ? <p>긴 변을 확인해 주세요.</p>
              : !checked ? <p role="status" className="pending-render"><FrameMark/>사진별 출력 조건 확인 중…</p>
              : busy ? <p className="pending-render"><FrameMark/>파일 준비 중</p>
              : <ProofGrid photos={chosen} options={settings} prepared={prepared} issues={checked.issues}/>}
            {prepared && <>
              <div className="proof-size">{prepared.width} × {prepared.height} px · {Math.max(1, Math.round(prepared.blob.size / 1024)).toLocaleString('ko-KR')} KB</div>
              {prepared.lines && <p className="export-lines" title={prepared.lines}>{prepared.lines}</p>}
            </>}
          </div>
        </section>
      </div>
    </div>
    <footer>
      <div className="export-feedback">
        {busy ? <>
          <span role="status">{cancelling ? '취소 중…' : completed === chosen.length ? 'ZIP 만드는 중' : '사진 준비 중'} · {completed} / {chosen.length}장 {chosen[completed]?.name}</span>
          <progress aria-label="준비한 사진 수" value={completed} max={chosen.length}/>
        </> : error || checked?.issues.size ? <span role="alert" className="frame-warning">
          {error || ('출력할 수 없는 사진 ' + checked?.issues.size + '장 · 설정을 변경하거나 해당 사진의 선택을 해제하세요.')}
        </span> : <span role="status">{notice || (zip ? '목록 순서대로 번호를 붙여 ZIP으로 저장합니다.' : '원본은 그대로 두고 새 파일로 저장합니다.')}</span>}
      </div>
      {busy ? <button className="secondary-button" disabled={cancelling} onClick={cancel}>출력 취소</button>
        : <>
          <button className="secondary-button" onClick={close}>취소</button>
          <button className="primary-button" disabled={blocked} onClick={save}>
            <Download size={16}/>{zip ? 'ZIP 다운로드' : '사진 다운로드'}
          </button>
        </>}
    </footer>
  </dialog>;
}
