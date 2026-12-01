/**
 * Verantwortungskette: Holding, Werk und Rollen je Prozess.
 *
 * Worauf es ankommt:
 *   • Rollen kommen aus den Bahnen der Modelle, und nur aus Bahnen, in denen
 *     Menschen arbeiten. Technik (Power Automate, SharePoint) braucht keinen Namen.
 *   • „niemand benannt", „ohne Vertretung" und „gibt es hier nicht" sind drei
 *     verschiedene Aussagen.
 *   • Die Namen der operativen Ebene sieht nur das eigene Werk und die Holding.
 *   • Bestätigungen tragen eine eigene Kennung und verfälschen die Kenntnisnahme nicht.
 *   • Das Startpaket legt E-Rechnung und Bedarfsmeldung an, ohne Vorhandenes zu überschreiben.
 *   • Im Code stehen keine Namen: Die Kette liegt in prozesslandkarte.json.
 */
import fs from 'fs';
import vm from 'vm';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { jsArg } = require('../js/util.js');
const M = require('../js/verantwortungmodell.js');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };
const lies = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').split('\r\n').join('\n');

/* ── 1) Rollen aus den Bahnen ── */
const xml = `<?xml version="1.0"?><bpmn:definitions><bpmn:process id="P">
  <bpmn:laneSet id="S">
    <bpmn:lane id="L1" name="Werks-Postfach &amp; Power Automate"><bpmn:flowNodeRef>T1</bpmn:flowNodeRef></bpmn:lane>
    <bpmn:lane id="L2" name="Kreditorenbuchhaltung"><bpmn:flowNodeRef>T2</bpmn:flowNodeRef><bpmn:flowNodeRef>G1</bpmn:flowNodeRef></bpmn:lane>
    <bpmn:lane id="L3" name="SharePoint &#38; Monitoring"><bpmn:flowNodeRef>T3</bpmn:flowNodeRef></bpmn:lane>
    <bpmn:lane id="L4" name="Genehmiger"><bpmn:flowNodeRef>T4</bpmn:flowNodeRef></bpmn:lane>
    <bpmn:lane id="L5" name="Controlling"/>
    <bpmn:lane id="L6" name="Bedarfsanfrage-App"/>
  </bpmn:laneSet>
  <bpmn:serviceTask id="T1" name="Mail lesen"/>
  <bpmn:userTask id="T2" name="Prüfen"/>
  <bpmn:exclusiveGateway id="G1"/>
  <bpmn:scriptTask id="T3" name="Ablegen"/>
  <bpmn:task id="T4" name="Freigeben"/>
</bpmn:process></bpmn:definitions>`;
const bahnen = M.vwBahnenAusXml(xml);
ok(bahnen.length === 6, 'sechs Bahnen gelesen');
ok(bahnen[0].name === 'Werks-Postfach & Power Automate' && bahnen[2].name === 'SharePoint & Monitoring', 'Entitäten aufgelöst (&amp; und &#38;)');
ok(bahnen.find(b => b.name === 'Kreditorenbuchhaltung').mensch, 'Bahn mit Benutzeraufgabe ist eine Rolle');
ok(!bahnen.find(b => b.name.startsWith('Werks-Postfach')).mensch, 'Bahn nur mit Serviceaufgabe ist Technik');
ok(!bahnen.find(b => b.name.startsWith('SharePoint')).mensch, 'Bahn nur mit Skriptaufgabe ist Technik');
ok(bahnen.find(b => b.name === 'Genehmiger').mensch, 'eine schlichte Aufgabe zählt als Mensch');
ok(bahnen.find(b => b.name === 'Controlling').mensch && !bahnen.find(b => b.name === 'Bedarfsanfrage-App').mensch,
  'ohne Aufgaben entscheidet der Name: Controlling ja, die App nein');
ok(bahnen.find(b => b.name === 'Kreditorenbuchhaltung').id === 'L2', 'die Kennung der Bahn wird mitgelesen (für den Sprung)');
const technik = M.vwBahnenAusXml(`<bpmn:process><bpmn:laneSet>
  <bpmn:lane id="K" name="Konverter (Browser-App)"><bpmn:flowNodeRef>U1</bpmn:flowNodeRef></bpmn:lane>
  <bpmn:lane id="A" name="Systemadministration"/>
  <bpmn:lane id="S" name="IT-System"/></bpmn:laneSet><bpmn:userTask id="U1" name="PDF lesen"/></bpmn:process>`);
