/**
 * Ampel je Thema (js/themenampel.js) und ihr Platz auf der Gesamtkarte
 *
 * Worauf es ankommt:
 *   • Die Ampel zeigt dieselben Zahlen wie das Cockpit: dieselben Funktionen
 *     der Modelle, rot ist, was das Cockpit rot zeigt, gelb, was es gelb zeigt.
 *   • Das Dringende steht zuerst; ein Thema ohne offenen Punkt ist grün,
 *     ein Thema ohne Register hat keine Ampel.
 *   • Gelesen wird still: keine Liste anlegen, nur Register, deren Reiter das
 *     Konto lesen darf. Scheitert ein Register, fehlt nur seine Ampel.
 *   • Die Karte steht sofort, die Ampel kommt dazu und wird nicht bei jedem
 *     Öffnen neu gelesen.
 * Alle Zahlen sind erfunden.
 */
import fs from 'fs';
import vm from 'vm';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };
const lies = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').split('\r\n').join('\n');

/* ── 1) Aus Zahlen die Ampel ── */
const { taAmpel, _taTage } = require('../js/themenampel.js');
const a = taAmpel({
  regelwerke: { ueberfaellig: 2, imWorkflow: 3, aeltesterTage: 20, ausnahmenAbgelaufen: 0, ausnahmenWartend: 1, vorschlaegeOffen: 0 },
  vorfaelle: { offen: 1, unbeurteilt: 52, fristenUeberfaellig: 0 },
  risiken: { offen: 9, hoch: 0, ueberfaellig: 0 },
  unterweisung: { quote: 72, offen: 30 },
  normen: { total: 10, gepflegt: 10, anwendbar: 8, umgesetzt: 6, begrFehlt: 0 },
  wirksamkeit: { abweichungenOffen: 0, ueberfaellig: 0, letzteBewertung: '' },
  notfall: { kritisch: 4, mitPlan: 1, werke: 3, stabOk: 3 },
  assets: { aktiv: 0, ohneVerantwortlichen: 0, sehrHochOhneRto: 0 },
  ziele: { massnahmenUeberfaellig: 1, zieleUeberschritten: 0, kennzahlenAuffaellig: 0, messungFaellig: 2, massnahmenOffen: 5 },
});
ok(a.vorfaelle.stufe === 'rot' && a.vorfaelle.punkte[0].text === '52 nicht beurteilt' && a.vorfaelle.punkte[1].text === '1 offen',
  'Vorfälle: 52 nicht beurteilt ist rot und steht vor dem offenen Vorfall');
ok(a.regelwerke.stufe === 'rot' && a.regelwerke.punkte.map(p => p.text).join(' | ')
  === '2 Überprüfungen überfällig | Freigabe wartet seit 20 Tagen | 3 in Prüfung oder Freigabe | 1 Ausnahme wartet auf Entscheidung',
  'Regelwerke: Überfälliges und lange Wartendes rot, laufende Vorgänge gelb, Einzahl richtig');
ok(a.risiken.stufe === 'gruen' && a.risiken.punkte.length === 0, 'Offene Risiken sind Bestand: ohne hohe und überfällige ist das Thema grün');
ok(a.unterweisung.stufe === 'gelb' && /30 Kenntnisnahmen offen \(72 % erfüllt\)/.test(a.unterweisung.punkte[0].text)
  && taAmpel({ unterweisung: { quote: 40, offen: 60 } }).unterweisung.stufe === 'rot',
  'Kenntnisnahmen: unter 90 % gelb, unter 60 % rot, wie die Quote im Cockpit');
ok(a.normen.stufe === 'gelb' && a.normen.punkte[0].text === '2 Controls noch nicht umgesetzt', 'Normkonformität: nicht umgesetzte Controls gelb');
ok(a.wirksamkeit.stufe === 'rot' && a.wirksamkeit.punkte[0].text === 'noch keine Managementbewertung erfasst', 'Ohne Managementbewertung rot');
ok(a.notfall.stufe === 'rot' && a.notfall.punkte.length === 1 && a.notfall.punkte[0].text === '3 kritische Prozesse ohne Notfallplan',
  'Notfall: kritische Prozesse ohne Plan, der vollständige Krisenstab zählt nicht');
