/**
 * Landkarte aufbauen vorerst nur für Admins.
 *
 * C-Level-Bericht, Vorlagen, Bereiche, neue Prozesse und das Übernehmen einer
 * Karte stehen vorerst nur Admins offen. Wer sonst „Prozesse“ schreiben darf,
 * bearbeitet weiter die vorhandenen Kacheln, legt aber nichts Neues an.
 * Geprüft wird an den Funktionen selbst (kein Dialog ohne Admin) und an den
 * Knöpfen in der Leiste, in der leeren Karte und am Baum.
 */
import fs from 'fs';
import vm from 'vm';
import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };
const lies = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').split('\r\n').join('\n');

let modal = '', admin = false;
const ctx = {
  console, JSON, Date, Array, Object, String, Math, Set, Map, Promise,
  esc: (s) => String(s ?? ''),
  document: { getElementById: () => null, querySelectorAll: () => [], querySelector: () => null },
  toast: () => {}, openModal: (h) => { modal = h; }, closeModal: () => {}, canWriteTab: () => true,
  isCurrentUserAdmin: () => admin,
  STANDORTE: ['AAA', 'BBB'],
};
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(lies('js/util.js'), ctx);
vm.runInContext(lies('js/landkarte.js'), ctx);
const run = (s) => vm.runInContext(s, ctx);
run(`_lkDaten = { karten: { AAA: { baender: [{ key: 'kern', titel: 'Kern' }], kacheln: [{ id: 'a', band: 'kern', name: 'A' }] } }, historie: [] }; _lkWerk = 'AAA';`);

console.log('Ohne Admin');
ok(run('lkNurAdmin()') === false, 'lkNurAdmin folgt isCurrentUserAdmin');
for (const f of ['lkKachelNeu()', "lkBandDialog('')", "lkBandDialog('kern')", 'lkVorlageDialog()']) {
  modal = ''; run(f);
  ok(modal === '', `${f} öffnet keinen Dialog`);
}
run(`_lkWerk = 'BBB';`);
const leer = run('_lkLeerHtml(true, ["AAA"])');
ok(!/lkVorlageDialog|lkKachelNeu|lkUebernehmenDialog/.test(leer) && /vorerst nur Admins/.test(leer), 'Leere Karte: keine Knöpfe zum Anlegen, Hinweis auf Admins');
ok(/Schreibrecht/.test(run('_lkLeerHtml(false, ["AAA"])')), 'Ohne Schreibrecht bleibt der alte Hinweis');

console.log('Mit Admin');
admin = true;
ok(run('lkNurAdmin()') === true, 'Admin darf');
modal = ''; run('lkKachelNeu()'); ok(modal !== '', 'lkKachelNeu öffnet den Dialog');
modal = ''; run(`_lkWerk = 'AAA'; lkBandDialog('kern')`); ok(modal !== '', 'lkBandDialog öffnet den Dialog');
run(`_lkWerk = 'BBB';`);
ok(/lkVorlageDialog\(\)/.test(run('_lkLeerHtml(true, ["AAA"])')), 'Leere Karte: Admin sieht die Vorlage');

console.log('Knöpfe');
const lk = lies('js/landkarte.js');
ok(/typeof lkBerichtOeffnen === 'function' && lkNurAdmin\(\) \?/.test(lk), 'C-Level-Bericht nur mit Admin');
ok((lk.match(/\$\{schreiben && lkNurAdmin\(\) \? `<button class="btn btn-outline btn-sm" onclick="(lkVorlageDialog\(\)|lkBandDialog\(''\)|lkKachelNeu\(\))"/g) || []).length === 3,
  'Vorlage, + Bereich und + Prozess nur mit Admin');
ok(/const titel = schreiben && lkNurAdmin\(\)/.test(lk), 'Den Bereichsbalken öffnen nur Admins');
ok(/function lkUebernehmenDialog\(\) \{\n  if \(!lkDarfSchreiben\(\) \|\| !lkNurAdmin\(\)\) return;/.test(lk), 'Übernehmen nur mit Admin');
ok(/if \(typeof lkNurAdmin === 'function' && !lkNurAdmin\(\)\) return;/.test(lies('js/landkartebericht.js')), 'Der Bericht selbst prüft auf Admin');
ok(/\(n\.art === 'werk' \|\| n\.art === 'band'\) && typeof lkNurAdmin === 'function' && !lkNurAdmin\(\)\) return '';/.test(lies('js/mindmapbaum.js')),
  'Im Baum fehlt das „+“ für neue Prozesse ohne Admin');

console.log(`\n${fail ? '✗' : '✓'} ${pass} grün, ${fail} rot`);
process.exit(fail ? 1 : 0);
