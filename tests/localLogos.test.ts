import assert from 'node:assert/strict';
import test from 'node:test';
import { crc32, deflateSync } from 'node:zlib';
import { brandCatalog, brandIds, frameLogoId, missingLogo, replaceBrands, selectedLogo } from '../src/frame-ui/brandCatalog.ts';
import { initLogos, inspectLogoPng, logoSnapshot, mergeLogos } from '../src/frame-ui/localLogos.ts';
import { designOptions, validFrameDesign } from '../src/frame-ui/settings.ts';
import { extractFrameStyle, frameStylePatch, validFrameStyle } from '../src/frame-ui/styleLibrary.ts';
import { newPhotoEdit, selectFrame } from '../src/frameDefaults.ts';

function chunk(name: string, data = Buffer.alloc(0)) {
  const bytes = Buffer.alloc(12 + data.length);
  bytes.writeUInt32BE(data.length);
  bytes.write(name, 4);
  data.copy(bytes, 8);
  bytes.writeUInt32BE(crc32(bytes.subarray(4, -4)), bytes.length - 4);
  return bytes;
}

function png(width = 1, height = 1, extra = Buffer.alloc(0)) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // 8-bit grayscale, one filter byte per row
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header), extra,
    chunk('IDAT', deflateSync(Buffer.alloc((width + 1) * height))), chunk('IEND')]);
}

const file = (name: string, data = png()) => new File([data], name);
const decode = async (input: File) => {
  assert.equal(input.type, 'image/png');
  assert.equal(input.lastModified, 0);
  const data = new Uint8Array(await input.arrayBuffer());
  const { width, height } = inspectLogoPng(data);
  return { width, height, url: 'data:image/png;base64,' + Buffer.from(data).toString('base64') };
};

test('저장소가 없는 새 환경은 로고 없이 시작하고 기존 식별자를 유지한다', async () => {
  await initLogos(() => assert.fail('초기화 시에는 다시 그리기를 호출하지 않는다'));
  assert.deepEqual(brandCatalog, []);
  assert.equal(logoSnapshot().temporary, true);
  for (const logo of brandIds) {
    assert.equal(missingLogo(logo), logo);
    assert.ok(validFrameDesign({ logo }));
  }
});

test('한글 조합형·영문 별칭과 기존 카메라 ID를 복원하며 설정에는 ID만 허용한다', async () => {
  const files = ['나의  카메라.png'.normalize('NFD'), 'Om System.PNG', 'NIKON CORPORATION.png', 'Studio 7.png'].map(name => file(name));
  const { entries, added } = await mergeLogos([], files, decode);
  assert.equal(added, 4);
  assert.deepEqual(entries.map(e => e.brand.id), ['local:나의 카메라', 'om-system', 'nikon', 'local:studio 7']);
  const restored = await mergeLogos([], entries.map(e => e.file), decode);
  assert.deepEqual(restored.entries.map(e => e.brand), entries.map(e => e.brand));
  replaceBrands(entries.map(e => e.brand));
  try {
    assert.equal(missingLogo('nikon'), undefined);
    for (const key of ['logo', 'instantLogo', 'whiteLogo']) {
      assert.ok(validFrameDesign({ [key]: entries[0].brand.id }));
      for (const value of [entries[0].brand.url, entries[0].file, entries[0].brand, 'local:../test', 'local:nikon']) {
        assert.equal(validFrameDesign({ [key]: value }), false);
      }
    }
  } finally { replaceBrands([]); }
  assert.equal(missingLogo('local:나의 카메라'), '나의 카메라');
});

