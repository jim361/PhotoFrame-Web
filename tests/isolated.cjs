const { chromium } = require('playwright-core');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');

const standalone = pathToFileURL(resolve(__dirname, '../dist/PhotoFrame-Web.html')).href;
const launch = () => chromium.launch({channel:'chrome', headless:true,
  args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});

async function testPage(browser, options, localAssets = new Set()) {
  const page = await browser.newPage({...options, serviceWorkers:'block'});
  const errors = [], requests = [];
  page.setDefaultTimeout(5000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text().slice(0,200)); });
  await page.context().route(/^https?:/, route => {
    const request = route.request();
    const url = request.url();
    if (request.method() !== 'GET' || new URL(url).hostname !== '127.0.0.1' || !localAssets.has(url)) {
      errors.push('허용되지 않은 요청 차단 · ' + request.method());
      return route.abort();
    }
    requests.push(url);
    return route.continue();
  });
  return {page, errors, requests};
}

module.exports = {launch, testPage, standalone};
