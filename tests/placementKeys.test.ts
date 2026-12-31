import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { compileFunction } from 'node:vm';
import * as jsx from 'react/jsx-runtime';
import ts from 'typescript';
import * as snap from '../src/frame-ui/footerSnap.ts';
import * as labels from '../src/frame-ui/footerElementLabels.ts';
import * as placement from '../src/frame-ui/footerPlacement.ts';
import * as settings from '../src/frame-ui/settings.ts';
import * as studio from '../src/frame-ui/studio.ts';
import { reduce, session } from '../src/session.ts';
import type { Photo } from '../src/photos.ts';
import type { FooterPreview } from '../src/frame-ui/previewCapture.ts';

function load(file: string, modules: Record<string, unknown>) {
  const { outputText } = ts.transpileModule(readFileSync(new URL(`../src/${file}.tsx`, import.meta.url), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  const exports: Record<string, Function> = {};
  compileFunction(outputText, ['require', 'exports'])((id: string) => modules[id], exports);
  return exports;
}

for (const lower of [false, true]) test(`${lower ? '하단' : '본 화면'} 로고 드래그 직후 방향키와 취소가 같은 사진에 적용된다`, () => {
  // Keep hook state between the measured render and the pending renders.
  const slots: { current: unknown }[] = [];
  let index = 0;
  const react = {
    useRef(value: unknown) { return slots[index++] ??= { current: value }; },
    useState(value: unknown) {
      const slot = react.useRef(value);
      return [slot.current, (next: unknown) => { slot.current = next; }];
    },
    useLayoutEffect(effect: () => void) { effect(); },
  };
  const common = { react, 'react/jsx-runtime': jsx };
  const handles = load('frame-ui/FooterOverlay', { ...common, './footerSnap.ts': snap, './footerElementLabels.ts': labels });
  const { usePlacement } = load('usePlacement', { ...common, './frame-ui/FooterOverlay': handles, './frame-ui/footerSnap': snap,
    './frame-ui/footerPlacement': placement, './frame-ui/settings': settings, './frame-ui/studio.ts': studio,
    './frame-ui/FooterStyleControls': {}, './frame-ui/FrameArrangeControls': {}, './frame-ui/PaletteControls': {} });
  const photo = (id: string): Photo => ({ id, name: id, src: 'blob:' + id, thumbnail: '', width: 800, height: 1000,
    edit: { frame: 'white', frameWidth: 6, caption: '' } });
  const a = photo('a'), b = photo('b');
  let state = session([a, b]);
  const bounds = { x: .1, y: .7, width: .8, height: .2 };
  const box = { x: .25, y: .75, width: .08, height: .05 };
  const footerLayout: FooterPreview = { bounds, elements: [{ id: 'logo', block: 'logo', text: '', box }] };
  const size = lower ? { width: 1200, height: 1500 } : { width: 800, height: 1000 };
  let scrollLeft = 0;
  function render(fresh: boolean) {
    index = 0;
    const update = (patch: Partial<Photo['edit']>) => { state = reduce(state, { type: 'patch', id: 'a', patch }); };
    const { overlay } = usePlacement(state.photos[0], update, { lines: [], footerLayout }, fresh, true);
    const element = overlay(lower ? bounds : undefined);
    const tree = element.type(element.props);
    tree.props.ref.current = { getBoundingClientRect: () => ({ ...size, left: 120 - scrollLeft, top: -850 }) };
    return tree.props.children.flat().find((node: any) => node?.props?.['data-frame-element'] === 'logo');
  }
  let focused = false;
  const pointer = { pointerId: 1, clientX: 180, clientY: 80, isPrimary: true, button: 0, stopPropagation() {},
    currentTarget: { setPointerCapture() {}, focus({ preventScroll }: FocusOptions) { focused = !!preventScroll; } } };
  const handle = render(true);
  handle.props.onPointerDown(pointer);
  if (lower) scrollLeft = 27;
  handle.props.onPointerMove({ ...pointer, clientX: 220 });
  focused = false;
  handle.props.onPointerUp({ ...pointer, type: 'pointerup', clientX: 220 });
  assert.ok(focused);
  const dragged = state.photos[0];
  const pos = () => state.photos[0].edit.frameDesign!.decorationPositions!.logo!;
  const start = pos();
  assert.ok(Math.abs((bounds.x + start.x * (bounds.width - box.width) - box.x) * size.width - 40 - scrollLeft) < 1e-7);
  for (const [key, shiftKey, dx, dy] of [['ArrowRight', false, 1, 0], ['ArrowUp', true, 1, -8], ['ArrowLeft', true, -7, -8]] as const) {
    const pending = render(false);
    assert.equal(pending.key, handle.key);
    assert.equal(pending.props['aria-pressed'], true);
    let prevented = false, stopped = false;
    pending.props.onKeyDown({ key, shiftKey, preventDefault() { prevented = true; }, stopPropagation() { stopped = true; } });
    assert.ok(prevented && stopped);
    assert.ok(Math.abs((pos().x - start.x) * (bounds.width - box.width) * size.width - dx) < 1e-7);
    assert.ok(Math.abs((pos().y - start.y) * (bounds.height - box.height) * size.height - dy) < 1e-7);
  }
  assert.equal(state.back.length, 4);
  for (let i = 0; i < 3; i++) state = reduce(state, { type: 'undo' });
  assert.equal(state.photos[0], dragged);
  state = reduce(state, { type: 'undo' });
  assert.deepEqual(state.photos, [a, b]);
  assert.equal(state.selected, 'a');
});
