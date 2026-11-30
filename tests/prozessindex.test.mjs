/**
 * Der Index der Modelle (prozessindex.json): Fälligkeiten und Kennzahlen lesen
 * die Angaben aller Modelle aus einer Datei statt aus rund hundert.
 *
 * Anlass (gemessen am 30.11.2026 auf rms.dihag.de, kalt): Fälligkeiten luden
 * 104 Modelle und waren nach 10,3 s fertig, Kennzahlen nach 11,6 s, in jeder
 * Sitzung neu. Rechenzeit spielte keine Rolle, die Zeit lag im Netz.
 *
 * Geprüft wird: Ein Eintrag gilt nur zum Stand seiner Datei, gelesen werden
 * nur neue und geänderte Modelle, gespeichert wird im Hintergrund und nur von
 * Konten, die Prozesse bearbeiten dürfen. Ein fehlender oder kaputter Index
 * heißt: lesen wie früher.
 */
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { fileURLToPath } from 'url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lies = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };

const ctx = { console, TextEncoder, TextDecoder, encodeURIComponent, setTimeout, module: { exports: {} } };
ctx.window = ctx; ctx.globalThis = ctx; ctx.location = { origin: '', pathname: '' };

/* Ein kleines SharePoint: Modelle in d1, der Index im Konfig-Ordner von app. */
const modelle = {};             // itemId → XML
let indexDatei = null;          // gespeicherter Inhalt (Text) oder null
let schreibenGeht = true;
const abrufe = [];
const warte = (ms) => new Promise(r => setTimeout(r, ms));
const INDEX = /\/drives\/app\/root:\/Richtlinienmanagement\/prozessindex\.json:\/content$/;
ctx.fetch = async (url, opt) => {
  const methode = (opt && opt.method) || 'GET';
  abrufe.push({ url, methode });
  await warte(2);
  const antwort = (status, text) => ({ ok: status < 300, status, text: async () => text, json: async () => JSON.parse(text), headers: { get: () => null } });
  if (INDEX.test(url) && methode === 'GET') return indexDatei === null ? antwort(404, 'itemNotFound') : antwort(200, indexDatei);
  if (INDEX.test(url) && methode === 'PUT') {
    if (!schreibenGeht) return antwort(403, 'accessDenied');
    indexDatei = new TextDecoder().decode(opt.body);
    return antwort(200, JSON.stringify({ id: 'idx', lastModifiedDateTime: '2026-11-30T10:00:00Z' }));
  }
  const m = /\/drives\/d1\/items\/([^/]+)\/content$/.exec(url);
  if (m) return modelle[m[1]] !== undefined ? antwort(200, modelle[m[1]]) : antwort(404, 'nix');
  if (/\/drives\/d1\/root:\/Prozesse\/.+:\/content$/.test(url) && methode === 'PUT')
    return antwort(200, JSON.stringify({ id: 'm9', name: 'Neu.bpmn', lastModifiedDateTime: '2026-11-30T11:00:00Z', size: 77 }));
  return antwort(404, 'nix');
};
vm.createContext(ctx);
vm.runInContext(lies('js/prozessmodell.js'), ctx);
vm.runInContext(lies('js/sharepoint.js'), ctx);
vm.runInContext(`acquireToken = async () => "tok";
  spInit = async () => { _sp.appDriveId = "app"; };
  _ismsLib = async () => { _sp.ismsDriveId = "d1"; };
  _prozessOrdnerSicherstellen = async () => "";`, ctx);
const lauf = (code) => vm.runInContext(code, ctx);
const modellAbrufe = () => abrufe.filter(a => /\/drives\/d1\/items\/[^/]+\/content$/.test(a.url)).length;
const indexSchreiben = () => abrufe.filter(a => INDEX.test(a.url) && a.methode === 'PUT').length;
const neueSitzung = () => lauf('_pzIndex = null; _procXml.clear();');
const fertigGespeichert = () => lauf('(_pzIndexSchreiben || Promise.resolve()).catch(() => {})');

