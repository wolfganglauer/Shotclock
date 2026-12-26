// Liefert die App ohne Vereinscode aus: Diese Tests prüfen die Abläufe, den Code selbst prüft vereinscode.test.js.
module.exports = (html) => html.toString().replace(/publicKey: '[^']*'/, "publicKey: ''");
