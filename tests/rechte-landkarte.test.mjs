/**
 * Wer in der Landkarte steht, sieht sie auch – und die Berichte rechnen mit dem
 * gespeicherten Stand.
 *
 * Am 13.12.2026 zwei Befunde:
 *   1. Sechs Personen standen als Verantwortliche in der Landkarte, ohne den
 *      Reiter „Prozesse & Landkarte“ zu haben. Niemand hatte daran gedacht.
 *   2. Der C-Level-Bericht rechnete mit der Karte vom Start der Sitzung. Eine
 *      Verantwortung, die in einem anderen Fenster eingetragen war, fehlte.
 *
 * Dazu die Verwaltung der Rechte selbst: Namen statt Adressen, Hinweise zum
 * Aufräumen, Schutz gegen gleichzeitiges Überschreiben und ein Protokoll.
 */
import fs from 'fs';
import vm from 'vm';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };
const lies = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').split('\r\n').join('\n');

const acc = lies('js/access.js');
const eins = lies('js/einstellungen.js');
const sp = lies('js/sharepoint.js');
const lk = lies('js/landkarte.js');
const bericht = lies('js/landkartebericht.js');
const clevel = lies('js/clevelreport.js');
const proz = lies('js/prozesse.js');

/* ══ 1) Personen der Landkarte ══ */
const ctx = {
  console,
  document: { getElementById: () => null, addEventListener: () => {} },
  State: { myRoles: [], myGroups: [] },
  getAuthUser: () => ({ username: 'admin@dihag.com' }),
};
ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(acc, ctx);
const w = (a) => vm.runInContext(a, ctx);

ctx.__daten = {
  karten: {
    KONZERN: { kacheln: [
      { id: 'k1', nr: 1, art: 'kette', name: 'Lead to Cash', verantwortlich: 'Erika.Muster@Beispiel.de' },
      { id: 'k2', nr: 2, art: 'kette', name: 'Planung bis Lieferung', verantwortlich: 'Werksleitung' },
      { id: 'k3', nr: 3, art: 'kette', name: 'Source to Pay', verantwortlich: 'erika.muster@beispiel.de', vertretung: 'max@beispiel.de' },
      { id: 'p1', nr: 4, name: 'Regelwerke', verantwortlich: 'anna@beispiel.de', prozesseigner: 'anna@beispiel.de' },
    ] },
    SHB: { kacheln: [{ id: 's1', name: 'Gießen', prozesseigner: 'max@beispiel.de' }] },
  },
};
const lp = w('landkartePersonen(__daten)');
ok(lp.personen.length === 3, 'Drei Personen, gleich wie oft und wie geschrieben sie eingetragen sind');
ok(lp.personen[0].key === 'erika.muster@beispiel.de' && lp.personen[0].rollen.length === 2,
  'Wer die meisten Ketten verantwortet, steht oben, die Adresse klein geschrieben');
ok(lp.personen.find(p => p.key === 'max@beispiel.de').rollen.map(r => r.label).sort().join() === 'Prozesseigner,Vertretung',
  'Vertretung und Prozesseigner zählen mit, auch auf den Karten der Werke');
ok(lp.funktionen.length === 1 && lp.funktionen[0].text === 'Werksleitung' && lp.funktionen[0].kachel === 'Planung bis Lieferung',
  '„Werksleitung“ ist eine Funktion und kein Konto: getrennt ausgewiesen');
ok(w('landkartePersonen(null).personen.length') === 0, 'Ohne Landkarte keine Personen und kein Fehler');

/* ══ 2) Hat eine andere Person den Reiter? ══ */
ctx.__cfg = {
  admins: ['admin@dihag.com'],
  reiterRechte: {
    prozesse: { lesen: ['leser@dihag.com', 'schreiber@dihag.com', 'domaene:gienanth.de'], schreiben: ['schreiber@dihag.com'] },
    notfall: { lesen: ['leser@dihag.com'], domaenen: ['dihag.com'] },
  },
};
ok(w("personHatReiter('prozesse', 'Admin@dihag.com', __cfg)") === 'admin', 'Admins haben jeden Reiter');
ok(w("personHatReiter('prozesse', 'leser@dihag.com', __cfg)") === 'L', 'Der eigene Eintrag zählt');
ok(w("personHatReiter('prozesse', 'schreiber@dihag.com', __cfg)") === 'S', 'Schreiben geht vor Lesen');
ok(w("personHatReiter('prozesse', 'max@gienanth.de', __cfg)") === 'L', 'Die Gesellschaft (Domäne) zählt');
ok(w("personHatReiter('prozesse', 'neu@dihag.com', __cfg)") === '', 'Ohne Eintrag kein Recht');
ok(w("personHatReiter('notfall', 'leser@gienanth.de', { reiterRechte: { notfall: { lesen: ['leser@gienanth.de'], domaenen: ['dihag.com'] } } })") === '',
  'Die Trennung nach Gesellschaft schlägt den Eintrag');

