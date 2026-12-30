const { chromium } = require('playwright-core');
const { mkdirSync } = require('node:fs');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
(async () => {
  const evidence = 'evidence/browser';
  mkdirSync(evidence,{ recursive:true });
  const browser = await chromium.launch({channel:'chrome',headless:true});
  try {
    const page = await browser.newPage({viewport:{width:1366,height:810}});
    page.setDefaultTimeout(4500);
    page.on('pageerror', e => console.error(e.message.slice(0,200)));
    page.on('console', m => { if (m.type()==='error') console.error(m.text().slice(0,250)); });
    const url = process.argv[2] || pathToFileURL(path.resolve('dist/PhotoFrame-Web.html')).href;
    await page.goto(url);
    await page.locator('.empty-workspace .picture[aria-busy=false] canvas').waitFor();
    await page.screenshot({path:path.join(evidence,'start.png')});
    await page.getByLabel('사진 파일',{exact:true}).setInputFiles({
      name:'test.jpg', mimeType:'image/jpeg', buffer:await require('./fixture.cjs')(page)
    });
    await page.waitForSelector('.viewer:not(.empty-workspace) .picture canvas');
    const snap = async name => {
      await page.locator('.picture[aria-busy=false]').waitFor();
      await page.evaluate(()=>Promise.all(document.getAnimations().map(x=>x.finished.catch(()=>{}))));
      await page.screenshot({path:path.join(evidence,name+'.png'), animations:'disabled'});
    };
    const click = async (name,role='button') => page.getByRole(role,{name,exact:true}).click();
    await snap('light');
    await click('사진');
    await page.waitForFunction(() => [...document.querySelectorAll('canvas[data-frame]')].filter(c => c.width>0).length===5);
    await snap('web-editor');
    await click('표시 내용','tab'); await snap('capture');
    await click('글·로고'); await snap('text');
    await click('위치 편집'); await snap('move');
    await click('출력','tab'); await click('4:5'); await snap('ratio');
    await click('내보내기'); await page.getByAltText('내보낼 사진').waitFor(); await snap('save');
    console.log('OK', await page.locator('.proof-size').textContent());
  } finally { await browser.close(); }
})().catch(e => { console.error(e);process.exitCode=1; });
