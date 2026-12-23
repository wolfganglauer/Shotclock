# Shotclock

Basketball-Shotclock im Browser: Tablets zeigen die Uhr, das Handy steuert sie. Adresse: https://wolfganglauer.github.io/Shotclock/

## Einrichten

Voraussetzung: Alle Geräte sind im selben WLAN. Beim ersten Öffnen braucht jedes Gerät Internet, danach nicht mehr.

1. **Tablet:** Adresse öffnen und die Kamera erlauben. Es erscheint ein QR-Code.
2. **Handy:** Den Code mit der Kamera-App scannen. Die Shotclock öffnet sich und zeigt einen eigenen Code.
3. **Handy vor die Kamera des Tablets halten.** Die Verbindung entsteht von selbst.
4. **Lautstärke prüfen:** Am Tablet mit den Lautstärketasten auf laut stellen und die Stummschaltung ausschalten. Am Handy „Testton auf allen Geräten“ tippen.

Den Regler „Lautstärke für alle Geräte“ gibt es am Handy unter „Optionen“. Die Lautstärketasten der Geräte kann die App nicht steuern.

**Weiteres Tablet:** Am Handy „Weiteres Tablet verbinden“ oder oben „＋ Anzeige“ tippen, nicht die Kamera-App benutzen. Die Tablets heißen automatisch Anzeige 1, 2, 3.

**Nach einem Neustart:** Die Verbindung muss neu aufgebaut werden, mit denselben zwei Scans.

**App-Symbol (freiwillig):** Über das Browser-Menü zum Home-Bildschirm hinzufügen. Das Symbol startet eine eigene Uhr, deshalb die Tablets danach einmal darüber neu verbinden.

## Unterstützung über PayPal

Die App ist für alle frei. Steht in der `index.html` bei `DONATE_URL` ein PayPal-Link, bitten Startseite und Einstellungen um freiwillige Unterstützung. Ohne Link ist davon nichts zu sehen.

## Testen

```
npm i --no-save playwright && npx playwright install chromium
node tests/verbinden.test.js
node tests/unterstuetzen.test.js
node tests/lautstaerke.test.js
```

`verbinden.test.js` bedient Tablets und Handys in echten Browserfenstern und liest die QR-Codes über eine nachgebildete Kamera. `unterstuetzen.test.js` prüft die PayPal-Bitte, `lautstaerke.test.js` den Lautstärkeregler und die Testtöne.