ok(!technik[0].mensch, 'technischer Name schlägt die Benutzeraufgabe: der Konverter ist keine Rolle');
ok(technik[1].mensch && !technik[2].mensch, '„System" nur als ganzes Wort: Systemadministration ist eine Rolle, IT-System nicht');
const stellen = M.vwBahnStellen(
  [{ itemId: 'm1', title: 'Rechnungseingang' }, { itemId: 'm2', title: 'Freigeben' }, { itemId: 'm3', title: 'nicht gelesen' }],
  { m1: bahnen, m2: [{ id: 'X9', name: 'KREDITORENBUCHHALTUNG', mensch: true }] }, 'Kreditorenbuchhaltung');
ok(stellen.length === 2 && stellen[0].bahnId === 'L2' && stellen[1].bahnId === 'X9' && stellen[1].titel === 'Freigeben',
  'Fundstellen einer Rolle über alle Modelle, Schreibweise egal, ungelesene fallen weg');
ok(M.vwBahnStellen([{ itemId: 'm1', title: 'x' }], { m1: bahnen }, 'Einkauf').length === 0, 'Rolle ohne Bahn: kein Sprung');
const rollen = M.vwRollenAusBahnen([bahnen, [{ name: 'kreditorenbuchhaltung', mensch: true }, { name: 'Einkauf', mensch: true }]]);
ok(JSON.stringify(rollen) === JSON.stringify(['Kreditorenbuchhaltung', 'Genehmiger', 'Controlling', 'Einkauf']),
  'Rollen aus mehreren Modellen ohne Doppel, in der Reihenfolge des ersten Auftretens');

/* ── 2) Zellen und Kette ── */
ok(M.vwZellStatus([], '') === 'leer', 'niemand benannt → leer');
ok(M.vwZellStatus(['a@x.de'], '') === 'ohneVertretung', 'eine Person ohne Vertretung → gelb');
ok(M.vwZellStatus(['a@x.de'], 'b@x.de') === 'ok', 'mit Vertretung → grün');
ok(M.vwZellStatus('a@x.de, b@x.de', '') === 'ok', 'zwei Personen vertreten sich → grün');
ok(JSON.stringify(M.vwListe('a@x.de; b@x.de  A@x.de')) === JSON.stringify(['a@x.de', 'b@x.de']), 'Personenliste ohne Doppel, Groß/klein egal');

const daten = () => ({
  karten: {
    KONZERN: { baender: [{ key: 's2p', titel: 'S2P' }, { key: 'l2c', titel: 'L2C' }], kacheln: [
      { id: 'sap-s2p-rechnung', band: 's2p', name: 'Rechnungsprüfung', nr: 12, prozesseigner: 'eigner@dihag.com',
        standardisierung: 'rahmen',
        kette: { ziel: 'Kosten senken', werke: ['WGC', 'SHB', 'ZAI'], rollen: ['Kreditorenbuchhaltung', 'Genehmiger'], extra: [],
          werk: {
            WGC: { verantwortlich: 'max.muster@dihag.com', vertretung: 'pruefer@dihag.com',
              rollen: { Kreditorenbuchhaltung: { personen: ['kb1@dihag.com', 'kb2@dihag.com'], vertretung: '' },
                Genehmiger: { personen: ['gen@dihag.com'], vertretung: '' } } },
            SHB: { verantwortlich: '', vertretung: '', rollen: {}, ohne: ['Genehmiger'] },
          } } },
      { id: 'sap-l2c-faktura', band: 'l2c', name: 'Faktura', nr: 7 },
    ] },
    ZAI: { kacheln: [{ id: 'z1', name: 'Rechnungsprüfung', verantwortlich: 'zai.chef@dihag.com' }] },
  },
});
const d1 = daten();
ok(M.vwKetten(d1).length === 1, 'nur Kacheln mit Kette zählen');
const mx = M.vwMatrix(d1, d1.karten.KONZERN.kacheln[0]);
ok(mx.holding.status === 'ok' && mx.holding.eigner === 'eigner@dihag.com', 'Holding mit Ziel und Eigner ist vollständig');
ok(mx.zeilen.length === 3 && mx.zeilen[0].art === 'werk', 'Zeilen: Ebene Werk, dann zwei Rollen');
ok(mx.zeilen[0].zellen.WGC.status === 'ok', 'WGC: verantwortlich mit Vertretung');
ok(mx.zeilen[0].zellen.SHB.status === 'leer', 'SHB: niemand verantwortlich');
ok(mx.zeilen[0].zellen.ZAI.geerbt && mx.zeilen[0].zellen.ZAI.personen[0] === 'zai.chef@dihag.com',
  'ZAI: ohne Eintrag gilt die gleichnamige Kachel der Werks-Landkarte');
