import assert from 'node:assert/strict';
import test from 'node:test';
import { frameFooterBounds, frameFooterDisplay, frameFooterPixels, frameFooterScroll } from '../src/previewFrameInspection.ts';

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, `${a} ≠ ${b}`);

test('하단 확대는 본 화면 배율을 따르고 폭 맞춤은 전체 띠를 표시한다', () => {
  const raster = { width: 2200, height: 1100 };
  const crop = { x: 0, y: 930, width: 2200, height: 170 };
  for (const width of [590, 673, 993, 1208, 3200]) {
    const display = { width, height: Math.round(width / 2) };
    const view = { width: 746, height: 105 };
    const zoom = frameFooterDisplay(crop, raster, display, view, false);
    const fit = frameFooterDisplay(crop, raster, display, view, true);
    assert.ok(zoom.width / zoom.projection.width >= 1.25 * display.width);
    assert.ok(zoom.height / zoom.projection.height >= 1.25 * display.height);
    near(fit.width, view.width);
    assert.ok(fit.height <= view.height);
    assert.deepEqual(fit.projection, zoom.projection);
  }
});

test('4:5 출력과 안쪽 보기에서 정수 픽셀로 잘라도 스크롤 후 로고가 같은 좌표에 놓인다', () => {
  const frame = { width: 1600, height: 2000, x: 200, y: 500, imageWidth: 1200, imageHeight: 788,
    innerFrame: { x: 179, y: 480, width: 1242, height: 1000 },
    footer: { x: 140, y: 1288, width: 1320, height: 215 } };
  const raster = { width: 1371, height: 1714 };
  const bounds = frameFooterBounds(frame)!;
  assert.deepEqual(bounds, { x: 179, y: 1285, width: 1242, height: 195 });
  const crop = frameFooterPixels(bounds, frame, raster)!;
  const viewport = { width: 680, height: 93 };
  const logo = { x: .61, y: .69, width: .08, height: .03 };
  for (const width of [458, 924 * frame.width / frame.innerFrame.width]) {
    const display = { width, height: 1.25 * width };
    const strip = frameFooterDisplay(crop, raster, display, viewport, false);
    const p = strip.projection;
    for (const axis of ['x', 'y'] as const) {
      const size = axis === 'x' ? 'width' : 'height';
      const projected = strip[size] / p[size];
      assert.ok(projected / display[size] >= 1.25);
      const start = (logo[axis] - p[axis]) * projected;
      const scroll = frameFooterScroll(0, strip[size], viewport[size], start, logo[size] * projected, true);
      const onScreen = start - scroll;
      assert.ok(onScreen >= 0 && onScreen + logo[size] * projected <= viewport[size]);
      near(p[axis] + (onScreen + scroll) / projected, logo[axis]);
      near((onScreen + scroll) / strip[size] * crop[size] + crop[axis], logo[axis] * raster[size]);
    }
    const fit = frameFooterDisplay(crop, raster, display, viewport, true);
    near(fit.height, viewport.height);
    assert.ok(fit.width <= viewport.width);
  }
});

test('선택 중심은 스크롤 범위를 지키고 보이는 요소의 1px 이동은 화면을 따라 움직이지 않는다', () => {
  assert.equal(frameFooterScroll(0, 1500, 600, 50, 80, true), 0);
  assert.equal(frameFooterScroll(0, 1500, 600, 700, 80, true), 440);
  assert.equal(frameFooterScroll(440, 1500, 600, 701, 80, false), 440);
  assert.equal(frameFooterScroll(440, 1500, 600, 1420, 80, false), 900);
  assert.equal(frameFooterScroll(0, 400, 600, 380, 20, true), 0);
});