const xml = (status, kinder) => `<bpmn:definitions><bpmn:process><bpmn:documentation>Prozessmanagement: x
[[rms:pm=${status}|eigner@dihag.com|||2027-01-31]]${kinder ? `\n[[rms:unter=${kinder}]]` : ''}
Tom &amp; Jerry</bpmn:documentation></bpmn:process></bpmn:definitions>`;
modelle.m1 = xml('freigegeben', 'm2');
modelle.m2 = xml('entwurf');
modelle.m3 = '<bpmn:definitions/>';
const liste = [
  { itemId: 'm1', title: 'Einkauf', modified: '2026-11-01T08:00:00Z', size: 100 },
  { itemId: 'm2', title: 'Bestellung', modified: '2026-11-02T08:00:00Z', size: 200 },
  { itemId: 'm3', title: 'Leer', modified: '2026-11-03T08:00:00Z', size: 20 },
];
ctx.liste = liste;

/* ── 1) Die Regeln (prozessmodell.js) ── */
const e1 = lauf('pzIndexEintrag(' + JSON.stringify(modelle.m1) + ', "s1")');
ok(e1.s === 's1' && e1.m && e1.m.status === 'freigegeben' && e1.m.naechsteUeberpruefung === '2027-01-31' && e1.k.join() === 'm2',
  'Ein Eintrag: Stand, Angaben zum Prozessmanagement, Unter- und Nebenprozesse');
ok(lauf('pzIndexEintrag("<x/>", "s").m') === null && lauf('pzIndexEintrag("<x/>", "s").k.length') === 0, 'Ein Modell ohne Angaben ergibt einen leeren Eintrag');
ok(JSON.stringify(lauf('pzIndexEintrag(' + JSON.stringify(modelle.m1) + ', "s")')) === JSON.stringify({ s: 's', m: lauf('pzPmAusText(' + JSON.stringify(modelle.m1.split('&amp;').join('&')) + ')'), k: ['m2'] }),
  'Dieselbe Lesart wie bisher in Fälligkeiten und Kennzahlen (&amp; aufgelöst)');
ok(Object.keys(lauf('pzIndexNormal({ version: 99, modelle: { a: { s: "x" } } })').modelle).length === 0
  && Object.keys(lauf('pzIndexNormal(null)').modelle).length === 0 && Object.keys(lauf('pzIndexNormal("kaputt")').modelle).length === 0,
  'Andere Version, nichts oder Unlesbares ergibt einen leeren Index');
const n = lauf('pzIndexNormal({ version: 1, modelle: { a: { s: "x", m: null, k: [1, "b"] }, b: { s: "" }, c: "nix", d: { m: {} } } })');
ok(Object.keys(n.modelle).join() === 'a' && n.modelle.a.k.join() === '1,b', 'Einträge ohne Stand fallen heraus, Kennungen werden Text');
ctx.ix = { version: 1, modelle: { m1: { s: '2026-11-01T08:00:00Z|100', m: { status: 'a' }, k: [] }, m2: { s: 'alt', m: null, k: [] } } };
const ab = lauf('pzIndexAbgleich(ix, liste, spProzessStand)');
ok(ab.angaben.size === 1 && ab.angaben.get('m1').pm.status === 'a' && ab.offen.map(p => p.itemId).join() === 'm2,m3',
  'Abgleich: Passender Stand kommt aus dem Index, geänderte und neue Modelle sind zu lesen');
ok(lauf('pzIndexAbgleich(ix, [{ itemId: "m1" }], () => "").offen.length') === 1, 'Ohne Stand in der Liste gilt kein Eintrag');
const gemischt = lauf('pzIndexMischen(ix, { m1: { s: "2026-10-01T00:00:00Z|1", m: null, k: [] }, m2: { s: "neu", m: null, k: [] }, m4: { s: "2026-11-04T00:00:00Z|4", m: null, k: [] }, m5: { s: "" } })');
ok(gemischt.modelle.m1.s === '2026-11-01T08:00:00Z|100' && gemischt.modelle.m2.s === 'neu' && gemischt.modelle.m4 && !gemischt.modelle.m5,
  'Mischen: Ein älterer Stand überschreibt keinen jüngeren, Neues kommt dazu, ohne Stand nichts');