ok(mx.zeilen[2].zellen.SHB.status === 'entfaellt', '„gibt es hier nicht" ist keine Lücke');
ok(mx.zeilen[2].zellen.WGC.status === 'ohneVertretung', 'Genehmiger in WGC ohne Vertretung');

const kz = M.vwKennzahlen(d1, { acks: [], members: [{ upn: 'max.muster@dihag.com' }], jahr: 2026 });
ok(kz.ketten === 1 && kz.holdingOk === 1, 'Kennzahlen: eine Kette, Holding vollständig');
// Stellen ohne „entfällt": Werk ×3, Kreditoren ×3, Genehmiger ×2 (SHB hat keine).
// Ohne Vertretung: Genehmiger WGC und die aus der Werks-Landkarte geerbte Person in ZAI.
ok(kz.zellen === 8 && kz.leer === 4 && kz.ohneVertretung === 2, `Stellen: 8, offen 4, ohne Vertretung 2 (${kz.zellen}/${kz.leer}/${kz.ohneVertretung})`);
ok(kz.vollBesetzt === 0, 'mit Lücken ist der Prozess nicht voll besetzt');
ok(kz.lueckenJeWerk.SHB === 2 && kz.lueckenJeWerk.ZAI === 2 && !kz.lueckenJeWerk.WGC, 'Lücken je Werk gezählt');
ok(kz.unbekannt.includes('kb1@dihag.com') && !kz.unbekannt.includes('max.muster@dihag.com'), 'Namen außerhalb des Verzeichnisses fallen auf');

/* ── 3) Bestätigung ── */
const ben = M.vwMeineRollen(d1, 'Max.Muster@dihag.com');
ok(ben.length === 1 && ben[0].werk === 'WGC' && ben[0].rolle === M.VW_WERK_ROLLE, 'eigene Benennung gefunden, Groß/klein egal');
const vertr = M.vwMeineRollen(d1, 'pruefer@dihag.com');
ok(vertr.length === 1 && vertr[0].vertretung && /\(Vertretung\)$/.test(vertr[0].rolle), 'Vertretungen werden mitgefragt');
ok(M.vwMeineRollen(d1, 'zai.chef@dihag.com').length === 0, 'aus der Werks-Landkarte geerbt: keine Benennung in der Kette');
const id = ben[0].id;
ok(id.startsWith(M.VW_PREFIX) && id.includes(':WGC:'), 'Kennung rolle:<Kachel>:<Werk>:<Rolle>');
const acks = [{ richtlinieId: id, version: '2026', benutzerUpn: 'max.muster@dihag.com' }];
ok(M.vwBestaetigt(acks, 'max.muster@dihag.com', id, 2026), 'Bestätigung für das Jahr erkannt');
ok(!M.vwBestaetigt(acks, 'max.muster@dihag.com', id, 2027), 'im neuen Jahr wieder offen');
ok(!M.vwIstRollenAck({ richtlinieId: '42' }) && M.vwIstRollenAck(acks[0]), 'Richtlinien-Bestätigungen bleiben getrennt');
const kz2 = M.vwKennzahlen(d1, { acks, jahr: 2026 });
ok(kz2.bestaetigt === 1 && kz2.benennungen === kz.benennungen, 'Bestätigte Benennungen gezählt');

/* ── 4) Sichtbarkeit ── */
ok(M.vwNamenSichtbar('WGC', ['*']), 'Konzernsicht sieht alle Namen');
ok(M.vwNamenSichtbar('WGC', ['WGC', 'SHB']) && !M.vwNamenSichtbar('ZAI', ['WGC', 'SHB']), 'Werk sieht nur die eigenen Namen');

