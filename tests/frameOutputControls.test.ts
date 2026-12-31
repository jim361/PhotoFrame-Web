import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { compileFunction } from 'node:vm';
import * as React from 'react';
import ts from 'typescript';
import * as outputApi from '../src/frame-ui/output.ts';
import * as photoLimits from '../src/photoLimits.ts';
import { createFrameOutputAppearance } from '../src/frame-ui/frameOutputAppearance.ts';
import type { StoredFrameOutput } from '../src/frame-ui/output.ts';
import type { OutputControls, OutputDraft } from '../src/frame-ui/OutputControls';

const storageKey = 'photoframe-web-preview-frame-output-appearance';
const ratio = { mode: 'ratio', width: 4, height: 5 } as const;
const print = { mode: 'print', widthMm: 152.4, heightMm: 101.6, dpi: 300 } as const;
const styled = { color: '#24578a', borderColor: '#aabbcc' };
const require = createRequire(import.meta.url);
const source = readFileSync(new URL('../src/frame-ui/OutputControls.tsx', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
});
const load = compileFunction(outputText, ['require', 'exports']);

function memoryStorage(raw: string | null = null) {
  return {
    getItem(key: string) { assert.equal(key, storageKey); return raw; },
    setItem(key: string, next: string) { assert.equal(key, storageKey); raw = next; },
    read() { return JSON.parse(raw ?? 'null'); },
  };
}

type Element = React.ReactElement<Record<string, any>>;
function elements(tree: React.ReactNode): Element[] {
  return React.Children.toArray(tree).flatMap(node => React.isValidElement<Record<string, any>>(node)
    ? [node, ...elements(node.props.children)] : []);
}

function app(storage?: Pick<Storage, 'getItem' | 'setItem'>) {
  let states: unknown[], cursor: number, revision: number;
  let afterRender: (() => void) | undefined;
  let context: { draft?: OutputDraft; change(next?: OutputDraft): void } | null;
  const hooks = { ...React, useId: () => 'output',
    useContext: (source: unknown) => {
      assert.equal(source, exports.OutputDraftContext);
      return context;
    },
    useState(initial: unknown) {
      const slot = cursor++;
      if (!(slot in states)) states[slot] = initial;
      return [states[slot], (next: unknown) => {
        if (states[slot] !== next) { states[slot] = next; revision++; }
      }];
    },
    useLayoutEffect(effect: () => void) { afterRender = effect; },
  };
  const exports = {} as typeof import('../src/frame-ui/OutputControls');
  const frameOutputAppearance = createFrameOutputAppearance(() => {
    if (!storage) throw new Error('unavailable');
    return storage;
  });
  const dependencies: Record<string, unknown> = {
    react: hooks, './output.ts': outputApi, './frameOutputAppearance.ts': { frameOutputAppearance }, '../photoLimits.ts': photoLimits,
  };
  load((id: string) => dependencies[id] ?? require(id), exports);

  return function openPhoto(initial?: StoredFrameOutput, provider: typeof context = null) {
    states = [];
    revision = 0;
    context = provider;
    let value = initial;
    const applied: (StoredFrameOutput | undefined)[] = [];
    const onApply: Parameters<typeof OutputControls>[0]['onApply'] = next => {
      assert.ok(next === undefined || outputApi.validFrameOutput(next, false));
      applied.push(next);
      value = next;
    };
    function paint() {
      for (let render = 0; render < 4; render++) {
        const before = revision;
        cursor = 0;
        const tree = exports.OutputControls({ value, onApply });
        if (before !== revision) continue;
        afterRender?.();
        if (before === revision) return elements(tree);
      }
      assert.fail('output controls did not settle');
    }
    const button = (name: string) => paint().find(el => el.type === 'button' && el.props.children === name);
    const input = (name: string) => {
      const label = paint().find(el => el.type === 'label' && el.props.children[0] === name);
      const field = label && elements(label.props.children).find(el => el.type === 'input');
      assert.ok(field, name);
      return field;
    };
    const border = () => {
      const toggle = paint().find(el => el.type === 'input' && el.props.type === 'checkbox');
      assert.ok(toggle);
      return toggle.props;
    };
    return { applied, button, input, current: () => value,
      dirty: () => paint()[0].props['data-output-pending'],
      expanded: () => paint().find(el => el.type === 'details')?.props.open,
      toggleBorder() {
        const toggle = border();
        toggle.onChange({ target: { checked: !toggle.checked } });
        paint();
      },
      restore(next?: StoredFrameOutput) { value = next; paint(); },
      click(name: string) {
        const item = button(name);
        assert.ok(item, name);
        item.props.onClick();
        paint();
      },
      enter(name: string, text: string) { input(name).props.onChange({ target: { value: text } }); paint(); },
      select(mode: string) {
        const select = paint().find(el => el.type === 'select');
        assert.ok(select);
        select.props.onChange({ target: { value: mode } });
        paint();
      },
    };
  };
}