ok(lauf('ix.modelle.m4') === undefined, 'Mischen ändert den alten Index nicht');

/* ── 2) Erster Aufruf ohne Index: alles lesen, im Hintergrund speichern ── */
let ang = await lauf('spProzessAngaben(liste)');
await fertigGespeichert();
ok(modellAbrufe() === 3 && ang.size === 3 && ang.get('m1').pm.status === 'freigegeben' && ang.get('m1').kinder.join() === 'm2' && ang.get('m3').pm === null,
  'Ohne Index: alle drei Dateien gelesen, Angaben wie bisher');
const gespeichert = JSON.parse(indexDatei);
ok(indexSchreiben() === 1 && gespeichert.version === 1 && Object.keys(gespeichert.modelle).sort().join() === 'm1,m2,m3' && gespeichert.modelle.m2.s === '2026-11-02T08:00:00Z|200',
  'und einmal gespeichert, je Modell mit dem Stand seiner Datei');

/* ── 3) Dieselbe Sitzung, dann eine neue: keine Datei mehr ── */
await lauf('spProzessAngaben(liste)');
ok(modellAbrufe() === 3 && indexSchreiben() === 1, 'Zweite Ansicht derselben Sitzung: kein Abruf, nichts zu speichern');
neueSitzung();
ang = await lauf('spProzessAngaben(liste)');
ok(modellAbrufe() === 3 && ang.get('m1').pm.status === 'freigegeben' && ang.get('m1').kinder.join() === 'm2', 'Neue Sitzung: alles aus dem Index, keine einzige Modelldatei');

/* ── 4) Ein Modell geändert: nur dieses lesen ── */
modelle.m2 = xml('ausgerollt');
neueSitzung();
liste[1].modified = '2026-11-29T09:00:00Z';
ang = await lauf('spProzessAngaben(liste)');
await fertigGespeichert();
ok(modellAbrufe() === 4 && ang.get('m2').pm.status === 'ausgerollt' && JSON.parse(indexDatei).modelle.m2.s === '2026-11-29T09:00:00Z|200',
  'Ein geändertes Modell: genau eine Datei gelesen, der Index erneuert');

/* ── 5) Wer Prozesse nicht bearbeiten darf, ergänzt nichts ── */
modelle.m4 = xml('identifiziert');
liste.push({ itemId: 'm4', title: 'Neu', modified: '2026-11-30T07:00:00Z', size: 40 });
ctx.canWriteTab = (t) => t !== 'prozesse';
neueSitzung();
const vorher = indexSchreiben();
ang = await lauf('spProzessAngaben(liste)');
await fertigGespeichert();
ok(ang.get('m4').pm.status === 'identifiziert' && indexSchreiben() === vorher, 'Nur Lesezugriff: Das neue Modell wird gelesen, der Index nicht geschrieben');
delete ctx.canWriteTab;

/* ── 6) Speichern scheitert oder der Index ist kaputt: die Ansicht merkt nichts ── */
schreibenGeht = false;
neueSitzung();
ang = await lauf('spProzessAngaben(liste)');
await fertigGespeichert();
ok(ang.get('m4').pm.status === 'identifiziert' && !JSON.parse(indexDatei).modelle.m4, 'Abgelehntes Speichern bricht die Ansicht nicht ab');
schreibenGeht = true;
indexDatei = 'kein json';
neueSitzung();
const z = modellAbrufe();
ang = await lauf('spProzessAngaben(liste)');
await fertigGespeichert();
ok(modellAbrufe() === z + 4 && ang.size === 4 && Object.keys(JSON.parse(indexDatei).modelle).length === 4, 'Kaputter Index: alles neu gelesen und neu geschrieben');

