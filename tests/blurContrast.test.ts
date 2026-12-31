import assert from 'node:assert/strict';
import test from 'node:test';
import { paintSocialFrame } from '../src/frame-ui/socialFrame.ts';
import { blurContrastKey } from '../src/frame-ui/previewCapture.ts';
import type { FramePreviewCapture } from '../src/frame-ui/previewCapture.ts';
import type { DesignFrameSettings } from '../src/frame-ui/settings.ts';

const sheet = { x: 0, y: 0, width: 400, height: 400 };
const photo = { ...sheet, height: 300 };
const geometry = { ...sheet, sheet, photoWindow: photo, drawRect: photo, scale: 1, imageWidth: 400, imageHeight: 300,
  footer: { ...sheet, y: 300, height: 100 } };
const edit: DesignFrameSettings = { frame: 'blurred-print', frameWidth: 6, caption: 'Seoul',
  frameDesign: { socialPositions: { 'blurred-print': { caption: { x: 1, y: 0 } } } } };

function render(settings: DesignFrameSettings, preview = true, camera = '', denied = false) {
  const capture: FramePreviewCapture = { lines: [] };
  const paint: unknown[][] = [], reads: number[][] = [];
  const ctx = {
    canvas: { width: 210, height: 210 }, fillStyle: '', font: '',
    save() {}, restore() {}, beginPath() {}, rect() {}, clip() {},
    measureText(text: string) { return { width: text.length * 8 }; },
    fillText(...args: unknown[]) { paint.push([this.fillStyle, this.font, ...args]); },
    getTransform() { return { a: .5, d: .5, e: 3, f: 4 }; },
    getImageData(x: number, y: number, w: number, h: number) {
      reads.push([x, y, w, h, paint.length]);
      if (denied) throw new Error('readback unavailable');
      const data = new Uint8ClampedArray(w * h * 4).fill(x > 150 ? 255 : 0);
      for (let i = 3; i < data.length; i += 4) data[i] = 255;
      return { data };
    },
  };
  paintSocialFrame(ctx as unknown as CanvasRenderingContext2D, geometry, settings, {
    caption: settings.caption, camera, film: '', lens: '', settings: '', dateTime: '', author: '', missingFields: [], warnings: [],
  }, 'sans-serif', undefined, preview ? capture : undefined);
  return { paint, reads, layout: capture.footerLayout };
}

test('이동한 글자 뒤를 축소·이동 변환에 맞게 읽고 선택 전에는 출력과 편집을 유지한다', () => {
  const before = structuredClone(edit);
  const result = render(edit);
  assert.deepEqual(result.reads, [[183, 154, 20, 8, 0]]);
  const contrast = result.layout?.blurContrast;
  assert.equal(contrast?.currentRatio, 1);
  assert.equal(contrast.background, '#ffffff');
  assert.deepEqual(contrast.recommendation, { color: '#000000', ratio: 21 });
  const output = render(edit, false);
  assert.deepEqual(output.paint, result.paint);
  assert.deepEqual(output.reads, []);
  assert.deepEqual(edit, before);
  const chosen = { ...edit, frameDesign: { ...edit.frameDesign, textColor: contrast.recommendation.color } };
  assert.notEqual(blurContrastKey(chosen), contrast.key);
  assert.equal(render(chosen, false).paint[0][0], '#000000');
  assert.equal(render(chosen).layout?.blurContrast?.currentRatio, 21);
  assert.equal(render(chosen).layout?.blurContrast?.recommendation, undefined);
});

test('밝고 어두운 위치가 섞이면 모든 글자의 최저 대비가 개선되는 경우에만 추천한다', () => {
  const mixed = render(edit, true, 'F5');
  assert.deepEqual(mixed.layout?.elements.map(item => item.textStyle?.blurRatio), [1, 21]);
  assert.equal(mixed.layout?.blurContrast?.recommendation, undefined);
  assert.equal(mixed.layout?.blurContrast?.weakest, 'caption');
  const dark = render({ ...edit, frameDesign: { textColor: '#000000' } });
  assert.deepEqual(dark.layout?.blurContrast?.recommendation, { color: '#ffffff', ratio: 21 });
});

test('개별 크기와 촬영 정보 블록도 글자를 그리기 전에 측정하며 읽기 실패는 출력에 영향을 주지 않는다', () => {
  for (const blurBlock of [true, false]) {
    const value = { ...edit, frameDesign: { studio: { 'blurred-print': { blurBlock, blurTextSizes: { camera: 130 } } } } };
    const result = render(value, true, 'F5');
    assert.equal(result.reads.length, 2);
    assert.ok(result.reads.every(read => read[4] === 0));
    const failed = render(value, true, 'F5', true);
    assert.equal(failed.layout?.blurContrast, undefined);
    assert.deepEqual(failed.paint, result.paint);
    assert.deepEqual(result.paint, render(value, false, 'F5').paint);
  }
  assert.deepEqual(render({ ...edit, caption: '' }).reads, []);
});
