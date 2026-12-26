// Prüft Rollenwahl, Auswege aus jedem Einrichtungsdialog, den schwarzen Hintergrund und dass der Tablet-Code immer erscheint.
// Start: node tests/rolle.test.js [Ordner für Bildschirmfotos]
const { chromium } = require('playwright');
const ohneCode = require('./ohne-code');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), shots = process.argv[2];
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((q, s) => {
  let p = new URL(q.url, 'http://x').pathname; if (p.endsWith('/')) p += 'index.html';
  fs.readFile(path.join(root, path.normalize(p)), (e, b) => { if (e) { s.statusCode = 404; s.end(); } else { s.setHeader('content-type', MIME[path.extname(p)] || 'text/plain'); s.end(p.endsWith('index.html') ? ohneCode(b) : b); } });
});
let passed = 0, failed = 0; const errors = [];
const check = (ok, name) => { if (ok) passed++; else failed++; console.log((ok ? 'ok   ' : 'FAIL ') + name); };
const DEV = {
  handy: { size: { width: 390, height: 844 }, ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)' },
  ipad: { size: { width: 1024, height: 1366 }, ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.5 Safari/605.1.15', mac: true }, // iPadOS gibt sich als Mac aus
  m10: { size: { width: 600, height: 960 }, ua: 'Mozilla/5.0 (Linux; Android 14; TB328FU) Chrome/140.0' },
};
(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}/`, browser = await chromium.launch();
  const open = async (dev, { store = {}, cam = 'ok', hash = '' } = {}) => {
    const d = DEV[dev], c = await browser.newContext({ viewport: d.size, screen: d.size, hasTouch: true, serviceWorkers: 'block', userAgent: d.ua, deviceScaleFactor: shots ? 2 : 1 });
    await c.addInitScript(([st, mode, mac]) => {
      if (!sessionStorage.seeded) { sessionStorage.seeded = 1; for (const k in st) localStorage.setItem('sc.' + k, st[k]); }
      if (mac) { Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' }); Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 5 }); }
      const cv = document.createElement('canvas'); cv.width = 640; cv.height = 360; const x = cv.getContext('2d'); setInterval(() => { x.fillStyle = '#555'; x.fillRect(0, 0, 640, 360); }, 100);
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: () => (mode === 'wartet' ? new Promise((r) => { window.__allow = () => r(cv.captureStream(10)); }) : mode === 'nein' ? Promise.reject(new DOMException('x', 'NotAllowedError')) : Promise.resolve(cv.captureStream(10))) } });
    }, [store, cam, !!d.mac]);
    const p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(base + hash, { waitUntil: 'domcontentloaded' }); await p.waitForFunction(() => window.shotclock); return p;
  };
  const vis = (p, s, timeout = 7000) => p.waitForSelector(s, { state: 'visible', timeout }).then(() => true, () => false), seen = (p, s) => p.locator(s).isVisible();
  const shot = async (p, n) => { if (shots) await p.screenshot({ path: path.join(shots, n + '.png') }); };
  const black = (p, id) => p.evaluate((i) => getComputedStyle(document.getElementById(i), '::backdrop').backgroundColor === 'rgb(0, 0, 0)', id);
  const old = { role: 'control', autostart: '1' }; // so hat eine frühere Version „Dieses Gerät allein nutzen“ gespeichert

  const tablets = async () => {
    for (const dev of ['ipad', 'm10']) {
      const p = await open(dev, { store: old });
      check(await vis(p, '#dispQr') && !(await seen(p, '#pairHost')), `${dev}: alte gespeicherte Rolle „Steuerung“ verhindert den QR-Code nicht mehr`); await shot(p, `r-${dev}`);
      check(await black(p, 'pairDisplay'), `${dev}: Hintergrund ist schwarz`);
      check(await p.evaluate(() => { const e = document.getElementById('pairDisplay'); return e.scrollWidth <= e.clientWidth + 1; }), `${dev}: nichts ragt seitlich heraus`);
      await p.context().close();
    }
    const w = await open('ipad', { cam: 'wartet' }); check(await vis(w, '#dispQr', 7000), 'Kamera-Nachfrage unbeantwortet: Code erscheint trotzdem');
    const before = await w.inputValue('#offerText'); await w.evaluate(() => __allow());
    check(await w.waitForFunction((b) => { const v = document.getElementById('offerText').value; return v && v !== b; }, before, { timeout: 7000 }).then(() => true, () => false) && await vis(w, '#dispVideo'), 'Kamera später erlaubt: Code wird aufgefrischt, Kamera läuft');
    const n = await open('ipad', { cam: 'nein' }); check(await n.waitForFunction(() => document.getElementById('offerText').value, null, { timeout: 7000 }).then(() => true, () => false), 'Kamera verweigert: Text-Code ist da');
    await n.click('#dispToText'); await n.waitForTimeout(300);
  };
  const switching = async () => {
    const p = await open('ipad'); await vis(p, '#dispQr');
    await p.click('#dispIsPhone'); check(await vis(p, '#hostStep1') && !(await seen(p, '#pairDisplay')) && await black(p, 'pairHost'), 'Knopf: Dieses Gerät ist das Handy, Hintergrund schwarz'); await shot(p, 'r-tablet-als-handy');
    await p.reload(); check(await vis(p, '#hostStep1'), 'Bewusst gewählte Steuerung bleibt auch am Tablet gespeichert');
    await p.click('#hostIsTablet'); check(await vis(p, '#dispQr') && !(await seen(p, '#pairHost')), 'Knopf: Dieses Gerät ist das Tablet, QR-Code erscheint');
    await p.reload(); check(await vis(p, '#dispQr'), 'Danach startet es wieder als Tablet');
    await p.click('#dispX'); check(!(await seen(p, '#pairDisplay')) && await seen(p, '#rePairBtn'), 'Knopf ✕ am Tablet: raus aus dem Dialog');
    await p.click('#rePairBtn'); check(await vis(p, '#dispQr'), 'Knopf: Mit Handy verbinden zeigt den Code wieder');
    await p.click('#closePairDisplay'); await p.click('#settingsBtn'); await p.click('#leaveBtn'); check(await seen(p, '#roleDisplay') && await seen(p, '#roleControl'), 'Knopf: Rolle wechseln führt zur Startseite');
  };
  const phone = async () => {
    const t = await open('m10'); await vis(t, '#dispQr'); const code = '#k=' + (await t.inputValue('#offerText')).split('#k=')[1];
    const l = await open('ipad', { hash: code }); await vis(l, '#hostQr'); await l.reload(); check(await vis(l, '#dispQr'), 'Tablet über Link geöffnet: beim nächsten Start wieder Tablet');
    const h = await open('handy', { store: old }); check(await vis(h, '#hostStep1'), 'Handy bleibt Steuerung'); await shot(h, 'r-handy');
    const steps = { 'Schritt 1': null, 'Schritt 2': async () => { await h.click('#hostToText1'); await h.fill('#offerInput', code); await h.click('#applyOffer'); await vis(h, '#hostQr'); }, 'Ton prüfen': async () => { await h.click('#closePairHost'); await vis(h, '#hostSound'); }, 'App-Symbol': async () => { await h.click('#closePairHost'); await h.click('#hostFinish'); await vis(h, '#hostIconStep'); } };
    for (const k in steps) {
      if (steps[k]) { await h.reload(); await vis(h, '#hostStep1'); await steps[k](); }
      const b = await black(h, 'pairHost'); await h.click('#hostX'); check(b && !(await seen(h, '#pairHost')) && await h.locator('#startBtn').isEnabled(), `Knopf ✕ am Handy in „${k}“: direkt zur Uhr, Hintergrund schwarz`);
    }
    // nach dem Koppeln: Uhr am Tablet erst nach der Einrichtung
    await h.click('#pairBtn'); await h.click('#hostToText1'); await h.fill('#offerInput', code); await h.click('#applyOffer'); await vis(h, '#hostQr');
    await t.click('#dispToText'); await t.fill('#answerInput', await h.inputValue('#answerText')); await t.click('#applyAnswer'); await vis(h, '#hostSound');
    check(await vis(t, '#tabSetup') && !(await seen(t, '#clock')), 'Tablet während der restlichen Einrichtung: keine 24 im Hintergrund'); await shot(t, 'r-tablet-gekoppelt');
    await h.click('#hostX'); check(await vis(t, '#clock') && !(await seen(t, '#tabSetup')), 'Einrichtung beendet: Uhr erscheint am Tablet');
    await h.click('#startBtn'); await h.click('#stopBtn'); await h.click('#reset24Btn'); await h.click('#pairBtn'); await t.waitForTimeout(400);
    check(await seen(t, '#clock') && !(await h.locator('#hostIsTablet').isVisible()), 'Weiteres Tablet mitten im Spiel: Uhr bleibt sichtbar, Rollenwechsel ist ausgeblendet');
  };
  await Promise.all([tablets(), switching(), phone()]);
  check(!errors.length, 'Keine Skriptfehler ' + errors.join(' | '));
  console.log(`\n${passed} bestanden, ${failed} fehlgeschlagen`);
  await browser.close(); server.close(); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
