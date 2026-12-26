// Test der Vereinscodes und des Werkzeugs tools/vereinscodes.html mit echtem Browser.
// Start: node tests/vereinscode.test.js [Ordner für Bildschirmfotos]
// Die App wird mit einem Testschlüssel ausgeliefert, den das Werkzeug im Test selbst erzeugt. index.html bleibt unverändert.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), url = require('url');
const root = path.join(__dirname, '..'), shots = process.argv[2];
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const conf = { key: '', revoked: [] };
const server = http.createServer((q, s) => {
  if (new URL(q.url, 'http://x').pathname !== '/') { s.statusCode = 404; s.end(); return; }
  s.setHeader('content-type', 'text/html');
  s.end(html.replace(/publicKey: '[^']*'/, `publicKey: '${conf.key}'`).replace(/revoked: \[[^\]]*\]/, `revoked: ${JSON.stringify(conf.revoked)}`));
});
let passed = 0, failed = 0; const errors = [];
const check = (ok, name) => { if (ok) passed++; else failed++; console.log((ok ? 'ok   ' : 'FAIL ') + name); };

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}/`, browser = await chromium.launch();
  const ctx = (tablet) => browser.newContext({ viewport: tablet ? { width: 1280, height: 800 } : { width: 390, height: 844 }, screen: tablet ? { width: 1280, height: 800 } : { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block', userAgent: tablet ? 'Mozilla/5.0 (Linux; Android 14) Chrome/140.0' : 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)' });
  const open = async (c, hash = '') => { const p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(base + hash); await p.waitForFunction(() => window.shotclock); await p.waitForTimeout(250); return p; };
  const seen = (p, s) => p.locator(s).isVisible(), text = (p, s) => p.locator(s).textContent();
  const shot = async (p, n) => { if (shots) await p.screenshot({ path: path.join(shots, n + '.png') }); };
  const start = (p) => p.locator('#startBtn').isVisible();

  // ---- Ohne Schlüssel ist die App offen ----
  check(/publicKey: ''/.test(html) || /publicKey: '[\w-]{87}'/.test(html), 'publicKey ist leer oder ein vollständiger Schlüssel');
  let p = await open(await ctx());
  check(!(await seen(p, '#licenseInfo')), 'Ohne Schlüssel: kein Hinweis auf Vereinscodes');
  await p.click('#roleControl'); check(await seen(p, '#pairHost') && !(await seen(p, '#licenseDlg')), 'Ohne Schlüssel: Steuerung startet ohne Code');

  // ---- Werkzeug, aus der Datei geöffnet wie beim Doppelklick ----
  const tc = await browser.newContext({ acceptDownloads: true }), t = await tc.newPage(); t.on('pageerror', (e) => errors.push(e.message));
  const sent = []; t.on('request', (r) => { if (/^https?:/.test(r.url())) sent.push(r.url()); });
  await t.addInitScript(() => { window.__copied = ''; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (x) => { window.__copied = x; } } }); });
  const tool = url.pathToFileURL(path.join(root, 'tools/vereinscodes.html')).href; await t.goto(tool);
  check(await t.locator('#issue').isDisabled(), 'Werkzeug: ohne Schlüssel kein Code');
  const [dl] = await Promise.all([t.waitForEvent('download'), t.click('#newKey')]);
  const keyFile = await dl.path(); conf.key = await t.inputValue('#publicKey');
  check(/^shotclock-schluessel-.*\.json$/.test(dl.suggestedFilename()) && conf.key.length === 87, 'Knopf: Neuen Schlüssel erzeugen lädt die Datei herunter');
  check(!conf.key.includes(JSON.parse(fs.readFileSync(keyFile)).d), 'Öffentlicher Schlüssel enthält den privaten nicht');
  await t.click('#issue'); check(/für wen/.test(await text(t, '#issueStatus')), 'Werkzeug: Name fehlt wird erklärt');
  const iso = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  await t.fill('#name', 'TV Übungsstadt'); await t.fill('#until', iso(-1)); await t.click('#issue');
  check(/ab heute/.test(await text(t, '#issueStatus')) && !(await t.inputValue('#code')), 'Werkzeug: vergangenes Datum wird abgelehnt');
  const issue = async (pg, until) => { await pg.fill('#until', until); await pg.click('#issue'); await pg.waitForFunction(() => document.getElementById('code').value); return { code: await pg.inputValue('#code'), id: await pg.inputValue('#codeId') }; };
  const good = await issue(t, iso(30)), long = await issue(t, iso(200)), todayCode = await issue(t, iso(0));
  await t.click('#copyLink'); check((await t.evaluate(() => __copied)).startsWith('https://wolfganglauer.github.io/Shotclock/#z=SCZ1.'), 'Knopf: Link kopieren');
  await t.click('#copyCode'); check((await t.evaluate(() => __copied)) === todayCode.code, 'Knopf: Code kopieren');
  await shot(t, 'werkzeug');
  await t.reload(); await t.setInputFiles('#keyFile', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await t.waitForTimeout(200); check(/keine gültige/.test(await text(t, '#keyStatus')), 'Werkzeug: falsche Datei wird erklärt');
  await t.setInputFiles('#keyFile', keyFile); await t.waitForFunction(() => document.getElementById('publicKey').value);
  check((await t.inputValue('#publicKey')) === conf.key, 'Werkzeug: geladene Datei ergibt denselben Schlüssel');
  check(/passt nicht zur App/.test(await text(t, '#keyStatus')), 'Werkzeug warnt bei einem fremden Schlüssel');
  const k = (f, n) => new RegExp(n + "[:=] ?'([\\w-]*)'").exec(f)[1]; check(k(fs.readFileSync(path.join(root, 'tools/vereinscodes.html'), 'utf8'), 'APP_KEY ') === k(html, 'publicKey'), 'Werkzeug und App tragen denselben Schlüssel');
  check(!sent.length, 'Werkzeug sendet nichts ins Netz');
  const t2 = await tc.newPage(); await t2.goto(tool); await Promise.all([t2.waitForEvent('download'), t2.click('#newKey')]); await t2.fill('#name', 'Fremd');
  const foreign = await issue(t2, iso(30));

  // ---- Eingeschaltet ----
  const phone = await ctx(); p = await open(phone);
  check(/wird ein Vereinscode gebraucht/.test(await text(p, '#licenseInfo')), 'Startseite zeigt: noch nicht freigeschaltet');
  await p.click('#roleControl'); check(await seen(p, '#licenseDlg') && !(await seen(p, '#pairHost')) && !(await start(p)), 'Ohne Code startet die Steuerung nicht');
  await shot(p, 'vereinscode');
  const tryCode = async (c) => { await p.fill('#licenseInput', c); await p.click('#licenseApply'); await p.waitForTimeout(150); return text(p, '#licenseStatus'); };
  check(/kein Vereinscode/.test(await tryCode('hallo')), 'Falscher Text wird erklärt');
  check(/ungültig/.test(await tryCode(foreign.code)), 'Code eines fremden Schlüssels wird abgelehnt');
  const [h, b, s] = good.code.split('.'), forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(b, 'base64url')), until: '2099-12-31' })).toString('base64url');
  check(/ungültig/.test(await tryCode([h, forged, s].join('.'))), 'Verlängertes Ablaufdatum wird erkannt');
  check(/ungültig/.test(await tryCode(good.code.slice(0, -10))), 'Abgeschnittener Code wird erklärt');
  await p.click('#licenseClose'); check(await seen(p, '#roleControl') && !(await start(p)), 'Knopf: Schließen führt zur Startseite zurück');
  await p.click('#roleControl'); await tryCode(good.code.replace(/(.{40})/g, '$1\n'));
  check(await seen(p, '#pairHost') && !(await seen(p, '#licenseDlg')), 'Knopf: Freischalten, danach geht es direkt weiter (auch mit Zeilenumbrüchen)');
  check(!(await seen(p, '#hostCode')) || /nur noch/.test(await text(p, '#hostCode')), 'Hinweis auf Ablauf nur kurz vorher'); await p.click('#hostX'); await p.click('#settingsBtn');
  check(/TV Übungsstadt, gültig bis \d\d\.\d\d\.\d{4}/.test(await text(p, '#licenseText')), 'Einstellungen zeigen Verein und Ablaufdatum');
  await p.click('#licenseBtn'); check(await seen(p, '#licenseDlg'), 'Knopf: Vereinscode ändern'); await p.click('#licenseClose'); await p.click('#closeSettings');
  await phone.setOffline(true); await p.click('#startBtn'); await p.waitForTimeout(200); check((await p.evaluate(() => shotclock.state().status)) === 'running', 'Uhr läuft'); await phone.setOffline(false);
  await p.reload(); await p.waitForTimeout(300); check(await seen(p, '#pairHost') && !(await seen(p, '#licenseDlg')), 'Nach Neustart ohne erneute Eingabe');

  // Ablauf mit verstellter Uhr
  const later = async (days, code) => { const c = await ctx(); await c.addInitScript((ms) => { const D = Date; window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + ms); } static now() { return D.now() + ms; } }; }, days * 864e5); const q = await open(c); await q.click('#roleControl'); await q.fill('#licenseInput', code); await q.click('#licenseApply'); await q.waitForTimeout(150); return q; };
  const last = await later(0, todayCode.code); check(await seen(last, '#pairHost'), 'Code gilt am letzten Tag noch');
  check(await seen(last, '#hostCode') && /nur noch bis/.test(await text(last, '#hostCode')), 'Kurz vor dem Ablauf warnt die Einrichtung'); await shot(last, 'laeuft-ab');
  const far = await later(0, long.code); check(await seen(far, '#pairHost') && !(await seen(far, '#hostCode')), 'Lange gültiger Code: keine Warnung');
  const ex = await later(1, todayCode.code); check(/abgelaufen/.test(await text(ex, '#licenseStatus')) && !(await seen(ex, '#pairHost')), 'Einen Tag später ist er abgelaufen');

  // Link, Tablet, Kopplungslink, Sperre
  p = await open(await ctx(), '#z=' + good.code);
  check(/TV Übungsstadt/.test(await text(p, '#licenseInfo')) && !(await seen(p, '#licenseDlg')) && !(await p.evaluate(() => location.hash)), 'Link schaltet mit einem Tipp frei'); await shot(p, 'freigeschaltet');
  p = await open(await ctx(), '#z=' + foreign.code); check(await seen(p, '#licenseDlg') && /ungültig/.test(await text(p, '#licenseStatus')), 'Ungültiger Link wird erklärt');
  await p.click('#licenseX'); check(!(await seen(p, '#licenseDlg')) && await seen(p, '#roleControl'), 'Knopf: ✕ schließt den Code-Dialog');
  await p.evaluate((c) => { location.hash = '#z=' + c; }, good.code); await p.waitForTimeout(200); check(/TV Übungsstadt/.test(await text(p, '#licenseInfo')), 'Link in der schon offenen App schaltet frei');
  await p.click('#privacyLink'); await p.click('#wipeBtn'); await p.click('#wipeBtn'); await p.waitForTimeout(400);
  check(/wird ein Vereinscode gebraucht/.test(await text(p, '#licenseInfo')), 'Knopf: Gespeicherte Daten löschen entfernt den Code');
  // iPhone: Das Symbol hat einen eigenen Speicher, deshalb wird der Code beim Anlegen mitkopiert
  const ic = await ctx(); await ic.addInitScript(() => { window.__copied = ''; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (x) => { window.__copied = x; } } }); });
  p = await open(ic, '#z=' + good.code); await p.click('#roleControl'); await p.click('#closePairHost'); await p.click('#hostFinish'); await p.waitForTimeout(200); if (await seen(p, '#hostNext')) await p.click('#hostNext');
  await p.click('#iconYes'); check((await p.evaluate(() => __copied)) === good.code && /Vereinscode einfügen/.test(await text(p, '#iconNote')), 'iPhone-Symbol: Code wird kopiert und erklärt'); await shot(p, 'symbol');
  const tab = await open(await ctx(true)); await tab.waitForFunction(() => document.getElementById('offerText').value);
  check(await seen(tab, '#pairDisplay') && !(await seen(tab, '#licenseDlg')), 'Anzeige-Tablet braucht keinen Code');
  p = await open(await ctx(), '#k=' + (await tab.inputValue('#offerText')).split('#k=')[1]);
  check(await seen(p, '#licenseDlg'), 'Handy ohne Code, vom Tablet geöffnet: fragt zuerst nach dem Code');
  await p.fill('#licenseInput', good.code); await p.click('#licenseApply');
  check(await p.waitForFunction(() => document.getElementById('answerText').value, null, { timeout: 9000 }).then(() => true, () => false), 'Danach läuft die Kopplung ohne neuen Scan weiter');
  await tab.click('#dispSolo'); check(await seen(tab, '#licenseDlg') && !(await start(tab)), 'Einzelbetrieb am Tablet braucht einen Code');
  await tab.click('#licenseClose'); check(await seen(tab, '#pairDisplay'), 'Abbrechen lässt die Kopplung am Tablet offen');
  conf.revoked = [good.id];
  p = await phone.newPage(); await p.goto(base); await p.waitForTimeout(300);
  check(await seen(p, '#licenseDlg') && /gesperrt/.test(await text(p, '#licenseStatus')), 'Gesperrter Code gilt nach dem Update nicht mehr');
  check(!errors.length, 'Keine Skriptfehler ' + errors.join(' | '));
  console.log(`\n${passed} bestanden, ${failed} fehlgeschlagen`);
  await browser.close(); server.close(); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
