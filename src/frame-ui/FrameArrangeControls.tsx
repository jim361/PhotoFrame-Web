import { useLayoutEffect, useRef, useState } from 'react';
import type { FooterPositions } from './footerPlacement.ts';
import { footerArrangement } from './footerSnap.ts';
import type { FooterElement, FooterPreview } from './previewCapture.ts';
import './frame-arrange.css';

const alignments = [
  ['왼쪽', 'x', 0], ['가로 가운데', 'x', .5], ['오른쪽', 'x', 1],
  ['위', 'y', 0], ['세로 가운데', 'y', .5], ['아래', 'y', 1],
] as const;

type ArrangementOptions = { selected: FooterElement; hasPhoto: boolean; canAlignSelection: boolean; canDistribute: boolean };

export function FrameArrangeControls({ preview, selected, moveGroup, move, withinSlot }: {
  withinSlot?: boolean;
  preview?: FooterPreview; selected?: FooterElement; moveGroup: readonly FooterElement[];
  move: (positions: FooterPositions) => void;
}) {
  const [reference, setReference] = useState<'photo' | 'selection'>('photo');
  const previous = useRef<ArrangementOptions>(undefined);
  const arrangement = preview && selected ? footerArrangement(preview, selected, moveGroup) : undefined;
  const current = arrangement && selected ? { selected, hasPhoto: !!preview?.photoBounds,
    canAlignSelection: arrangement.canAlignSelection, canDistribute: arrangement.canDistribute } : undefined;
  useLayoutEffect(() => {
    if (preview || !selected) previous.current = current;
  }, [current, preview, selected]);

  if (!selected || (preview && !current)) return null;
  const options = current ?? (previous.current?.selected === selected ? previous.current : undefined);
  const target = options?.canAlignSelection && (!options.hasPhoto || reference === 'selection') ? 'selection' : 'photo';
  const useSlot = withinSlot || selected === 'palette';
  const basis = selected === 'palette' ? '촬영 정보 영역' : useSlot ? '이동 영역' : '사진';

  function button(label: string, positions?: FooterPositions) {
    return <button key={label} type="button" className="frame-action" disabled={!positions}
      onClick={() => { if (positions) move(positions); }}>{label}</button>;
  }

  return <section className="frame-arrange" aria-label="프레임 정렬 및 간격" aria-busy={!preview}>
    {options?.canAlignSelection ? <label>정렬 기준<select value={target} disabled={!arrangement}
      onChange={event => setReference(event.target.value === 'selection' ? 'selection' : 'photo')}>
      <option value="photo" disabled={!options.hasPhoto}>{basis}</option>
      <option value="selection">선택 요소</option>
    </select></label> : <div className="frame-arrange-basis">정렬 기준 <strong>{basis}</strong></div>}
    <div className="frame-arrange-align" role="group" aria-label="정렬">
      {alignments.map(([label, axis, fraction]) => button(label, arrangement?.align(useSlot && target === 'photo' ? 'slot' : target, axis, fraction)))}
    </div>
    {options?.canDistribute ? <div className="frame-arrange-distribute" role="group" aria-label="간격 맞춤">
      {button('가로 간격 동일', arrangement?.distribute('x'))}
      {button('세로 간격 동일', arrangement?.distribute('y'))}
    </div> : selected !== 'palette' && <p className="control-note frame-arrange-condition">간격 맞춤은 요소 3개부터 사용할 수 있습니다.</p>}
  </section>;
}
