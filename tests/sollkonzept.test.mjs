/**
 * SOLL-Konzept am IST-Modell (js/sollkonzept.js, Teile in js/prozessmodell.js)
 *
 * Geprüft wird: Rundlauf durch die BPMN-Datei, die Kriterien der Phase, die Marken im
 * einfachen Bild, das Ändern ohne Nebenwirkung und dass Speichern die übrigen Angaben lässt.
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
const M = require('../js/prozessmodell.js');

const konzept = { ziel: 'Rechnungen ohne Abtippen buchen', begonnenAm: '2026-12-18', von: 'a@b.example', umgesetztAm: '',
  schritte: [
    { art: 'automatisiert', el: 'A1', name: 'Rechnung erfassen', was: 'Das System liest aus', grund: 'Abtippen verursacht Fehler' },
    { art: 'entfaellt', el: 'A2', name: 'Kopie ablegen', was: '', grund: 'liegt im System' },
    { art: 'neu', el: 'A1', name: 'Rechnung prüfen', was: 'Buchhaltung', grund: '' },
    { art: 'bleibt', el: 'A3', name: 'Zahlen', was: '', grund: '' },
  ],
  werte: [{ kpi: 'Durchlaufzeit', ziel: '3' }] };

console.log('Form und Rundlauf');
const n = M.pzKonzeptNormal(konzept);
ok(n.schritte.length === 3 && !n.schritte.some(s => s.art === 'bleibt'), 'Was bleibt, steht nicht im Konzept');
const text = M.pzKonzeptZeilen(konzept).join('\n');
ok(JSON.stringify(M.pzKonzeptAusText(text)) === JSON.stringify(n), 'Geschrieben und gelesen kommt dasselbe heraus');
ok(/^SOLL-Konzept: Rechnungen ohne Abtippen buchen · 3 Änderungen: 1 automatisiert, 1 entfällt, 1 neu/.test(text) && /SOLL-Zielwerte: Durchlaufzeit 3/.test(text), 'Fremde Modeler lesen es als Text');
ok(M.pzKonzeptAusText('kein Marker') === null && M.pzKonzeptZeilen({}).length === 0, 'Ohne Konzept: kein Marker, null');
ok(M.pzKonzeptNormal({ ziel: 'a|b]]c', schritte: [{ art: 'quatsch', el: 'x', name: 'y' }] }).ziel.indexOf('|') === -1
  && M.pzKonzeptNormal({ schritte: [{ art: 'quatsch', el: 'x', name: 'y' }] }).schritte.length === 0, 'Trenner sprengen den Marker nicht, unbekannte Änderungen fallen raus');
ok(M.pzKonzeptOffen(konzept) && !M.pzKonzeptOffen(Object.assign({}, konzept, { umgesetztAm: '2027-01-10' })) && !M.pzKonzeptOffen(null), 'Offen ist ein Konzept, bis es umgesetzt ist');
ok(M.pzKonzeptLuecken(null).join() === 'SOLL-Konzept' && M.pzKonzeptLuecken({ ziel: 'x' }).join() === 'Änderungen im SOLL-Konzept' && M.pzKonzeptLuecken(konzept).length === 0,
  'Es fehlt, bis Ziel und Änderungen dastehen');
ok(M.pzKonzeptLuecken(Object.assign({}, konzept, { umgesetztAm: '2027-01-10' })).join() === 'SOLL-Konzept', 'Nach der Umsetzung braucht die nächste Runde ein neues');

/* ── Arbeitsseite, Marken, Speichern ── */
const mount = { innerHTML: '' }, meldungen = [];
const el = {};
const ctx = { console, JSON, Date, Array, Object, String, Math, Set, Map, Promise, Number, RegExp, encodeURIComponent, esc, jsArg,
  State: { policies: [], user: { upn: 'a@b.example' } },
  document: { getElementById: (id) => (id === 'prozesse-mount' ? mount : (el[id] || null)), querySelectorAll: () => [], querySelector: () => null, addEventListener() {} },
  toast: (t, art) => meldungen.push([t, art]), localStorage: { getItem: () => null, setItem() {} }, sichereUrl: (u) => u };
ctx.window = ctx; ctx.globalThis = ctx; ctx.module = undefined;
vm.createContext(ctx);
for (const f of ['util', 'prozessschema', 'prozessmodell', 'prozesseinfach', 'prozesse', 'optimierungswaechter', 'sollkonzept']) vm.runInContext(lies(`js/${f}.js`), ctx);
const run = (s) => vm.runInContext(s, ctx);

console.log('Marken am Schritt');
ctx.__k = konzept;
const marken = run('skMarken(__k)');
ok(marken.A1.text === 'automatisiert' && marken.A1.neu === 1 && marken.A2.text === 'entfällt' && !marken.A3, 'Je Schritt seine Änderung, ein neuer Schritt an dem davor');
ok(/Abtippen verursacht Fehler/.test(marken.A1.titel) && /danach neu: Rechnung prüfen/.test(marken.A1.titel), 'Der Tooltip nennt Grund und neuen Schritt');