/* ── 5) Startpaket ── */
const modelle = [
  { itemId: 'm1', title: 'E-Rechnung Rechnungseingang' }, { itemId: 'm2', title: 'E-Rechnung Eingangsprüfung' },
  { itemId: 'm3', title: 'E-Rechnung Rechnungseingang (IST)' }, { itemId: 'm4', title: 'E-Rechnung Rechnungsausgang' },
  { itemId: 'm5', title: 'Bedarfsanfrage' }, { itemId: 'm6', title: 'Bedarfsanfrage-Freigabelauf' },
  { itemId: 'm7', title: 'automatischer BANF Prozess (old)' },
];
const d2 = daten();
ok(M.vwStartpaketOffen(d2), 'Startpaket noch offen');
const erg = M.vwStartpaketAnwenden(d2, modelle);
const kon = d2.karten.KONZERN.kacheln;
const ein = kon.find(k => k.id === 'sap-s2p-rechnung');
ok(ein.prozesse.map(p => p.id).join() === 'm1,m2', 'Eingang: zwei SOLL-Modelle verknüpft, IST bleibt außen vor');
ok(ein.kette.werk.WGC.verantwortlich === 'max.muster@dihag.com' && ein.kette.ziel === 'Kosten senken', 'Vorhandene Namen und Ziel bleiben');
ok(ein.kette.werke.includes('EWA') && ein.kette.werke.includes('WGC'), 'Werke ergänzt, vorhandene behalten');
const aus = kon.find(k => k.id === 'sap-l2c-faktura');
ok(aus.prozesse.length === 1 && aus.kette && aus.kette.werke.includes('EIS'), 'Ausgang an der vorhandenen Kachel Faktura');
const bedarf = kon.find(k => vwName(k) === 'bedarfsanforderung');
function vwName(k) { return M.vwSchluessel(k.name); }
ok(bedarf && bedarf.band === 's2p' && bedarf.prozesse.map(p => p.id).join() === 'm5,m6' && bedarf.kette.werke.join() === 'SHB',
  'Bedarfsmeldung: fehlende Kachel im Band s2p angelegt, Modelle ohne das alte, Werk SHB');
ok(erg.length === 3 && erg[2].neu, 'drei Ketten gemeldet, die Bedarfsmeldung als neu');
ok(!M.vwStartpaketOffen(d2), 'danach ist nichts mehr offen');
M.vwStartpaketAnwenden(d2, modelle);
ok(ein.prozesse.length === 2 && kon.filter(k => vwName(k) === 'bedarfsanforderung').length === 1, 'ein zweiter Lauf verdoppelt nichts');

/* ── 6) Ansicht ── */
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const mount = { innerHTML: '' };
const felder = {};
const gespeichert = [];
let meine = ['*'];
let darf = true;
const ctx = {
  console, JSON, Date, Array, Object, String, Math, Set, Map, Promise, encodeURIComponent, setTimeout,
  esc, jsArg, toast: () => {}, STANDORTE: ['HOL', 'SHB', 'WGC', 'ZAI', 'EWA'],
  State: { user: { upn: 'max.muster@dihag.com', name: 'Max Muster' }, acks: [] },
  AdminState: { allAcks: [] },
  document: {
    getElementById: (x) => x === 'prozesse-mount' ? mount : (x === 'vw-ansicht' ? {} : (felder[x] || null)),
    querySelectorAll: () => [],
  },
  prozessModusLeiste: (a) => `<div class="modus">${a}</div>`,
  lkDarfSchreiben: () => darf, meineWerke: () => meine, lkPersonName: (u) => u,
  lkProzesseVon: () => [], lkNrText: (k) => 'P-' + String(k.nr).padStart(3, '0'),
  pzStandardInfo: (k) => ({ rahmen: { label: 'einheitlicher Rahmen' } }[k] || null), pzKpiNormal: () => [],
  pzStandardGewaehlt: (id) => (felder[id] || {}).value || '',
  pzStandardBeurteilungGewaehlt: (id) => (felder[id + '-beurteilung'] || {}).value || '',
  openModal: () => {}, closeModal: () => {},
  lkSpeichern: async (msg, was) => { gespeichert.push(was); return true; },
};
vm.createContext(ctx);
vm.runInContext(lies('js/verantwortungmodell.js'), ctx);
vm.runInContext(lies('js/verantwortung.js'), ctx);
ctx._lkDaten = daten();
vm.runInContext('var _lkDaten = this._lkDaten;', ctx);

