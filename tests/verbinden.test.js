// Ende-zu-Ende-Test des Verbindungsablaufs mit echten Browsern.
// Start: npm i --no-save playwright && npx playwright install chromium && node tests/verbinden.test.js [Ordner für Bildschirmfotos]
// Die Kamera wird nachgebildet: Ein Bildschirmfoto des anderen Geräts läuft als Kamerabild ein und wird vom echten QR-Leser der App gelesen.
const { chromium } = require('playwright');
const ohneCode = require('./ohne-code');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), shots = process.argv[2];
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((q, s) => {
  let p = new URL(q.url, 'http://x').pathname; if (p.endsWith('/')) p += 'index.html';
  fs.readFile(path.join(root, path.normalize(p)), (e, b) => { if (e) { s.statusCode = 404; s.end(); } else { s.setHeader('content-type', MIME[path.extname(p)] || 'text/plain'); s.end(p.endsWith('index.html') ? ohneCode(b) : b); } });
});
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Version/18.5 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; TB328FU) AppleWebKit/537.36 Chrome/140.0 Safari/537.36';
let passed = 0, failed = 0;
const check = (ok, name) => { if (ok) passed++; else failed++; console.log((ok ? 'ok   ' : 'FAIL ') + name); };
const errors = [];

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch();
  const context = async (kind, camera = true) => {
    const phone = kind === 'phone', size = phone ? { width: 390, height: 844 } : { width: 1280, height: 800 };
    const c = await browser.newContext({ viewport: size, screen: size, hasTouch: true, userAgent: phone ? IPHONE : ANDROID, deviceScaleFactor: 2, serviceWorkers: 'block' });
    await c.addInitScript((cam) => {
      const cv = document.createElement('canvas'); cv.width = 1280; cv.height = 720;
      let img = null; const x = cv.getContext('2d');
      setInterval(() => { x.fillStyle = '#555'; x.fillRect(0, 0, 1280, 720); if (img) { const k = Math.min(1280 / img.width, 720 / img.height) * 0.9; x.drawImage(img, (1280 - img.width * k) / 2, (720 - img.height * k) / 2, img.width * k, img.height * k); } }, 60);
      window.__feed = async (url) => { if (!url) { img = null; return; } const i = new Image(); i.src = url; await i.decode(); img = i; };
      window.__cams = [];
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async (o) => { window.__cams.push(o.video.facingMode); if (!cam) throw new DOMException('x', 'NotAllowedError'); return cv.captureStream(15); } } });
      // Tonsperre der Mobilbrowser nachbilden: Ton erst nach einem echten Tipp
      window.addEventListener('pointerdown', () => { window.__tapped = true; }, true);
      window.AudioContext = class extends AudioContext { get state() { return window.__tapped ? super.state : 'suspended'; } };
      window.__copied = ''; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__copied = t; } } });
    }, camera);
    return c;
  };
  const open = async (c, hash = '') => { const p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(base + hash); return p; };
  const seen = (p, s) => p.locator(s).isVisible();
  const wait = (p, s, timeout = 9000) => p.waitForSelector(s, { state: 'visible', timeout }).then(() => true, () => false);
  const text = (p, s) => p.locator(s).textContent();
  const shot = async (p, n) => { if (shots) await p.screenshot({ path: path.join(shots, n + '.png') }); };
  const show = async (from, to, sel) => { const b = await from.locator(sel).screenshot(); await to.evaluate((u) => window.__feed(u), 'data:image/png;base64,' + b.toString('base64')); };
  const toClock = async (p) => { for (const b of ['#hostFinish', '#hostNext', '#hostIconDone']) if (await seen(p, b)) await p.click(b); }; // restliche Startschritte bestätigen
  const ready = (p, timeout = 9000) => p.waitForFunction(() => window.shotclock.ready(), null, { timeout }).then(() => true, () => false);
  // Kamera-App des Handys: QR vom Bildschirm lesen und die enthaltene Adresse öffnen
  const cameraApp = async (tablet, c) => {
    const b = await tablet.locator('#dispQr').screenshot();
    const url = await tablet.evaluate(async (u) => { const i = new Image(); i.src = u; await i.decode(); const k = document.createElement('canvas'); k.width = i.width; k.height = i.height; const x = k.getContext('2d'); x.drawImage(i, 0, 0); const d = x.getImageData(0, 0, k.width, k.height); return jsQR(d.data, d.width, d.height).data; }, 'data:image/png;base64,' + b.toString('base64'));
    return { url, page: await open(c, url.slice(base.length)) };
  };

  const cut = (p, d) => p.evaluate((id) => { const e = document.getElementById(id); return `${e.scrollHeight}/${e.clientHeight}`; }, d);
  const fits = (p, d) => p.evaluate((id) => { const e = document.getElementById(id); return e.scrollHeight <= e.clientHeight + 1 && e.scrollWidth <= e.clientWidth + 1; }, d);
  const partA = async () => {
  // ---- 1. Ersteinrichtung ----
  const t1 = await open(await context('tablet'));
  check(await wait(t1, '#dispQr'), 'Tablet: Code erscheint beim ersten Start ohne Tipp');
  check(await seen(t1, '#dispVideo') && (await t1.evaluate(() => __cams.join())) === 'user', 'Tablet: Frontkamera läuft gleichzeitig');
  check(await fits(t1, 'pairDisplay'), 'Tablet quer: alles ohne Scrollen sichtbar ' + await cut(t1, 'pairDisplay'));
  await shot(t1, '1-tablet');
  const modules = await t1.evaluate(() => { const q = qrcode(0, 'L'); q.addData(document.getElementById('offerText').value); q.make(); return q.getModuleCount(); });
  console.log(`     QR-Raster ${modules} x ${modules}`);
  check(modules <= 65, 'Tablet-Code ist grob genug (höchstens 65 Felder)');
  const pc = await context('phone');
  const { url, page: h } = await cameraApp(t1, pc);
  check(url.startsWith(base + '#k=SC2.'), 'Tablet-Code öffnet die App-Adresse und enthält die Kopplung');
  check(await wait(h, '#hostRead', 3000), 'Handy: „Tablet erkannt“ vor dem eigenen Code');
  check(await wait(h, '#hostQr'), 'Handy: eigener Code erscheint ohne Tipp');
  check(!(await h.evaluate(() => location.hash)), 'Handy: Kopplungscode aus der Adresszeile entfernt');
  check(await fits(h, 'pairHost'), 'Handy: Schritt 2 ohne Scrollen sichtbar ' + await cut(h, 'pairHost'));
  check(await h.evaluate(() => { const r = document.getElementById('hostDonate').getBoundingClientRect(); return r.height > 0 && r.top >= 0 && r.bottom <= innerHeight; }) && !(await h.locator('#hostDonate a').count()), 'Handy: Spendenhinweis direkt nach dem ersten Scan sichtbar');
  check(!(await seen(t1, '#ctrlDonate')), 'Tablet: kein Spendenlink');
  await shot(h, '2-handy');
  await show(h, t1, '#hostQr');
  check(await wait(h, '#hostSound') && (await text(h, '#hostDoneTitle')) === '✓ Anzeige 1 ist verbunden', 'Handy: Anzeige 1 verbunden');
  check(await ready(t1) && !(await seen(t1, '#pairDisplay')), 'Tablet: Dialog schließt von selbst');
  check((await text(t1, '#roleLabel')) === 'Anzeige 1', 'Tablet zeigt seine Nummer');
  check(await wait(t1, '#soundHint', 2000), 'Tablet ohne Tipp: Hinweis „Ton ist aus“'); await shot(t1, '3-tablet-ton');
  await t1.click('#soundHint'); await t1.waitForTimeout(300); check(!(await seen(t1, '#soundHint')), 'Knopf: Ton einschalten');
  await shot(h, '3-handy-fertig');

  // ---- 2. Weitere Tablets, falsche und alte Codes ----
  const t2 = await open(await context('tablet')); await wait(t2, '#dispQr');
  await h.click('#hostFinish'); await h.click('#hostMore'); check(await wait(h, '#hostVideo') && /✓ Anzeige 1/.test(await text(h, '#hostList')), 'Knopf: Weiteres Tablet, verbundene werden genannt'); check(!(await seen(h, '#hostDonate')), 'Spendenhinweis nur beim ersten Tablet');
  check((await h.evaluate(() => __cams.at(-1))) === 'environment', 'Handy nutzt die Rückkamera');
  await shot(h, '4-handy-scan');
  await show(h, t2, 'body'); // kein Code im Bild
  await show(t2, h, '#dispQr'); await wait(h, '#hostQr'); await h.evaluate(() => __feed(''));
  const old = await h.inputValue('#answerText');
  await h.click('#hostBack'); check(await wait(h, '#hostVideo'), 'Knopf: Tablet-Code neu scannen');
  await t2.reload(); await wait(t2, '#dispQr');
  await t2.click('#dispToText'); check(await seen(t2, '#offerText') && await seen(t2, '#answerInput') && !(await seen(t2, '#dispQr')), 'Knopf: Text-Codes am Tablet');
  await t2.fill('#answerInput', old); await t2.click('#applyAnswer'); await t2.waitForTimeout(200);
  check(/veraltet/.test(await text(t2, '#pairDispStatus')), 'Alter Handy-Code wird erkannt und erklärt');
  await t2.fill('#answerInput', await t2.inputValue('#offerText')); await t2.click('#applyAnswer'); await t2.waitForTimeout(200);
  check(/Code eines Tablets/.test(await text(t2, '#pairDispStatus')), 'Tablet-Code am Tablet wird abgelehnt');
  await t2.fill('#answerInput', 'https://example.org'); await t2.click('#applyAnswer'); await t2.waitForTimeout(200);
  check(/kein Shotclock-Code/.test(await text(t2, '#pairDispStatus')), 'Fremder Code wird abgelehnt');
  await t2.click('#copyOffer'); check((await t2.evaluate(() => __copied)).includes('#k=SC2.'), 'Knopf: Text kopieren am Tablet');
  await t2.click('#dispToText'); check(await wait(t2, '#dispVideo') && await seen(t2, '#dispQr'), 'Knopf: zurück zu Kamera und QR');
  await t2.click('#dispFlip'); await t2.waitForTimeout(300); check((await t2.evaluate(() => __cams.at(-1))) === 'environment', 'Knopf: Andere Kamera');
  await t2.click('#dispPriv'); check(await seen(t2, '#privacyDlg'), 'Knopf: Datenschutz'); await t2.click('#closePrivacy');
  await show(t2, h, '#dispQr'); await wait(h, '#hostQr');
  await h.click('#hostToText2'); check(await seen(h, '#answerText') && !(await seen(h, '#hostQr')), 'Knopf: Text-Code am Handy');
  await h.click('#copyAnswer'); check((await h.evaluate(() => __copied)).startsWith('SC2.'), 'Knopf: Text kopieren am Handy');
  await h.click('#hostToText2'); check(await seen(h, '#hostQr'), 'Knopf: zurück zum QR am Handy');
  await show(h, t2, '#hostQr');
  check(await wait(h, '#hostSound') && /Anzeige 2/.test(await text(h, '#hostDoneTitle')), 'Zweites Tablet ist Anzeige 2');
  await toClock(h); check(!(await seen(h, '#pairHost')) && /2 Anzeigen/.test(await text(h, '#connInfo')), 'Knopf: Fertig führt zur Uhr mit 2 Anzeigen');
  await h.click('#startBtn'); await t2.waitForTimeout(700);
  const st = await Promise.all([t1, t2, h].map((p) => p.evaluate(() => [shotclock.state().status, shotclock.remaining()])));
  check(st.every((x) => x[0] === 'running') && Math.max(...st.map((x) => x[1])) - Math.min(...st.map((x) => x[1])) < 150, 'START läuft auf allen drei Geräten gleich');
  await h.click('#stopBtn'); await h.click('#reset14Btn'); await t1.waitForTimeout(200);
  check((await t1.evaluate(() => shotclock.remaining())) === 14000, 'STOPP und 14 s wirken am Tablet'); await h.click('#reset24Btn');
  await shot(h, '5-handy-uhr');

  // ---- 3. Neu verbinden ohne Installationsschritt ----
  await t1.reload(); check(await wait(t1, '#dispQr'), 'Tablet nach Neustart: derselbe eine Code, kein Zusatzschritt');
  await t1.click('#closePairDisplay'); check(await seen(t1, '#rePairBtn') && (await text(t1, '#rePairBtn')) === 'Mit Handy verbinden', 'Knopf: Schließen, danach „Mit Handy verbinden“');
  await shot(t1, '6-tablet-getrennt');
  await t1.click('#rePairBtn'); await wait(t1, '#dispQr');
  await h.evaluate(() => __feed('')); await h.click('#pairBtn'); await wait(h, '#hostVideo');
  await show(t1, h, '#dispQr'); await wait(h, '#hostQr'); await show(h, t1, '#hostQr');
  check(await wait(h, '#hostSound') && /Anzeige 1/.test(await text(h, '#hostDoneTitle')), 'Neu verbundenes Tablet behält Nummer 1');
  await toClock(h);

  // ---- 4. Zweite Uhr auf demselben Handy verhindern ----
  await h.waitForTimeout(2200);
  const t3 = await open(await context('tablet')); await wait(t3, '#dispQr');
  const dup = (await cameraApp(t3, pc)).page;
  check(await wait(dup, '#hostOther', 3000) && !(await dup.evaluate(() => shotclock.state())), 'Kamera-App bei laufender Uhr: Warnung statt zweiter Uhr');
  await shot(dup, '7-handy-doppelt');
  await dup.click('#hostTakeOver'); check(await wait(dup, '#hostQr'), 'Knopf: Trotzdem hier eine neue Uhr starten'); await dup.close();
  await h.waitForTimeout(2200); // Lebenszeichen der laufenden Uhr
  const dup2 = (await cameraApp(t3, pc)).page; await wait(dup2, '#hostOther', 3000);
  if (await seen(dup2, '#hostOther')) { await dup2.click('#closePairHost'); check(await seen(dup2, '#roleControl'), 'Warnung schließen führt zur Startseite'); } else check(false, 'Warnung erscheint erneut'); await dup2.close();

  };
  const partB = async () => {
  // ---- 5. Keine Verbindung: neuer Code und Anleitung ----
  const t3 = await open(await context('tablet')); await wait(t3, '#dispQr'); await t3.click('#dispToText'); const lost = await open(await context('phone'), '#k=' + (await t3.inputValue('#offerText')).split('#k=')[1]);
  await wait(lost, '#hostQr'); const dead = await lost.inputValue('#answerText'), before = await t3.inputValue('#offerText'); await lost.close();
  await t3.fill('#answerInput', dead); await t3.click('#applyAnswer');
  check(await t3.waitForFunction((b) => { const v = document.getElementById('offerText').value; return v && v !== b; }, before, { timeout: 22000 }).then(() => true, () => false) && /selben WLAN/.test(await text(t3, '#pairDispStatus')), 'Handy weg: Tablet zeigt nach 15 s Hinweis und neuen Code');

  };
  const partC = async () => {
  // ---- 6. Ohne Kamera komplett per Text, Abbruch, Einzelbetrieb ----
  const t4 = await open(await context('tablet', false)), h4 = await open(await context('phone', false));
  check(await wait(t4, '#answerInput') && /Kamera nicht verfügbar/.test(await text(t4, '#pairDispStatus')), 'Kamera verweigert: Tablet wechselt zu Text und sagt warum');
  check(await seen(h4, '#roleDisplay') && await seen(h4, '#roleControl') && !(await seen(h4, '#pairHost')), 'Handy ohne Code: Startseite mit zwei Knöpfen'); await shot(h4, '8-handy-start');
  await h4.click('#privacyLink'); check(await seen(h4, '#privacyDlg'), 'Knopf: Datenschutz auf der Startseite'); await h4.click('#closePrivacy');
  await h4.click('#roleControl'); check(await wait(h4, '#offerInput'), 'Knopf: Uhr steuern startet mit einem Tipp');
  await h4.click('#hostToText1'); await wait(h4, '#offerInput'); check(/Kamera nicht/.test(await text(h4, '#pairHostStatus')), 'Knopf: Mit Kamera scannen (verweigert) fällt auf Text zurück');
  await h4.fill('#offerInput', 'abc'); await h4.click('#applyOffer'); check(/kein Shotclock-Code/.test(await text(h4, '#pairHostStatus')), 'Falscher Text wird erklärt');
  await t4.waitForFunction(() => document.getElementById('offerText').value);
  await h4.fill('#offerInput', await t4.inputValue('#offerText')); await h4.click('#applyOffer'); await wait(h4, '#hostQr');
  await t4.fill('#answerInput', await h4.inputValue('#answerText')); await t4.click('#applyAnswer');
  check(await wait(h4, '#hostSound') && await ready(t4), 'Verbindung nur per Text'); await toClock(h4);
  if (await wait(t4, '#tabIcon', 1500)) await t4.click('#tabIconX'); check(!(await seen(t4, '#tabIcon')), 'Tablet: Symbol-Frage mit ✕ schließen');
  await t4.click('#settingsBtn'); await t4.fill('#nameInput', 'Korb links'); await t4.click('#closeSettings');
  await t4.reload(); await t4.waitForFunction(() => document.getElementById('offerText').value);
  await h4.click('#pairBtn'); await h4.fill('#offerInput', await t4.inputValue('#offerText')); await h4.click('#applyOffer'); await wait(h4, '#hostQr');
  await t4.fill('#answerInput', await h4.inputValue('#answerText')); await t4.click('#applyAnswer'); await wait(h4, '#hostSound'); await ready(t4);
  check((await text(t4, '#roleLabel')) === 'Anzeige 1 Korb links', 'Zusatzname erscheint neben der Nummer');
  const t5 = await open(await context('tablet')); await wait(t5, '#dispQr'); await t5.click('#dispSolo'); await toClock(t5);
  check(await seen(t5, '#startBtn') && await t5.locator('#startBtn').isEnabled(), 'Knopf: Tablet allein nutzen');
  await t5.reload(); check(await wait(t5, '#dispQr'), 'Einzelbetrieb gilt nur bis zum nächsten Start');
  await t5.click('#closePairDisplay'); await t5.click('#soloHereBtn'); await toClock(t5); check(await seen(t5, '#startBtn'), 'Knopf: Dieses Gerät allein nutzen (Hauptansicht)');
  await t5.click('#settingsBtn'); await t5.click('#leaveBtn'); check(await seen(t5, '#roleDisplay'), 'Knopf: Beenden führt zur Startseite');
  await t5.click('#roleDisplay'); check(await wait(t5, '#dispQr'), 'Knopf: Uhr anzeigen startet mit einem Tipp');
  const h5 = await open(await context('phone')); await h5.click('#roleControl'); await wait(h5, '#hostVideo'); await h5.click('#closePairHost'); await toClock(h5);
  check(await h5.locator('#startBtn').isEnabled(), 'Knopf: Ohne Tablet weiter, Uhr ist bedienbar');
  await h5.reload(); check(await wait(h5, '#hostVideo'), 'Handy nach Neustart: geführter Start beginnt von selbst'); await h5.click('#closePairHost'); await toClock(h5);

  await h5.click('#settingsBtn'); await h5.click('#privacyBtn'); await h5.click('#wipeBtn'); await h5.click('#wipeBtn'); check(await wait(h5, '#roleControl'), 'Knopf: Gespeicherte Daten löschen führt zur Startseite');

  // ---- 7. Hochformat ----
  await t5.setViewportSize({ width: 800, height: 1280 }); await t5.waitForTimeout(300);
  check(await fits(t5, 'pairDisplay'), 'Tablet hoch: alles ohne Scrollen sichtbar ' + await cut(t5, 'pairDisplay')); await shot(t5, '9-tablet-hoch');
  };
  const partD = async () => { // Handy-Code wird erst nach 40 s vorgezeigt
    const t = await open(await context('tablet')); await wait(t, '#dispQr');
    const { page: p } = await cameraApp(t, await context('phone')); await wait(p, '#hostQr'); await p.waitForTimeout(40000);
    await show(p, t, '#hostQr'); check(await wait(p, '#hostSound') && await ready(t), 'Langsame Bedienung: Verbindung klappt auch nach 40 s');
  };
  await Promise.all([partA(), partB(), partC(), partD()]); // voneinander unabhängig
  check(!errors.length, 'Keine Skriptfehler ' + errors.join(' | '));
  console.log(`\n${passed} bestanden, ${failed} fehlgeschlagen`);
  await browser.close(); server.close(); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
