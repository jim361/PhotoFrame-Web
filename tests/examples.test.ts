import test from 'node:test';
import assert from 'node:assert/strict';
import { prints, printPatch } from '../src/examples.ts';
import type { DesignFrameSettings } from '../src/frame-ui/settings.ts';

const base: DesignFrameSettings = {
  frame: 'white', caption: '한강', frameWidth: 4, filmName: 'Film 200',
  frameDesign: { layoutRevision: 1, author: '작가', cameraLabel: 'Example F4' },
};
for (const [index, frame] of ['magazine','split-signature','vertical-band','blurred-print','white'].entries()) {
  test('Apply ' + frame + ' without transferring a title, identity or camera', () => {
    const original = structuredClone(base);
    const result = { ...base, ...printPatch(index, base) };
    assert.deepEqual(original, base);
    assert.equal(result.frame, frame);
    assert.equal(result.caption, base.caption);
    assert.equal(result.filmName, base.filmName);
    assert.equal(result.frameDesign?.author, base.frameDesign?.author);
    assert.equal(result.frameDesign?.cameraLabel, base.frameDesign?.cameraLabel);
    assert.equal(prints[index].style.place, undefined);
    if (index === 1) assert.equal(result.frameDesign?.studio?.['split-signature']?.paletteCount, 7);
    if (index === 4) assert.equal(result.frameDesign?.basicBackground, 'ivory');
  });
}
