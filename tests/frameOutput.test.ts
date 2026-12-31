import test from 'node:test';
import assert from 'node:assert/strict';
import { checkFrameOutputExport, frameOutputPixels, inspectPrintOutput, validFrameOutput } from '../src/frame-ui/output.ts';

test('인쇄 규격은 반올림한 픽셀로 내보내기와 같은 한도를 검사하고 가능한 최대 정수 DPI를 안내한다', () => {
  const sheet = { mode: 'print', widthMm: 1600, heightMm: 800, dpi: 254 } as const;
  for (const output of [sheet, { ...sheet, heightMm: 800.04 },
    { ...sheet, widthMm: 1638.4, heightMm: 1 }, { ...sheet, widthMm: .1, heightMm: 10, dpi: 2400 }]) {
    assert.deepEqual(inspectPrintOutput(output), { pixels: frameOutputPixels(output) });
    assert.doesNotThrow(() => checkFrameOutputExport(output));
  }
  for (const output of [
    { ...sheet, heightMm: 800.1 }, { ...sheet, widthMm: 800.1, heightMm: 1600 },
    { ...sheet, widthMm: 1638.5, heightMm: 1 }, { ...sheet, widthMm: .1, heightMm: 2000 },
    { ...sheet, widthMm: 2000, heightMm: 2000 }, { ...sheet, widthMm: 31.15, heightMm: 12, dpi: 2401 },
    { ...sheet, dpi: 254.5 }, { ...sheet, widthMm: .1, dpi: 1 },
  ]) {
    const { warning, suggestedDpi } = inspectPrintOutput(output);
    assert.ok(warning && suggestedDpi);
    assert.throws(() => checkFrameOutputExport(output));
    assert.doesNotThrow(() => checkFrameOutputExport({ ...output, dpi: suggestedDpi }));
    assert.throws(() => checkFrameOutputExport({ ...output, dpi: suggestedDpi + 1 }));
  }
  const over = { ...sheet, heightMm: 800.1 };
  assert.ok(validFrameOutput(over, false), '기존 작업의 규격은 계속 읽을 수 있다');
  const result = inspectPrintOutput(over);
  assert.deepEqual(result.pixels, { width: 16000, height: 8001 });
  assert.equal(result.suggestedDpi, 253);
  assert.match(result.warning!, /128,016,000화소.*세로를 800 mm/);
  assert.doesNotMatch(result.warning!, /긴 변/);
  const edge = inspectPrintOutput({ ...sheet, widthMm: 1638.5, heightMm: 1 });
  assert.match(edge.warning!, /긴 변 16,385px.*가로를 1638.4 mm/);
  assert.doesNotMatch(edge.warning!, /총 .*화소/);
  const both = inspectPrintOutput({ ...sheet, widthMm: 2000, heightMm: 2000 });
  assert.match(both.warning!, /긴 변.*총 .*화소/);
  assert.doesNotMatch(both.warning!, /유지하려면/);
  for (const widthMm of [0, NaN, Infinity, 2000.1]) {
    const invalid = inspectPrintOutput({ ...sheet, widthMm });
    assert.ok(invalid.warning);
    assert.equal(invalid.suggestedDpi, undefined);
  }
});