ok(a.assets.stufe === 'gelb' && a.assets.punkte[0].text === 'noch kein Asset im Inventar', 'Leeres Inventar gelb');
ok(a.ziele.punkte.map(p => p.stufe).join(',') === 'rot,gelb,gelb', 'Ziele: rot vor gelb');
ok(!a.prozesse && !a.ki && !a.betrieb && !a.governance, 'Themen ohne Register haben keine Ampel');
ok(JSON.stringify(taAmpel({})) === '{}' && JSON.stringify(taAmpel(null)) === '{}', 'Ohne Zahlen keine Ampel');
ok(taAmpel({ risiken: { hoch: 'x', ueberfaellig: -3 } }).risiken.stufe === 'gruen', 'Kaputte Zahlen zählen nicht');
ok(_taTage('2026-11-29', '2026-11-30') === -1 && _taTage('', '2026-11-30') === null && _taTage('kein Datum') === null, 'Tage bis zum Termin wie in den Fälligkeiten');

/* ── 2) Lesen: still, mit Rechten, ein Fehler bleibt beim Register ── */
const gerufen = [];
const ctx = {
  console, JSON, Date, Array, Object, String, Math, Set, Map, Promise, RegExp, Number, Error, setTimeout,
  canReadTab: (v) => v !== 'compliance' && v !== 'kennzahlen',
  berichtsPolicies: () => [
    { status: 'Veröffentlicht', naechsteReview: '2020-01-01' },
    { status: 'Veröffentlicht', naechsteReview: '2099-01-01' },
    { status: 'Archiviert', naechsteReview: '2020-01-01' },
    { status: 'Freigabe', pruefungSeit: new Date(Date.now() - 16 * 86400000).toISOString() },
  ],
  excEffektiverStatus: (x) => x.eff || x.status, excSichtbare: (l) => l,
  spGetExceptionsLeise: async () => { gerufen.push('ausnahmen'); return [{ status: 'beantragt' }, { status: 'genehmigt', eff: 'abgelaufen' }]; },
  spGetProposals: async () => [{ status: 'Offen' }, { status: 'Erledigt' }],
  AdminState: { members: null, allAcks: null }, _complianceRowsFor: () => { gerufen.push('compliance'); return []; },
  spGetMembers: async () => [], spGetAcknowledgements: async () => [],
  _soaKpis: () => ({ total: 10, gepflegt: 9, anwendbar: 8, umgesetzt: 8, begrFehlt: 1 }),
  spLoadSoa: async () => ({ controls: {} }),
  riskScore: (e, x) => e * x, riskStufe: (s) => s >= 12 ? 'hoch' : 'mittel', _riskEff: (r) => r.brutto,
  _riskOverdueMassnahmen: (r) => r.ueber || [],
  spGetRisks: async () => { gerufen.push('risiken anlegen'); return []; },
  spGetRisksLeise: async () => { gerufen.push('risiken'); return [{ status: 'offen', brutto: { e: 4, a: 4 }, ueber: [1] }, { status: 'geschlossen', brutto: { e: 4, a: 4 } }]; },
  mnAlle: (eigene, risiken, wirk) => { gerufen.push(`massnahmen aus ${risiken.length} Risiken`); return eigene; },
  mnKennzahlen: () => ({ offen: 2, inUmsetzung: 1, ueberfaellig: 1 }),
  spGetMassnahmenLeise: async () => [{}],
  zlKennzahlen: () => ({ ueberschritten: 0 }), spGetZieleLeise: async () => [],
  kzKennzahlen: () => { gerufen.push('kennzahlen'); return { gelb: 1, verfehlt: 1, messungFaellig: 0 }; }, spGetKennzahlenLeise: async () => [],
  wirkUeberfaellig: () => [], wirkSichtbare: (l) => l,
  spGetWirkLeise: async () => { gerufen.push('wirk'); return [{ art: 'bewertung', datum: '2026-03-01' }, { art: 'abweichung', status: 'offen' }]; },
  vfIstSicherheit: () => true, getAccessConfig: () => ({}),
  vfKennzahlen: (t, b, o) => ({ offeneIncidents: 0, unbeurteilt: t.length, fristenUeberfaellig: 0, werke: o.werke }),
  spGetSicherheitsTicketsLeise: async () => ({ tickets: [{ kategorie: 'x' }, { kategorie: 'y' }] }),
  spLoadVorfaelle: async () => ({ daten: { bewertungen: {} } }),
  nfSichtbareWerke: () => ['HOL'], nfPflichtWerke: () => ['HOL'],
  nfKennzahlen: () => ({ kritisch: 2, mitPlan: 2, werke: 1, stabOk: 1 }),
  amKennzahlen: () => ({}), spGetAssetRegisterLeise: async () => { throw new Error('Netz weg'); },
  module: { exports: {} },
};
ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext('var _excs = null, _soaData = null, _risks = null, _wirk = null, _lkDaten = { karten: {} };', ctx);
vm.runInContext(lies('js/themenampel.js'), ctx);
const z = await vm.runInContext('taLaden()', ctx);
ok(z.regelwerke.ueberfaellig === 1 && z.regelwerke.imWorkflow === 1 && z.regelwerke.aeltesterTage === 16
  && z.regelwerke.ausnahmenAbgelaufen === 1 && z.regelwerke.ausnahmenWartend === 1 && z.regelwerke.vorschlaegeOffen === 1,
  'Regelwerke: überfällig ohne Archiviertes, Workflow mit Wartezeit, Ausnahmen, Vorschläge');
