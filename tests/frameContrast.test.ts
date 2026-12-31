import test from 'node:test';
import assert from 'node:assert/strict';
import { frameContrastWarning } from '../src/frame-ui/frameContrast.ts';
import type { DesignFrameSettings } from '../src/frame-ui/settings.ts';

test('고정 여백에서 표시되는 문구와 실제 글자 색만 확인한다', () => {
  const edit: DesignFrameSettings = { frame:'white', caption:'여행', frameWidth:5,
    frameDesign: { basicBackground:'white', textColor:'#ffffff' } };
  assert.match(frameContrastWarning(edit),/읽기 어려울/);
  assert.equal(frameContrastWarning({ ...edit, caption:'' }), '');
  assert.equal(frameContrastWarning({ ...edit, frameDesign:{...edit.frameDesign, textColor:'#000000'} }), '');
  assert.equal(frameContrastWarning({ ...edit, frame:'none' }), '');
  assert.equal(frameContrastWarning({ ...edit, frame:'magazine' }), '');
});

test('사진 위의 제목은 렌더러에서 실제로 측정한 대비가 낮을 때만 안내한다', () => {
  const edit: DesignFrameSettings = { frame:'magazine', caption:'여행', frameWidth:5 };
  const box = {x:0, y:0, width:10, height:10};
  const warning = (currentRatio: number) => frameContrastWarning(edit, undefined, { lines:[], footerLayout: {
    bounds: box, elements: [{id:'caption', block:'caption', box, text:edit.caption, textStyle:{ weight:700, coverContrast:{currentRatio} }}],
  } });
  assert.equal(warning(4.5),'');
  assert.match(warning(1.4), /여행/);
});
