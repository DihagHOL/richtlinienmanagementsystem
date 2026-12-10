/**
 * Prozess-Board: Fokus, Board-Mappe, Geltungsbereich je Kette, Kennzahl je Kette.
 *
 *   • Fokus heißt Priorität hoch. pzFokusOffen sagt, was einem Fokus-Prozess
 *     fehlt; die Kennzahl der Kette zählt mit.
 *   • Die Board-Mappe (js/prozessboard.js) sammelt die Punkte einer Sitzung,
 *     Beschlüsse landen an der Kachel, die Sitzung an der Karte.
 *   • Der Geltungsbereich lässt sich für alle Prozesse einer Kette festlegen
 *     und an der Kachel bestätigen, ohne ihn zu ändern.
 *   • Der C-Level-Bericht nennt Fokus und Kennzahl je Kette.
 */
import fs from 'fs';
import vm from 'vm';
import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };
const lies = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').split('\r\n').join('\n');

let modal = '';
const ctx = {
  console, JSON, Date, Array, Object, String, Math, Set, Map, Promise, Number, RegExp,
  esc: (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])),
  document: { getElementById: () => null, querySelectorAll: () => [], querySelector: () => null },
  toast: () => {}, openModal: (h) => { modal = h; }, closeModal: () => {}, canWriteTab: () => true,
  isCurrentUserAdmin: () => true,
  STANDORTE: ['AAA', 'BBB'],
};
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
['js/util.js', 'js/prozessmodell.js', 'js/landkarte.js', 'js/landkartebericht.js', 'js/prozessboard.js'].forEach(f => vm.runInContext(lies(f), ctx));
const run = (s) => vm.runInContext(s, ctx);

/* Eine Konzernkarte: zwei Ketten, eine mit Kennzahl. In K1 hängen A (Fokus) und
   darunter A1, in K2 B (Fokus, Geltung offen) und C (Bausteine angefangen). */
const D = {
  karten: { KONZERN: {
    baender: [{ key: 'kern', titel: 'Kern' }],
    kacheln: [
      { id: 'k1', nr: 1, art: 'kette', band: 'kern', name: 'Kette Eins', kennzahlen: [{ name: 'Durchlaufzeit', einheit: 'Tage', richtung: 'min', ziel: '10' }],
        verweise: [{ ziel: 'a', art: 'unterprozess' }] },
      { id: 'k2', nr: 2, art: 'kette', band: 'kern', name: 'Kette Zwei', verweise: [{ ziel: 'KONZERN:b', art: 'unterprozess' }, { ziel: 'c', art: 'unterprozess' }] },
      { id: 'a', nr: 3, band: 'kern', name: 'Rechnung <A>', prioritaet: 'hoch', standardisierung: 'rahmen,bausteine=eeeerrl', prozesseigner: 'x@y',
        prozesse: ['m1'], naechsteUeberpruefung: '2026-12-01', status: 'freigegeben', verweise: [{ ziel: 'a1', art: 'unterprozess' }],
        beschluesse: [{ datum: '2026-11-01', text: 'Alt', von: '' }] },
      { id: 'a1', nr: 4, band: 'kern', name: 'Teil A1', offen: ['geltung'], geltung: ['ALLE'] },
      { id: 'b', nr: 5, band: 'kern', name: 'Bestellung', prioritaet: 'hoch', offen: ['geltung'], geltung: ['ALLE'] },
      { id: 'c', nr: 6, band: 'kern', name: 'Wareneingang', standardisierung: 'bausteine=ee-----', naechsteUeberpruefung: '2026-12-20' },
      { id: 'd', nr: 7, band: 'kern', name: 'Lose', offen: ['geltung'], geltung: ['ALLE'] },
    ] } },
  historie: [
    { datum: '2026-11-01T10:00:00Z', name: 'Jemand', werk: 'KONZERN', was: 'früher' },
    { datum: '2026-12-05T10:00:00Z', name: 'Jemand', werk: 'KONZERN', was: 'Bausteine gesetzt' },
    { datum: '2026-12-06T10:00:00Z', name: 'Jemand', werk: 'SHB', was: 'andere Karte' },
  ],
};
ctx.__d = D;
const heute = 'new Date(2026, 11, 10)';