test('초과한 인쇄 초안은 색 변경 뒤에도 적용되지 않고 추천 DPI는 초안만 수정한다', () => {
  const storage = memoryStorage(JSON.stringify(styled));
  const photo = app(storage)({ ...ratio, ...styled });
  photo.select('print');
  photo.enter('가로 (mm)', '1600');
  photo.enter('세로 (mm)', '800');
  photo.enter('DPI', '254');
  assert.equal(photo.button('출력 규격 적용')?.props.disabled, false);
  photo.enter('세로 (mm)', '800.1');
  photo.click('흰색');
  photo.toggleBorder();
  assert.equal(photo.dirty(), true);
  assert.equal(photo.input('DPI').props['aria-invalid'], true);
  assert.equal(photo.button('출력 규격 적용')?.props.disabled, true);
  photo.click('출력 규격 적용');
  assert.deepEqual(photo.applied, []);
  assert.deepEqual(storage.read(), styled);
  photo.click('추천값 253 DPI로 변경');
  assert.equal(photo.input('DPI').props.value, '253');
  assert.equal(photo.input('세로 (mm)').props.value, '800.1');
  assert.equal(photo.input('DPI').props['aria-invalid'], undefined);
  assert.equal(photo.dirty(), true);
  assert.deepEqual(photo.applied, []);
  photo.click('출력 규격 적용');
  assert.equal(photo.dirty(), undefined);
  assert.deepEqual(photo.current(), { mode: 'print', widthMm: 1600, heightMm: 800.1, dpi: 253, color: '#ffffff' });
  assert.deepEqual(storage.read(), { color: '#ffffff' });
});

test('불러온 초과 규격은 색만 바꿔도 즉시 적용하지 않고 취소·빠른 비율·외부 규격 변경 시 초안을 비운다', () => {
  const saved = Object.freeze({ ...print, widthMm: 2000, ...styled });
  const photo = app()(saved);
  photo.click('흰색');
  assert.deepEqual(photo.applied, []);
  assert.equal(photo.button('출력 규격 적용')?.props.disabled, true);
  photo.click('변경 취소');
  assert.equal(photo.current(), saved);
  assert.equal(photo.dirty(), undefined);
  photo.enter('DPI', '2500');
  photo.click('4:5');
  assert.deepEqual(photo.current(), { ...ratio, ...styled });
  assert.equal(photo.dirty(), undefined);
  photo.enter('가로 비율', '2');
  assert.equal(photo.dirty(), true);
  photo.restore(print);
  assert.equal(photo.dirty(), undefined);
  assert.equal(photo.button('출력 규격 적용'), undefined);
  assert.equal(photo.input('DPI').props.value, '300');
});

test('사진 A → B → A에서 적용값이 같은 사진의 초안만 펼치고 변경·취소·적용만 한 번씩 알린다', () => {
  const open = app();
  const events: (OutputDraft | undefined)[] = [];
  const slot = () => ({
    draft: undefined as OutputDraft | undefined,
    change(next?: OutputDraft) { this.draft = next; events.push(next); },
  });
  const a = slot(), b = slot();
  const first = open(ratio, a);
  assert.equal(first.dirty(), undefined);
  first.enter('가로 비율', '2');
  assert.equal(events.length, 1);
  assert.equal(a.draft?.value, ratio);
  const second = open(ratio, b);
  assert.equal(second.input('가로 비율').props.value, '4');
  assert.equal(second.expanded(), false);
  second.enter('세로 비율', '');
  const back = open(ratio, a);
  assert.equal(back.expanded(), true);
  assert.equal(back.dirty(), true);
  assert.equal(back.input('가로 비율').props.value, '2');
  assert.equal(events.length, 2);
  back.click('출력 규격 적용');
  assert.deepEqual(back.current(), { ...ratio, width: 2 });
  assert.equal(a.draft, undefined);
  assert.equal(events.length, 3);
  const again = open(ratio, b);
  assert.equal(again.input('세로 비율').props.value, '');
  assert.equal(again.button('출력 규격 적용')?.props.disabled, true);
  again.click('출력 규격 적용');
  assert.equal(events.length, 3);
  again.click('변경 취소');
  assert.equal(b.draft, undefined);
  assert.equal(events.length, 4);
});

test('자동 사진의 인쇄·꾸미기 초안은 함께 복원하고 교체된 규격에는 적용하지 않는다', () => {
  const open = app();
  let changes = 0;
  let draft: OutputDraft | undefined;
  const provider = { get draft() { return draft; }, change(next?: OutputDraft) { draft = next; changes++; } };
  const first = open(undefined, provider);
  first.select('print');
  first.enter('DPI', '254');
  first.click('흰색');
  assert.equal(changes, 3);
  const other = open(ratio, provider);
  assert.equal(other.expanded(), false);
  assert.equal(other.dirty(), undefined);
  assert.equal(other.button('출력 규격 적용'), undefined);
  const back = open(undefined, provider);
  assert.equal(back.input('DPI').props.value, '254');
  assert.equal(back.button('흰색')?.props['aria-pressed'], true);
  assert.equal(changes, 3);
  back.click('9:16');
  assert.equal(draft, undefined);
  assert.equal(changes, 4);
  assert.deepEqual(back.current(), { mode: 'ratio', width: 9, height: 16, color: '#ffffff' });
  back.enter('가로 비율', '3');
  back.restore({ ...ratio });
  assert.equal(back.dirty(), undefined);
  assert.equal(changes, 5);
});
