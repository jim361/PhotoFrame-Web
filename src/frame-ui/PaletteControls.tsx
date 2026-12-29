import { useId } from 'react';
import { FramePercentInput } from './FramePercentInput.tsx';
import { paletteDefaults } from './photoEffects.ts';
import type { DesignFrameSettings } from './settings';
import { studioOptions, studioPatch } from './studio.ts';
import type { StudioOptions } from './studio';

const paletteCounts = [3, 4, 5, 6, 7];

export function PaletteControls({ edit, update }: { edit: DesignFrameSettings; update: (patch: Partial<DesignFrameSettings>) => void }) {
  const id = useId();
  const mode = edit.frameDesign?.palette;
  if (edit.frame === 'none' || !mode) return null;

  const { paletteSize, paletteCount, paletteDirection, paletteGap, paletteShape } = studioOptions(edit);
  const size = paletteSize ?? paletteDefaults.paletteSize;
  const gap = paletteGap ?? (mode === 'chips' ? 22 : 0);
  const change = (changes: Partial<StudioOptions>) => update(studioPatch(edit, changes));

  return <div className="frame-design-section">
    <div className="slider-control">
      <div className="slider-heading">
        <label htmlFor={`${id}-size`}>팔레트 크기</label>
        <span><FramePercentInput label="팔레트 크기 직접 입력" min={10} max={400} step={1} value={size}
          onCommit={value => change({ paletteSize: value })} />%</span>
      </div>
      <input id={`${id}-size`} type="range" min={10} max={400} step={1} value={size}
        aria-describedby={`${id}-space`} onChange={event => change({ paletteSize: event.currentTarget.valueAsNumber })} />
      <button className="frame-action" type="button" disabled={paletteSize === undefined}
        onClick={() => change({ paletteSize: undefined })}>팔레트 크기 초기화</button>
    </div>
    <label className="frame-design-label frame-inline">색 개수
      <select value={paletteCount ?? paletteDefaults.paletteCount} onChange={event => change({ paletteCount: Number(event.currentTarget.value) })}>
        {paletteCounts.map(count => <option key={count} value={count}>{count}개</option>)}
      </select>
    </label>
    <label className="frame-design-label frame-inline">팔레트 방향
      <select value={paletteDirection ?? ''} onChange={event => {
        const value = event.currentTarget.value;
        change({ paletteDirection: value === 'horizontal' || value === 'vertical' ? value : undefined });
      }}>
        <option value="">자동</option>
        <option value="horizontal">가로</option>
        <option value="vertical">세로</option>
      </select>
    </label>
    <label className="frame-design-label frame-inline">색 모양
      <select value={paletteShape ?? ''} onChange={event => {
        const value = event.currentTarget.value;
        change({ paletteShape: value === 'square' || value === 'rounded' || value === 'circle' ? value : undefined });
      }}>
        <option value="">기본 모양</option>
        <option value="square">정사각형</option>
        <option value="rounded">둥근 사각형</option>
        <option value="circle">원형</option>
      </select>
    </label>
    <label className="slider-control">
      <span className="slider-heading"><span>색 간격 <small>· 조각 크기 기준</small></span>
        <output htmlFor={`${id}-gap`}>{paletteGap === undefined ? '자동' : `${paletteGap}%`}</output></span>
      <input id={`${id}-gap`} aria-label="색 간격" type="range" min={0} max={100} step={1} value={gap}
        aria-valuetext={paletteGap === undefined ? '자동' : `${paletteGap}%`}
        onChange={event => change({ paletteGap: event.currentTarget.valueAsNumber })} />
    </label>
    {paletteGap !== undefined && <button className="frame-action" type="button"
      onClick={() => change({ paletteGap: undefined })}>자동 간격으로 복원</button>}
    <small className="control-note" id={`${id}-space`}>촬영 정보 영역에 맞춰 색 조각의 크기와 간격을 줄입니다. 모든 색을 놓을 공간이 없으면 팔레트가 표시되지 않습니다.</small>
  </div>;
}
