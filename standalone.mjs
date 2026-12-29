// Inline the same build for double-click use without a web server.
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const read = path => readFile(new URL('./dist/' + path, import.meta.url), 'utf8');
const modules = ['react','react-dom','scheduler','lucide-react','exifr','fflate'];
const credits = ['Tokyo on film — © y_stone02', 'Fronalpstock big.jpg — Hannes Röst (Wikimedia Commons, 1280 px thumbnail)\nhttps://commons.wikimedia.org/wiki/File:Fronalpstock_big.jpg\nhttps://creativecommons.org/licenses/by-sa/3.0/\nFraming and text are rendered by the editor.'];
for (const name of modules) {
  const license = new URL('./node_modules/' + name + '/LICENSE', import.meta.url);
  credits.push(name + '\n' + await readFile(license, 'utf8'));
}
const notices = credits.join('\n\n').replaceAll('&','&amp;').replaceAll('<','&lt;');
let html = (await read('index.html')).replace('</body>', () => '<template id="credits">' + notices + '</template>\n  </body>');
const common = "default-src 'none'; connect-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'";
const csp = rules => '<head>\n    <meta http-equiv="Content-Security-Policy" content="' + common + '; ' + rules + '">';
const web = html.replace('<head>', csp("script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:"));
await writeFile(new URL('./dist/index.html', import.meta.url), web);
const scripts = [...html.matchAll(/<script[^>]* src="([^"]+)"[^>]*><\/script>/g)];
const sheets = [...html.matchAll(/<link rel="stylesheet"[^>]* href="([^"]+)"[^>]*>/g)];
assert.equal(scripts.length, 1);
assert.equal(sheets.length, 1);
let script = (await read(scripts[0][1])).replace(/<\/script/gi, '<\\/script');
// Vite leaves URLs relative to the JS module. Inline each JPEG only in the offline copy.
const assets = new URL('./dist/assets/', import.meta.url);
const images = (await readdir(assets)).filter(name => name.endsWith('.jpg'));
assert.equal(images.length, 6, 'Expected five prints and one editable sample');
for (const name of images) {
  assert.match(name, /^[A-Za-z0-9_-]+\.jpg$/);
  assert.ok(script.includes(name), 'Missing bundled reference to ' + name);
  const bytes = await readFile(new URL(name, assets));
  script = script.replaceAll(name, 'data:image/jpeg;base64,' + bytes.toString('base64'));
}
const css = await read(sheets[0][1]);
const digest = createHash('sha256').update(script.replace(/\r\n/g,'\n')).digest('base64');
const policy = csp("script-src 'sha256-" + digest + "'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:");
html = html.replace(sheets[0][0], () => '<style>'+css+'</style>')
  .replace(scripts[0][0], () => '<script type="module">'+script+'</script>')
  .replace('<head>', policy);
await writeFile(new URL('./dist/PhotoFrame-Web.html', import.meta.url), html);