test('로고가 등록돼 있어도 촬영 정보와 이전 프리셋의 자동 값은 로고를 선택하지 않는다', async () => {
  const { entries } = await mergeLogos([], [file('Nikon.png'), file('작업실.png')], decode);
  replaceBrands(entries.map(entry => entry.brand));
  try {
    for (const frame of ['white', 'split-signature', 'vertical-band', 'blurred-print', 'magazine', 'instant'] as const) {
      const original = newPhotoEdit();
      const edit = { ...original, ...selectFrame(original, frame) };
      assert.equal(designOptions(edit).logo, 'none');
      const key = frame === 'white' ? 'whiteLogo' : frame === 'instant' ? 'instantLogo' : 'logo';
      const legacy = extractFrameStyle(edit);
      if (key === 'logo') legacy.frameDesign!.logo = 'auto';
      else legacy.frameLayout = { ...legacy.frameLayout, [key]: 'auto' };
      assert.ok(validFrameStyle(legacy), frame);
      const restored = { ...edit, ...frameStylePatch(legacy, edit) };
      const named = { ...restored, frameDesign: { ...restored.frameDesign, cameraLabel: 'Nikon F5', metadataOverrides: { camera: '작업실 M1' } } };
      assert.equal(frameLogoId(named), 'none');
      assert.equal(selectedLogo(named), undefined);
      const saved = extractFrameStyle(named);
      assert.notEqual(saved.frameDesign?.logo, 'auto');
      assert.notEqual(saved.frameLayout?.whiteLogo, 'auto');
      assert.notEqual(saved.frameLayout?.instantLogo, 'auto');
      const manual = { ...named, frameDesign: { ...named.frameDesign, [key]: 'nikon' } };
      const applied = { ...edit, ...frameStylePatch(extractFrameStyle(manual), edit) };
      assert.equal(selectedLogo(applied)?.id, 'nikon', frame);
    }
  } finally { replaceBrands([]); }
});

test('다중 선택은 첫 성공 파일을 쓰고 같은 ID의 재등록은 변경된 이미지로 교체한다', async () => {
  const first = await mergeLogos([], [file('Canon.png'), file('CANON Inc.png', png(3)), file('새 이름.png')], decode);
  assert.deepEqual([first.added, first.replaced, first.skipped], [2, 0, 1]);
  assert.equal(first.entries[0].brand.width, 1);
  const updated = await mergeLogos(first.entries, [file('canon.PNG', png(4, 2))], decode);
  assert.deepEqual([updated.added, updated.replaced, updated.skipped], [0, 1, 0]);
  assert.equal(updated.entries[0].brand.width, 4);
  assert.notEqual(updated.entries[0].brand.url, first.entries[0].brand.url);
  assert.equal(updated.entries[1], first.entries[1]);
  const failed = await mergeLogos(updated.entries, [file('Canon.png')], async () => { throw new Error(); });
  assert.equal(failed.skipped, 1);
  assert.equal(failed.entries[0], updated.entries[0]);
  const wrongSize = await mergeLogos(updated.entries, [file('Canon.png')], async () => ({ width: 2, height: 1, url: '' }));
  assert.equal(wrongSize.entries[0], updated.entries[0]);
});

test('경로, 제어 문자, 65자, 위장 확장자와 손상된 파일을 디코딩 전에 거른다', async () => {
  const invalid = ['.png', '로고.svg', 'logo.png.exe', 'x/y.png', 'C:\\x.png', '..bad.png', 'x\u202e.png',
    'x\nx.png', 'a'.repeat(65) + '.png'].map(name => file(name));
  invalid.push(file('가짜.png', Buffer.from('<svg/>')), file('큼.png', Buffer.alloc(1024 * 1024 + 1)));
  let calls = 0;
  const result = await mergeLogos([], [...invalid, file('가'.repeat(64) + '.png')], async input => {
    calls++;
    return decode(input);
  });
  assert.equal(calls, 1);
  assert.equal(result.skipped, invalid.length);
  assert.equal(result.added, 1);
});

test('정지 PNG의 청크 범위, 체크섬, 픽셀 크기, 끝 위치와 애니메이션을 검사한다', () => {
  const valid = png(2048, 1);
  assert.equal(inspectLogoPng(valid).width, 2048);
  const corrupt = Buffer.from(valid);
  corrupt[30] ^= 1;
  const overflow = Buffer.from(valid);
  overflow.writeUInt32BE(0xffffffff, 33);
  for (const bytes of [png(2049), png(1, 2049), png(0), png(1, 0), corrupt, overflow, valid.subarray(0, -1),
    Buffer.concat([valid, Buffer.alloc(1)]), Buffer.concat([valid.subarray(0, 33), chunk('IEND')]),
    ...['acTL', 'fcTL', 'fdAT', 'IHDR', 'IEND'].map(name => png(2, 1, chunk(name, Buffer.alloc(8))))]) {
    assert.throws(() => inspectLogoPng(bytes));
  }
});

