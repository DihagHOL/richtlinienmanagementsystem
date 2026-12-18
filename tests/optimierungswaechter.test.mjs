/**
 * Optimierungswächter (js/optimierungswaechter.js): Was meldet er, was nicht, und in welcher Reihenfolge?
 */
import fs from 'fs';
import vm from 'vm';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { jsArg } = require('../js/util.js');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };
const lies = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').split('\r\n').join('\n');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const ctx = { console, JSON, Date, Array, Object, String, Math, Set, Map, Promise, Number, RegExp, encodeURIComponent, esc, jsArg,
  document: { getElementById: () => null, querySelectorAll: () => [], querySelector: () => null, addEventListener() {} },
  localStorage: { getItem: () => null, setItem() {} }, State: { policies: [] } };
ctx.window = ctx; ctx.globalThis = ctx; ctx.module = undefined;
vm.createContext(ctx);
for (const f of ['util', 'prozessschema', 'prozessmodell', 'prozesse', 'prozessboard', 'optimierungswaechter']) vm.runInContext(lies(`js/${f}.js`), ctx);
const run = (s) => vm.runInContext(s, ctx);
run('var HEUTE = new Date(2026, 11, 18)');
const texte = (s) => run(s).map(f => f.text).join(' | ');

console.log('Ablauf');
ok(texte('owAblaufFunde({ a: 8, s: 4, h: 0, u: 5, n: 0 })') === '', 'Fünf Übergaben und viel Automatik: nichts zu melden');
ok(texte('owAblaufFunde({ a: 8, s: 4, h: 0, u: 6, n: 0 })') === '6 Übergaben zwischen Rollen', 'Ab sechs Übergaben');
ok(texte('owAblaufFunde({ a: 5, s: 0, h: 1, u: 0, n: 0 })') === '1 Handgriff ohne System, ohne Nachweis | Keine von 5 Aufgaben läuft automatisch', 'Handgriff und fehlende Automatik');
ok(texte('owAblaufFunde({ a: 10, s: 1, h: 0, u: 0, n: 0 })') === '' && texte('owAblaufFunde({ a: 11, s: 1, h: 0, u: 0, n: 0 })') === 'Nur 1 von 11 Aufgaben automatisch', 'Die Grenze liegt bei zehn Prozent');
ok(texte('owAblaufFunde({ a: 4, s: 0, h: 0, u: 0, n: 0 })') === '', 'Kleine Abläufe brauchen keine Automatik');
ok(texte('owAblaufFunde({ a: 4, s: 1, h: 0, u: 0, n: 2 })') === '2 Elemente sind nicht verbunden' && run('owAblaufFunde(null)').length === 0, 'Lose Elemente; ein ungelesenes Modell wird nicht beurteilt');

console.log('Kennzahlen');
const kpi = (k) => texte(`owKennzahlFunde([Object.assign({ name: 'Durchlauf', ziel: '3', richtung: 'niedrig', einheit: 'Tage', ist: '', stand: '' }, ${JSON.stringify(k)})], HEUTE)`);
ok(kpi({}) === 'Noch nicht gemessen: Durchlauf' && kpi({ ziel: '' }) === 'Zielwert offen: Durchlauf | Noch nicht gemessen: Durchlauf', 'Ohne Messung, ohne Ziel');
ok(kpi({ ist: '2', stand: '2026-12-01' }) === '', 'Ziel erreicht und frisch gemessen: still');
ok(/^Ziel verfehlt: /.test(kpi({ ist: '5', stand: '2026-12-01' })), 'Ziel verfehlt, nach der Richtung');
ok(/Messung älter als drei Monate: Durchlauf \(01\.09\.2026\)/.test(kpi({ ist: '2', stand: '2026-09-01' })) && kpi({ ist: '2' }) === 'Messung ohne Datum: Durchlauf', 'Alte Messung, Messung ohne Datum');