ok(!z.unterweisung && !gerufen.includes('compliance'), 'Ohne Recht auf den Audit Report keine Kenntnisnahmen, und sie werden gar nicht erst gelesen');
ok(z.ziele && z.ziele.massnahmenUeberfaellig === 1 && z.ziele.kennzahlenAuffaellig === undefined && !gerufen.includes('kennzahlen'),
  'Ziele ohne die Kennzahlen, deren Reiter das Konto nicht lesen darf');
ok(z.risiken.hoch === 1 && z.risiken.ueberfaellig === 1 && !gerufen.includes('risiken anlegen'), 'Risiken still gelesen: Die Karte legt keine Liste an');
ok(gerufen.filter(x => x === 'risiken').length === 1 && gerufen.filter(x => x === 'wirk').length === 1
  && gerufen.includes('massnahmen aus 2 Risiken'),
  'Risiken und Wirksamkeit werden einmal gelesen und geteilt, die Maßnahmen rechnen mit denselben Risiken');
ok(vm.runInContext('Array.isArray(_risks) && Array.isArray(_wirk) && Array.isArray(_excs)', ctx), 'Was gelesen ist, steht danach auch den Reitern zur Verfügung');
ok(z.vorfaelle.unbeurteilt === 2 && z.wirksamkeit.letzteBewertung === '2026-03-01' && z.wirksamkeit.abweichungenOffen === 1 && z.notfall.kritisch === 2,
  'Vorfälle, Wirksamkeit und Notfall wie im Cockpit');
ok(!z.assets && z.normen && z.normen.begrFehlt === 1, 'Scheitert das Assetregister, fehlt nur seine Ampel');

/* ── 3) Dieselben Rechenwege wie das Cockpit ── */
const ck = lies('js/cockpit.js'), ta = lies('js/themenampel.js');
const wege = ['vfKennzahlen(', 'mnKennzahlen(mnAlle(', 'zlKennzahlen(', 'kzKennzahlen(', 'nfKennzahlen(', 'amKennzahlen(', '_soaKpis()',
  'wirkUeberfaellig(', '_riskOverdueMassnahmen(', 'excEffektiverStatus(', "riskStufe(riskScore(_riskEff(r).e, _riskEff(r).a)) === 'hoch'"];
ok(wege.every(x => ck.includes(x) && ta.includes(x)), 'Cockpit und Ampel rechnen mit denselben Funktionen der Modelle');
ok(/'Konformitätsprüfung', 'InReview', 'Mitbestimmung', 'Freigabe'/.test(ta) && /p\.status === 'Konformitätsprüfung' \|\| p\.status === 'InReview'/.test(ck)
  && /oldest >= 14/.test(ck) && /alt >= 14/.test(ta), 'Dieselben Stufen des Workflows und dieselbe Grenze von 14 Tagen');
ok(/q >= 90 \? '#15803d' : q >= 60 \? '#b45309' : '#b91c1c'/.test(ck) && /q < 60 \? 'rot' : 'gelb'/.test(ta), 'Dieselben Grenzen der Kenntnisnahme-Quote');
ok(!/spGetRisks\(\)/.test(ta) && !/spEnsure|spCreate/.test(ta), 'Die Ampel legt nichts an');

/* ── 4) Auf der Karte ── */
const { jsArg } = require('../js/util.js');
const elemente = new Map();
const element = (id) => {
  if (!elemente.has(id)) {
    const klassen = new Set();
    elemente.set(id, { id, innerHTML: '', textContent: '', value: '', style: {}, dataset: {}, clientWidth: 1200, clientHeight: 700, offsetWidth: 120, offsetHeight: 24,
      classList: { add: (c) => klassen.add(c), remove: (c) => klassen.delete(c), contains: (c) => klassen.has(c),
        toggle: (c, an) => { const soll = an === undefined ? !klassen.has(c) : !!an; if (soll) klassen.add(c); else klassen.delete(c); return soll; } },
      klassen, addEventListener: () => {}, querySelectorAll: () => [], setAttribute: () => {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 180, height: 90 }) });
  }
  return elemente.get(id);
};
// Die Platzhalter der Ampel, wie der Browser sie fände: aus dem HTML der Ansicht.
const platzhalter = () => [...element('prozesse-mount').innerHTML.matchAll(/data-gk-ampel="([^"]+)" data-gk-max="(\d)"/g)]
  .map(m => ({ dataset: { gkAmpel: m[1], gkMax: m[2] }, innerHTML: '' }));