test('체크섬이 맞아도 잘못된 압축, 행 길이, 필터는 거부하고 Adam7 PNG는 허용한다', async () => {
  const prefix = png().subarray(0, 33);
  const withData = (data: Buffer) => Buffer.concat([prefix, chunk('IDAT', data), chunk('IEND')]);
  const rejected = [Buffer.from('bad stream'), deflateSync(Buffer.alloc(1)), deflateSync(Buffer.alloc(100000)),
    deflateSync(Buffer.from([5, 0]))].map((bytes, i) => file(i + '.png', withData(bytes)));
  const header = Buffer.from(prefix.subarray(16, 29));
  header[12] = 1;
  const adam = Buffer.concat([prefix.subarray(0, 8), chunk('IHDR', header), png().subarray(33)]);
  const result = await mergeLogos([], [...rejected, file('정상.png', adam)], decode);
  assert.equal(result.skipped, 4);
  assert.deepEqual(result.entries.map(e => e.brand.label), ['정상']);
});

test('분할한 IDAT는 연속된 경우에만 허용하며 잘못된 PNG 압축 방식은 거부한다', async () => {
  const prefix = png().subarray(0, 33);
  const data = deflateSync(Buffer.from([0, 12]));
  const split = (gap: Buffer) => Buffer.concat([prefix, chunk('IDAT', data.subarray(0, 2)),
    gap, chunk('IDAT', data.subarray(2)), chunk('IEND')]);
  const header = Buffer.from(prefix.subarray(16, 29));
  header[10] = 1;
  const bad = Buffer.concat([prefix.subarray(0, 8), chunk('IHDR', header), png().subarray(33)]);
  const result = await mergeLogos([], [file('연속.png', split(Buffer.alloc(0))),
    file('불연속.png', split(chunk('teSt'))), file('방식.png', bad)], decode);
  assert.deepEqual(result.entries.map(e => e.brand.label), ['연속']);
  assert.equal(result.skipped, 2);
});

test('32개와 총 픽셀 한도에서 교체할 로고의 이전 용량을 뺀다', async () => {
  const many = await mergeLogos([], Array.from({ length: 33 }, (_, i) => file(i + '.png')), decode);
  assert.deepEqual([many.added, many.skipped], [32, 1]);
  const replaced = await mergeLogos(many.entries, [file('0.png', png(2))], decode);
  assert.equal(replaced.replaced, 1);
  const large = png(2048, 2048);
  const full = await mergeLogos([], [file('가.png', large), file('나.png', large), file('다.png')], decode);
  assert.deepEqual([full.added, full.skipped], [2, 1]);
  const smaller = await mergeLogos(full.entries, [file('가.png'), file('다.png')], decode);
  assert.deepEqual([smaller.replaced, smaller.added], [1, 1]);
});

test('1 MiB와 합계 4 MiB까지 허용하고 초과분은 기존 목록을 바꾸지 않는다', async () => {
  const data = png(1, 1, chunk('paDd', Buffer.alloc(1024 * 1024 - png().length - 12)));
  assert.equal(data.length, 1024 * 1024);
  const full = await mergeLogos([], ['A', 'B', 'C', 'D'].map(name => file(name + '.png', data)), decode);
  assert.equal(full.added, 4);
  const over = await mergeLogos(full.entries, [file('E.png'), file('A.png', data)], decode);
  assert.deepEqual([over.added, over.replaced, over.skipped], [0, 1, 1]);
  const freed = await mergeLogos(over.entries, [file('A.png'), file('E.png')], decode);
  assert.deepEqual([freed.added, freed.replaced, freed.skipped], [1, 1, 0]);
});