console.log('Termine und Stillstand');
const termin = (e, g) => texte(`owTerminFunde(${JSON.stringify(Object.assign({ pruefung: {}, status: 'ausgerollt' }, e))}, '${g || ''}', HEUTE)`);
ok(termin({ pruefung: { stufe: 'ueberfaellig', tage: -1 } }) === 'Überprüfung seit 1 Tag überfällig' && termin({ pruefung: { stufe: 'fehlt' } }) === 'Überprüfungstermin fehlt', 'Überfällig und ohne Termin');
ok(termin({ pruefung: { stufe: 'ueberfaellig', tage: -9, ueber: { name: 'Haupt' } } }) === '', 'Wer über seinen Hauptprozess geprüft wird, meldet nicht doppelt');
ok(/^Seit \d+ Tagen ohne Änderung in der Phase „SOLL-Konzept"/.test(termin({ status: 'soll' }, '2026-06-01T08:00:00Z')) && termin({ status: 'soll' }, '2026-12-01') === '' && termin({ status: 'ausgerollt' }, '2026-01-01') === '',
  'Stillstand nur in einer Phase, in der gearbeitet wird');
ok(/Ende des POC überschritten/.test(termin({ status: 'poc', poc: { werke: ['SHB'], ende: '2026-11-30', ergebnis: '' } })), 'POC über sein Ende hinaus ohne Ergebnis');

console.log('Alle Prozesse');
const bausteine = run(`PZ_BAUSTEINE.length`);
const karte = { karten: {
  KONZERN: { kacheln: [
    { id: 'k-kette', name: 'Procure to Pay', art: 'kette', verweise: [{ art: 'unterprozess', ziel: 'KONZERN:k-rechnung' }], kennzahlen: [{ name: 'Skonto', ziel: '95', richtung: 'hoch' }] },
    { id: 'k-rechnung', nr: 12, name: 'Rechnungseingang', prioritaet: 'hoch', kennzahlen: [{ name: 'Durchlauf', ziel: '3', richtung: 'niedrig' }] },
    { id: 'k-fokus', name: 'Investition', prioritaet: 'hoch' },
    { id: 'k-bedarf', nr: 13, name: 'Bedarfsanfrage', prioritaet: 'hoch', kennzahlen: [{ name: 'Geprüft binnen 48 h' }], prozesse: [{ id: 'M4' }, { id: 'M5' }] },
  ] },
  SHB: { kacheln: [{ id: 's-rechnung', name: 'Rechnungseingang' }, { id: 's-ruhig', name: 'Kantine' }] },
} };
ctx.__d = karte;
run(`var kachelVon = (w, id) => ({ werk: w, kachel: __d.karten[w].kacheln.find(k => k.id === id) });
var modelle = [
  { itemId: 'M1', title: 'Besuch anmelden', ordner: 'KONZERN', pm: { status: 'poc', naechsteUeberpruefung: '2027-01-30', konzept: { ziel: 'x', schritte: [{ art: 'entfaellt', el: 'a', name: 'b' }] } }, kacheln: [] },
  { itemId: 'M2', title: 'Alt', ordner: 'KONZERN', pm: { status: 'eol' }, kacheln: [] },
  { itemId: 'M3', title: 'Regelwerk freigeben (RMS)', ordner: 'KONZERN', pm: {}, kacheln: [] },
  { itemId: 'M4', title: 'Bedarf melden', ordner: 'KONZERN', pm: {}, kacheln: [kachelVon('KONZERN', 'k-bedarf')] },
  { itemId: 'M5', title: 'Bedarf freigeben', ordner: 'KONZERN', pm: {}, kacheln: [kachelVon('KONZERN', 'k-bedarf')] }];
var ketten = pzKetten(__d.karten.KONZERN.kacheln);
var treffer = owPruefen(pzEintraege(__d, null, HEUTE, modelle), { heute: HEUTE,
  ablaufVon: (id) => ({ M1: { a: 9, s: 3, h: 0, u: 9, n: 0 }, M2: { a: 9, s: 0, h: 3, u: 9, n: 9 }, M3: { a: 9, s: 5, h: 0, u: 7, n: 0 }, M4: { a: 9, s: 5, h: 1, u: 2, n: 0 }, M5: { a: 9, s: 5, h: 0, u: 8, n: 0 } })[id],
  geaendertVon: () => '2026-12-01', ketteVon: (w, id) => (w === 'KONZERN' ? ketten.ketteVon.get(id) : null), ketten: ketten.ketten.map(kachel => ({ werk: 'KONZERN', kachel })) })`);
