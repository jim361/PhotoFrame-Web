import test from 'node:test';
import assert from 'node:assert/strict';
import { newPhotoEdit, selectFrame } from '../src/frameDefaults.ts';
import type { DesignFrameSettings, FrameKind } from '../src/frame-ui/settings.ts';

function choose(edit: DesignFrameSettings, frame: FrameKind) {
  return { ...edit, ...selectFrame(edit, frame) };
}

test('사진을 열면 테두리 배치만 제공하고 예시의 내용이나 출력 규격은 포함하지 않는다', () => {
  const photo = newPhotoEdit();
  assert.equal(photo.frame,'white');
  assert.equal(photo.frameWidth,2);
  assert.equal(photo.frameDesign?.footerHeights?.white,26.1);
  assert.deepEqual(photo.frameDesign?.fields,['camera','lens','film']);
  assert.deepEqual(photo.frameDesign?.regionPositions?.white?.logo,{x:.5,y:.88796});
  assert.equal(photo.frameOutput,undefined);
  assert.equal(photo.frameDesign?.whiteLogo,undefined);
  assert.equal(photo.caption,'');
  assert.equal(photo.filmName,undefined);
  assert.equal(photo.frameDesign?.author,undefined);
  assert.equal(photo.frameDesign?.metadataOverrides,undefined);
});

for (const frame of ['magazine','split-signature','vertical-band','blurred-print','white'] as const) {
  test(frame + ' 첫 선택은 내 문구와 촬영 정보 및 출력 비율을 유지한다', () => {
    const original = newPhotoEdit();
    const edit: DesignFrameSettings = { ...original, caption:'한강', filmName:'Film 200',
      frameOutput:{ mode:'ratio',width:1,height:1 },
      frameDesign:{ ...original.frameDesign, author:'작가', cameraLabel:'Camera 01', whiteLogo:'local:test' } };
    const snapshot = structuredClone(edit);
    const result = choose(edit,frame);
    assert.deepEqual(edit,snapshot);
    assert.equal(result.frame,frame);
    assert.equal(result.caption,edit.caption);
    assert.equal(result.filmName,edit.filmName);
    assert.deepEqual(result.frameOutput,edit.frameOutput);
    assert.equal(result.frameDesign?.author,'작가');
    assert.equal(result.frameDesign?.cameraLabel,'Camera 01');
    assert.equal(result.frameDesign?.whiteLogo,'local:test');
    if (frame === 'magazine') assert.equal(result.frameDesign?.studio?.magazine?.coverInfoLine,true);
    if (frame === 'split-signature') {
      assert.equal(result.frameDesign?.studio?.[frame]?.paletteCount,7);
      assert.equal(result.frameDesign?.regionPositions?.[frame]?.caption?.x,.97);
    }
    if (frame === 'vertical-band' || frame === 'blurred-print') assert.deepEqual(result.frameDesign?.fields,['camera','film']);
  });
}

test('프레임에 돌아오면 사용자의 편집을 복원하고 다른 사진의 기본값은 바꾸지 않는다', () => {
  const cover = choose(newPhotoEdit(),'magazine');
  cover.frameDesign!.studio!.magazine!.subtitle = '내 부제목';
  cover.frameDesign!.logo = 'local:test';
  const bar = choose(cover,'split-signature');
  const away = choose({...bar,captionSize:153},'vertical-band');
  const result = choose(away,'split-signature');
  assert.equal(result.captionSize,153);
  assert.deepEqual(result.frameDesign?.regionPositions?.['split-signature'],bar.frameDesign?.regionPositions?.['split-signature']);
  const returned = choose(result,'magazine');
  assert.equal(returned.frameDesign?.studio?.magazine?.subtitle,'내 부제목');
  assert.equal(returned.frameDesign?.logo,'local:test');
  assert.equal(choose(newPhotoEdit(),'magazine').frameDesign?.studio?.magazine?.subtitle,undefined);
});
