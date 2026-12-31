import test from 'node:test';
import assert from 'node:assert/strict';
import { unzipSync } from 'fflate';
import { prepareZipPart, partName, zipLimit } from '../src/zipPart.ts';
import type { Photo } from '../src/photos.ts';

const photos = ['a','b','c','d','e'].map(id => ({ id, name:'같은.jpg' } as Photo));
const render = async (photo: Photo) => ({ blob: new Blob([photo.id.repeat(3)]) });
const signal = new AbortController().signal;

test('한도와 같은 합계는 허용하고, 넘친 사진부터 번호와 내용이 이어진다', async () => {
  assert.equal(zipLimit, 268435456);
  const names: string[] = [], progress: number[][] = [], entries: string[] = [];
  let start = 0;
  while (start < photos.length) {
    const part = await prepareZipPart(photos, 'jpeg', start, render, signal,
      (count, bytes) => progress.push([count, bytes]), 6);
    names.push(partName(part));
    const files = unzipSync(new Uint8Array(await part.blob.arrayBuffer()));
    for (const [name, bytes] of Object.entries(files)) entries.push(name + ':' + new TextDecoder().decode(bytes));
    assert.ok(part.end > start);
    start = part.end;
  }
  assert.deepEqual(names, ['PhotoFrame-001-002.zip','PhotoFrame-003-004.zip','PhotoFrame-005-005.zip']);
  assert.deepEqual(progress, [[1,3],[2,6],[3,3],[4,6],[5,3]]);
  assert.deepEqual(entries, photos.map(({ id }, i) => '00' + (i+1) + '-같은-frame.jpg:' + id.repeat(3)));
});

test('단일 초과·빈 파일·렌더 실패는 부분 ZIP을 반환하지 않는다', async () => {
  await assert.rejects(prepareZipPart(photos, 'png', 2, render, signal, assert.fail, 2), /한 장/);
  await assert.rejects(prepareZipPart(photos, 'png', 0, async () => ({blob:new Blob()}), signal, assert.fail), /빈 이미지/);
  const completed: number[] = [];
  await assert.rejects(prepareZipPart(photos, 'png', 2, async p => {
    if (p.id === 'd') throw Error('실패');
    return render(p);
  }, signal, count => completed.push(count)), /실패/);
  assert.deepEqual(completed, [3]);
});

test('마지막 진행 알림 뒤의 취소와 렌더 중 취소도 다운로드를 막는다', async () => {
  const controller = new AbortController();
  await assert.rejects(prepareZipPart(photos, 'png', 4, render, controller.signal,
    () => controller.abort()), { name:'AbortError' });
  const next = new AbortController();
  await assert.rejects(prepareZipPart(photos, 'png', 2, async p => {
    next.abort();
    return render(p);
  }, next.signal, assert.fail), { name:'AbortError' });
});
