import test from 'node:test';
import assert from 'node:assert/strict';
import { reduce, session, retainedPhotos } from '../src/session.ts';
import { outputName } from '../src/photos.ts';
import { checkPhotoSize, preflightImage } from '../src/imagePreflight.ts';
import { createFrameOutputAppearance } from '../src/frame-ui/frameOutputAppearance.ts';
import type { Photo } from '../src/photos.ts';

function photo(id: string): Photo {
  return { id, src:'blob:'+id, name:id+'.png', thumbnail:'', width:640, height:480,
    edit:{ frame:'white', caption:'', frameWidth:6, frameDesign:{ layoutRevision:1 } } };
}

test('다른 사진을 보고 있어도 되돌리는 편집의 대상이 선택된다', () => {
  const a=photo('a'), b=photo('b');
  let s = session([a,b]);
  s = reduce(s,{type:'patch',id:a.id,patch:{caption:'F5'}});
  s = reduce(s,{type:'select',id:b.id});
  s = reduce(s,{type:'undo'});
  assert.equal(s.selected,'a');
  assert.equal(s.photos[0],a);
  assert.equal(s.photos[1],b);
  s = reduce(s,{type:'redo'});
  assert.equal(s.photos[0].edit.caption,'F5');
  assert.equal(s.photos[1],b);
  assert.equal(a.edit.caption,'');
});

test('여러 장 변경을 취소한 후 추가한 사진은 다시 실행에도 보존한다', () => {
  const photos=[photo('a'),photo('b')];
  let s = session(photos);
  s = reduce(s,{type:'batch',photos:photos.map(item=>({...item,edit:{...item.edit,caption:'고요'}}))});
  assert.equal(s.back.length,1);
  s = reduce(s,{type:'undo'});
  assert.deepEqual(s.photos,photos);
  const c=photo('c');
  s = reduce(s,{type:'add',photos:[c]});
  s = reduce(s,{type:'redo'});
  assert.equal(s.photos[0].edit.caption,'고요');
  assert.equal(s.photos[2],c);
  assert.equal(reduce(s,{type:'undo'}).photos[2],c);
});

test('빼기와 복원, 다시 빼기는 현재 사진과 이력을 일관되게 유지한다', () => {
  const a=photo('a'),b=photo('b'),demo={...photo('demo'),sample:true};
  let s = reduce(session([a]),{type:'patch',id:'a',patch:{caption:'A'}});
  s = reduce(s,{type:'add',photos:[b]});
  s = reduce(s,{type:'remove',id:'b',fallback:demo});
  assert.equal(s.selected,'a');
  assert.equal(retainedPhotos(s).get(b.src),b);
  s = reduce(s,{type:'undo'});
  assert.equal(s.selected,'b');
  s = reduce(s,{type:'redo'});
  assert.equal(s.selected,'a');
  assert.equal(s.photos[0].edit.caption,'A');
  s = reduce(s,{type:'remove',id:'a',fallback:demo});
  assert.equal(s.selected,'demo');
  s = reduce(s,{type:'undo'});
  assert.equal(s.selected,'a');
  s = reduce(s,{type:'undo'});
  assert.deepEqual(reduce(s,{type:'undo'}).photos,[a,b]);
  s = reduce(s,{type:'remove',id:'b',fallback:demo});
  for (let i=0;i<50;i++) s=reduce(s,{type:'patch',id:'a',patch:{caption:String(i)}});
  assert.equal(retainedPhotos(s).has(b.src),false);
  assert.equal(retainedPhotos(s).has(a.src),true);
});

test('패치 이력은 50회로 제한하며 값이 같은 편집은 생략한다', () => {
  let s=session([photo('a')]);
  s=reduce(s,{type:'patch',id:'a',patch:{caption:''}});
  assert.equal(s.back.length,0);
  for(let i=0;i<60;i++) s=reduce(s,{type:'patch',id:'a',patch:{caption:String(i)}});
  assert.equal(s.back.length,50);
});

test('원본과 다른 이름으로 내보내고 파일 경로 문자를 제거한다', () => {
  assert.equal(outputName('산.일출.jpeg','jpeg'),'산.일출-frame.jpg');
  assert.equal(outputName('a/b?.png','png'),'a_b_-frame.png');
});

test('이미지 디코딩 전 손상 파일과 용량 및 픽셀 한도를 확인한다', async () => {
  await assert.rejects(preflightImage(new Blob(['invalid'])));
  await assert.rejects(preflightImage(new Blob([new Uint8Array(20*1024*1024+1)])),/20MB/);
  assert.throws(()=>checkPhotoSize(12300,10));
  assert.throws(()=>checkPhotoSize(9000,6000));
  assert.doesNotThrow(()=>checkPhotoSize(6000,4000));
});

test('바깥 여백의 저장 키는 기존 편집기와 겹치지 않는다', () => {
  const saved = new Map([['photoframe-frame-output-appearance','{"color":"#111111"}']]);
  const appearance = createFrameOutputAppearance(()=>({
    getItem:key=>saved.get(key)??null, setItem:(key,value)=>{saved.set(key,value);},
  }));
  appearance.remember({color:'#fafafa'});
  assert.equal(appearance.read().color,'#fafafa');
  assert.equal(saved.get('photoframe-frame-output-appearance'),'{"color":"#111111"}');
});
