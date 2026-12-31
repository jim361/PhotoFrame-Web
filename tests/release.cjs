// Exercise the release build over loopback and as a standalone file.
const { launch, testPage, standalone } = require('./isolated.cjs');
const { createServer } = require('node:http');
const { readFileSync, readdirSync, mkdirSync } = require('node:fs');
const { extname } = require('node:path');
const assert = require('node:assert/strict');

const prefix = '/PhotoFrame-Web/';
const contentTypes = { '.html':'text/html; charset=utf-8', '.js':'text/javascript', '.css':'text/css' };
const assets = new Set(readdirSync('dist/assets').map(name => 'assets/' + name));
const server = createServer((req, res) => {
  const path = req.url.slice(prefix.length) || 'index.html';
  if (!req.url.startsWith(prefix) || !(path === 'index.html' || assets.has(path))) return res.writeHead(404).end();
  res.setHeader('Content-Type', contentTypes[extname(path)]);
  res.end(readFileSync('dist/' + path));
});

async function verify(browser, url, online) {
  const allowed = new Set(online ? [url, ...Array.from(assets, path => url + path)] : []);
  const {page, errors, requests} = await testPage(browser, {viewport:{width:1440,height:900}}, allowed);
  page.setDefaultTimeout(6000);
  const checkUnload = async expected => {
    const prevented = await page.evaluate(() =>
      !window.dispatchEvent(new Event('beforeunload', {cancelable:true})));
    assert.equal(prevented, expected, '편집 내용에 따른 이탈 보호');
  };
  const btn = name => page.getByRole('button', { name, exact:true });
  const ready = () => page.locator('.viewer:not(.empty-workspace) .picture[aria-busy=false] canvas').waitFor();
  const blank = page.locator('.empty-workspace .picture[aria-busy=false] canvas');
  const fingerprint = async () => {
    await ready();
    return page.locator('.picture canvas').evaluate(canvas => {
      const ctx = canvas.getContext('2d');
      const data = ctx.getImageData(0,0,canvas.width,canvas.height).data;
      let h = 1;
      for (let i=0;i<data.length;i+=11) h = Math.imul(h ^ data[i], 16777619);
      return [canvas.width, canvas.height, h];
    });
  };
  const file = {name:'test.jpg', mimeType:'image/jpeg', buffer:await require('./fixture.cjs')(page)};
  const importFile = () => page.getByLabel('사진 파일',{exact:true}).setInputFiles(file);
  const types = ['잡지 표지','정보 바','세로 띠지','흐린 배경','테두리'];
  const mark = async color => {
    const bytes = await page.evaluate(color => {
      const canvas = document.createElement('canvas');
      canvas.width = 128; canvas.height = 54;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = color;
      ctx.fillRect(2,2,124,50);
      return canvas.toDataURL().split(',')[1];
    },color);
    await page.locator('[data-logo-input]').setInputFiles({name:'카메라.png', mimeType:'image/png', buffer:Buffer.from(bytes,'base64')});
    await page.locator('[data-logo-add]:enabled').waitFor();
  };
  const logos = async () => {
    await page.getByRole('tab',{name:'표시 내용'}).click();
    await btn('글·로고').click();
    await page.locator('[data-logo-input]').waitFor({state:'attached'});
  };
  try {
    await page.goto(url);
    await blank.waitFor();
    assert.equal(await page.title(),'PhotoFrame Web 1.0.1 · 사진 프레임 편집기');
    assert.equal(await page.locator('h1').textContent(),'PhotoFrame Web');
    await checkUnload(false);
    assert.equal(await page.locator('img, .thumb, dialog[open]').count(),0);
    assert.equal(await page.locator('.frame-style-options button').count(),6);
    assert.equal(await btn('프레임 예시').count(),0);
    assert.ok(await btn('내보내기').isDisabled());
    assert.ok(await btn('원본 보기').isDisabled());
    if (online) await page.screenshot({path:'evidence/browser/web-start.png',animations:'disabled'});
    const chooser = page.waitForEvent('filechooser');
    await btn('내 사진 선택').click();
    await (await chooser).setFiles([file]);
    await ready();
    await checkUnload(true);
    const border = await fingerprint();
    assert.equal(await btn('테두리').getAttribute('aria-pressed'),'true');
    await btn('잡지 표지').click();
    await logos();
    const title = page.locator('[data-frame-input=caption]:visible');
    assert.equal(await title.inputValue(),'');
    await title.fill('SEOUL');
    await title.press('Tab');
    const before = await fingerprint();
    await page.getByRole('tab',{name:'프레임', exact:true}).click();
    for (const type of types.slice(1)) {
      await btn(type).click();
      assert.equal(await btn(type).getAttribute('aria-pressed'),'true');
      assert.notDeepEqual(await fingerprint(),before);
      await btn('실행 취소').click();
      assert.deepEqual(await fingerprint(),before);
    }
    await btn('테두리').click();
    await logos();
    assert.equal(await title.inputValue(),'SEOUL');
    const selector = page.getByLabel('표시할 로고',{exact:true});
    assert.equal(await selector.count(),0);
    const unmarked = await fingerprint();
    await mark('#aa4422');
    assert.equal(await selector.inputValue(),'none');
    assert.deepEqual(await selector.locator('option').allTextContents(),['로고 없음','카메라']);
    assert.deepEqual(await fingerprint(),unmarked);
    await selector.selectOption('local:카메라');
    const a = await fingerprint();
    assert.notDeepEqual(a,unmarked);
    await selector.selectOption('none');
    assert.deepEqual(await fingerprint(),unmarked);
    await selector.selectOption('local:카메라');
    await page.getByText(/현재 작업에서 사용 중인 로고 · 카메라 1장/).waitFor();
    await mark('#0044ff');
    assert.notDeepEqual(await fingerprint(),a);
    await title.fill('');
    const author = page.getByLabel('작가명',{exact:true});
    await author.fill('하늘'); await author.press('Tab');
    const marked = await fingerprint();
    await btn('촬영 정보').click();
    await page.getByText('촬영 정보 세부 설정',{exact:true}).click();
    await btn('작가명만').click();
    await logos();
    assert.equal(await selector.inputValue(),'none');
    assert.equal(await author.inputValue(),'하늘');
    assert.notDeepEqual(await fingerprint(),marked);
    await btn('실행 취소').click();
    assert.deepEqual(await fingerprint(),marked);
    const prompt = page.waitForEvent('dialog').then(async dialog => {
      await dialog.accept();
      return dialog.type();
    });
    await Promise.all([page.reload(),prompt]);
    assert.equal(await prompt,'beforeunload');
    await blank.waitFor();
    await checkUnload(false);
    await btn('세로 띠지').click();
    await logos();
    await title.fill('강릉');
    await title.press('Tab');
    await blank.waitFor();
    await checkUnload(true);
    assert.equal(await page.locator('.thumb').count(),0);
    await page.locator('.empty-workspace').evaluate((target, jpg) => {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File([Uint8Array.from(atob(jpg), c=>c.charCodeAt(0))],'drop.jpg',{type:'image/jpeg'}));
      target.dispatchEvent(new DragEvent('drop',{bubbles:true, dataTransfer}));
    },file.buffer.toString('base64'));
    await ready();
    assert.equal(await title.inputValue(),'강릉');
    await page.getByRole('tab',{name:'프레임', exact:true}).click();
    assert.equal(await btn('세로 띠지').getAttribute('aria-pressed'),'true');
    assert.notDeepEqual(await fingerprint(),border);
    await btn('실행 취소').click();
    await ready();
    assert.equal(await page.locator('.thumb').count(),1);
    await page.reload();
    await importFile();
    await ready();
    await logos();
    assert.equal(await selector.locator('option').count(),online ? 2 : 0);
    if (online) {
      assert.equal(await selector.inputValue(),'none');
      await btn('촬영 정보').click();
      const camera = page.getByLabel('카메라 표시 이름',{exact:true});
      await camera.fill('카메라 M1'); await camera.press('Tab');
      for (const frame of types) {
        await page.getByRole('tab',{name:'프레임',exact:true}).click();
        await btn(frame).click(); await ready(); await logos();
        assert.equal(await selector.inputValue(),'none');
        assert.equal(await selector.locator('option[value=auto]').count(),0);
        assert.equal(await page.getByLabel('로고 크기',{exact:true}).count(),0);
      }
      await selector.selectOption('local:카메라');
      await page.locator('[data-logo-manage]').click();
      await btn('카메라 로고 삭제').click();
      await selector.locator('option').filter({hasText:'파일 없음'}).waitFor({state:'attached'});
      await page.reload();
      await importFile();
      await ready();
      await logos();
      assert.equal(await selector.count(),0);
    }
    assert.deepEqual(new Set(requests),allowed);
    assert.equal(requests.filter(url => /\.(?:png|jpe?g|webp)$/i.test(url)).length,0);
    assert.deepEqual(errors,[]);
    console.log(online ? 'HTTP' : 'file', 'PASS', { requests: requests.length, photosBundled:0, layouts:5, undo:true, logos:true });
  } catch (error) {
    await page.screenshot({path:'evidence/browser/check-failure.png'});
    console.error(errors);
    throw error;
  } finally { await page.close(); }
}

(async () => {
  mkdirSync('evidence/browser',{recursive:true});
  assert.equal(require('../package.json').version,'1.0.1');
  const browser = await launch();
  try {
    await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
    await verify(browser,'http://127.0.0.1:' + server.address().port + prefix,true);
    await verify(browser,standalone,false);
  } finally { server.close(); await browser.close(); }
})().catch(e => { console.error(e); process.exitCode=1; });
