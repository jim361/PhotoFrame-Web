// Check both distributed builds in Chrome without any user photos or remote service.
const { chromium } = require('playwright-core');
const { createServer } = require('node:http');
const { readFileSync, readdirSync, mkdirSync } = require('node:fs');
const { extname, resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { createHash } = require('node:crypto');
const assert = require('node:assert/strict');

const prefix = '/PhotoFrame-Web/';
const contentTypes = { '.html':'text/html; charset=utf-8', '.js':'text/javascript', '.css':'text/css', '.jpg':'image/jpeg' };
const assets = new Set(readdirSync('dist/assets').map(name => 'assets/' + name));
const server = createServer((req, res) => {
  const path = req.url.slice(prefix.length) || 'index.html';
  if (!req.url.startsWith(prefix) || !(path === 'index.html' || assets.has(path))) return res.writeHead(404).end();
  res.setHeader('Content-Type', contentTypes[extname(path)]);
  res.end(readFileSync('dist/' + path));
});

async function verify(browser, url, online) {
  const page = await browser.newPage({ viewport: { width:1440, height:900 } });
  page.setDefaultTimeout(6000);
  const errors = [], requests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text().slice(0,150)); });
  await page.route(/^https?:/, route => {
    const req = route.request();
    if (!online || !req.url().startsWith(url) || req.method() !== 'GET') {
      errors.push('Unexpected ' + req.method() + ' request');
      return route.abort();
    }
    requests.push(req.url());
    return route.continue();
  });
  const btn = name => page.getByRole('button', { name, exact:true });
  const ready = () => page.locator('.picture[aria-busy=false] canvas').waitFor();
  const photo = page.locator('.prints figure img');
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
  const file = {name:'sample.jpg', mimeType:'image/jpeg', buffer:readFileSync('src/fronalpstock.jpg')};
  const prints = ['skytree-cover','crossing-bar','tower-band','sunset-blur','shops-ivory'];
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
    await photo.evaluate(img => img.decode());
    if (online) await page.screenshot({path:'evidence/browser/web-start.png',animations:'disabled'});
    for (const print of prints) {
      const data = await photo.evaluate(async img => {
        await img.decode();
        return [img.alt, img.naturalWidth, img.naturalHeight, img.src.startsWith('data:') ? img.src.split(',')[1] : img.src];
      });
      assert.equal(Math.max(data[1],data[2]),1600);
      if (online) assert.ok(data[3].startsWith(url + 'assets/'));
      const bytes = online ? await (await page.request.get(data[3])).body() : Buffer.from(data[3],'base64');
      const hash = data => createHash('sha256').update(data).digest('hex');
      assert.equal(hash(bytes), hash(readFileSync('docs/assets/readme/' + print + '.jpg')));
      await page.keyboard.press('ArrowRight');
    }
    assert.match(await photo.getAttribute('alt'), /잡지 표지/);
    const chooser = page.waitForEvent('filechooser');
    await btn('이 프레임으로 사진 열기').click();
    await (await chooser).setFiles([file]);
    await ready();
    const title = page.locator('[data-frame-input=caption]:visible');
    assert.equal(await title.inputValue(),'');
    await title.fill('ALPS');
    await title.press('Tab');
    const before = await fingerprint();
    for (const [i, type] of types.entries()) {
      await btn('프레임 예시').click();
      await page.locator('.prints-list button').nth(i).click();
      await btn('현재 사진에 프레임 적용').click();
      await ready();
      await page.getByRole('tab',{name:'프레임', exact:true}).click();
      assert.equal(await btn(type).getAttribute('aria-pressed'),'true');
      if (i !== 0) {
        assert.notDeepEqual(await fingerprint(),before);
        await btn('실행 취소').click();
        assert.deepEqual(await fingerprint(),before);
      }
    }
    await btn('테두리').click();
    await logos();
    assert.equal(await title.inputValue(),'ALPS');
    const selector = page.getByLabel('표시할 로고',{exact:true});
    assert.equal(await selector.locator('option').count(),2);
    await mark('#aa4422');
    await selector.selectOption('local:카메라');
    const a = await fingerprint();
    await mark('#0044ff');
    assert.notDeepEqual(await fingerprint(),a);
    await page.reload();
    await btn('알프스 샘플 열기').click();
    await ready();
    await logos();
    assert.equal(await selector.locator('option').count(),online ? 3 : 2);
    if (online) {
      await selector.selectOption('local:카메라');
      await page.locator('[data-logo-manage]').click();
      await btn('카메라 로고 삭제').click();
      await selector.locator('option').filter({hasText:'파일 없음'}).waitFor({state:'attached'});
      await page.reload();
      await btn('알프스 샘플 열기').click();
      await logos();
      assert.equal(await selector.locator('option').count(),2);
    }
    assert.deepEqual(errors,[]);
    console.log(online ? 'HTTP' : 'file', 'PASS', { requests: requests.length, prints:5, layouts:5, undo:true, logos:true });
  } catch (error) {
    await page.screenshot({path:'evidence/browser/check-failure.png'});
    console.error(errors);
    throw error;
  } finally { await page.close(); }
}

(async () => {
  mkdirSync('evidence/browser',{recursive:true});
  const browser = await chromium.launch({channel:'chrome',headless:true});
  try {
    await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
    await verify(browser,'http://127.0.0.1:' + server.address().port + prefix,true);
    await verify(browser,pathToFileURL(resolve('dist/PhotoFrame-Web.html')).href,false);
  } finally { server.close(); await browser.close(); }
})().catch(e => { console.error(e); process.exitCode=1; });