console.log('Ändern');
ctx.__s = { id: 'A3', name: 'Zahlen' };
const geaendert = run(`skSchrittSetzen(skSchrittSetzen(pzKonzeptNormal(__k), __s, 'art', 'geaendert'), __s, 'was', 'per Sammellauf ')`);
ok(geaendert.schritte.find(s => s.el === 'A3').was === 'per Sammellauf ' && run('pzKonzeptNormal(__k)').schritte.length === 3, 'Leerzeichen beim Tippen bleiben, das übergebene Konzept auch');
ok(run(`skSchrittSetzen(pzKonzeptNormal(__k), { id: 'A1', name: 'x' }, 'art', 'bleibt')`).schritte.map(s => s.art).join() === 'entfaellt,neu', '„bleibt" nimmt die Änderung heraus, der neue Schritt dahinter bleibt');
ok(run(`skSchrittSetzen(pzKonzeptNormal(__k), __s, 'was', 'x')`).schritte.length === 3, 'Text ohne gewählte Änderung legt nichts an');
ok(run(`skZeilen(__k, { schritte: [{ id: 'A2' }, { id: 'A1' }] })`).map(z => z[1]).join() === 'entfällt,automatisiert,neu', 'In Word stehen die Änderungen in der Reihenfolge des Ablaufs');

console.log('Speichern');
ctx.__x = run('procLeeresBpmn()');
const xml1 = run(`procXmlDokuNeu(__x, { pm: pzPmNormal({ status: 'soll', prozesseigner: 'cfo@b.example', kennzahlen: [{ name: 'Durchlaufzeit', ziel: '5', richtung: 'niedrig' }] }) })`);
let datei = xml1, gespeichert = null;
Object.assign(ctx, {
  spGetProcessXml: async () => datei,
  spSaveProcess: async (name, xml, ordner) => { gespeichert = { name, ordner }; datei = xml; },
  spListProcesses: async () => [{ itemId: 'M1', title: 'Rechnung', ordner: 'SHB', modified: '2' }],
});
run(`_processes = [{ itemId: 'M1', title: 'Rechnung', ordner: 'SHB', modified: '1' }]`);
await run(`skOeffnen('M1', 'waechter')`);
ok(/SOLL-Konzept: Rechnung/.test(mount.innerHTML) && /Gezeichnet wird der neue Ablauf erst nach der Einführung/.test(mount.innerHTML), 'Die Seite öffnet sich und sagt, wann gezeichnet wird');
ok(/aria-label="Zielwert für Durchlaufzeit"/.test(mount.innerHTML), 'Die Kennzahlen des Modells warten auf ihren Zielwert');
run(`skFeld('ziel', 'Ohne Abtippen')`); run(`skWert('Durchlaufzeit', '3')`);
ok(await run('skSpeichern()') === true && gespeichert.name === 'Rechnung' && gespeichert.ordner === 'SHB', 'Gespeichert wird am Modell, in seiner Ablage');
ctx.__x = datei;
const pm = run('procPmAusXml(__x)');
ok(pm.konzept.ziel === 'Ohne Abtippen' && pm.konzept.werte[0].ziel === '3' && /^\d{4}-\d\d-\d\d$/.test(pm.konzept.begonnenAm) && pm.konzept.von === 'a@b.example', 'Mit Ziel, Zielwert, Beginn und wer es begonnen hat');
ok(pm.status === 'soll' && pm.prozesseigner === 'cfo@b.example' && pm.kennzahlen[0].ziel === '5', 'Phase, Eigner und Kennzahlen bleiben');
ok((datei.match(/\[\[rms:soll=/g) || []).length === 1, 'Das Konzept steht genau einmal in der Datei');
await run('skUmgesetzt()');
ctx.__x = datei;
ok(/^\d{4}-/.test(run('procPmAusXml(__x)').konzept.umgesetztAm) && /Umgesetzt am/.test(mount.innerHTML) && /Neues Konzept beginnen/.test(mount.innerHTML), '„Umgesetzt" trägt das Datum ein, danach beginnt die nächste Runde');
ctx.canWriteTab = () => false;
await run(`skOeffnen('M1', 'ansicht')`);
ok(!/skSpeichern\(\)/.test(mount.innerHTML) && await run('skSpeichern()') === false, 'Ohne Schreibrecht: nur lesen');
ok(run(`skPanelHtml('M1', null, null)`) === '' && /Rechnungen ohne Abtippen/.test(run(`skPanelHtml('M1', __k, null)`)), 'Unter dem Modell steht das Konzept, ohne eines und ohne Schreibrecht nichts');

console.log('Im einfachen Bild');
const ein = lies('js/prozesseinfach.js'), pz = lies('js/prozesse.js');
ok(/\(o\.marken \|\| \{\}\)\[k\.id\]/.test(ein) && /marken: _procKonzeptMarken\(\)/.test(pz) && /pzKonzeptOffen\(k\)\) \? skMarken\(k\)/.test(pz), 'Die Modellansicht zeichnet die Marken eines offenen Konzepts');

console.log(`\n${fail ? '✗' : '✓'} ${pass} grün, ${fail} rot`);
process.exit(fail ? 1 : 0);
