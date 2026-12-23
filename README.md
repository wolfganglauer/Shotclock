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

## Testen

```
npm i --no-save playwright && npx playwright install chromium
node tests/verbinden.test.js
```

Der Test bedient Tablets und Handys in echten Browserfenstern und liest die QR-Codes über eine nachgebildete Kamera.