vm.runInContext('renderVerantwortung()', ctx);
let h = mount.innerHTML;
ok(h.includes('Strategisch · Holding') && h.includes('Administrativ · Werk') && h.includes('Operativ · Rollen aus dem Ablauf'),
  'drei Ebenen sichtbar');
ok(h.includes('Kosten senken') && h.includes('eigner@dihag.com') && h.includes('einheitlicher Rahmen'), 'Holding mit Ziel, Eigner, Standard');
ok(h.includes('kb1@dihag.com') && h.includes('gen@dihag.com'), 'mit Konzernsicht stehen die Namen der Rollen da');
ok(h.includes('>offen<') && h.includes('entfällt') && h.includes('ohne Vertretung'), 'Lücke, entfällt und ohne Vertretung unterscheidbar');
ok(h.includes('Meine Rollen bestätigen'), 'eigene offene Benennung wird angeboten');
ok(h.includes('E-Rechnung und Bedarfsmeldung anlegen'), 'Startpaket wird angeboten, solange etwas fehlt');

meine = ['SHB'];
vm.runInContext('renderVerantwortung()', ctx);
h = mount.innerHTML;
ok(!h.includes('kb1@dihag.com') && h.includes('2 benannt'), 'fremdes Werk: Anzahl statt Namen bei den Rollen');
ok(h.includes('max.muster@dihag.com'), 'die Ebene Werk bleibt für alle sichtbar');

darf = false;
vm.runInContext('renderVerantwortung()', ctx);
h = mount.innerHTML;
ok(!h.includes('vwZelleDialog') && !h.includes('E-Rechnung und Bedarfsmeldung anlegen'), 'ohne Schreibrecht nichts zum Bearbeiten');

darf = true; meine = ['*'];
felder['vw-personen'] = { value: 'neu1@dihag.com, neu2@dihag.com' };
felder['vw-vertretung'] = { value: '' };
felder['vw-ohne'] = { checked: false };
await vm.runInContext(`vwZelleSpeichern('sap-s2p-rechnung', 'SHB', 'Kreditorenbuchhaltung')`, ctx);
const shb = ctx._lkDaten.karten.KONZERN.kacheln[0].kette.werk.SHB;
ok(JSON.stringify(shb.rollen.Kreditorenbuchhaltung.personen) === JSON.stringify(['neu1@dihag.com', 'neu2@dihag.com']), 'Rolle im Werk gespeichert');
ok(gespeichert.at(-1).includes('SHB') && gespeichert.at(-1).includes('Kreditorenbuchhaltung'), 'Verlaufseintrag nennt Werk und Rolle');

felder['vw-personen'] = { value: 'werk@dihag.com' };
felder['vw-vertretung'] = { value: 'werk2@dihag.com' };
await vm.runInContext(`vwZelleSpeichern('sap-s2p-rechnung', 'SHB', '')`, ctx);
ok(shb.verantwortlich === 'werk@dihag.com' && shb.vertretung === 'werk2@dihag.com', 'Ebene Werk gespeichert');

felder['vw-ziel'] = { value: 'Durchlaufzeit halbieren' };
felder['vw-eigner'] = { value: 'neuer.eigner@dihag.com' };
felder['vw-standard'] = { value: 'einheitlich,lokal' };
felder['vw-standard-beurteilung'] = { value: 'Eingang einheitlich, Kontierung im Werk' };
await vm.runInContext(`vwHoldingSpeichern('sap-s2p-rechnung')`, ctx);
const kk = ctx._lkDaten.karten.KONZERN.kacheln[0];
ok(kk.kette.ziel === 'Durchlaufzeit halbieren' && kk.prozesseigner === 'neuer.eigner@dihag.com' && kk.standardisierung === 'einheitlich,lokal',
  'Holding gespeichert');
