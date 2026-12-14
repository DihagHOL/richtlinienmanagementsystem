/**
 * Prozesse per Link: Die Adresszeile zeigt den offenen Prozess der Landkarte
 * oder das offene Modell. So lässt sich die Adresse kopieren und verschicken
 * wie jeder andere Link. Beim Schließen und beim Wechsel des Reiters wird sie
 * wieder blank, sonst öffnete ein Neuladen den Prozess noch einmal.
 */
import fs from 'fs';
import vm from 'vm';
import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };
const lies = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').split('\r\n').join('\n');

/** Eine Funktion samt Rumpf aus dem Quelltext schneiden (Klammern zählen). */
function funktion(src, name) {
  const start = src.search(new RegExp(`(async )?function ${name}\\(`));
  if (start < 0) return '';
  let i = src.indexOf('{', src.indexOf(')', start)), tiefe = 0;
  for (; i < src.length; i++) {
    if (src[i] === '{') tiefe++;
    else if (src[i] === '}' && --tiefe === 0) return src.slice(start, i + 1);
  }
  return '';
}

const app = lies('js/app.js');
const lk = lies('js/landkarte.js');
const proc = lies('js/prozesse.js');

console.log('\nAdresszeile setzen und zurücksetzen');
const gesetzt = [];
const ctx = {
  location: { pathname: '/', search: '', origin: 'https://rms.example' },
  history: { state: null, replaceState(s, t, ziel) { gesetzt.push(ziel); const q = ziel.indexOf('?'); ctx.location.search = q < 0 ? '' : ziel.slice(q); } },
};
vm.createContext(ctx);
vm.runInContext([funktion(app, 'adresseZeigen'), funktion(app, 'adresseZuruecksetzen'),
  funktion(lk, 'lkLinkSuche'), funktion(lk, 'lkLinkFuer'), funktion(proc, 'procLinkSuche'), funktion(proc, 'procLinkFuer')].join('\n'), ctx);

ok(ctx.lkLinkSuche('KONZERN', 'rechnungspruefung') === '?ansicht=prozesse&prozess=KONZERN:rechnungspruefung', 'Link auf einen Prozess: ?ansicht=prozesse&prozess=WERK:KACHEL');
ok(ctx.lkLinkFuer('SHB', 'a b') === 'https://rms.example/?ansicht=prozesse&prozess=SHB:a%20b', 'voller Link mit Adresse, Kennung kodiert');
ok(ctx.procLinkFuer('01ABC') === 'https://rms.example/?ansicht=prozesse&modell=01ABC', 'Link auf ein Modell: ?modell=<Kennung>');

ctx.adresseZeigen(ctx.lkLinkSuche('KONZERN', 'faktura'));
ok(ctx.location.search === '?ansicht=prozesse&prozess=KONZERN:faktura', 'Prozess offen: Adresszeile zeigt ihn');
const vorher = gesetzt.length;
ctx.adresseZeigen(ctx.lkLinkSuche('KONZERN', 'faktura'));
ok(gesetzt.length === vorher, 'gleiche Adresse: kein zweiter Aufruf');
ctx.adresseZuruecksetzen();
ok(ctx.location.search === '', 'geschlossen: blanke Adresse');

ctx.adresseZeigen('?ansicht=wissen&beitrag=x');
const n = gesetzt.length;
ctx.adresseZuruecksetzen();
ok(gesetzt.length === n && ctx.location.search === '?ansicht=wissen&beitrag=x', 'andere Links bleiben stehen (nur Prozess und Modell werden zurückgesetzt)');
ctx.adresseZeigen(ctx.procLinkSuche('m-1'));
ctx.adresseZuruecksetzen();
ok(ctx.location.search === '', 'Modell geschlossen: blanke Adresse');

console.log('\nWo die Adresse gesetzt und zurückgesetzt wird');
ok(/adresseZeigen\(lkLinkSuche\(_lkWerk, k\.id\)\)/.test(funktion(lk, 'lkKachelOeffnen')), 'Kachel öffnen setzt die Adresse');
ok(/adresseZeigen\(procLinkSuche\(itemId\)\)/.test(funktion(proc, 'openProcessAnsicht')), 'Modell öffnen setzt die Adresse');
ok(/procLinkKopieren\(/.test(funktion(proc, 'openProcessAnsicht')), 'Modellansicht hat einen Knopf „🔗 Link“');
ok(/adresseZuruecksetzen\(\)/.test(funktion(app, 'closeModal')), 'Fenster schließen setzt zurück');
ok(/adresseZuruecksetzen\(\)/.test(funktion(app, 'switchView')), 'Reiterwechsel setzt zurück');
ok(/linkKopieren\(url/.test(funktion(lk, 'lkLinkKopieren')), 'Knopf „🔗 Link“ der Kachel nutzt dieselbe Kopierfunktion');

console.log('\nDeep-Link beim Start');
ok(/\(richtlinie\|ansicht\|konzept\|prozess\|modell\)=/.test(app), 'Prozess- und Modell-Links überstehen die Anmeldung (sessionStorage)');
ok(/params\.get\('karte'\) === 'gesamt' \? '' : params\.get\('prozess'\)/.test(funktion(app, 'applyDeepLinkOrDefault')),
  'Link auf die Gesamtkarte (karte=gesamt&prozess=…) landet nicht in der Landkarte');

console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen`);
if (fail) process.exit(1);