/* ══ 3) Protokoll der Änderungen ══ */
ctx.__alt = {
  admins: ['admin@dihag.com'], pruefer: ['p@dihag.com'], trennungInhalte: false,
  reiterRechte: { prozesse: { lesen: ['a@dihag.com', 'b@dihag.com'], schreiben: ['b@dihag.com'] } },
};
ctx.__neu = {
  admins: ['admin@dihag.com'], pruefer: ['q@dihag.com'], trennungInhalte: true,
  reiterRechte: {
    prozesse: { lesen: ['a@dihag.com', 'b@dihag.com', 'c@dihag.com'], schreiben: [] },
    notfall: { lesen: [], domaenen: ['dihag.com'] },
  },
};
const aend = w("rechteAenderungen(__alt, __neu, (k) => k === 'c@dihag.com' ? 'Carla C' : '')");
ok(aend.some(z => z === 'Carla C: Prozesse & Landkarte: kein Zugriff → Lesen'), 'Eine neue Freigabe steht mit Namen und Reiter im Protokoll');
ok(aend.some(z => z === 'b@dihag.com: Prozesse & Landkarte: Schreiben → Lesen'), 'Eine Herabstufung auch, ohne Namen bleibt die Adresse');
ok(!aend.some(z => z.startsWith('a@dihag.com')), 'Wer unverändert bleibt, steht nicht drin');
ok(aend.some(z => /Konformitätsprüfung: q@dihag.com aufgenommen/.test(z)) && aend.some(z => /Konformitätsprüfung: p@dihag.com entfernt/.test(z)),
  'Rollenlisten: aufgenommen und entfernt');
ok(aend.some(z => /Notfall & Krisenstab: nur noch für dihag.com/.test(z)), 'Die Trennung je Reiter wird protokolliert');
ok(aend.some(z => /Inhalte nach Gesellschaft trennen: eingeschaltet/.test(z)), 'Der Schalter für die Inhalte auch');
ok(w('rechteAenderungen(__alt, JSON.parse(JSON.stringify(__alt))).length') === 0, 'Ohne Änderung kein Eintrag');
ok(/RECHTE_PROTOKOLL_MAX = \d+/.test(acc) && /\.slice\(0, RECHTE_PROTOKOLL_MAX\)/.test(eins),
  'Das Protokoll ist begrenzt, damit die Datei beim Start nicht wächst und wächst');
ok(/rechteHistorie = \[\{ am: new Date\(\)\.toISOString\(\), von: /.test(eins), 'Mit Zeitpunkt und Person, neueste zuerst');

/* ══ 4) Speichern überschreibt keine fremden Änderungen ══ */
ok(/async function spAccessConfigMeta/.test(sp) && /async function spLoadAccessConfigStand/.test(sp), 'Der Zeitstempel der Rechte-Datei ist lesbar');
ok(/return \(item && item\.lastModifiedDateTime\) \|\| '';\n\}\n\n\/\* Zwei Admins/.test(sp), 'Speichern liefert den neuen Stand zurück');
ok(/jetzt && jetzt !== _cfgStand/.test(eins) && /Nicht gespeichert: Die Einstellungen wurden inzwischen an anderer Stelle geändert/.test(eins),
  'Hat jemand anders inzwischen gespeichert, wird nichts überschrieben');
ok(/_cfgFrischLaden\(\);\n\}/.test(eins) && /setRuntimeConfig\(accessConfigNormal\(r\.daten\)\)/.test(eins),
  'Beim Öffnen der Einstellungen gilt der aktuelle Stand, nicht der vom Start der App');
