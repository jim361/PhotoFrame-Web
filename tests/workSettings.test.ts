import test from 'node:test';
import assert from 'node:assert/strict';
import { newPhotoEdit, selectFrame } from '../src/frameDefaults.ts';
import { logoImpact } from '../src/logoImpact.ts';
import { needsProtection, reduce, session, sourceFile, withSource } from '../src/session.ts';
import { exportSettings, reconnectSettings } from '../src/workSettings.ts';

const signal = new AbortController().signal;
function photo(id: string, bytes = 'original-' + id) {
  const name = 'private.jpg';
  return withSource({
    id, name, src: 'blob:' + id, thumbnail:'data:image/png;base64,secret', width:600, height:400,
    metadata:{camera:'private-camera'}, edit: { ...newPhotoEdit(), caption:id }
  }, new File([bytes], name));
}

test('빈 작업과 사진 없는 편집·출력 초안·임시 로고·사진 열기를 구분한다', () => {
  const blank = session();
  assert.equal(needsProtection(blank, false, false), false);
  assert.equal(needsProtection(blank, true, false), true);
  assert.equal(needsProtection(blank, false, true), true);
  assert.equal(needsProtection(session([photo('A')]), false, false), true);
  assert.equal(needsProtection(reduce(blank, {type:'draft',patch:{caption:'사진 전'}}), false, false), true);
});

test('사진을 저장하지 않고 원본 내용으로 재연결하며 현재 순서와 원본, 실행 취소를 보존한다', async () => {
  const original = session([photo('A'), photo('B')]);
  const edited = reduce(original, {type:'patch', id:'A', patch:{caption:'강릉',
    frameOutput:{mode:'ratio',width:4,height:5}}});
  const file = await exportSettings(edited, [], signal);
  assert.doesNotMatch(await file.text(), /private|original-|blob:|data:image|thumbnail|metadata|\.jpg/);
  const current = session([photo('B2','original-B'), photo('A2','original-A')]);
  const action = await reconnectSettings(file, current, [], signal);
  const result = reduce(current, action);
  assert.deepEqual(result.photos.map(p => p.edit.caption), ['B','강릉']);
  assert.deepEqual(result.photos.map(p => p.id), ['B2','A2']);
  assert.deepEqual(result.photos[1].edit.frameOutput, {mode:'ratio',width:4,height:5});
  assert.equal(sourceFile(result.photos[1]), sourceFile(current.photos[1]));
  assert.equal(reduce(result, { type:'undo' }).photos, current.photos);
  const changed = reduce(current, {type:'remove',id:'B2'});
  assert.equal(reduce(changed, action), changed);
});

test('사진 없는 배치가 여러 프레임과 함께 왕복하고 처음 열 때 적용된다', async () => {
  let edit = newPhotoEdit();
  for (const frame of ['magazine','vertical-band','blurred-print','split-signature','white'] as const)
    edit = { ...edit, ...selectFrame(edit, frame) };
  const draft = reduce(session(), {type:'draft',patch:{...edit,caption:'강릉'}});
  const file = await exportSettings(draft, [], signal);
  const blank = session();
  const restored = reduce(blank, await reconnectSettings(file, blank, [], signal));
  assert.deepEqual(restored.draft, JSON.parse(JSON.stringify(draft.draft)));
  const loaded = reduce(restored, {type:'add',photos:[photo('A'),photo('B')]});
  assert.deepEqual(loaded.photos.map(p => p.edit.caption), ['강릉','강릉']);
  await assert.rejects(reconnectSettings(file, loaded, [], signal), /빈 작업실/);
});

test('같은 파일명과 다른 내용, 중복, 누락, 취소는 부분 적용하지 않는다', async () => {
  const a = photo('A'), b = photo('B');
  const file = await exportSettings(session([a,b]), [], signal);
  await assert.rejects(reconnectSettings(file, session([a,photo('C')]), [], signal), /일치/);
  await assert.rejects(reconnectSettings(file, session([a]), [], signal), /2장/);
  await assert.rejects(reconnectSettings(file, session([a,a]), [], signal), /중복/);
  await assert.rejects(reconnectSettings(file, session([a,b]), [], AbortSignal.abort()), { name:'AbortError' });
  assert.equal(a.edit.caption, 'A');
});

