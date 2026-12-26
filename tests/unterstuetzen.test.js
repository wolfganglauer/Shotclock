// Test der PayPal-Bitte: ohne Link unsichtbar, mit Link an beiden Stellen, nichts wird vor dem Tipp geladen.
// Start: node tests/unterstuetzen.test.js [Ordner für Bildschirmfotos]
const { chromium } = require('playwright');
const ohneCode = require('./ohne-code');
const http = require('http'), fs = require('fs'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8'), shots = process.argv[2];
let link = '';
const server = http.createServer((q, s) => {
  if (new URL(q.url, 'http://x').pathname !== '/') { s.statusCode = 404; s.end(); return; }
  s.setHeader('content-type', 'text/html'); s.end(ohneCode(html).replace(/DONATE_URL = '[^']*'/, `DONATE_URL = '${link}'`));
});
let passed = 0, failed = 0; const errors = [];
const check = (ok, name) => { if (ok) passed++; else failed++; console.log((ok ? 'ok   ' : 'FAIL ') + name); };

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}/`, browser = await chromium.launch(), PAY = 'https://paypal.me/beispiel';
  const open = async (url) => {
    link = url; const c = await browser.newContext({ viewport: { width: 390, height: 844 }, screen: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block', userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)' });
    const foreign = []; await c.route(/paypal/, (r) => { foreign.push(r.request()); return r.fulfill({ contentType: 'text/html', body: 'PayPal' }); });
    const p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(base); await p.waitForFunction(() => window.shotclock); return { p, c, foreign };
  };
  const visible = (p) => p.locator('.donate:visible').count();
  const toSettings = async (p) => { await p.click('#roleControl'); await p.click('#closePairHost'); await p.click('#hostFinish'); await p.click('#hostIconDone'); await p.click('#settingsBtn'); };

  const real = /DONATE_URL = '([^']*)'/.exec(html)[1];
  check(!real || await visible((await open(real)).p) === 1, 'Eingetragener Link ist leer oder gültig');
  for (const [url, name] of [['', 'Ohne Link'], ['https://paypal.me.example.org/x', 'Fremde Adresse'], ['http://paypal.me/x', 'Unverschlüsselte Adresse']]) {
    const { p } = await open(url); const a = await visible(p); await toSettings(p);
    const none = await visible(p) === 0; await p.click('#closeSettings'); const link0 = await p.locator('#ctrlDonate').isVisible(); await p.click('#pairBtn'); const hint0 = await p.locator('#hostDonate').isVisible(); await p.click('#hostX');
    check(a === 0 && none && !link0 && !hint0 && await p.locator('#startBtn').isEnabled(), `${name}: Bitte unsichtbar, Uhr bedienbar`);
  }
  const { p, c, foreign } = await open(PAY);
  check(await visible(p) === 1, 'Mit Link: Bitte auf der Startseite');
  if (shots) await p.screenshot({ path: path.join(shots, 'spende-start.png') });
  await p.click('#privacyLink'); check(await p.locator('#donatePrivacy').isVisible(), 'Datenschutz nennt PayPal'); await p.click('#closePrivacy');
  check(!foreign.length, 'Vor dem Tipp wird nichts von PayPal geladen');
  const tap = async (sel) => { const [n] = await Promise.all([c.waitForEvent('page'), p.click(sel)]); await n.waitForLoadState(); const u = n.url(); await n.close(); return u; };
  check(await tap('#setup .donate a') === PAY, 'Knopf auf der Startseite öffnet PayPal in neuem Tab');
  await toSettings(p); check(await visible(p) === 1, 'Mit Link: Bitte in den Einstellungen');
  await p.locator('#settings .donate').scrollIntoViewIfNeeded(); if (shots) await p.screenshot({ path: path.join(shots, 'spende-einstellungen.png') });
  check(await tap('#settings .donate a') === PAY, 'Knopf in den Einstellungen öffnet PayPal in neuem Tab');
  check(foreign.length === 2 && foreign.every((r) => !r.headers().referer), 'PayPal erhält keine Herkunftsadresse');
  await p.click('#closeSettings'); check(await visible(p) === 0, 'Während der Uhr keine große Bitte');
  const L = p.locator('#ctrlDonate'), small = () => p.evaluate(() => {
    const e = document.getElementById('ctrlDonate'), r = e.getBoundingClientRect(), b = document.getElementById('reset24Btn').getBoundingClientRect(), s = getComputedStyle(e);
    return r.top >= b.bottom && r.bottom <= innerHeight && r.right <= innerWidth && r.height >= 30 && r.height <= 40 && parseFloat(s.fontSize) <= 13 && s.color === 'rgb(154, 154, 159)' && b.height > 60;
  });
  check(await L.isVisible() && await small(), 'Steuergerät: kleiner grauer Link unter den Knöpfen'); if (shots) await p.screenshot({ path: path.join(shots, 'spende-uhr.png') });
  for (const [w, h] of [[375, 667], [320, 568], [1180, 820]]) { await p.setViewportSize({ width: w, height: h }); check(await small(), `Link passt bei ${w} x ${h}`); } await p.setViewportSize({ width: 390, height: 844 });
  check(await tap('#ctrlDonate') === PAY, 'Uhr steht: ein Tipp öffnet PayPal');
  await p.click('#startBtn'); await p.waitForTimeout(200); check((await p.evaluate(() => shotclock.state().status)) === 'running', 'Uhr läuft ohne Zahlung');
  const pages = c.pages().length; await L.click(); await p.waitForTimeout(300); check(c.pages().length === pages && /Nochmal tippen/.test(await L.textContent()) && await small(), 'Uhr läuft: erster Tipp öffnet nichts und sagt es');
  check(await tap('#ctrlDonate') === PAY && (await p.evaluate(() => shotclock.state().status)) === 'running', 'Uhr läuft: zweiter Tipp öffnet PayPal, Uhr läuft weiter');
  await L.click(); await p.waitForTimeout(4300); check(/Freiwillig/.test(await L.textContent()), 'Nach 4 s ist wieder der normale Link da');
  check(!errors.length, 'Keine Skriptfehler ' + errors.join(' | '));
  console.log(`\n${passed} bestanden, ${failed} fehlgeschlagen`);
  await browser.close(); server.close(); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