ok(/function accessConfigNormal\(cfg\)/.test(acc) && /_runtimeConfig = accessConfigNormal\(cfg\)/.test(acc),
  'Start und Einstellungen bringen die Datei auf dieselbe Form');

/* ══ 5) Die Verwaltung selbst ══ */
ok(/id="rr-landkarte"/.test(eins) && /function rrLandkarteFreigeben/.test(eins), 'Der Abgleich mit der Landkarte steht über der Matrix');
ok(/_rrSetzen\('prozesse', k, 'L', true\)/.test(eins), 'Der Abgleich gibt nur Lesen');
ok(/landkarteZugriff/.test(eins) && /function rrLandkarteEntziehen/.test(eins),
  'Wer über den Abgleich Lesen bekam und nicht mehr in der Landkarte steht, wird zum Entziehen angeboten');
ok(/Eine Funktion bekommt keinen Zugriff/.test(eins), 'Funktionen wie „Werksleitung“ werden erklärt statt still übergangen');
ok(/list="rr-people"/.test(eins) && /<datalist id="rr-people">/.test(eins), 'Personen lassen sich über den Namen wählen');
ok(/function rrRechteUebernehmen/.test(eins) && /Rechte übernehmen von/.test(eins), 'Rechte lassen sich von einem Vorbild übernehmen');
ok(/function _rrKontoHinweis/.test(eins) && /Konto deaktiviert/.test(eins) && /Gastkonto/.test(eins) && /Admin: sieht ohnehin alles/.test(eins),
  'Aufräumen: deaktivierte, unbekannte und Gastkonten, überflüssige Einträge für Admins');
ok(/id="cfg-ungespeichert"/.test(eins), 'Neben dem Knopf steht, wie viel noch nicht gespeichert ist');

// Mehrere Adressen auf einmal, auch wie Outlook sie kopiert, oder ein Name aus der Liste.
const ectx = { console, document: { getElementById: () => null }, State: {}, esc: (s) => String(s) };
ectx.globalThis = ectx;
vm.createContext(ectx);
vm.runInContext(eins, ectx);
const adr = ectx.rrAdressenAus('Erika Muster <Erika.Muster@beispiel.de>; max@beispiel.de, erika.muster@beispiel.de', []);
ok(adr.length === 2 && adr[0] === 'erika.muster@beispiel.de' && adr[1] === 'max@beispiel.de', 'Adressen aus einer Outlook-Zeile, ohne Dubletten');
ok(ectx.rrAdressenAus('Anna Beispiel', [{ name: 'Anna Beispiel', upn: 'Anna@Beispiel.de' }])[0] === 'anna@beispiel.de', 'Ein Name aus der Liste wird zur Adresse');
ok(ectx.rrAdressenAus('Niemand', []).length === 0, 'Unbekanntes ergibt nichts');

/* ══ 6) SharePoint: Konten und Leserechte ══ */
ok(/async function spKontenNachschlagen/.test(sp) && /userPrincipalName eq '\$\{q\}' or mail eq '\$\{q\}'/.test(sp),
  'Konten werden über Anmeldename oder Mailadresse gefunden (Gäste stehen mit ihrer Adresse da)');
ok(/async function _graphBatch/.test(sp) && /\$\{SP\.graphBase\}\/\$batch/.test(sp), 'Bis zu 20 Abfragen in einem Aufruf');
ok(/async function spLeserechtePruefen/.test(sp) && /checkMemberGroups/.test(sp) && /PROCESS_FOLDER/.test(sp),
  'Geprüft werden Ablage der App und Prozessmodelle, über Personen und Entra-Gruppen');
ok(/ja: null, ueber: 'vielleicht über '/.test(sp), 'SharePoint-Gruppen der Site sind nicht prüfbar: dann „?“ statt einer falschen Antwort');

