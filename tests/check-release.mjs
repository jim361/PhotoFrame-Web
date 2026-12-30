import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';

const read = path => readFileSync(path, 'utf8');
const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
assert.equal(pkg.version, lock.version);
assert.equal(pkg.version, lock.packages[''].version);
assert.equal(existsSync('src/frame-ui/brands'),false);
const examples = readdirSync('docs/assets/readme').filter(path => path.endsWith('.jpg'));
assert.equal(examples.length,5);
const site = read('dist/index.html');
const file = read('dist/PhotoFrame-Web.html');
for (const html of [site,file]) {
  assert.ok(html.includes('Web ' + pkg.version));
  assert.ok(html.includes("connect-src 'none'"));
  for (const name of [...Object.keys(pkg.dependencies), 'scheduler']) assert.ok(html.includes(name),name);
  assert.doesNotMatch(html, /fronalpstock|알프스 샘플|Hannes Röst|y_stone02|Japan on film|data:image\/jpeg;base64,[a-z0-9+/]{100}/i);
}
assert.doesNotMatch(file, /<script[^>]* src=|<link rel="stylesheet"/);
const code = file.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
const hash = createHash('sha256').update(code.replace(/\r\n/g,'\n')).digest('base64');
assert.ok(file.includes("script-src 'sha256-" + hash + "'"));
const assets = readdirSync('dist/assets');
assert.deepEqual(assets.map(name=>name.split('.').pop()).sort(),['css','js']);
for (const path of ['README.md','README.en.md','README.ja.md','THIRD_PARTY_NOTICES.md','docs/BUILD.md']) {
  const doc = read(path);
  for (const [,link] of doc.matchAll(/(?:\]\(|(?:src|href)=")([^")]+)/g)) {
    if (!link.startsWith('https://')) assert.ok(existsSync(resolve(dirname(path),link)), path + ' ' + link);
  }
  if (!path.startsWith('README')) continue;
  assert.ok(doc.includes('Web ' + pkg.version));
  for (const name of examples) assert.ok(doc.includes('docs/assets/readme/' + name));
}
for (const name of examples) {
  const bytes = readFileSync('docs/assets/readme/' + name);
  assert.ok(!file.includes(bytes.toString('base64')),name);
  assert.ok(!file.includes(name.slice(0,-4)),name);
}
console.log('PASS version, links, licenses, CSP and README-only photos');
