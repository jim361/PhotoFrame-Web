import assert from 'node:assert/strict';
import test from 'node:test';
import { automaticFrameTextColor, defaultCaptureValues, filmNameEditPatch, frameSelectionPatch, nameOnlyPatch, patchCaptureValues } from '../src/frame-ui/captureValues.ts';
import { presetValuesToSave, savedCaptureValues } from '../src/frame-ui/capturePresets.ts';
import { frameContent } from '../src/frame-ui/content.ts';
import type { DesignFrameSettings } from '../src/frame-ui/settings';

const blank = { frame: 'split-signature', frameWidth: 6, caption: '' } as const;

test('이름만 표시하면 현재 프레임의 로고만 해제하고 다른 프레임의 선택을 유지한다', () => {
  for (const frame of ['white', 'instant', 'split-signature', 'magazine'] as const) {
    for (const name of ['author', 'camera'] as const) {
      const edit: DesignFrameSettings = { ...blank, frame, filmName: '400', frameDesign: {
        whiteLogo: 'canon', instantLogo: 'nikon', logo: 'sony', fields: ['camera', 'film'], basicCapture: true,
        frameMemory: { gallery: { design: { logo: 'leica' } } },
        author: name === 'author' ? '작가' : '', metadataOverrides: { camera: 'F3' },
      } };
      const saved = structuredClone(edit);
      const next = { ...edit, ...nameOnlyPatch(edit, name) };
      assert.deepEqual(edit, saved);
      assert.equal(next.frameDesign?.whiteLogo, frame === 'white' ? undefined : 'canon');
      assert.equal(next.frameDesign?.instantLogo, frame === 'instant' ? undefined : 'nikon');
      assert.equal(next.frameDesign?.logo, frame === 'white' || frame === 'instant' ? 'sony' : 'none');
      assert.equal(frameSelectionPatch(next, 'gallery').frameDesign?.logo, 'leica');
      const content = frameContent(next);
      assert.deepEqual([content.author, content.camera, content.film].filter(Boolean), [name === 'author' ? '작가' : 'F3']);
    }
  }
});

test('원필름 첫 입력은 미설정일 때만 표시하며 선택 해제 후에는 기록만 한다', () => {
  for (const frame of ['white', 'instant', 'split-signature', 'magazine'] as const) {
    const edit = { ...blank, frame };
    assert.equal(frameContent({ ...edit, ...filmNameEditPatch(edit, '400') }).film, '400');
    const hidden = { ...edit, ...nameOnlyPatch(edit, 'author') };
    const recorded = { ...hidden, ...filmNameEditPatch(hidden, '400') };
    assert.equal(recorded.filmName, '400');
    assert.equal(frameContent(recorded).film, '');
    assert.deepEqual(recorded.frameDesign?.fields, []);
  }
});

test('기존 프리셋의 날짜·시간·작가명·빈 값은 저장과 적용 모두 선택 사항이다', () => {
  const names = { camera: 'F3', lens: '', filmName: '400' };
  const values = { ...names, iso: 100, date: '2026-12-31', time: '11:22', author: '작가' };
  const saved = savedCaptureValues({ name: '롤', ...names, values });
  const common = { camera: 'F3', filmName: '400' };
  assert.deepEqual(defaultCaptureValues(saved), common);
  assert.deepEqual(presetValuesToSave(saved, []), common);
  assert.deepEqual(presetValuesToSave(saved, ['iso', 'time']), { ...common, iso: 100, time: '11:22' });
  assert.deepEqual(saved, values);
});

test('표시 방식은 적용한 항목에만 작용하며 기존 불리언 호출을 지원한다', () => {
  const edit: DesignFrameSettings = { ...blank, frameDesign: { fields: ['camera', 'date', 'focalLength', 'lens'] } };
  const values = { camera: 'F3', filmName: '400', time: '09:15', focalLength35mm: 50 };
  const keep = patchCaptureValues(edit, values, 'keep');
  const show = patchCaptureValues(edit, values, 'show');
  const hide = patchCaptureValues(edit, values, 'hide');
  assert.deepEqual(keep, patchCaptureValues(edit, values, false));
  assert.deepEqual(show, patchCaptureValues(edit, values, true));
  assert.deepEqual(keep.frameDesign?.fields, ['camera', 'date', 'focalLength', 'lens']);
  assert.deepEqual(show.frameDesign?.fields, ['camera', 'date', 'focalLength', 'lens', 'time', 'film']);
  assert.deepEqual(hide.frameDesign?.fields, ['date', 'lens']);
  assert.equal(hide.frameDesign?.metadataOverrides?.camera, 'F3');
  assert.equal(hide.filmName, '400');
  assert.throws(() => patchCaptureValues(edit, { author: '작가' }, 'hide'), /작가명/);
  const legacy = { ...blank, frame: 'white' as const, captureFields: ['camera' as const, 'lens' as const] };
  assert.deepEqual(patchCaptureValues(legacy, { camera: 'F3' }, 'hide').frameDesign?.fields, ['lens']);
});

test('직접색 시작값은 종이색 및 밝은 흐린 배경의 자동 잉크와 일치한다', () => {
  for (const [paperColor, ink] of [['#101010', '#ffffff'], ['#fefefe', '#202020']]) {
    assert.equal(automaticFrameTextColor({ ...blank, frameDesign: { studio: { 'split-signature': { paperColor } } } }), ink);
  }
  for (const brightness of [149, 150]) {
    assert.equal(automaticFrameTextColor({ ...blank, frame: 'blurred-print', frameDesign: {
      studio: { 'blurred-print': { autoInk: true, brightness } },
    } }), brightness === 150 ? '#151515' : '#ffffff');
  }
});