ok(kk.standardBeurteilung === 'Eingang einheitlich, Kontierung im Werk', 'Mischform mit Beurteilung gespeichert');
ok(/Prozesseigner: eigner@dihag\.com → neuer\.eigner@dihag\.com/.test(gespeichert.at(-1)), 'Wechsel des Eigners steht im Verlauf');

/* ── 6b) Aus der Rolle in die Bahn ── */
const modale = [];
const geoeffnet = [];
const marker = [];
let viewbox = null;
const toolbar = { kinder: [], get children() { return this.kinder; }, querySelector: () => null,
  insertBefore(el) { this.kinder.unshift(el); } };
ctx.openModal = (html) => modale.push(html);
// Wie das echte Speichern: danach steht die Ansicht neu da (_lkNachSpeichern).
ctx.lkSpeichern = async (msg, was) => { gespeichert.push(was); vm.runInContext('renderVerantwortung()', ctx); return true; };
ctx.lkProzesseVon = () => [{ itemId: 'm1', title: 'Rechnungseingang' }, { itemId: 'm2', title: 'Freigeben' }];
ctx.spGetProcessXml = async (id) => id === 'm1' ? xml : xml.replace('id="L2"', 'id="L7"');
ctx.document.querySelector = (s) => s.includes('view-toolbar') ? toolbar : null;
ctx.document.createElement = () => ({});
ctx.openProcessAnsicht = async (id) => {
  geoeffnet.push(id);
  vm.runInContext(`_procEditing = { itemId: ${JSON.stringify(id)} };`, ctx);
};
ctx.document.getElementById = (x) => x === 'prozesse-mount' ? mount : (x === 'proc-ansicht' || x === 'vw-ansicht' ? {} : (felder[x] || null));
vm.runInContext(`var _procEditing = null; var _bpmnModeler = { get(n) {
  if (n === 'elementRegistry') return { get: (id) => ({ id, x: 100, y: 200, width: 900, height: 120 }) };
  if (n === 'canvas') return { viewbox: (v) => { if (v) this.__vb = v; return { outer: { width: 1200, height: 500 } }; }, addMarker: (id, m) => this.__m.push([id, m]) };
  return { select: () => {} };
}, __m: [] };`, ctx);
vm.runInContext(`_lkDaten.karten.KONZERN.kacheln[0].kette.extra = ['Prozessbeauftragte'];`, ctx);
await vm.runInContext('vwRollenAktualisieren()', ctx);
h = mount.innerHTML;
ok(/vwZurBahn\(.*Kreditorenbuchhaltung/.test(h) && h.includes('↗ Ablauf (2)'), 'Rolle mit Bahn in zwei Modellen: Sprung-Knopf mit Anzahl');
ok(h.includes('>Prozessbeauftragte</td>'), 'von Hand ergänzte Rolle ohne Bahn bekommt keinen Knopf');
await vm.runInContext(`vwZurBahn('sap-s2p-rechnung', 'Kreditorenbuchhaltung')`, ctx);
ok(modale.length === 1 && modale[0].includes('Rechnungseingang') && modale[0].includes('Freigeben') && !geoeffnet.length,
  'zwei Modelle: erst fragen, welches');
await vm.runInContext(`vwZurBahn('sap-s2p-rechnung', 'Kreditorenbuchhaltung', 1)`, ctx);
const bm = vm.runInContext('_bpmnModeler', ctx);
ok(geoeffnet.join() === 'm2', 'das gewählte Modell wird geöffnet');
ok(bm.__vb && bm.__vb.width === 1200 && bm.__vb.x === -50 && bm.__vb.y === 10,
  `schmale Bahn: Maßstab 1, waagrecht und senkrecht mittig (${JSON.stringify(bm.__vb)})`);
const breit = vm.runInContext(`vwBahnAusschnitt({ x: 0, y: 1000, width: 5000, height: 140 },
  [{ x: 400, width: 100 }, { x: 3300, width: 100 }], { width: 1200, height: 500 })`, ctx);
ok(Math.round(breit.width) === 2000 && breit.x === 340 && Math.round(breit.y) === 653,
  `breite Bahn: nicht kleiner als Maßstab 0,6, Beginn am ersten Schritt, mittig auf der Bahn (${JSON.stringify(breit)})`);
ok(bm.__m.some(([id, m]) => id === 'L7' && m === 'vw-bahn'), 'die Bahn des gewählten Modells wird markiert');
ok(toolbar.kinder.length === 1 && toolbar.kinder[0].textContent.includes('Zurück zur Verantwortung'), 'Knopf zurück zur Kette');
const vorher = vm.runInContext('_vwOffen', ctx);
ctx.setProzessModus = (m) => { ctx.__modus = m; };
toolbar.kinder[0].onclick();
ok(ctx.__modus === 'kette' && vm.runInContext('_vwOffen', ctx) === 'sap-s2p-rechnung' && vorher === '', 'zurück landet in der Kette, aus der man kam');

/* ── 6c) Modelle gleichzeitig lesen, jedes einmal ── */
const gelesenVon = {};
let laufend = 0, hoechstens = 0;
ctx.spGetProcessXml = async (id) => {
  gelesenVon[id] = (gelesenVon[id] || 0) + 1;
  laufend++; hoechstens = Math.max(hoechstens, laufend);
  await null; await null;
  laufend--;
  return id === 'm1' ? xml : xml.replace('id="L2"', 'id="L7"');
};
// Eine zweite Kette mit denselben Modellen: gelesen wird trotzdem jedes nur einmal.
vm.runInContext(`{ const k0 = _lkDaten.karten.KONZERN.kacheln[0];
  _lkDaten.karten.KONZERN.kacheln.push(Object.assign(JSON.parse(JSON.stringify(k0)), { id: k0.id + '-zwei', name: k0.name + ' (zwei)' })); }`, ctx);
const kettenZahl = vm.runInContext('vwKetten(_vwDaten()).length', ctx);
vm.runInContext('_vwBahnenCache = {}', ctx);
await vm.runInContext('vwRollenAktualisieren()', ctx);
ok(kettenZahl === 2 && gelesenVon.m1 === 1 && gelesenVon.m2 === 1 && hoechstens === 2,
  `Fehlende Modelle werden gleichzeitig gelesen, jedes einmal, auch wenn es in zwei Ketten hängt (${kettenZahl} Ketten)`);
ok(/↗ Ablauf \(2\)/.test(mount.innerHTML), 'und die Sprünge in die Bahnen stehen danach wie vorher da');
await vm.runInContext('vwRollenAktualisieren()', ctx);
ok(gelesenVon.m1 === 1 && gelesenVon.m2 === 1, 'Ein zweiter Lauf liest nichts neu');
vm.runInContext('_lkDaten.karten.KONZERN.kacheln.pop()', ctx);

/* ── 7) Einbindung ── */
const modul = lies('js/module.js');
ok(/'verantwortungmodell', 'clevelreport'/.test(modul), 'Modell im Verwaltungsblock vor dem C-Level-Bericht');
ok(/'prozessmatrix', 'verantwortung'/.test(modul), 'Ansicht lädt mit dem Reiter Prozesse');
const proz = lies('js/prozesse.js');
ok(proz.includes(`knopf('kette'`) && proz.includes(`'kette' && typeof initVerantwortung`), 'Modus „Verantwortung" im Reiter Prozesse');
ok(lies('js/landkarte.js').includes(`modus === 'kette' && typeof renderVerantwortung`), 'nach dem Speichern bleibt die Ansicht stehen');
ok(lies('js/app.js').includes(`params.get('kette')`) , 'Link ?kette= führt in die Kette');
const cl = lies('js/clevelreport.js');
ok(cl.includes('vwKennzahlen(') && cl.includes(`'ISO 5.3'`), 'C-Level-Bericht rechnet die Besetzung mit und bewertet Kap. 5.3');

/* ── 8) Keine Namen im Code ── */
const code = lies('js/verantwortungmodell.js') + lies('js/verantwortung.js');
ok(!/[a-z0-9._-]+@(dihag|[a-z-]+guss|eurometall)\.[a-z]+/i.test(code.replace(/name@dihag\.com|name2@dihag\.com/g, '')),
  'keine echten Adressen im Code, nur Platzhalter');

console.log(`\n${fail ? '✗' : '✓'} ${pass} grün, ${fail} rot`);
process.exit(fail ? 1 : 0);