/* ── 7) Ein nicht lesbares Modell ── */
liste.push({ itemId: 'weg', title: 'Gelöscht', modified: '2026-11-30T08:00:00Z', size: 5 });
neueSitzung();
ang = await lauf('spProzessAngaben(liste)');
await fertigGespeichert();
ok(ang.get('weg').pm === null && ang.get('weg').kinder.length === 0 && !JSON.parse(indexDatei).modelle.weg, 'Nicht lesbar: ohne Angaben, und nicht in den Index');
liste.pop();

/* ── 8) Speichern eines Modells trägt es gleich ein ── */
neueSitzung();
await lauf('spSaveProcess("Neu", ' + JSON.stringify(xml('freigegeben', 'm1')) + ', "")');
await fertigGespeichert();
const m9 = JSON.parse(indexDatei).modelle.m9;
ok(m9 && m9.s === '2026-11-30T11:00:00Z|77' && m9.m.status === 'freigegeben' && m9.k.join() === 'm1', 'Nach dem Speichern steht das Modell mit seinem neuen Stand im Index');
const vorM9 = modellAbrufe();
ang = await lauf('spProzessAngaben([{ itemId: "m9", title: "Neu", modified: "2026-11-30T11:00:00Z", size: 77 }])');
ok(modellAbrufe() === vorM9 && ang.get('m9').pm.status === 'freigegeben', 'und keine Ansicht muss die Datei dafür lesen');

/* ── 8b) Der Eintrag der Modellliste (e) ── */
ctx.ix2 = { version: 1, modelle: { m1: { s: 'st1', m: null, k: [], e: { p: ['7'], d: 0, k: false, i: '', u: [], m: null, g: { u: [], n: [] }, h: 'abc' } } } };
const mit = lauf('pzIndexMischen(ix2, { m1: { s: "st1", m: { status: "x" }, k: ["m2"] } })').modelle.m1;
ok(mit.e && mit.e.h === 'abc' && mit.m.status === 'x' && mit.k.join() === 'm2', 'Gleicher Stand ohne e (aus Fälligkeiten): Der Eintrag der Modellliste bleibt');
const ersetzt = lauf('pzIndexMischen(ix2, { m1: { s: "st2", m: null, k: [] } })').modelle.m1;
ok(ersetzt.s === 'st2' && !ersetzt.e, 'Neuer Stand: Der alte Eintrag der Modellliste gilt nicht mehr');
ok(lauf('pzIndexNormal(ix2).modelle.m1.e.h') === 'abc' && lauf('pzIndexNormal({ version: 1, modelle: { a: { s: "x", e: "kaputt" } } }).modelle.a.e') === undefined,
  'Der Eintrag der Modellliste wird mitgelesen, Unlesbares nicht');
lauf('procEintragAusXml = (x) => ({ p: ["42"], d: 0, k: false, i: "", u: [], m: null, g: { u: [], n: [] }, h: "h1" })');
neueSitzung();
await lauf('spSaveProcess("Neu", ' + JSON.stringify(xml('freigegeben')) + ', "")');
await fertigGespeichert();
ok(JSON.parse(indexDatei).modelle.m9.e && JSON.parse(indexDatei).modelle.m9.e.p.join() === '42', 'Speichern im Reiter Prozesse legt den Eintrag der Modellliste gleich mit ab');
lauf('delete globalThis.procEintragAusXml');

