// Prüft Schrittleiste und Live-Status in jedem Schritt der Einrichtung, auf Handy und Tablet.
// Start: node tests/status.test.js [Ordner für Bildschirmfotos]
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

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}/`, browser = await chromium.launch();
  // cam: 'leer' = Bild ohne Code, 'blind' = Kamera liefert kein Bild, 'nein' = verweigert, 'wartet' = Nachfrage noch offen
  const open = async (phone, cam = 'leer', hash = '', size) => {
    size = size || (phone ? { width: 390, height: 844 } : { width: 1280, height: 800 });
    const c = await browser.newContext({ viewport: size, screen: size, deviceScaleFactor: 2, serviceWorkers: 'block', userAgent: phone ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)' : 'Mozilla/5.0 (Linux; Android 14) Chrome/140.0' });
    await c.addInitScript((mode) => {
      const cv = document.createElement('canvas'); cv.width = 1280; cv.height = 720; const x = cv.getContext('2d'); let img = null;
      setInterval(() => { x.fillStyle = '#555'; x.fillRect(0, 0, 1280, 720); if (img) x.drawImage(img, 320, 40, 640, 640); }, 60);
      window.__feed = async (u) => { const i = new Image(); i.src = u; await i.decode(); img = i; };
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => {
        if (mode === 'nein') throw new DOMException('x', 'NotAllowedError');
        if (mode === 'wartet') return new Promise(() => {});
        return mode === 'blind' ? new MediaStream() : cv.captureStream(15);
      } } });
      window.addEventListener('pointerdown', () => { window.__tapped = true; }, true);
      window.AudioContext = class extends AudioContext { get state() { return window.__tapped ? super.state : 'suspended'; } };
    }, cam);
    const p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(base + hash, { waitUntil: 'domcontentloaded' }); // eine Kamera ohne Bild hält das load-Ereignis auf
     await p.waitForFunction(() => window.shotclock); return p;
  };
  const shot = async (p, n) => { if (shots) await p.screenshot({ path: path.join(shots, n + '.png') }); };
  // Zustand: Leiste als "fertig,läuft,offen", dazu Art und Text der Statuszeile
  const rail = (p, id) => p.evaluate((i) => [...document.querySelectorAll(`#${i} .word`)].map((e) => e.textContent).join(), id);
  const status = async (p, id, kind, re, timeout = 7000) => {
    const ok = await p.waitForFunction(([i, k, r]) => { const e = document.getElementById(i); return !e.hidden && e.classList.contains(k) && new RegExp(r).test(e.textContent) && (e.querySelector('.spin').hidden === (k !== 'run')); }, [id, kind, re.source], { timeout }).then(() => true, () => false);
    if (!ok) console.log('     tatsächlich:', await p.evaluate((i) => { const e = document.getElementById(i); return `${e.className} | ${e.textContent}`; }, id));
    return ok;
  };
  const offer = async (t) => { await t.waitForFunction(() => document.getElementById('offerText').value); return '#k=' + (await t.inputValue('#offerText')).split('#k=')[1]; };
  const feed = async (from, to, sel) => to.evaluate((u) => window.__feed(u), 'data:image/png;base64,' + (await from.locator(sel).screenshot()).toString('base64'));

  const main = async () => {
    const t = await open(false);
    check(await status(t, 'dispLive1', 'run', /Code bereit\. Wartet auf das Handy/) && await status(t, 'dispLive2', 'run', /Kamera läuft/), 'Tablet, Schritt 1: Code bereit, Kamera läuft');
    check(await rail(t, 'dispRail') === 'läuft,offen,offen,offen', 'Tablet-Leiste: Schritt 1 läuft'); await shot(t, 's1-tablet');
    const h = await open(true, 'leer', await offer(t));
    check(await status(h, 'hostLive', 'run', /Tablet-Code gelesen/, 2000), 'Handy, Schritt 1: Code gelesen, eigener wird erzeugt');
    check(await status(h, 'hostLive', 'run', /Wartet, bis das Tablet ihn gelesen hat/), 'Handy, Schritt 2: wartet auf das Tablet');
    check(await rail(h, 'hostRail') === 'fertig,läuft,offen,offen,offen', 'Handy-Leiste: Schritt 2 läuft'); await shot(h, 's2-handy');
    await feed(h, t, '#hostQr');
    check(await status(h, 'hostLive', 'run', /Wartet auf den Ton von Anzeige 1/) && await rail(h, 'hostRail') === 'fertig,fertig,läuft,offen,offen', 'Handy, Schritt 3: nennt das Tablet, auf das es wartet'); await shot(h, 's3-handy');
    check(await status(t, 'tabLive', 'you', /Verbunden als Anzeige 1\. Auf „Ton ist aus“/) && await rail(t, 'tabRail') === 'fertig,fertig,jetzt,offen', 'Tablet, Schritt 3: sagt, was zu tippen ist'); await shot(t, 's3-tablet');
    await t.click('#soundHint'); check(await status(t, 'tabLive', 'you', /gelben Knopf/) && await status(h, 'hostLive', 'you', /Testton abspielen/), 'Ton an: nächste Aufgabe auf beiden Geräten');
    await h.click('#hostTest'); check(await status(h, 'hostLive', 'run', /Testton läuft/, 1000) && await status(h, 'hostLive', 'you', /Testton abspielen/, 3000), 'Testton: läuft und endet');
    await t.click('#volHint'); check(await status(t, 'tabLive', 'run', /Anzeige 1 ist bereit/) && await status(h, 'hostLive', 'ok', /allen Tablets geprüft/), 'Ton bestätigt: beide Geräte melden es');
    await h.click('#hostFinish'); check(await status(h, 'hostLive', 'you', /1 Anzeige ist bereit/) && await rail(h, 'hostRail') === 'fertig,fertig,fertig,jetzt,offen' && await status(t, 'tabLive', 'run', /Weiter geht es am Handy/), 'Schritt 4: Frage nach der nächsten Anzeige');
    await t.waitForFunction(() => shotclock.state().setup === 4); check(await rail(t, 'tabRail') === 'fertig,fertig,fertig,läuft', 'Tablet, Schritt 4: Ton fertig, Handy ist dran'); await shot(h, 's4-handy');
    await h.click('#hostMore'); check(await status(h, 'hostLive', 'run', /Kamera läuft/) && await status(t, 'tabLive', 'run', /verbindet ein weiteres Tablet/), 'Weiteres Tablet: beide Geräte melden es');
    await h.click('#closePairHost'); check(await status(h, 'hostLive', 'you', /Uhr ist bereit/) && await rail(h, 'hostRail') === 'fertig,fertig,fertig,fertig,jetzt' && await status(t, 'tabLive', 'ok', /fertig eingerichtet/), 'Doch kein weiteres: Schritt 5, letzte Frage');
    await h.click('#hostIconDone'); check(await t.waitForFunction(() => document.getElementById('tabSetup').hidden, null, { timeout: 3000 }).then(() => true, () => false), 'Nach der Einrichtung verschwindet die Leiste am Tablet');
    check(await t.locator('#tabIcon').isVisible(), 'Tablet: Symbol-Frage offen');
    await h.click('#startBtn'); check(await t.waitForFunction(() => !document.getElementById('tabIcon').open, null, { timeout: 3000 }).then(() => true, () => false), 'START: Frage am Tablet weicht der Uhr'); await h.click('#pairBtn'); await t.waitForTimeout(300); check(!(await t.locator('#tabSetup').isVisible()), 'Laufende Uhr wird nie von der Leiste gestört'); await h.click('#closePairHost');
    // Tablet fällt während der Einrichtung weg
    await h.click('#stopBtn'); await h.click('#reset24Btn'); await h.click('#pairBtn'); const t2 = await open(false); const o2 = await offer(t2);
    await h.click('#hostToText1'); await h.fill('#offerInput', o2); await h.click('#applyOffer'); await h.waitForSelector('#hostQr', { state: 'visible' }); await feed(h, t2, '#hostQr'); await h.waitForSelector('#hostSound', { state: 'visible' });
    await t2.close(); check(await status(h, 'hostLive', 'err', /Anzeige 2 getrennt/, 12000) && await h.textContent('#hostDoneTitle') === 'Anzeige 2 ist getrennt' && /hakt/.test(await rail(h, 'hostRail')), 'Tablet fällt weg: Status meldet es von selbst'); await shot(h, 's6-getrennt');
    await h.click('#hostFinish'); check(await h.textContent('#hostAskTitle') === 'Anzeige 2 neu verbinden?' && await status(h, 'hostLive', 'err', /Anzeige 2 getrennt/), 'Danach Frage, ob es neu verbunden werden soll');
    await h.click('#hostNext'); check(!(await h.locator('#pairHost').isVisible()), 'Knopf Nein: zur Uhr');
  };
  const faults = async () => {
    const w = await open(false, 'wartet'); check(await status(w, 'dispLive2', 'run', /Zugriff erlauben/), 'Kamera-Nachfrage offen: Status sagt, was zu tun ist');
    const n = await open(false, 'nein'); check(await status(n, 'dispLive2', 'err', /Kamera nicht verfügbar/) && await status(n, 'dispLive1', 'run', /Code bereit/), 'Kamera verweigert: Fehler am richtigen Schritt');
    const ph = await open(true, 'nein'); await ph.click('#roleControl'); await status(ph, 'hostLive', 'err', /Kamera nicht/); await ph.fill('#offerInput', 'abc'); await ph.click('#applyOffer');
    check(await status(ph, 'hostLive', 'err', /kein Shotclock-Code/) && (await rail(ph, 'hostRail')).startsWith('hakt'), 'Falscher Code: Schritt 1 zeigt „hakt“');
    await ph.click('#closePairHost'); check(await rail(ph, 'hostRail') === 'entfällt,entfällt,jetzt,entfällt,offen', 'Ohne Tablet: übersprungene Schritte heißen „entfällt“');
    // Handy verschwindet nach dem Scan: Rückwärtszähler läuft
    const lost = await open(true, 'nein', await offer(n)); await lost.waitForFunction(() => document.getElementById('answerText').value); const dead = await lost.inputValue('#answerText'); await lost.close();
    await n.fill('#answerInput', dead); await n.click('#applyAnswer');
    check(await status(n, 'dispLive2', 'run', /noch höchstens 1[345] s/, 3000) && await rail(n, 'dispRail') === 'fertig,läuft,offen,offen', 'Verbindungsaufbau: Rückwärtszähler startet'); await shot(n, 's7-aufbau');
    check(await status(n, 'dispLive2', 'run', /noch höchstens [5-9] s/, 12000), 'Rückwärtszähler läuft weiter');
    check(await status(n, 'dispLive2', 'err', /selben WLAN/, 12000) && await status(n, 'dispLive1', 'run', /Code bereit/), 'Kein Kontakt: Hinweis, neuer Code wartet');
  };
  const slow = async () => {
    const b = await open(false, 'blind'), l = await open(true); await l.click('#roleControl');
    check(await status(b, 'dispLive2', 'err', /liefert kein Bild/, 9000), 'Kamera ohne Bild wird gemeldet');
    check(await status(l, 'hostLive', 'run', /Kamera sucht weiter\. Tipp/, 18000), 'Nach 15 s ohne Code erscheint ein Tipp');
    // kleines Handy: Code und Status müssen gleichzeitig im Bild sein
    const t = await open(false, 'nein'), s = await open(true, 'leer', await offer(t), { width: 375, height: 667 }); await s.waitForSelector('#hostQr', { state: 'visible' });
    check(await s.evaluate(() => { const q = document.getElementById('hostQr').getBoundingClientRect(), f = document.getElementById('hostCloseRow').getBoundingClientRect(), v = document.getElementById('hostLive').getBoundingClientRect(); return v.top >= 0 && q.bottom <= f.top && q.width >= 200; }), 'Kleines Handy (375 x 667): Status und ganzer Code sichtbar'); await shot(s, 's8-klein');
  };
  await Promise.all([main(), faults(), slow()]);
  check(!errors.length, 'Keine Skriptfehler ' + errors.join(' | '));
  console.log(`\n${passed} bestanden, ${failed} fehlgeschlagen`);
  await browser.close(); server.close(); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
