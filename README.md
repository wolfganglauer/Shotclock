# Shotclock

Basketball-Shotclock im Browser: Tablets zeigen die Uhr, das Handy steuert sie. Adresse: https://wolfganglauer.github.io/Shotclock/

## Einrichten

Voraussetzung: Alle Geräte sind im selben WLAN. Beim ersten Öffnen braucht jedes Gerät Internet, danach nicht mehr.

1. **Tablet:** Adresse öffnen und die Kamera erlauben. Es erscheint ein QR-Code.
2. **Handy:** Den Code mit der Kamera-App scannen. Die Shotclock öffnet sich und zeigt einen eigenen Code.
3. **Handy vor die Kamera des Tablets halten.** Die Verbindung entsteht von selbst.
4. **Ton prüfen:** Das Tablet zeigt groß in der Mitte, was zu tun ist: laut stellen und tippen. Das Handy zeigt, ob es erledigt ist.
5. **„2. Anzeige hinzufügen?“** Bei Ja beginnt derselbe Ablauf für das nächste Tablet, bei Nein geht es zur Uhr.
6. **Falsche Rolle:** Zeigt das Tablet keinen QR-Code, dort „Dieses Gerät ist das Tablet: QR-Code zeigen“ tippen. In den Optionen geht es auch über „Rolle wechseln“.

**App-Symbol (freiwillig):** Am Ende fragen Handy und Tablet je einmal „Shotclock auf dem Home-Bildschirm speichern?“. Auf Android legt Chrome das Symbol nach „Ja“ und einer Bestätigung selbst an. Auf iPhone und iPad erlaubt Apple das keiner Webseite, dort zeigt „Ja“ die Schritte. Danach sofort zur Shotclock zurückkehren, sonst kann die Verbindung abreißen. Das Symbol ist immer die gelbe 24 im gelben Kreis. Zeigt die Vorschau einen Buchstaben, konnte das Gerät das Bild nicht laden: abbrechen, Seite neu laden, noch einmal versuchen. Ein schon angelegtes falsches Symbol löschen und neu anlegen, danach die Geräte neu verbinden.

Fehlt auf einem Gerät die neueste Version, steht beim Verbinden oben „Neue Version laden“. Beide Geräte brauchen dieselbe Version. Bei jeder Änderung `V` in `sw.js` und `APP_V` in `index.html` gemeinsam erhöhen.

Den Regler „Lautstärke für alle Geräte“ gibt es am Handy unter „Optionen“. Die Lautstärketasten der Geräte kann die App nicht steuern.

**Weiteres Tablet:** Am Handy „Weiteres Tablet verbinden“ oder oben „＋ Anzeige“ tippen, nicht die Kamera-App benutzen. Die Tablets heißen automatisch Anzeige 1, 2, 3.

**Nach einem Neustart:** Der geführte Start beginnt von selbst, mit denselben zwei Scans.

**App-Symbol (freiwillig):** Über das Browser-Menü zum Home-Bildschirm hinzufügen. Das Symbol startet eine eigene Uhr, deshalb die Tablets danach einmal darüber neu verbinden.

## Unterstützung über PayPal

Die App ist für alle frei. Steht in der `index.html` bei `DONATE_URL` ein PayPal-Link, bitten Startseite und Einstellungen um freiwillige Unterstützung. Beim Scannen des ersten Tablets steht ein kleiner Hinweis, und am Steuergerät bleibt unten ein kleiner Link. Läuft die Uhr, öffnet erst der zweite Tipp PayPal. Ohne Link ist davon nichts zu sehen.

## Testen

```
npm i --no-save playwright && npx playwright install chromium
node tests/verbinden.test.js
node tests/unterstuetzen.test.js
node tests/lautstaerke.test.js
node tests/start.test.js
node tests/status.test.js
node tests/rolle.test.js
node tests/symbol.test.js
```

`verbinden.test.js` bedient Tablets und Handys in echten Browserfenstern und liest die QR-Codes über eine nachgebildete Kamera. `unterstuetzen.test.js` prüft die PayPal-Bitte, `lautstaerke.test.js` den Lautstärkeregler und die Testtöne, `start.test.js` den geführten Start und das Laden neuer Versionen, `status.test.js` die Schrittleiste und den Status jedes Einrichtungsschritts, `rolle.test.js` Rollenwahl und Auswege aus den Dialogen, `symbol.test.js` das App-Symbol, auch ohne Netz.
