/**
 * Termine leeren und Fälligkeiten im Cockpit
 *
 * Anlass (30.11.2026): Solange das RMS nicht offiziell gilt, wurden die
 * gespeicherten Termine entfernt. Dabei zeigte sich zweierlei:
 *   • Ein Risiko behielt seinen Review-Termin, wenn man ihn in der Maske
 *     leerte: _riskFields schrieb das Feld nur, wenn ein Datum drinstand.
 *   • Die Cockpit-Kachel „Fälligkeiten“ zeigte „Modul nicht geladen.“, weil
 *     faelligkeit.js nicht zu den Modulen des Cockpits gehörte.
 */
import fs from 'fs';
import vm from 'vm';
import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lies = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };

/* ── 1) Risiko: leer heißt leeren ── */
const ctx = { console, JSON, Date, TextEncoder, Object, Array, Number, String, Math, Set, Map, Promise, encodeURIComponent, setTimeout, module: { exports: {} } };
ctx.window = ctx; ctx.globalThis = ctx; ctx.location = { origin: '', pathname: '' };
vm.createContext(ctx);
vm.runInContext(lies('js/sharepoint.js'), ctx);
const felder = (r) => vm.runInContext(`_riskFields(${JSON.stringify(r)})`, ctx);
const basis = { titel: 'Beispielrisiko', brutto: { e: 3, a: 4 }, netto: {}, massnahmen: [{ titel: 'Schulung', frist: '' }], historie: [] };
ok(felder(Object.assign({}, basis, { naechsteReview: '' })).NaechsteReview === null, 'Ohne Termin wird das Feld in SharePoint geleert (null), statt stehen zu bleiben');
ok(felder(Object.assign({}, basis, { naechsteReview: '2027-03-01T00:00:00Z' })).NaechsteReview === '2027-03-01T00:00:00Z', 'Mit Termin wird er geschrieben');
ok(JSON.parse(felder(basis).MassnahmenJson)[0].frist === '', 'Eine geleerte Frist einer Maßnahme bleibt leer');

/* ── 2) Cockpit: die Kachel „Fälligkeiten“ hat ihr Modul ── */
const mod = lies('js/module.js');
const cockpit = mod.match(/cockpit:\s*MODUL_ADMIN\.concat\(\[([^\]]*)\]\)/);
const liste = cockpit ? cockpit[1].split(',').map(s => s.trim().replace(/'/g, '')) : [];
ok(liste.includes('faelligkeit') && liste.indexOf('faelligkeit') < liste.indexOf('cockpit') && liste.indexOf('prozessmodell') < liste.indexOf('faelligkeit'),
  'Das Cockpit lädt faelligkeit.js (mit prozessmodell.js davor), bevor es seine Kacheln rechnet');
ok(/_faelligBuckets\(\)/.test(lies('js/cockpit.js')) && /function _faelligBuckets/.test(lies('js/faelligkeit.js')), 'Die Kachel rechnet mit _faelligBuckets aus faelligkeit.js');

console.log(`\n${fail ? '✗' : '✓'} ${pass} grün, ${fail} rot`);
process.exit(fail ? 1 : 0);