/* ══ 7) Die Landkarte ohne Modelle ══ */
ok(/_processes = \[\];\n    _procNichtLesbar = e\.message/.test(proz), 'Sind die Modelle nicht lesbar, kommt die Karte trotzdem');
ok(/\$\{_procNichtLesbar \? /.test(proz), 'Die Liste sagt, warum sie leer ist');

/* ══ 8) Eintragen in der Landkarte: Hinweis, wenn der Zugriff fehlt ══ */
ok(/function lkZugriffHinweis/.test(lk) && /lkZugriffHinweis\(personen\)/.test(lk) && /lkZugriffHinweis\(\[neu\.verantwortlich/.test(lk),
  'Wer als Admin jemanden ohne Zugriff einträgt, erfährt es gleich');

/* ══ 9) Berichte rechnen mit dem gespeicherten Stand ══ */
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const lctx = {
  console, JSON, Date, Array, Object, String, Math, esc, toast: () => {},
  canWriteTab: () => true, STANDORTE: ['HOL', 'SHB'],
  State: { user: { name: 'Anna Muster' }, policies: [] },
  document: { getElementById: () => null, querySelectorAll: () => [] },
  openModal: () => {}, closeModal: () => {}, prozessModusLeiste: () => '',
  geltungsbereichLabel: () => '', _processes: [],
  __meta: 'stand-1', __ladungen: 0, __fehler: false,
};
lctx.spLandkarteMeta = async () => lctx.__meta;
lctx.spLoadLandkarte = async () => {
  lctx.__ladungen++;
  if (lctx.__fehler) throw new Error('Netz weg');
  return { daten: { karten: { KONZERN: { baender: [{ key: 'f', titel: 'Führung' }], kacheln: [
    { id: 'k', art: 'kette', band: 'f', name: 'ISMS', verantwortlich: lctx.__meta === 'stand-2' ? 'denis@dihag.com' : '' }] } }, historie: [] },
    geaendertAm: lctx.__meta };
};
lctx.window = lctx; lctx.globalThis = lctx;
vm.createContext(lctx);
vm.runInContext(lk, lctx);
const l = (a) => vm.runInContext(a, lctx);
await lctx.lkDatenLaden();
ok(l('_lkGeaendertAm') === 'stand-1' && lctx.__ladungen === 1, 'Erst geladen: Stand 1');
ok(await lctx.lkAktuellHalten() === false && lctx.__ladungen === 1, 'Unverändert: nur der Zeitstempel wird gelesen, nicht die Datei');
lctx.__meta = 'stand-2';
ok(await lctx.lkAktuellHalten() === true, 'Anderswo gespeichert: neu geladen');
ok(l("lkKacheln().find(k => k.id === 'k').verantwortlich") === 'denis@dihag.com' && l('_lkGeaendertAm') === 'stand-2',
  'Danach stimmt die Karte mit der Datei überein');
lctx.__meta = 'stand-3'; lctx.__fehler = true;
ok(await lctx.lkAktuellHalten() === false, 'Scheitert das Lesen, bleibt der alte Stand');
ok(l("lkKacheln().find(k => k.id === 'k').verantwortlich") === 'denis@dihag.com' && l("lkKacheln().length") === 1,
  'und nie der Startbestand an Stelle der gespeicherten Karte');
ok(/if \(warGeladen\) \{\n    lkAktuellHalten\(\)/.test(lk), 'Beim Öffnen der Karte wird im Hintergrund nachgesehen');
ok(/await lkAktuellHalten\(\)/.test(bericht), 'Der C-Level-Bericht prüft vor dem Rechnen den Stand');
ok(/const g = await _clevelLandkarte\(\);/.test(clevel) && !/\{ daten: _lkDaten \}\n        : \(\(typeof spLoadLandkarte/.test(clevel)
  && /_clevelLkLauf = null;   \/\/ jeder Bericht/.test(clevel), 'Der Audit Report auch, einmal je Bericht');

const { lkBerichtStand } = require('../js/landkartebericht.js');
const heute = new Date(2026, 11, 13, 15, 0);
ok(/^13\.12\.2026, \d\d:\d\d Uhr$/.test(lkBerichtStand(new Date(2026, 11, 13, 10, 29).toISOString(), heute)),
  'Stand ist die letzte Speicherung der Landkarte, mit Uhrzeit');
ok(/^11\.12\.2026, \d\d:\d\d Uhr \(erstellt am 13\.12\.2026\)$/.test(lkBerichtStand(new Date(2026, 11, 11, 12, 44).toISOString(), heute)),
  'Ist die Karte älter, steht das Erstelldatum dahinter');
ok(lkBerichtStand('', heute) === '13.12.2026', 'Ohne Zeitstempel das heutige Datum wie bisher');

console.log(`\n${pass} grün, ${fail} rot`);
process.exit(fail ? 1 : 0);
