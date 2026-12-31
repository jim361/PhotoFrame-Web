import test from 'node:test';
import assert from 'node:assert/strict';
import { resetCoverPositions, studioPatch, validStudioOptions } from '../src/frame-ui/studio.ts';
import { validFrameDesign, type DesignFrameSettings } from '../src/frame-ui/settings.ts';
import { extractFrameStyle, frameStylePatch, validFrameStyle } from '../src/frame-ui/styleLibrary.ts';
import { paintSolverDecorations, planSolverFrame } from '../src/frame-ui/solverCanvas.ts';
import type { FramePreviewCapture } from '../src/frame-ui/previewCapture.ts';

const cover: DesignFrameSettings = { frame: 'magazine', frameWidth: 6, caption: '서울',
  frameDesign: { logo: 'none', regionPositions: { magazine: { caption: { x: 1, y: 1 } } },
    studio: { magazine: { subtitle: '봄의 기록', subtitleSize: 110, shadow: true } } } };
const separate = { coverTitleMode: 'separate', subtitleX: 0, subtitleY: 75 } as const;

test('표지 위치는 유한한 백분율과 지정된 모드만 허용한다', () => {
  assert.ok(validStudioOptions({ ...separate, subtitleX: 100 }, 'magazine'));
  for (const invalid of [{ subtitleX: -1 }, { subtitleY: 101 }, { subtitleX: NaN }, { subtitleY: Infinity },
    { subtitleX: '0' }, { coverTitleMode: 'auto' }]) {
    assert.equal(validFrameDesign({ studio: { magazine: invalid } }), false);
  }
  assert.throws(() => studioPatch({ frame: 'white' }, separate));
});

test('스타일 왕복과 위치 초기화에서 고유 문구, 그림자와 다른 요소를 보존한다', () => {
  const source = { ...cover, ...studioPatch(cover, separate) };
  const style = JSON.parse(JSON.stringify(extractFrameStyle(source)));
  assert.ok(validFrameStyle(style));
  assert.equal(style.studio?.subtitle, undefined);
  const target = { ...cover, caption: '부산', ...studioPatch(cover, { subtitle: '여름' }) };
  const applied = { ...target, ...frameStylePatch(style, target) };
  assert.equal(applied.caption, '부산');
  assert.deepEqual(applied.frameDesign?.studio?.magazine, { ...separate, subtitle: '여름', subtitleSize: 110, shadow: true });
  const author = { x: .7, y: .9 };
  const design = { ...applied.frameDesign, regionPositions: { magazine: { ...applied.frameDesign?.regionPositions?.magazine, author } } };
  const reset = resetCoverPositions({ ...applied, frameDesign: design }).frameDesign;
  assert.ok(validFrameDesign(reset));
  assert.deepEqual(reset.regionPositions, { magazine: { author } });
  assert.deepEqual(reset.studio?.magazine, { subtitle: '여름', subtitleSize: 110, shadow: true });
  assert.equal(design.regionPositions.magazine.caption?.x, 1);
});

test('기존 배치와 연결·독립 이동의 그리기 좌표, 잘림 영역과 미리보기 선택 범위가 일치한다', async t => {
  const moves: number[][] = [];
  const ctx = { measureText: (text: string) => ({ width: text.length * 64 }),
    save() {}, restore() {}, beginPath() {}, rect() {}, clip() {}, scale() {}, fillText() {},
    translate(x: number, y: number) { moves.push([x, y]); } };
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => ({ getContext: () => ctx }) } });
  t.after(() => { Reflect.deleteProperty(globalThis, 'document'); });
  for (const edge of [Infinity, 300]) {
    const plan = async (edit: DesignFrameSettings) => (await planSolverFrame(1200, 800, edit, undefined, edge)).solver;
    const legacy = await plan(cover);
    assert.equal(legacy.regionOffsets.subtitle, undefined);
    const linkedEdit = { ...cover, ...studioPatch(cover, { coverTitleMode: 'linked' }) };
    const linked = await plan(linkedEdit);
    assert.deepEqual(linked.layout, legacy.layout);
    assert.ok(linked.regionOffsets.caption);
    assert.deepEqual(linked.regionOffsets.caption, linked.regionOffsets.subtitle);
    assert.deepEqual(linked.clipSlots.subtitle, linked.region);
    const capture: FramePreviewCapture = { lines: [] };
    moves.length = 0;
    await paintSolverDecorations(ctx as unknown as CanvasRenderingContext2D, linked, linkedEdit, capture);
    const box = capture.footerLayout!.elements.find(item => item.id === 'caption')!.box;
    assert.ok(Math.abs(box.x + box.width - 1) < 1e-8 && Math.abs(box.y + box.height - 1) < 1e-8);
    assert.deepEqual(capture.lines.map(line => line.text), ['서울', '봄의 기록']);
    const independent = { ...cover, ...studioPatch(cover, separate) };
    const solver = await plan(independent);
    assert.deepEqual(solver.regionOffsets.caption, legacy.regionOffsets.caption);
    const sub = solver.layout.text.find(line => line.role === 'subtitle')!;
    const delta = solver.regionOffsets.subtitle!;
    const { projection: p, region } = solver;
    assert.ok(Math.abs(p.x + sub.block.x * p.scale + delta.x - region.x) < 1e-8);
    assert.ok(Math.abs(p.y + sub.block.y * p.scale + delta.y - region.y - .75 * (region.height - sub.block.height * p.scale)) < 1e-8);
    await paintSolverDecorations(ctx as unknown as CanvasRenderingContext2D, solver, independent);
    assert.deepEqual(moves.at(-1), [p.x + sub.x * p.scale + delta.x, p.y + sub.baselineY * p.scale + delta.y]);
    assert.deepEqual((await plan({ ...independent, ...resetCoverPositions(independent) })).regionOffsets, {});
  }
});