console.log('Fokus');
ok(run(`pzIstFokus({ prioritaet: 'hoch' }) && pzIstFokus({ prio: 'hoch' }) && !pzIstFokus({ prioritaet: 'mittel' })`), 'Fokus heißt Priorität hoch, an Kachel und Eintrag');
const offenA = run(`pzFokusOffen(__d, 'KONZERN', __d.karten.KONZERN.kacheln[2], __d.karten.KONZERN.kacheln[0], ${heute}).map(x => x.key).join()`);
ok(offenA === 'termin', `A: alles da außer dem Termin, die Kennzahl der Kette zählt (${offenA})`);
const offenB = run(`pzFokusOffen(__d, 'KONZERN', __d.karten.KONZERN.kacheln[4], __d.karten.KONZERN.kacheln[1], ${heute}).map(x => x.key).join()`);
ok(offenB === 'standard,geltung,eigner,modell,kennzahl', `B: Standardisierung, Geltung, Eigner, Modell, Kennzahl offen (${offenB})`);

console.log('Board-Mappe');
const m = run(`pbmDaten(__d, 'KONZERN', { heute: ${heute} })`);
ok(m.seit === '2026-11-12' && m.letzte === '', `Ohne Sitzung: Änderungen der letzten vier Wochen (${m.seit})`);
ok(m.fokus.map(x => x.id).join() === 'a,b' && m.fokus[0].kette === 'Kette Eins' && m.fokus[1].kette === 'Kette Zwei', 'Fokus mit seiner Kette');
ok(m.fokus[0].beschluss && m.fokus[0].beschluss.text === 'Alt', 'Der letzte Beschluss steht dabei');
ok(m.faellig.map(x => x.id + ':' + x.stufe).join() === 'a:ueberfaellig,c:bald', `Überprüfungen: überfällig vor bald (${m.faellig.map(x => x.id + ':' + x.stufe).join()})`);
ok(m.kettenOhneKpi.map(x => x.id).join() === 'k2' && m.kettenOhneKpi[0].prozesse === 2 && m.zahlen.kettenMitKpi === 1, 'Kette ohne Kennzahl, mit Zahl ihrer Prozesse');
ok(JSON.stringify(m.geltung.map(x => [x.id, x.offen, x.gesamt])) === '[["k1",1,2],["k2",1,2]]' && m.geltungOhneKette === 1, 'Geltung offen je Kette, auch tiefer liegend, und ohne Kette');
ok(m.angefangen.map(x => x.id + ':' + x.gesetzt).join() === 'c:2', 'Angefangene Bausteine außerhalb des Fokus');
ok(m.zahlen.ruhen === 3 && m.zahlen.fokus === 2 && m.zahlen.geltungOffen === 3, `Ruhen: identifiziert und nicht im Fokus (${m.zahlen.ruhen})`);
ok(m.aenderungen.map(x => x.was).join('|') === 'Bausteine gesetzt', 'Änderungen seit dem Stichtag, nur dieser Karte');

const html = run(`pbmDruckHtml(pbmDaten(__d, 'KONZERN', { heute: ${heute} }), { werkLabel: 'Konzern', entwurf: { 'fokus:b': 'Bis Januar <klären>' } })`);
ok(/Rechnung &lt;A&gt;/.test(html) && /Bis Januar &lt;klären&gt;/.test(html), 'Druck: Namen und Entwürfe maskiert');
ok((html.match(/class="beschluss"/g) || []).length === 6, 'Druck: unter jedem Punkt eine Zeile für den Beschluss');
ok(/1\. Fokus/.test(html) && /2\. Überprüfungen/.test(html) && /3\. Kennzahl je Kette/.test(html) && /4\. Geltungsbereich/.test(html) && /5\. Standardisierung angefangen/.test(html) && /6\. Seit 12\.11\.2026 geändert/.test(html),
  'Druck: sechs Abschnitte');