test('같은 사진의 여러 시안을 원본 한 장으로 복원하고 실행 취소·다시 실행한다', async () => {
  const a = photo('A'), b = photo('B'), copy = photo('다른문구','original-A');
  copy.edit = { ...copy.edit, frame:'magazine', frameOutput:{mode:'ratio',width:4,height:5} };
  const file = await exportSettings(session([a,b,copy]), [], signal);
  assert.equal(JSON.parse(await file.text()).version, 2);
  const current = session([photo('C','original-B'), photo('D','original-A')]);
  const action = await reconnectSettings(file, current, [], signal);
  const result = reduce(current, action);
  assert.deepEqual(result.photos.map(p => p.edit.caption), ['B','A','다른문구']);
  assert.equal(result.photos[2].edit.frame, 'magazine');
  assert.equal(result.photos[2].edit.frameOutput?.mode, 'ratio');
  assert.equal(new Set(result.photos.map(p=>p.id)).size, 3);
  assert.equal(sourceFile(result.photos[2]),sourceFile(current.photos[1]));
  const undo = reduce(result, {type:'undo'});
  assert.equal(undo.photos, current.photos);
  assert.deepEqual(reduce(undo, {type:'redo'}).photos, result.photos);
  const again = await exportSettings(result, [], signal);
  const full = session([a,copy,b]);
  assert.deepEqual(reduce(full, await reconnectSettings(again, full, [], signal)).photos.map(p=>p.edit.caption), ['A','다른문구','B']);
  await assert.rejects(reconnectSettings(file, session([a]), [], signal), /일치/);
  const three = await exportSettings(session([a,copy,photo('third','original-A')]), [], signal);
  await assert.rejects(reconnectSettings(three, session([a,copy]), [], signal), /중복/);
  await assert.rejects(reconnectSettings(three, session([b]), [], signal), /일치/);
});

test('로고는 사진마다 한 번만 세고, 보관한 다른 프레임의 같은 이름·다른 내용도 차단한다', async () => {
  const id = 'local:작가' as const;
  const a = photo('A'), b = photo('B');
  a.edit.frameDesign = { whiteLogo:id, logo:id };
  b.edit.frameDesign = { frameMemory:{ magazine:{design:{logo:id}} } };
  const state = session([a,b,photo('C')]);
  assert.equal(logoImpact(state)(id), '2장');
  assert.equal(logoImpact(state)('canon'), '0장');
  assert.match(logoImpact({...session(),draft:a.edit})(id), /배치/);
  const library = [{brand:{id},file:new File(['private-logo'],'작가.png')}];
  const file = await exportSettings(state, library, signal);
  assert.doesNotMatch(await file.text(), /private-logo/);
  await assert.rejects(reconnectSettings(file, state, [], signal), /로고/);
  await assert.rejects(reconnectSettings(file, state, [{brand:{id},file:new File(['other'],'작가.png')}], signal), /로고/);
  assert.equal((await reconnectSettings(file, state, library, signal)).edits.length, 3);
});

test('형식·버전·크기·중복 키·예상 밖 필드와 잘못된 중첩 설정을 거부한다', async () => {
  const state = session([photo('A')]);
  const valid = await (await exportSettings(state, [], signal)).text();
  const data = JSON.parse(valid);
  const reject = (text: string) => assert.rejects(reconnectSettings(new Blob([text]), state, [], signal), /형식|4MiB/);
  await reject('x'.repeat(4194305));
  await reject(valid.replace('"version":1', '"version":1,"version":1'));
  await reject(valid.replace('"version":1', '"version":2'));
  await reject(valid.replace('"version":1', '"version":1,"__proto__":{}'));
  for (const change of [{caption:'a\n'}, {frame:'unknown'}, {frameWidth:-1}, {src:'http://example.invalid'},
    {frameDesign:{metadataOverrides:{time:'24:00'}}}, {frameDesign:{studio:{white:{unknown:1}}}},
    {frameOutput:{mode:'matte',width:1,height:1}}, {frameOutput:{mode:'print',widthMm:2000,heightMm:2000,dpi:2400}},
    {captureFields:['date','date']}]) {
    await reject(JSON.stringify({...data,edits:[{...data.edits[0],...change}]}));
  }
});
