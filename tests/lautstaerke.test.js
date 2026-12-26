// Test: Lautstärke vom Steuergerät für alle, Testton auf allen Geräten, Lautstärke-Hinweis in der Einrichtung.
// Start: node tests/lautstaerke.test.js [Ordner für Bildschirmfotos]
// Gekoppelt wird per Text-Code. Gemessen wird, mit welcher Lautstärke jedes Gerät einen Ton startet.
const { chromium } = require('playwright');
const ohneCode = require('./ohne-code');
const http = require('http'), fs = require('fs'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html')), shots = process.argv[2];
const server = http.createServer((q, s) => { if (new URL(q.url, 'http://x').pathname !== '/') { s.statusCode = 404; s.end(); return; } s.setHeader('content-type', 'text/html'); s.end(ohneCode(html)); });
let passed = 0, failed = 0; const errors = [];
const check = (ok, name) => { if (ok) passed++; else failed++; console.log((ok ? 'ok   ' : 'FAIL ') + name); };

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}/`, browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const open = async (phone) => {
    const size = phone ? { width: 390, height: 844 } : { width: 1280, height: 800 };
    const c = await browser.newContext({ viewport: size, screen: size, deviceScaleFactor: 2, serviceWorkers: 'block', userAgent: phone ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)' : 'Mozilla/5.0 (Linux; Android 14) Chrome/140.0' });
    await c.addInitScript(() => { Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => { throw new DOMException('x', 'NotAllowedError'); } } }); });
    const p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(base); await p.waitForFunction(() => window.shotclock); return p;
  };
  const seen = (p, s) => p.locator(s).isVisible();
  const tones = (p) => p.evaluate(() => shotclock.alarmLog.map((a) => ({ vol: a.vol, played: a.played })));
  const last = async (p) => (await tones(p)).at(-1) || {};
  const pair = async (h, t) => {
    await t.waitForFunction(() => document.getElementById('offerText').value);
    await h.fill('#offerInput', await t.inputValue('#offerText')); await h.click('#applyOffer');
    await h.waitForFunction(() => document.getElementById('answerText').value);
    await t.fill('#answerInput', await h.inputValue('#answerText')); await t.click('#applyAnswer');
    await h.waitForSelector('#hostSound', { state: 'visible' }); await t.waitForFunction(() => shotclock.ready());
  };
  const toClock = async (p) => { for (const b of ['#hostFinish', '#hostNext', '#hostIconDone']) if (await seen(p, b)) await p.click(b); };
  const slide = (p, v) => p.evaluate((x) => { const e = document.getElementById('volume'); e.value = x; e.dispatchEvent(new Event('input')); }, v);

  const t1 = await open(false), h = await open(true);
  await h.click('#roleControl'); await h.waitForSelector('#offerInput', { state: 'visible' });
  await pair(h, t1);
  check(await seen(h, '#hostTest') && /Lautstärke prüfen/.test(await h.locator('#hostSound').textContent()), 'Einrichtung am Handy fragt die Lautstärke ab');
  check(/laut, weiter|Ohne Ton weiter/.test(await h.locator('#hostFinish').textContent()), 'Weiter-Knopf nennt die Bedingung');
  if (shots) await h.screenshot({ path: path.join(shots, 'ton-handy.png') });
  if (await seen(t1, '#soundHint')) await t1.click('#soundHint');
  check(await t1.waitForSelector('#volHint', { state: 'visible', timeout: 4000 }).then(() => true, () => false), 'Tablet zeigt den Lautstärke-Hinweis');
  if (shots) await t1.screenshot({ path: path.join(shots, 'ton-tablet.png') });
  await t1.click('#volHint'); await t1.waitForTimeout(200);
  check(!(await seen(t1, '#volHint')) && (await last(t1)).played, 'Knopf am Tablet: Testton, Hinweis verschwindet');

  const n1 = (await tones(t1)).length, nh = (await tones(h)).length;
  await h.click('#hostTest'); await h.waitForTimeout(300);
  check((await tones(t1)).length === n1 + 1 && (await tones(h)).length === nh + 1, 'Knopf in der Einrichtung: Testton auf Tablet und Handy');

  const t2 = await open(false); await toClock(h); await h.click('#pairBtn'); await h.waitForSelector('#offerInput', { state: 'visible' }).catch(() => {});
  if (!(await seen(h, '#offerInput'))) await h.click('#hostToText1');
  await pair(h, t2); await toClock(h);
  check(!(await seen(h, '#pairHost')), 'Knöpfe bis zur Uhr');

  await h.click('#settingsBtn'); await slide(h, '0.3'); await h.waitForTimeout(300);
  for (const t of [t1, t2]) check((await t.evaluate(() => shotclock.state().volume)) === 0.3, 'Regler am Handy kommt am Tablet an');
  await h.click('#testAlarm'); await h.waitForTimeout(300);
  for (const [p, n] of [[h, 'Handy'], [t1, 'Tablet 1'], [t2, 'Tablet 2']]) { const x = await last(p); check(x.vol === 0.3 && x.played, `Testton in den Optionen: ${n} spielt mit 30 %`); }
  await h.click('#closeSettings');
  await h.click('#startBtn'); await h.click('#stopBtn'); await h.click('#startBtn'); await t1.waitForFunction(() => shotclock.state().status === 'running');
  const before = (await tones(t2)).length; await t2.waitForFunction((b) => shotclock.alarmLog.length > b, before, { timeout: 30000 });
  check((await last(t2)).vol === 0.3, 'Echter Alarm bei 0 nutzt die gemeinsame Lautstärke');

  await t1.click('#settingsBtn');
  check(await t1.locator('#volume').isDisabled() && (await t1.inputValue('#volume')) === '0.3' && /Steuerung/.test(await t1.locator('#volumeNote').textContent()), 'Tablet: Regler zeigt den Wert und ist gesperrt');
  await t1.uncheck('#alarmLocal'); await t1.click('#closeSettings');
  const m = (await tones(t1)).length; await h.click('#settingsBtn'); await h.click('#testAlarm'); await h.waitForTimeout(300);
  check((await last(t1)).played === false, 'Tablet mit abgeschaltetem Alarm bleibt beim Testton stumm');
  await h.reload(); await h.waitForFunction(() => window.shotclock && shotclock.state());
  check((await h.evaluate(() => shotclock.state().volume)) === 0.3, 'Lautstärke bleibt nach Neustart des Handys erhalten');
  check(!errors.length, 'Keine Skriptfehler ' + errors.join(' | '));
  console.log(`\n${passed} bestanden, ${failed} fehlgeschlagen`);
  await browser.close(); server.close(); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
