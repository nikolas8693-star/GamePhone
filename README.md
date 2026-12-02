# Gamephone

Emulatore **Game Boy**, **Game Boy Color** e **Game Boy Advance** che gira nel browser, pensato per iPhone (anche modelli datati come iPhone 6 / iOS 12) e installabile sulla schermata Home.

## Funzioni
- Libreria di giochi (.gb, .gbc, .gba, .zip) salvata nel browser
- Salvataggi automatici dentro al gioco, stati salvati (GB/GBC) con anteprima
- Controlli touch piatti (bianchi o neri), colore del corpo personalizzabile
- Comandi spostabili e ridimensionabili (layout separati per verticale e orizzontale)
- Tastiera, controller Bluetooth (i comandi a schermo si nascondono da soli)
- Avanti veloce, palette per Game Boy classico, griglia LCD
- Funziona offline dopo la prima apertura: service worker sui Safari recenti (iOS 11.3+), Application Cache sui più vecchi (iOS 9-11). La versione della cache viene rigenerata da `npm run build`

## Struttura
```
docs/   sito pronto, pubblicato con GitHub Pages
src/    sorgenti: app.html (interfaccia), core.js (emulatore GB/GBC),
        polyfills.js, vendor/gba-core.js (emulatore GBA), mkdemo.py (ROM demo)
```

## Pubblicazione con GitHub Pages
Nel repository: **Settings → Pages → Build and deployment**
- Source: *Deploy from a branch*
- Branch: `main`, cartella `/docs`

Il sito sarà su `https://<tuo-utente>.github.io/gamephone/`.

## Modificare i sorgenti
```
npm install
npm run build
```
Il comando rigenera `docs/index.html` e `docs/gba-core.js` (il codice viene convertito in ES5 per i Safari più vecchi).

## Licenze di terze parti
- Il core GBA è **GBA.js** di Jeffrey Pfau (https://github.com/endrift/gbajs), licenza BSD a 2 clausole: il testo completo è in testa a `src/vendor/gba-core.js`.
- L'emulatore GB/GBC e il gioco demo sono scritti da zero per questo progetto.

Le ROM dei giochi commerciali non sono incluse: vanno aggiunte dall'utente.
