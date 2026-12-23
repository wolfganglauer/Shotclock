# Shotclock

Basketball-Shotclock im Browser: Tablets zeigen die Uhr, das Handy steuert sie. Adresse: https://wolfganglauer.github.io/Shotclock/

## Einrichten

Voraussetzung: Alle Geräte sind im selben WLAN. Beim ersten Öffnen braucht jedes Gerät Internet, danach nicht mehr.

1. **Tablet:** Adresse öffnen und die Kamera erlauben. Es erscheint ein QR-Code.
2. **Handy:** Den Code mit der Kamera-App scannen. Die Shotclock öffnet sich und zeigt einen eigenen Code.
3. **Handy vor die Kamera des Tablets halten.** Die Verbindung entsteht von selbst.

**Weiteres Tablet:** Am Handy „Weiteres Tablet verbinden“ oder oben „＋ Anzeige“ tippen, nicht die Kamera-App benutzen. Die Tablets heißen automatisch Anzeige 1, 2, 3.

**Nach einem Neustart:** Die Verbindung muss neu aufgebaut werden, mit denselben zwei Scans.

**App-Symbol (freiwillig):** Über das Browser-Menü zum Home-Bildschirm hinzufügen. Das Symbol startet eine eigene Uhr, deshalb die Tablets danach einmal darüber neu verbinden.

## Zugangscodes (Paywall)

**Zurzeit ausgeschaltet:** Solange `publicKey` im Abschnitt `PAYWALL` der `index.html` leer ist, ist die App für alle frei.

Eingeschaltet braucht nur das Gerät, das die Uhr steuert, einen Zugangscode. Anzeige-Tablets brauchen keinen. Der Code wird ohne Internet auf dem Gerät geprüft und hat einen Namen (z. B. den Verein) und ein Ablaufdatum. Eine laufende Uhr wird nie unterbrochen.

1. `tools/zugangscodes.html` auf dem eigenen Rechner per Doppelklick öffnen (Chrome oder Edge) und „Neuen Schlüssel erzeugen“ tippen. Die Schlüsseldatei sicher aufbewahren und sichern. **Sie gehört nie ins Repository:** Wer sie hat, kann gültige Codes ausstellen. Geht sie verloren, brauchen alle neue Codes.
2. Den angezeigten öffentlichen Schlüssel bei `publicKey` eintragen. Ab dann ist die Paywall an.
3. Codes ausstellen: Name und Ablaufdatum eintragen, den Link verschicken. Antippen genügt zum Freischalten. In der App vom Startbildschirm (iPhone) den Code einfügen, weil sie einen eigenen Speicher hat.

**Sperren:** Kennung des Codes bei `revoked` eintragen. Das wirkt auf einem Gerät erst, wenn es das Update geladen hat.

**Grenzen:** Ein Code lässt sich weitergeben, und wer die App-Dateien ändert, kann die Prüfung entfernen. Auch eine verstellte Geräteuhr umgeht das Ablaufdatum.

## Testen

```
npm i --no-save playwright && npx playwright install chromium
node tests/verbinden.test.js
node tests/zugang.test.js
```

`verbinden.test.js` bedient Tablets und Handys in echten Browserfenstern und liest die QR-Codes über eine nachgebildete Kamera. `zugang.test.js` prüft Zugangscodes und das Werkzeug dazu.