ok(!/[–—]/.test(html.replace(/<style>[\s\S]*?<\/style>/, '')), 'Druck: ohne Gedankenstriche');

console.log('Beschlüsse und Sitzung');
const karte = JSON.parse(JSON.stringify(D.karten.KONZERN));
ctx.__k = karte;
const n = run(`pbmBeschluesseUebernehmen(__k, { 'fokus:b': '  Bausteine   bis Januar ', 'kpi:k2': 'Durchlaufzeit messen', 'fokus:x': 'unbekannt', 'faellig:a': '' }, '2026-12-10', 'ich')`);
ok(n === 2 && karte.kacheln[4].beschluesse[0].text === 'Bausteine bis Januar' && karte.kacheln[1].beschluesse[0].datum === '2026-12-10', 'Zwei Beschlüsse an ihren Kacheln, Leerzeichen bereinigt');
ok(JSON.stringify(karte.board) === '{"sitzungen":["2026-12-10"]}', 'Die Sitzung steht an der Karte');
run(`pbmBeschluesseUebernehmen(__k, {}, '2026-12-10', 'ich')`);
ok(karte.board.sitzungen.length === 1, 'Dieselbe Sitzung nur einmal');
ctx.__d2 = Object.assign({}, D, { karten: { KONZERN: karte } });
ok(run(`pbmDaten(__d2, 'KONZERN', { heute: new Date(2026, 11, 20) }).seit`) === '2026-12-10', 'Danach zählt die Mappe ab der letzten Sitzung');
run(`for (let i = 0; i < 25; i++) pbmBeschluesseUebernehmen(__k, { 'fokus:b': 'B' + i }, '2026-12-11', '')`);
ok(karte.kacheln[4].beschluesse.length === 20 && karte.kacheln[4].beschluesse[19].text === 'B24', 'Je Kachel die letzten 20 Beschlüsse');

console.log('Fokus wählen');
const k2 = JSON.parse(JSON.stringify(D.karten.KONZERN.kacheln));
ctx.__k2 = k2;
const r = run(`pbmFokusSetzen(__k2, new Set(['a', 'c']))`);
ok(r.neu.join() === 'Wareneingang' && r.raus.join() === 'Bestellung', 'Neu und heraus werden gemeldet');
ok(k2[5].prioritaet === 'hoch' && !('prioritaet' in k2[4]) && k2[2].prioritaet === 'hoch', 'Angekreuzt: hoch, herausgenommen: nicht priorisiert');
ok(!('prioritaet' in k2[0]), 'Ketten bleiben unberührt');

console.log('Landkarte');
run(`_lkDaten = JSON.parse(JSON.stringify(__d)); _lkWerk = 'KONZERN';`);
ok(run(`lkKettenProzesse(lkKachelVonId('k1')).map(k => k.id).join()`) === 'a,a1', 'Prozesse einer Kette, auch tiefer liegende');
ok(run(`lkFokusIn('KONZERN', lkKachelVonId('k1')) && !lkFokusIn('KONZERN', lkKachelVonId('d'))`), 'Fokus in der Kette wird gefunden');
ok(run(`_lkNurFokus = true; const x = _lkFokusKlasse('KONZERN', lkKachelVonId('k1')) + '|' + _lkFokusKlasse('KONZERN', lkKachelVonId('d')); _lkNurFokus = false; x`) === ' lk-fokus-an| lk-fokus-aus',
  'Nur Fokus: Ketten mit Fokus hell, der Rest blass');