/* ── 8c) Die Modellliste liest zuerst im Index ── */
{
  const pctx = { console, setTimeout, clearTimeout, esc: (s) => String(s), module: { exports: {} },
    document: { getElementById: () => null, querySelectorAll: () => [], addEventListener() {} }, location: { search: '' } };
  let speicherSchreiben = 0;
  pctx.localStorage = { _s: {}, getItem(k) { return this._s[k] || null; }, setItem(k, v) { speicherSchreiben++; this._s[k] = v; } };
  pctx.window = pctx; pctx.globalThis = pctx;
  vm.createContext(pctx);
  for (const f of ['js/util.js', 'js/prozessmodell.js', 'js/prozessschema.js', 'js/prozesse.js']) vm.runInContext(lies(f), pctx);
  const plauf = (code) => vm.runInContext(code, pctx);
  const dateien = { a: xml('freigegeben', 'b'), b: xml('identifiziert'), c: xml('ausgerollt'), d: xml('freigegeben') };
  const eA = plauf('procEintragAusXml(' + JSON.stringify(dateien.a) + ')');
  const pIndex = { version: 1, modelle: {
    a: { s: 'A|1', m: null, k: [], e: eA },                       // passt
    c: { s: 'C-alt|1', m: null, k: [], e: eA },                   // anderer Stand
    d: { s: 'D|1', m: null, k: [], e: ['7'] },                    // ältere Form
  } };
  const gelesen = [], eingetragen = [];
  pctx.spProzessIndexHolen = async () => pIndex;
  pctx.spProzessStand = (p) => `${p.modified}|${p.size}`;
  pctx.spProzessIndexEintragen = (neu) => eingetragen.push(neu);
  pctx.spGetProcessXml = async (id) => { gelesen.push(id); return dateien[id]; };
  pctx.liste = [{ itemId: 'a', modified: 'A', size: 1 }, { itemId: 'b', modified: 'B', size: 1 }, { itemId: 'c', modified: 'C', size: 1 }, { itemId: 'd', modified: 'D', size: 1 }];
  const fertigFuer = [];
  pctx.fertig = (p, e) => fertigFuer.push(p.itemId + ':' + (e && e.p ? 'ja' : 'nein'));
  const n1 = await plauf('procEintraegeLaden(liste, fertig)');
  ok(gelesen.sort().join() === 'b,c,d' && n1 === 4, 'Aus dem Index kommt, was zum Stand passt; gelesen werden nur das neue, das geänderte und das in alter Form');
  ok(fertigFuer.sort().join() === 'a:ja,b:ja,c:ja,d:ja', 'Jedes Modell meldet sich fertig, auch das aus dem Index');
  ok(plauf('procEintragVon(liste[0]).p.join()') === eA.p.join() && plauf('procEintragVon(liste[0]).h') === eA.h, 'Der Eintrag aus dem Index steht in der Liste wie gelesen');
  ok(eingetragen.length === 1 && Object.keys(eingetragen[0]).sort().join() === 'b,c,d' && eingetragen[0].b.e && eingetragen[0].b.s === 'B|1' && eingetragen[0].b.m.status === 'identifiziert',
    'Was gelesen werden musste, geht gesammelt in den Index, mit Stand, Angaben und dem Eintrag der Liste');
  ok(speicherSchreiben === 4, `Der Speicher des Browsers wird für die Treffer aus dem Index einmal geschrieben, nicht je Modell (${speicherSchreiben} Schreibvorgänge: 1 + 3 gelesene)`);
  const n2 = await plauf('procEintraegeLaden(liste, fertig)');
  ok(n2 === 0 && gelesen.length === 3 && eingetragen.length === 1, 'Ein zweiter Aufruf findet alles schon vor');
}

/* ── 9) Die Ansichten ── */
const F = lies('js/faelligkeit.js'), K = lies('js/kennzahlen.js');
ok(/const angaben = await spProzessAngaben\(liste\);/.test(F) && /const angaben = await spProzessAngaben\(liste\);/.test(K)
  && !/spGetProcessXml/.test(F) && !/spGetProcessXml/.test(K), 'Fälligkeiten und Kennzahlen lesen keine Modelldatei mehr selbst');
ok(/prozessindex\.json/.test(lies('js/dokumentation.js')), 'Die Dokumentation nennt den Index');
const init = (K.match(/async function initKennzahlen\(\) \{[\s\S]*?\n\}/) || [''])[0];
ok(init.indexOf('_kzProzesseLaden();') > 0 && init.indexOf('_kzProzesseLaden();') < init.indexOf('await spGetKennzahlen()') && init.split('_kzProzesseLaden(').length === 2,
  'Kennzahlen: Die Prozesskennzahlen laden gleichzeitig mit den Listen, nicht danach, und nur einmal');

console.log(`\n${fail ? '✗' : '✓'} ${pass} grün, ${fail} rot`);
process.exit(fail ? 1 : 0);
