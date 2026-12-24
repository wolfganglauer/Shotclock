// Ende-zu-Ende-Test des geführten Starts: Ton prüfen, App-Symbol, neue Version.
// Start: node tests/start.test.js [Ordner für Bildschirmfotos]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), shots = process.argv[2];
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const cur = /APP_V = '(shotclock-v\d+)'/.exec(fs.readFileSync(path.join(root, 'index.html'), 'utf8'))[1];
let serve = 'v', shown = cur; // shown: Version, die der Server ausliefert; serve 'down' = kein Netz
const server = http.createServer((q, s) => {
  if (serve === 'down') return q.socket.destroy();
  let p = new URL(q.url, 'http://x').pathname; if (p.endsWith('/')) p += 'index.html';
  fs.readFile(path.join(root, path.normalize(p)), (e, b) => {
    if (e) { s.statusCode = 404; return s.end(); }
    if (/index\.html$|sw\.js$/.test(p)) { b = b.toString().replaceAll(`'${cur}'`, `'${p.endsWith('sw.js') ? shown : serve === 'half' ? cur : shown}'`); }
    s.setHeader('content-type', MIME[path.extname(p)] || 'text/plain'); s.end(b);
  });
});
let passed = 0, failed = 0; const errors = [];
const check = (ok, name) => { if (ok) passed++; else failed++; console.log((ok ? 'ok   ' : 'FAIL ') + name); };

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}/`, browser = await chromium.launch();
  const context = async (phone, sw = 'block') => {
    const size = phone ? { width: 390, height: 844 } : { width: 1280, height: 800 };
    const c = await browser.newContext({ viewport: size, screen: size, deviceScaleFactor: 2, serviceWorkers: sw, userAgent: phone ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)' : 'Mozilla/5.0 (Linux; Android 14) Chrome/140.0' });
    await c.addInitScript(() => {
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => { throw new DOMException('x', 'NotAllowedError'); } } });
      window.addEventListener('pointerdown', () => { window.__tapped = true; }, true); // Tonsperre der Mobilbrowser nachbilden
      window.AudioContext = class extends AudioContext { get state() { return window.__tapped ? super.state : 'suspended'; } };
    });
    return c;
  };
  const open = async (c, hash = '') => { const p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(base + hash); await p.waitForFunction(() => window.shotclock); return p; };
  const seen = (p, s) => p.locator(s).isVisible(), text = (p, s) => p.locator(s).textContent();
  const until = (p, f, a) => p.waitForFunction(f, a, { timeout: 6000 }).then(() => true, () => false);
  const shot = async (p, n) => { if (shots) await p.screenshot({ path: path.join(shots, n + '.png') }); };
  const offer = async (t) => { await t.waitForFunction(() => document.getElementById('offerText').value); return t.inputValue('#offerText'); };
  const answer = async (h, t) => {
    await h.waitForFunction(() => document.getElementById('answerText').value); await t.fill('#answerInput', await h.inputValue('#answerText'));
    await t.evaluate(() => document.getElementById('applyAnswer').click()); // ohne echten Tipp, damit der Ton gesperrt bleibt
    await h.waitForSelector('#hostDone', { state: 'visible' }); await t.waitForFunction(() => shotclock.ready());
  };
  const pair = async (h, t) => { await h.waitForSelector('#offerInput', { state: 'visible' }); await h.fill('#offerInput', await offer(t)); await h.click('#applyOffer'); await answer(h, t); };
  const step = (p) => text(p, '#hostStepNo'), fits = (p) => p.evaluate(() => { const e = document.getElementById('pairHost'); return e.scrollHeight <= e.clientHeight + 1; });

  const guide = async () => {
    const t1 = await open(await context(false)), t2 = await open(await context(false)), pc = await context(true), h = await open(pc);
    await h.click('#roleControl'); check(await step(h) === 'Schritt 1 von 5' && await h.locator('#hostRail li').count() === 5, 'Erster Start: fünf Schritte');
    await pair(h, t1); check(await step(h) === 'Schritt 3 von 5' && await seen(h, '#hostMore'), 'Schritt 3: weiteres Tablet oder weiter'); await shot(h, 'start-3');
    await h.click('#hostMore'); await pair(h, t2);
    await h.click('#hostNext'); check(await step(h) === 'Schritt 4 von 5' && await until(h, () => document.querySelectorAll('#hostSoundList .open').length === 2), 'Schritt 4: beide Tablets mit gesperrtem Ton werden genannt');
    check(await text(h, '#hostFinish') === 'Ohne Ton zur Uhr' && !(await h.locator('#hostFinish').getAttribute('class') || '').includes('primary'), 'Solange Ton fehlt, warnt der Weiter-Knopf'); check(await fits(h), 'Tonprüfung ohne Scrollen'); await shot(h, 'start-4-offen');
    await t1.click('#soundHint'); await t1.click('#volHint');
    check(await until(h, () => /Anzeige 1: ist laut/.test(document.getElementById('hostSoundList').textContent) && document.querySelectorAll('#hostSoundList .open').length === 1), 'Tipp am Tablet 1 hakt es am Handy sofort ab');
    await t2.click('#soundHint'); check(await until(h, () => document.getElementById('hostFinish').textContent === 'Alle sind laut, zur Uhr'), 'Alle Tablets mit Ton: Weiter-Knopf wird frei'); await shot(h, 'start-4-fertig');
    const n = await t2.evaluate(() => shotclock.alarmLog.length); await h.click('#hostTest'); check(await until(t2, (k) => shotclock.alarmLog.length === k + 1, n), 'Knopf: Testton auf allen Geräten');
    check(await seen(t2, '#volHint'), 'Tablet 2 fragt noch nach der Lautstärke'); await h.click('#hostFinish');
    check(await until(t2, () => document.getElementById('volHint').hidden), 'Bestätigung am Handy gilt auch am Tablet, keine doppelte Frage');
    check(await step(h) === 'Schritt 5 von 5' && /Home-Bildschirm/.test(await text(h, '#hostIconText')), 'Schritt 5: App-Symbol mit Anleitung'); await shot(h, 'start-5');
    await h.click('#hostIconDone'); check(!(await seen(h, '#pairHost')) && await h.locator('#startBtn').isEnabled(), 'Knopf: Zur Uhr');
    await h.click('#pairBtn'); check(await step(h) === 'Schritt 1 von 4', 'App-Symbol wird nur einmal gefragt'); await h.click('#closePairHost');
    check(!(await seen(h, '#pairHost')), 'Ohne neues Tablet keine erneute Tonprüfung');
    await t1.click('#settingsBtn'); await t1.uncheck('#alarmLocal'); check(await until(h, () => shotclock.devices().some((d) => d.audio === 'mute')), 'Abgeschalteter Alarm wird ans Handy gemeldet');
    await h.reload(); check(await h.waitForSelector('#hostStep1', { state: 'visible', timeout: 4000 }).then(() => true, () => false), 'Handy-Neustart: geführter Start beginnt von selbst');
    await h.click('#closePairHost'); check(await step(h) === 'Schritt 4 von 4' && await text(h, '#hostFinish') === 'Ist laut, zur Uhr' && !(await h.locator('#hostSoundList li').count()), 'Allein genutzt: Tonprüfung nur für dieses Gerät');
    await h.click('#hostTest'); check((await h.evaluate(() => shotclock.alarmLog.at(-1) || {})).played, 'Knopf: Testton allein'); await h.click('#hostFinish'); check(!(await seen(h, '#pairHost')), 'Knopf: Ist laut, zur Uhr');
    const s = await open(await context(false)); await s.click('#dispSolo'); check(await seen(s, '#hostSound'), 'Tablet allein: Tonprüfung folgt'); await s.click('#hostFinish'); await s.click('#hostIconDone'); check(await s.locator('#startBtn').isEnabled(), 'Tablet allein: Uhr bedienbar');
  };
  await guide();

  // ---- Neue Version ----
  const next = 'shotclock-v' + (Number(cur.slice(11)) + 1);
  check(new RegExp(`const V = '${cur}'`).test(fs.readFileSync(path.join(root, 'sw.js'), 'utf8')), 'Versionsnummer in index.html und sw.js gleich');
  const t = await open(await context(false)), h = await open(await context(true), '#k=' + (await offer(t)).split('#k=')[1]);
  await h.waitForFunction(() => document.getElementById('answerText').value); await h.waitForTimeout(500);
  check(!(await seen(t, '#dispUpdate')) && !(await seen(h, '#hostUpdate')), 'Aktuelle Version: kein Hinweis');
  shown = next;
  // Handy und Tablet laufen noch mit der alten Datei, der Server hat schon die neue
  serve = 'half'; const c3 = await context(true), h3 = await open(c3, '#k=' + (await offer(t)).split('#k=')[1]); await h3.waitForFunction(() => document.getElementById('answerText').value);
  check(await h3.waitForSelector('#hostUpdate', { state: 'visible', timeout: 4000 }).then(() => true, () => false), 'Handy: neue Version wird angeboten'); await shot(h3, 'start-update');
  serve = 'down'; await h3.click('#hostUpdate'); check(await until(h3, () => /Nochmal tippen/.test(document.getElementById('hostUpdate').textContent)), 'Kein Netz: Hinweis statt Abbruch');
  serve = 'v'; await h3.click('#hostUpdate'); await h3.waitForLoadState();
  check(await until(h3, () => window.shotclock && document.getElementById('answerText').value) && (await h3.content()).includes(`APP_V = '${next}'`) && !(await seen(h3, '#hostUpdate')), 'Knopf: neue Version geladen, begonnene Kopplung läuft weiter');
  await t.click('#closePairDisplay'); await t.click('#rePairBtn'); check(await t.waitForSelector('#dispUpdate', { state: 'visible', timeout: 4000 }).then(() => true, () => false), 'Tablet: neue Version wird angeboten'); await shot(t, 'start-update-tablet');
  await t.click('#dispUpdate'); await t.waitForLoadState(); check(await until(t, () => window.shotclock && document.getElementById('offerText').value) && (await t.content()).includes(`APP_V = '${next}'`), 'Knopf am Tablet: neue Version geladen');
  check(!errors.length, 'Keine Skriptfehler ' + errors.join(' | '));
  console.log(`\n${passed} bestanden, ${failed} fehlgeschlagen`);
  await browser.close(); server.close(); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