ok(/Bei 1 von 2 Prozessen dieser Kette ist der Geltungsbereich offen/.test(run(`_lkKetteGeltungHinweis(lkKachelVonId('k2'), true)`))
  && /lkKetteGeltungDialog\(&quot;k2&quot;\)/.test(run(`_lkKetteGeltungHinweis(lkKachelVonId('k2'), true)`)), 'Hinweis an der Kette mit Knopf');
run(`lkKetteGeltungDialog('k2')`);
ok(/class="lk-gk-prozess" value="b" checked/.test(modal) && /class="lk-gk-prozess" value="c">/.test(modal) && /id="lk-gk-alle" checked/.test(modal),
  'Dialog: offene Prozesse vorgewählt, Alle Standorte als Vorgabe');
run(`lkGeltungFestlegen(lkKachelVonId('b'), ['AAA'])`);
ok(run(`JSON.stringify(lkKachelVonId('b').geltung) + ('offen' in lkKachelVonId('b'))`) === '["AAA"]false', 'Festlegen setzt den Bereich und nimmt „offen“ weg');
ok(run(`_lkKetteGeltungHinweis(lkKachelVonId('k2'), true)`) === '', 'Danach kein Hinweis mehr an der Kette');
ok(/Beschlüsse des Boards/.test(run(`_lkBeschluesseHtml(lkKachelVonId('a'), (t, w) => t + ':' + w)`)) && run(`_lkBeschluesseHtml(lkKachelVonId('b'), (t, w) => t + w)`) === '',
  'Beschlüsse stehen im Block Prozessmanagement, sonst nichts');
ok(/★/.test(run(`_lkPzMarker(lkKachelVonId('a'))`)) && !/★/.test(run(`_lkPzMarker(lkKachelVonId('c'))`)), 'Fokus-Prozesse tragen den Stern');
const lk = lies('js/landkarte.js');
ok(/const bestaetigt = !!k\.geltungBestaetigt && lkIstOffen\(ziel, 'geltung'\) && alt\.geltung === geltung\.join\(','\);/.test(lk)
  && /id="lk-geltung-ok"/.test(lk), 'Im Editor lässt sich ein offener Geltungsbereich bestätigen');
ok(/typeof pbmOeffnen === 'function' && lkNurAdmin\(\) && ablaeufe\.length \?/.test(lk), 'Board-Mappe nur für Admins in der Leiste');
ok(/lkIstKette\(k\) \? 'Kennzahl der Kette' : 'Kennzahlen \(ISO 9001, 4\.4\)'/.test(lk), 'An der Kette heißt das Feld „Kennzahl der Kette“');

console.log('C-Level-Bericht');
const b = run(`lkBerichtDaten(__d, 'KONZERN', {})`);
ok(b.zahlen.mitKpi === 1 && b.zahlen.fokus === 2 && b.fokus.map(x => x.name).join() === 'Rechnung <A>,Bestellung', 'Bericht: Kennzahl je Kette und Fokus');
ok(b.offen.some(x => x.titel === 'Kennzahl je Kette' && /1 von 2 Ketten/.test(x.text)), 'Offene Entscheidung: Kennzahl je Kette');
const bh = run(`lkBerichtHtml(lkBerichtDaten(__d, 'KONZERN', {}), {})`);
ok(/<th>Kennzahl<\/th>/.test(bh) && /Durchlaufzeit/.test(bh) && /Fokus: 2 Prozesse mit Priorität hoch/.test(bh), 'Druck: Spalte Kennzahl und Abschnitt Fokus');

console.log('Einbindung');
ok(/'landkartebericht', 'prozessboard', 'prozessmatrix'/.test(lies('js/module.js')) && /'landkartebericht', 'prozessboard', 'notfall'/.test(lies('js/module.js')), 'Das Modul lädt mit den Prozessen und der Notfall-Ansicht');

console.log(`\n${fail ? '✗' : '✓'} ${pass} grün, ${fail} rot`);
process.exit(fail ? 1 : 0);
