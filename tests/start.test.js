// Ende-zu-Ende-Test des geführten Starts: Ton prüfen, App-Symbol, neue Version.
// Start: node tests/start.test.js [Ordner für Bildschirmfotos]
const { chromium } = require('playwright');
const ohneCode = require('./ohne-code');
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
    s.setHeader('content-type', MIME[path.extname(p)] || 'text/plain'); s.end(p.endsWith('index.html') ? ohneCode(b) : b);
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
    await h.waitForSelector('#hostSound', { state: 'visible' }); await t.waitForFunction(() => shotclock.ready());
  };
  const pair = async (h, t) => { await h.waitForSelector('#offerInput', { state: 'visible' }); await h.fill('#offerInput', await offer(t)); await h.click('#applyOffer'); await answer(h, t); };
  const step = (p) => text(p, '#hostStepNo'), fits = (p) => p.evaluate(() => { const e = document.getElementById('pairHost'); return e.scrollHeight <= e.clientHeight + 1; });

  const guide = async () => {
    const t1 = await open(await context(false)), t2 = await open(await context(false)), pc = await context(true), h = await open(pc);
    await h.click('#roleControl'); check(await step(h) === 'Schritt 1 von 5' && await h.locator('#hostRail li').count() === 5, 'Erster Start: fünf Schritte');
    await pair(h, t1); check(await step(h) === 'Schritt 3 von 5' && await text(h, '#hostDoneTitle') === '✓ Anzeige 1 ist verbunden' && await until(h, () => document.querySelectorAll('#hostSoundList .open').length === 1), 'Schritt 3: nach dem Verbinden sofort die Tonprüfung');
    check(await text(h, '#hostFinish') === 'Ohne Ton weiter' && !(await h.locator('#hostFinish').getAttribute('class') || '').includes('primary'), 'Solange Ton fehlt, warnt der Weiter-Knopf'); check(await fits(h), 'Tonprüfung ohne Scrollen'); await shot(h, 'start-3-offen');
    // Hinweise am Tablet: groß und mittig
    const big = (p, s) => p.evaluate((q) => { const r = document.querySelector(q).getBoundingClientRect(), e = document.querySelector(q), f = parseFloat(getComputedStyle(e.querySelector('b')).fontSize); return Math.abs(r.left + r.width / 2 - innerWidth / 2) < 2 && Math.abs(r.top + r.height / 2 - innerHeight / 2) < innerHeight * .06 && r.width > innerWidth * .7 && r.height > innerHeight * .4 && f >= 38 && e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1 && r.top >= document.getElementById('tabSetup').getBoundingClientRect().bottom && document.elementFromPoint(innerWidth / 2, innerHeight / 2).closest(q) === e; }, s);
    check(await big(t1, '#soundHint'), 'Tablet: „Ton ist aus“ steht groß in der Mitte'); await shot(t1, 'start-ton-aus'); await t1.click('#soundHint');
    check(await big(t1, '#volHint'), 'Tablet: Lautstärke-Hinweis steht groß in der Mitte'); await shot(t1, 'start-laut');
    await t1.setViewportSize({ width: 800, height: 1280 }); check(await big(t1, '#volHint'), 'Lautstärke-Hinweis auch im Hochformat groß und mittig'); await shot(t1, 'start-laut-hoch'); await t1.setViewportSize({ width: 1280, height: 800 });
    await t1.click('#volHint'); check(await until(h, () => /Anzeige 1: ist laut/.test(document.getElementById('hostSoundList').textContent) && document.getElementById('hostFinish').textContent === 'Ist laut, weiter'), 'Tipp am Tablet 1 hakt es am Handy sofort ab'); await shot(h, 'start-3-fertig');
    await h.click('#hostFinish'); check(await step(h) === 'Schritt 4 von 5' && await text(h, '#hostAskTitle') === '2. Anzeige hinzufügen?' && await seen(h, '#hostMore') && await seen(h, '#hostNext'), 'Schritt 4: Frage „2. Anzeige hinzufügen?“'); check(await fits(h), 'Frage ohne Scrollen'); await shot(h, 'start-4-frage'); await t1.waitForTimeout(200); await shot(t1, 'start-4-tablet');
    await h.click('#hostMore'); check(await step(h) === 'Schritt 1 von 5 · 2. Anzeige', 'Knopf Ja: derselbe Ablauf beginnt für die 2. Anzeige'); await pair(h, t2);
    check(await step(h) === 'Schritt 3 von 5' && await text(h, '#hostDoneTitle') === '✓ Anzeige 2 ist verbunden' && await until(h, () => document.querySelectorAll('#hostSoundList .open').length === 1), '2. Anzeige: Tonprüfung nennt nur das neue Tablet als offen');
    await t2.click('#soundHint'); check(await until(h, () => document.getElementById('hostFinish').textContent === 'Alle sind laut, weiter'), 'Alle Tablets mit Ton: Weiter-Knopf wird frei');
    const n = await t2.evaluate(() => shotclock.alarmLog.length); await h.click('#hostTest'); check(await until(t2, (k) => shotclock.alarmLog.length === k + 1, n), 'Knopf: Testton auf allen Geräten');
    check(await seen(t2, '#volHint'), 'Tablet 2 fragt noch nach der Lautstärke'); await h.click('#hostFinish');
    check(await until(t2, () => document.getElementById('volHint').hidden), 'Bestätigung am Handy gilt auch am Tablet, keine doppelte Frage');
    check(await text(h, '#hostAskTitle') === '3. Anzeige hinzufügen?', 'Danach Frage nach der 3. Anzeige'); await h.click('#hostNext');
    check(await step(h) === 'Schritt 5 von 5' && await text(h, '#iconTitle') === 'Shotclock auf dem Home-Bildschirm speichern?', 'Schritt 5: Frage nach dem App-Symbol'); check(await fits(h), 'Symbol-Frage ohne Scrollen'); await shot(h, 'start-5');
    await h.click('#hostIconDone'); check(!(await seen(h, '#pairHost')) && await h.locator('#startBtn').isEnabled(), 'Knopf: Zur Uhr');
    await h.click('#pairBtn'); check(await step(h) === 'Schritt 1 von 4 · 3. Anzeige', 'App-Symbol wird nur einmal gefragt'); await h.click('#closePairHost');
    check(!(await seen(h, '#pairHost')), 'Ohne neues Tablet keine erneute Tonprüfung');
    for (const t of [t1, t2]) { check(await until(t, () => document.getElementById('tabIcon').open), 'Tablet stellt dieselbe Frage'); await shot(t, 'frage-tablet'); check(await t.evaluate(() => getComputedStyle(document.getElementById('tabIcon'), '::backdrop').backgroundColor) === 'rgb(0, 0, 0)', 'Tablet: Hintergrund der Frage ist schwarz'); await t.click('#hostIconDone'); check(!(await seen(t, '#tabIcon')), 'Tablet, Knopf Nein: zur Uhr'); }
    await t1.click('#settingsBtn'); await t1.uncheck('#alarmLocal'); check(await until(h, () => shotclock.devices().some((d) => d.audio === 'mute')), 'Abgeschalteter Alarm wird ans Handy gemeldet');
    await h.reload(); check(await h.waitForSelector('#hostStep1', { state: 'visible', timeout: 4000 }).then(() => true, () => false), 'Handy-Neustart: geführter Start beginnt von selbst');
    await h.click('#closePairHost'); check(await step(h) === 'Schritt 3 von 4' && await text(h, '#hostFinish') === 'Ist laut, zur Uhr' && !(await h.locator('#hostSoundList li').count()), 'Allein genutzt: Tonprüfung nur für dieses Gerät');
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
  serve = 'v'; await Promise.all([h3.waitForEvent('load'), h3.click('#hostUpdate')]); // erst nach dem Neuladen prüfen
  check(await until(h3, () => window.shotclock && document.getElementById('answerText').value) && (await h3.content()).includes(`APP_V = '${next}'`) && !(await seen(h3, '#hostUpdate')), 'Knopf: neue Version geladen, begonnene Kopplung läuft weiter');
  await t.click('#closePairDisplay'); await t.click('#rePairBtn'); check(await t.waitForSelector('#dispUpdate', { state: 'visible', timeout: 4000 }).then(() => true, () => false), 'Tablet: neue Version wird angeboten'); await shot(t, 'start-update-tablet');
  await Promise.all([t.waitForEvent('load'), t.click('#dispUpdate')]); check(await until(t, () => window.shotclock && document.getElementById('offerText').value) && (await t.content()).includes(`APP_V = '${next}'`), 'Knopf am Tablet: neue Version geladen');
  check(!errors.length, 'Keine Skriptfehler ' + errors.join(' | '));
  console.log(`\n${passed} bestanden, ${failed} fehlgeschlagen`);
  await browser.close(); server.close(); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