const t = run('treffer');
const von = (name, werk) => t.find(x => x.name === name && (!werk || x.werk === werk));
const fokus = t.filter(x => x.fokus).length;
ok(fokus > 1 && t.slice(0, fokus).every(x => x.fokus), 'Der Fokus steht zuerst');
ok(!von('Alt') && !von('Kantine'), 'Abgelöste IST-Modelle und Unauffälliges fehlen');
ok(von('Besuch anmelden').konzept === true && von('Besuch anmelden').funde.some(f => f.text === '9 Übergaben zwischen Rollen'), 'Am Modell steht, ob schon ein Konzept in Arbeit ist');
const inv = von('Investition').funde.map(f => f.text).join(' | ');
ok(/Standardisierung offen/.test(inv) && /Prozesseigner offen/.test(inv) && /Ablauf noch nicht modelliert/.test(inv) && /Kennzahl offen, weder am Prozess noch an der Kette/.test(inv) && bausteine === 7, 'Im Fokus nennt er, was fehlt');
ok(!/Kennzahl offen/.test(von('Rechnungseingang', 'KONZERN').funde.map(f => f.text).join()) && von('Rechnungseingang', 'KONZERN').kette === 'Procure to Pay', 'Eine Kennzahl an der Kachel oder der Kette genügt');
ok(!von('Rechnungseingang', 'SHB') || !von('Rechnungseingang', 'SHB').funde.some(f => /gemessen/.test(f.text)), 'Ein Werk, das die Ziele des Konzerns nur erbt, mahnt er nicht');
ok(von('Procure to Pay').art === 'kette' && /Noch nicht gemessen: Skonto/.test(von('Procure to Pay').funde[0].text), 'Kennzahlen der Ketten zählen mit');
ok(von('Regelwerk freigeben (RMS)').rms === true, 'Die Prozesse des RMS sind gekennzeichnet');

const bedarf = t.filter(x => x.kachelId === 'k-bedarf');
ok(bedarf.length === 3 && bedarf.filter(x => x.funde.some(f => /Zielwert offen/.test(f.text))).map(x => x.art).join() === 'kachel' && bedarf.filter(x => x.funde.some(f => f.gruppe === 'fokus')).length === 1,
  'Kennzahl und Standardisierung meldet er einmal an der Kachel, nicht an jedem ihrer Modelle');
ok(bedarf.filter(x => x.art === 'modell').every(x => x.funde.every(f => f.gruppe === 'ablauf')) && bedarf.every(x => x.fokus), 'Am Modell bleibt, was am Modell steht');

console.log('Board-Mappe');
const mappe = run(`owFuerMappe(treffer, 'KONZERN')`);
ok(mappe.some(x => x.name === 'Besuch anmelden') && !mappe.some(x => x.rms) && mappe.every(x => x.funde.every(f => f.gruppe !== 'fokus')), 'Ohne RMS-Prozesse und ohne das, was dort schon eigene Abschnitte hat');
const daten = run(`pbmDaten(__d, 'KONZERN', { heute: HEUTE, waechter: owFuerMappe(treffer, 'KONZERN') })`);
ok(daten.waechter.some(x => x.name === 'Besuch anmelden' && x.kachel === false && x.teile[0].modell === 'M1') && daten.waechter.some(x => x.name === 'Rechnungseingang' && x.kachel === true && x.kette === 'Procure to Pay'),
  'Was eine Kachel hat, bekommt ein Feld für den Beschluss, ein loses Modell nicht');
ok(daten.waechter.filter(x => x.id === 'k-bedarf').length === 1 && daten.waechter.find(x => x.id === 'k-bedarf').teile.length === 3, 'Mehrere Modelle einer Kachel: ein Punkt, ein Beschluss');
ok(run(`pbmDaten(__d, 'KONZERN', { heute: HEUTE })`).waechter.length === 0, 'Ohne Wächter bleibt die Mappe, wie sie war');

console.log('Einbindung');
const pz = lies('js/prozesse.js'), q = lies('js/optimierungswaechter.js');
ok(/knopf\('waechter', '🔎 Wächter'/.test(pz) && /_prozModus === 'waechter' && typeof initOptimierungswaechter === 'function'/.test(pz) && /'backlog', 'waechter', 'liste'\]\.includes\(pm\)/.test(lies('js/app.js')), 'Eigene Ansicht, auch per Link');
ok(!/spSendMail|sendMail|spSave/.test(q), 'Er verschickt nichts und speichert nichts');

console.log(`\n${fail ? '✗' : '✓'} ${pass} grün, ${fail} rot`);
process.exit(fail ? 1 : 0);
