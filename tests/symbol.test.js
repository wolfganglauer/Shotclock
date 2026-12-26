// Test des App-Symbols: überall die gelbe 24 im gelben Kreis, auch bei langsamem oder fehlendem Netz.
// Start: node tests/symbol.test.js [Ordner für Bildschirmfotos]
const { chromium } = require('playwright');
const ohneCode = require('./ohne-code');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), shots = process.argv[2];
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
let mode = 'ok'; // 'slow' = Antwort nach 6 s, 'down' = kein Netz
const server = http.createServer((q, s) => {
  if (mode === 'down') return q.socket.destroy();
  let p = new URL(q.url, 'http://x').pathname; if (p.endsWith('/')) p += 'index.html';
  fs.readFile(path.join(root, path.normalize(p)), (e, b) => setTimeout(() => {
    if (e) { s.statusCode = 404; return s.end(); }
    s.setHeader('content-type', MIME[path.extname(p)] || 'text/plain'); s.end(p.endsWith('index.html') ? ohneCode(b) : b);
  }, mode === 'slow' ? 6000 : 0));
});
let passed = 0, failed = 0; const errors = [];
const check = (ok, name) => { if (ok) passed++; else failed++; console.log((ok ? 'ok   ' : 'FAIL ') + name); };

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}/`, browser = await chromium.launch();
  const open = async (size, ua, init) => {
    const c = await browser.newContext({ viewport: size, screen: size, deviceScaleFactor: 2, userAgent: ua });
    await c.addInitScript(() => Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => { throw new DOMException('x', 'NotAllowedError'); } } }));
    if (init) await c.addInitScript(init);
    const p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(base); await p.waitForFunction(() => window.shotclock); return p;
  };
  const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)', ANDROID = 'Mozilla/5.0 (Linux; Android 14) Chrome/140.0';
  const p = await open({ width: 390, height: 844 }, IPHONE);
  // Bild laden und an festen Stellen messen: Ring oben, Ziffern 2 und 4 gelb; Ecke und Rand schwarz
  const look = (list) => p.evaluate(async (urls) => Promise.all(urls.map(async (url) => {
    try {
      const r = await fetch(url); if (!/^image\/png/.test(r.headers.get('content-type'))) return { url, err: r.headers.get('content-type') };
      const b = await createImageBitmap(await r.blob()), c = new OffscreenCanvas(b.width, b.height).getContext('2d'); c.drawImage(b, 0, 0);
      const at = (x, y) => { const d = c.getImageData(Math.round(x * b.width), Math.round(y * b.height), 1, 1).data; return d[0] > 200 && d[1] > 160 && d[2] < 80 && d[3] === 255 ? 'gelb' : d[0] + d[1] + d[2] < 40 && d[3] === 255 ? 'schwarz' : [...d].join(); };
      return { url, size: b.width + 'x' + b.height, px: [at(.5, .168), at(.168, .5), at(.39, .573), at(.645, .5), at(.02, .02), at(.5, .25)].join(' ') };
    } catch (e) { return { url, err: String(e) }; }
  })), list);
  const GOOD = 'gelb gelb gelb gelb schwarz schwarz';
  const all = await p.evaluate(async () => {
    const m = await (await fetch('manifest.webmanifest')).json();
    return [...[...document.querySelectorAll('link[rel="apple-touch-icon"],link[rel="icon"]')].map((l) => ({ url: l.getAttribute('href'), sizes: l.getAttribute('sizes'), from: l.rel })), ...m.icons.map((i) => ({ url: i.src, sizes: i.sizes, from: 'Manifest ' + i.purpose }))];
  });
  const ok = (r, a) => !r.err && r.px === GOOD && (!a || !a.sizes || a.sizes === r.size);
  const res = await look(all.map((a) => a.url));
  all.forEach((a, i) => check(ok(res[i], a), `${a.from} ${a.sizes || ''}: gelbe 24 im Kreis (${res[i].err || res[i].size + ', ' + res[i].px})`));
  check(['152x152', '167x167', '180x180'].every((s) => all.some((a) => a.from === 'apple-touch-icon' && a.sizes === s)), 'Eigene Größen für iPad, iPad Pro und iPhone');

  await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForFunction(() => navigator.serviceWorker.controller);
  const urls = [...new Set(all.map((a) => a.url))];
  for (const [m, name] of [['slow', 'Langsames Netz'], ['down', 'Kein Netz']]) {
    mode = m; const t0 = Date.now(), r = await look(urls); check(r.every((x) => ok(x)), `${name}: alle ${urls.length} Symbole kommen als Bild ${r.filter((x) => !ok(x)).map((x) => x.url + ' ' + (x.err || x.px)).join('; ')}`);
    check(Date.now() - t0 < 2000, `${name}: Symbole sind sofort da`);
  }
  const miss = await p.evaluate(() => fetch('icons/fehlt.png').then((r) => r.headers.get('content-type'), () => 'Fehler')); check(!/html/.test(miss), 'Fehlendes Bild wird nicht durch die Startseite ersetzt');
  mode = 'ok';

  // Vorschau in der App
  const drawn = (q, s) => q.locator(s + ' img').evaluate((i) => i.complete && i.naturalWidth === 192 && i.offsetWidth === 64);
  check(await p.locator('#installPrev').isVisible() && await drawn(p, '#installPrev') && /Buchstaben/.test(await p.textContent('#installCheck')), 'Startseite zeigt das richtige Symbol als Vorschau');
  if (shots) await p.screenshot({ path: path.join(shots, 'symbol-start.png'), fullPage: true });
  for (const [n, size, ua] of [['handy', { width: 390, height: 844 }, IPHONE], ['tablet', { width: 1180, height: 820 }, ANDROID]]) {
    const q = await open(size, ua); if (n === 'handy') { await q.click('#roleControl'); await q.click('#closePairHost'); } else await q.click('#dispSolo');
    await q.click('#hostFinish'); check(await q.locator('#hostIconStep').isVisible() && await drawn(q, '#hostIconStep'), n + ': Schritt App-Symbol zeigt die gelbe 24');
    check(await q.evaluate(() => { const e = document.getElementById('pairHost'); return e.scrollHeight <= e.clientHeight + 1; }), n + ': passt ohne Scrollen'); if (shots) await q.screenshot({ path: path.join(shots, `symbol-${n}.png`) });
    await q.click('#hostIconDone'); check(!(await q.locator('#pairHost').isVisible()), n + ': Knopf „Zur Uhr“');
  }
  // Frage „speichern?“: Ja auf dem iPhone, Ja/Abbruch auf Android mit nachgebildeter Chrome-Abfrage
  const HANDY = { width: 390, height: 844 }, ask = async (ua, size = HANDY) => { const q = await open(size, ua); await q.click('#roleControl'); await q.click('#closePairHost'); await q.click('#hostFinish'); await q.locator('#iconYes').waitFor(); return q; };
  const fits = (q) => q.evaluate(() => { const e = document.getElementById('pairHost'); return e.scrollHeight <= e.clientHeight + 1; }), again = async (q) => { await q.click('#pairBtn'); await q.click('#closePairHost'); const v = await q.locator('#hostIconStep').isVisible(); if (v) await q.click('#hostIconDone'); return v; };
  const i = await ask(IPHONE); if (shots) await i.screenshot({ path: path.join(shots, 'frage-iphone.png') });
  await i.click('#iconYes'); check(await i.locator('#iconSteps li').count() === 4 && /Teilen/.test(await i.textContent('#iconSteps')) && /zurückkehren/.test(await i.textContent('#iconSteps')) && !(await i.locator('#iconYes').isVisible()), 'iPhone, Ja: Schritte für Safari'); check(await fits(i), 'iPhone: Schritte ohne Scrollen');
  check(await i.evaluate(() => { const box = document.getElementById('hostIconStep').getBoundingClientRect(); let y = 0; return [...document.querySelectorAll('#iconSteps li')].every((e) => { const r = e.getBoundingClientRect(), ok = r.top >= y - 1 && r.left >= box.left && r.right <= box.right + 1 && r.width > box.width * .8 && getComputedStyle(e).color === 'rgb(245, 245, 245)'; y = r.bottom; return ok; }); }), 'iPhone: Schritte stehen lesbar untereinander');
  if (shots) await i.screenshot({ path: path.join(shots, 'frage-iphone-ja.png') });
  await i.click('#hostIconDone'); check(!(await i.locator('#pairHost').isVisible()) && !(await again(i)), 'iPhone: danach zur Uhr, keine zweite Frage');
  const offerInstall = (q, outcome) => q.evaluate((o) => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = async () => { window.__asked = (window.__asked || 0) + 1; }; e.userChoice = Promise.resolve({ outcome: o }); window.dispatchEvent(e); return e.defaultPrevented; }, outcome);
  const a = await ask(ANDROID); check(await offerInstall(a, 'dismissed'), 'Android: Chrome-Abfrage wird für die Frage aufgehoben');
  await a.click('#iconYes'); await a.waitForFunction(() => /Nicht gespeichert/.test(document.getElementById('iconNote').textContent)); check(await a.evaluate(() => window.__asked) === 1 && await a.locator('#iconYes').isEnabled(), 'Android, abgebrochen: Frage bleibt stehen');
  await offerInstall(a, 'accepted'); await a.click('#iconYes'); await a.waitForFunction(() => !document.getElementById('pairHost').open); check(await a.evaluate(() => window.__asked) === 2 && !(await again(a)), 'Android, Ja: Symbol wird angelegt, keine zweite Frage');
  const f = await ask(ANDROID); await f.click('#iconYes'); check(/Startbildschirm/.test(await f.textContent('#iconSteps')), 'Android ohne Abfrage: Schritte von Hand');
  const n = await ask(ANDROID); await n.click('#hostX'); check(await again(n), 'Mit ✕ geschlossen: Frage kommt beim nächsten Mal wieder'); check(!(await again(n)), 'Knopf Nein: keine weitere Frage');
  const small = await ask(IPHONE, { width: 375, height: 667 }); check(await fits(small), 'Kleines iPhone: Frage ohne Scrollen'); await small.click('#iconYes'); check(await small.locator('#hostIconDone').isVisible(), 'Kleines iPhone: Schritte');
  const s = await open({ width: 390, height: 844 }, IPHONE, () => Object.defineProperty(navigator, 'standalone', { value: true }));
  check(!(await s.locator('#installPrev').isVisible()), 'Vom Symbol gestartet: keine Vorschau mehr');
  check(!errors.length, 'Keine Skriptfehler ' + errors.join(' | '));
  console.log(`\n${passed} bestanden, ${failed} fehlgeschlagen`);
  await browser.close(); server.close(); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
