const { launch, testPage, standalone } = require('./isolated.cjs');
const assert = require('node:assert/strict');
const { mkdirSync } = require('node:fs');
const path = require('node:path');
(async () => {
  const evidence = 'evidence/browser';
  mkdirSync(evidence,{ recursive:true });
  const browser = await launch();
  try {
    const {page,errors} = await testPage(browser,{viewport:{width:1366,height:810}});
    page.setDefaultTimeout(4500);
    await page.goto(standalone);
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
    const button = name => page.getByRole('button',{name,exact:true});
    await button('테두리').focus();
    await page.keyboard.press('Tab');
    await page.locator('canvas[aria-label="정보 바 미리보기"]').waitFor();
    await snap('comparison');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.frame-comparison canvas').count(),0);
    assert.equal(await button('테두리').getAttribute('aria-pressed'),'true');
    await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
    await page.locator('canvas[aria-label="세로 띠지 미리보기"]').waitFor();
    await page.keyboard.press('Enter');
    assert.equal(await button('세로 띠지').getAttribute('aria-pressed'),'true');
    await click('실행 취소');
    assert.equal(await button('테두리').getAttribute('aria-pressed'),'true');
    await click('표시 내용','tab'); await snap('capture');
    await click('글·로고'); await snap('text');
    await click('위치 편집'); await snap('move');
    await click('출력','tab'); await click('4:5'); await snap('ratio');
    await click('내보내기'); await page.getByAltText('내보낼 사진').waitFor(); await snap('save');
    const size = await page.locator('.proof-size').textContent();
    // The default border widens the 1280 px fixture to 1303 px before fitting 4:5.
    assert.match(size,/^1304 × 1630 px/);
    assert.deepEqual(errors,[]);
    console.log('OK', size);
  } finally { await browser.close(); }
})().catch(e => { console.error(e);process.exitCode=1; });