let ampelEls = [];
let ladeZahl = 0;
const kctx = {
  console, JSON, Date, Array, Object, String, Math, Set, Map, Promise, RegExp, Number, parseFloat, encodeURIComponent, setTimeout,
  esc: (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])),
  jsArg, window: {}, localStorage: { getItem: () => null, setItem: () => {} }, canReadTab: () => true,
  document: { getElementById: element, querySelector: () => null,
    querySelectorAll: (sel) => sel === '[data-gk-ampel]' ? (ampelEls = platzhalter()) : [] },
  prozessModusLeiste: () => '', State: { policies: [] }, procEintragLaden: async () => ({ p: [] }),
};
kctx.globalThis = kctx;
vm.createContext(kctx);
['js/prozessschema.js', 'js/rmsprozesse.js', 'js/themenampel.js', 'js/gesamtkarte.js'].forEach(f => vm.runInContext(lies(f), kctx));
let freigeben;
vm.runInContext('var _prozModus = "gesamt";', kctx);
kctx.taLaden = () => { ladeZahl++; return new Promise(r => { freigeben = r; }); };
vm.runInContext('taLaden = globalThis.taLaden;', kctx);
vm.runInContext('initGesamtkarte()', kctx);
let html = element('prozesse-mount').innerHTML;
ok(/Lage wird gelesen/.test(html) && /class="gk-kachel"/.test(html) && /gk-punkt gk-ampel-rot/.test(html),
  'Die Karte steht sofort; solange die Lage gelesen wird, sagen die Kacheln es, die Legende erklärt die Farben');
await new Promise(r => setTimeout(r, 0));   // gelesen wird erst nach dem Zeichnen
freigeben({ vorfaelle: { offen: 0, unbeurteilt: 52, fristenUeberfaellig: 0 }, risiken: { hoch: 0, ueberfaellig: 0 } });
await new Promise(r => setTimeout(r, 10));
const vf = ampelEls.find(e => e.dataset.gkAmpel === 'vorfaelle' && e.dataset.gkMax === '3');
const ri = ampelEls.find(e => e.dataset.gkAmpel === 'risiken' && e.dataset.gkMax === '3');
const pm = ampelEls.find(e => e.dataset.gkAmpel === 'prozesse' && e.dataset.gkMax === '3');
ok(vf && /gk-ampel-rot">● 52 nicht beurteilt/.test(vf.innerHTML) && /gk-ampel-gruen">● nichts offen/.test(ri.innerHTML) && pm.innerHTML === '',
  'Danach stehen die Punkte in Kachel und Themenkopf, ohne die Karte neu zu zeichnen; ein Thema ohne Register bleibt leer');
ok(ampelEls.filter(e => e.dataset.gkAmpel === 'vorfaelle').length === 2, 'Die Ampel steht in der Kachel und im Kopf des Themas');
vm.runInContext('initGesamtkarte()', kctx);
html = element('prozesse-mount').innerHTML;
ok(ladeZahl === 1 && /data-gk-thema="vorfaelle" data-gk-stufe="rot"/.test(html) && /title="Vorfälle: 52 nicht beurteilt\. Ins Thema zoomen"/.test(html),
  'Neu geöffnet: Die Lage gilt noch, die Kachel ist gleich rot und nennt im Hinweis alle Punkte');
vm.runInContext('_gkAmpel.zeit -= TA_GUELTIG_MS + 1; initGesamtkarte()', kctx);
await new Promise(r => setTimeout(r, 0));
ok(ladeZahl === 2, 'Nach fünf Minuten wird die Lage neu gelesen');
ok(/data-gk-thema="prozesse" data-gk-stufe=""/.test(html),
  'Prozessmanagement hat keine Ampel und deshalb keine Farbe');
ok(vm.runInContext(`gkAmpelHtml('vorfaelle', 1)`, kctx).includes('52 nicht beurteilt'), 'Die Ampel als HTML, auch einzeln abrufbar');
ok(/'themenampel', 'gesamtkarte'/.test(lies('js/module.js')), 'Die Ampel lädt mit dem Reiter „Prozesse“');

console.log(`\n${fail ? '✗' : '✓'} ${pass} grün, ${fail} rot`); process.exit(fail ? 1 : 0);
