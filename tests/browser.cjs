// Run against the local standalone build or the static HTTP preview. Only bundled or synthetic inputs.
const { chromium } = require('playwright-core');
const { readFileSync, writeFileSync, mkdirSync } = require('node:fs');
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');
const { unzipSync } = require('fflate');
const assert = require('node:assert/strict');
const evidence = 'evidence/browser';

async function verify() {
  const url = process.argv[2] || pathToFileURL(resolve('dist/PhotoFrame-Web.html')).href;
  const browser = await chromium.launch({channel:'chrome',headless:true});
  const page = await browser.newPage({ viewport: {width:1280,height:768}, acceptDownloads:true });
  const errors = [], requests = [], proof = [];
  page.setDefaultTimeout(5000);
  page.on('pageerror',e => errors.push(e.message));
  page.on('console',m => { if (m.type()==='error') errors.push(m.text().slice(0,180)); });
  page.on('request',r => { if (/^https?:/.test(r.url())) requests.push([r.method(),r.url()]); });
  const btn = name => page.getByRole('button',{name,exact:true});
  const tab = name => page.getByRole('tab',{name,exact:true}).click();
  const ready = async () => {
    await page.locator('.picture[aria-busy=false] canvas').waitFor();
    for (const message of await page.locator('.preview-notice').allTextContents()) assert.match(message,/줄였습니다/);
  };
  const fingerprint = () => page.locator('.picture canvas').evaluate(canvas => {
    const data = canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
    let hash = 0;
    for (let i=0;i<data.length;i+=13) hash = Math.imul(hash ^ data[i],16777619);
    return [canvas.width,canvas.height,hash];
  });
  const check = async name => {
    await ready();
    const data = await fingerprint();
    assert(data[0]>0 && data[1]>0 && data[2]!==0);
    proof.push([name,...data]);
    return data;
  };
  const download = async label => {
    const [file] = await Promise.all([page.waitForEvent('download'),btn(label).click()]);
    assert.equal(await file.failure(),null);
    const bytes = readFileSync(await file.path());
    writeFileSync(resolve(evidence,file.suggestedFilename()),bytes);
    return bytes;
  };
  try {
    mkdirSync(evidence,{recursive:true});
    await page.goto(url);
    await btn('알프스 샘플 열기').click();
    const first = await check('example');
    await btn('프레임 왼쪽 정렬').click();
    const left = await check('left');
    await btn('프레임 오른쪽 정렬').click();
    assert.notDeepEqual(await check('right'),left);
    await btn('프레임 기본 정렬 복원').click(); await ready();
    assert.deepEqual(await fingerprint(),first);
    await btn('사진').click();
    await page.waitForFunction(() => [...document.querySelectorAll('[data-frame]')].filter(x=>x.tagName==='CANVAS' && x.width>0).length===5);
    for (const name of ['정보 바','흐린 배경','세로 띠지','잡지 표지','없음','테두리']) {
      await btn(name).click();
      const data = await check(name);
      if(name==='없음') assert.deepEqual(data.slice(0,2),[1280,575]);
    }
    assert.deepEqual(await fingerprint(),first);
    await btn('모양').click();
    await page.getByLabel('프레임 여백 직접 입력',{exact:true}).fill('11');
    await page.keyboard.press('Enter');
    const changed = await check('margin');
    assert.notDeepEqual(first,changed);
    await btn('실행 취소').click(); await ready(); assert.deepEqual(await fingerprint(),first);
    await btn('다시 실행').click(); await ready(); assert.deepEqual(await fingerprint(),changed);
    await tab('표시 내용');
    await page.getByLabel('카메라 표시 이름',{exact:true}).fill('Nikon F5');
    await page.keyboard.press('Tab');
    await btn('글·로고').click();
    await page.locator('[data-frame-input=caption]:visible').fill('서울의 오후');
    const mark = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 96; canvas.height = 48;
      canvas.getContext('2d').fillRect(10, 8, 76, 32);
      return canvas.toDataURL().split(',')[1];
    });
    await page.locator('[data-logo-input]').setInputFiles({ name:'Nikon.png', mimeType:'image/png', buffer:Buffer.from(mark,'base64') });
    await page.getByLabel('표시할 로고',{exact:true}).selectOption('nikon');
    const logo = await check('caption + logo');
    assert.notDeepEqual(changed,logo);
    await btn('위치 편집').click();
    await page.locator('.frame-footer-hit[data-frame-element=logo]').waitFor();
    const target = page.locator('.frame-footer-hit[data-frame-element=caption]');
    await target.focus(); await target.press('ArrowLeft');
    await ready();
    await page.screenshot({path:resolve(evidence,'positions.png')});
    await tab('출력');
    await btn('4:5').click();
    const ratio = await check('4:5');
    assert(Math.abs(ratio[0]/ratio[1]-.8)<.002);
    await btn('내보내기').click(); await btn('PNG').click();
    await page.getByAltText('내보낼 사진').waitFor();
    const png = await download('사진 다운로드');
    assert.equal(png.toString('ascii',1,4),'PNG');
    assert.equal(png.readUInt32BE(16),ratio[0]);
    assert.equal(png.readUInt32BE(20),ratio[1]);
    const decoded = await page.evaluate(async image => {
      const source = new Image();
      source.src = image; await source.decode();
      const canvas = document.querySelector('.picture canvas');
      const off = document.createElement('canvas'); off.width = source.width; off.height = source.height;
      const ctx = off.getContext('2d');ctx.drawImage(source,0,0);
      const a = ctx.getImageData(0,0,off.width,off.height).data;
      const b = canvas.getContext('2d').getImageData(0,0,off.width,off.height).data;
      return a.every((v,i)=>v===b[i]);
    }, 'data:image/png;base64,'+png.toString('base64'));
    assert(decoded, 'PNG matches the preview raster at equal size');
    await page.locator('.frame-output-advanced summary').click();
    await page.locator('.frame-output-advanced select').selectOption('print');
    await page.getByLabel('가로 (mm)',{exact:true}).fill('297');
    await page.getByLabel('세로 (mm)',{exact:true}).fill('210');
    await btn('내보내기').click();
    await page.getByText('출력 규격을 적용하거나 변경을 취소한 뒤 내보내세요.').waitFor();
    assert.equal(await page.locator('dialog[open]').count(),0);
    await btn('알림 닫기').click();
    await btn('출력 규격 적용').click();
    await check('print');
    await btn('내보내기').click();
    await page.getByAltText('내보낼 사진').waitFor();
    assert.match(await page.locator('.proof-size').textContent(),/3508 × 2480/);
    const jpeg = await download('사진 다운로드');
    assert.equal(jpeg.readUInt16BE(0),0xffd8);
    const fixture = readFileSync('src/fronalpstock.jpg');
    // EXIF little endian, orientation=6. Leave input file untouched.
    const orient = Buffer.from('ffe1002245786966000049492a0008000000010012010300010000000600000000000000','hex');
    const rotated = Buffer.concat([fixture.subarray(0,2),orient,fixture.subarray(2)]);
    const fileInput = page.locator('input[aria-label="사진 파일"]');
    await fileInput.setInputFiles([{name:'broken.jpg', mimeType:'image/jpeg', buffer:Buffer.from('bad image')}]);
    await page.locator('.toast').waitFor();
    await btn('알림 닫기').click();
    await fileInput.setInputFiles([{name:'세로.jpg',mimeType:'image/jpeg',buffer:rotated},
      {name:'가로.png',mimeType:'image/png',buffer:png}]);
    await btn('세로.jpg').waitFor();
    await check('EXIF rotated JPEG');
    await page.getByText('575 × 1280 px',{exact:true}).waitFor();
    await btn('흐린 배경').click(); await check('blur portrait');
    await page.getByText('내 프레임 스타일',{exact:true}).click();
    await page.getByPlaceholder('예: 흑백 전시').fill('나의 프레임');
    await btn('현재 스타일 저장').click();
    await page.getByText(/저장 완료/).first().waitFor();
    await btn('프레임 일괄 적용…').click(); await btn('전체 선택').click(); await btn('1장에 적용').click();
    await btn('가로.png').click();
    await check('batch applied');
    assert.equal(await btn('흐린 배경').getAttribute('aria-pressed'),'true');
    await tab('표시 내용');
    await page.getByLabel('카메라 표시 이름',{exact:true}).fill('Nikon F5');
    await page.keyboard.press('Tab');
    await page.getByText('다른 사진에 적용',{exact:true}).click();
    await page.getByText('선택한 사진…',{exact:true}).click();
    await page.locator('.capture-batch-photos label').filter({hasText:'세로.jpg'}).click();
    await btn('1장에 적용').click();
    await btn('세로.jpg').click();
    assert.equal(await page.getByLabel('카메라 표시 이름',{exact:true}).inputValue(),'Nikon F5');
    await check('batch metadata');
    await btn('내보내기').click(); await btn('전체 2장 · ZIP').click();
    const zip = unzipSync(await download('ZIP 다운로드'));
    assert.equal(Object.keys(zip).length,2);
    for (const item of Object.values(zip)) assert.equal(Buffer.from(item).readUInt16BE(0),0xffd8);
    await page.reload(); await btn('알프스 샘플 열기').click(); await ready();
    await page.getByText('내 프레임 스타일',{exact:true}).click();
    assert.match(await page.locator('.frame-style-library select').first().innerText(),/나의 프레임/);
    assert.equal(await btn('세로.jpg').count(),0);
    assert.deepEqual(errors,[]);
    assert(requests.every(([method,link])=>method==='GET' && new URL(link).origin === new URL(url).origin));
    console.log(JSON.stringify({proof,files:[jpeg.length,png.length,Object.keys(zip)],requests:requests.length,errors}));
  } catch (e) {
    console.log(proof,errors);
    await page.screenshot({path:resolve(evidence,'failure.png')});
    throw e;
  } finally { await browser.close(); }
}
verify().catch(e=>{console.error(e);process.exitCode=1});
