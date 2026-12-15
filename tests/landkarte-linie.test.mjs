/**
 * Die Kette als Linie im Dialog (js/landkarte.js: lkKettenSchritte, _lkLinieHtml, _lkLinieDetailHtml)
 *
 * Geprüft wird:
 *   • die Reihenfolge kommt aus „Danach folgt", nicht aus der gespeicherten Liste;
 *   • lose Schritte hängen hinten an, nichts verschwindet;
 *   • Anschlüsse an andere Ketten in beide Richtungen, mit Name der Kette;
 *   • Rollen aus der Kachel, Modelle gezählt, „offen“ wo nichts steht;
 *   • der Dialog einer Kette zeigt die Linie oben und den Rest unter „Mehr“,
 *     breit; leere Ketten und Prozesse bleiben wie bisher.
 * Alle Namen sind erfunden.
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

function karte() {
  return {
    version: 2, historie: [], naechsteNr: 30,
    karten: {
      KONZERN: {
        baender: [{ key: 'unterstuetzung', titel: 'Unterstützungsprozesse' }, { key: 'kern', titel: 'Kernprozesse' }],
        kacheln: [
          { id: 'k-einkauf', nr: 1, band: 'unterstuetzung', name: 'Bedarf bis Zahlung', art: 'kette', geltung: ['ALLE'],
            verantwortlich: 'erika.muster@beispiel.de',
            verweise: [{ ziel: 'KONZERN:p-zahlen', art: 'unterprozess' }, { ziel: 'KONZERN:p-melden', art: 'unterprozess' },
                       { ziel: 'KONZERN:p-bestellen', art: 'unterprozess' }, { ziel: 'KONZERN:p-lose', art: 'unterprozess' }] },
          { id: 'p-melden', nr: 2, band: 'unterstuetzung', name: 'Bedarf melden', unter: 'Bedarf erfassen und genehmigen', geltung: ['AAA'],
            verweise: [{ ziel: 'KONZERN:p-bestellen', art: 'folgt' }],
            kette: { ziel: '', werke: ['AAA'], werk: {}, rollen: ['Antragsteller', 'Einkauf'], extra: ['einkauf', 'Controlling'] },
            prozesse: [{ id: 'm1' }] },
          { id: 'p-bestellen', nr: 3, band: 'unterstuetzung', name: 'Bestellen', geltung: ['ALLE'],
            verweise: [{ ziel: 'KONZERN:p-zahlen', art: 'folgt' }, { ziel: 'KONZERN:p-rechte', art: 'nutzt' }] },
          { id: 'p-zahlen', nr: 4, band: 'unterstuetzung', name: 'Bezahlen', geltung: ['ALLE'], offen: ['geltung'] },
          { id: 'p-lose', nr: 5, band: 'unterstuetzung', name: 'Loser Schritt', geltung: ['ALLE'] },
          { id: 'k-plan', nr: 6, band: 'kern', name: 'Planung bis Lieferung', art: 'kette', geltung: ['ALLE'],
            verweise: [{ ziel: 'KONZERN:p-dispo', art: 'unterprozess' }] },
          { id: 'p-dispo', nr: 7, band: 'kern', name: 'Disposition', geltung: ['ALLE'],
            verweise: [{ ziel: 'KONZERN:p-melden', art: 'nutzt' }] },
          { id: 'k-gov', nr: 8, band: 'kern', name: 'Governance', art: 'kette', geltung: ['ALLE'],
            verweise: [{ ziel: 'KONZERN:p-rechte', art: 'unterprozess' }] },
          { id: 'p-rechte', nr: 9, band: 'kern', name: 'Berechtigungen', geltung: ['ALLE'] },
          { id: 'k-leer', nr: 10, band: 'kern', name: 'Leere Kette', art: 'kette', geltung: ['ALLE'] },
        ],
      },
    },
  };
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const mount = { innerHTML: '' };
const det = { innerHTML: '' };
let modal = '', breit = null;
const geoeffnet = [];
const ctx = {
  console, JSON, Date, Array, Object, String, Math, Set, Map, Number, RegExp, Promise,
  esc, jsArg, toast: () => {}, fmtDate: (d) => String(d || '').slice(0, 10),
  canWriteTab: () => true, canReadTab: () => true,
  STANDORTE: ['AAA', 'BBB'],
  State: { user: { name: 'Anna Muster' }, policies: [] },
  document: { getElementById: (id) => (id === 'prozesse-mount' ? mount : id === 'lk-linie-det' ? det : null), querySelectorAll: () => [] },
  openModal: (h, w) => { modal = h; breit = !!w; }, closeModal: () => {},
  openProcessAnsicht: (id) => { geoeffnet.push(id); }, initProzesse: async () => { geoeffnet.push('karte'); },
  geltungsbereichLabel: (a) => (!a || !a.length ? '' : a.includes('ALLE') ? 'Alle Standorte' : a.join(', ')),
  prozessModusLeiste: () => '',
  _processes: [{ itemId: 'm1', title: 'Bedarf erfassen', ordner: 'KONZERN' }],
};
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(lies('js/landkarte.js'), ctx);
const w = (a) => vm.runInContext(a, ctx);
ctx.__daten = karte();
w(`_lkDaten = __daten; _lkGeladen = true; _lkWerk = 'KONZERN';`);

/* ── 1) Reihenfolge und Inhalt ── */
const reihe = w(`lkKettenSchritte(lkKachelVonId('k-einkauf')).map(s => s.kachel.id).join('|')`);
ok(reihe === 'p-melden|p-bestellen|p-zahlen|p-lose', `Reihenfolge aus „Danach folgt“, loser Schritt hinten (${reihe})`);
ok(w(`lkKettenSchritte(lkKachelVonId('k-einkauf')).map(s => s.modelle).join()`) === '1,0,0,0', 'Modelle je Schritt gezählt');
ok(w(`lkKettenSchritte(lkKachelVonId('k-einkauf'))[0].rollen.join('|')`) === 'Antragsteller|Einkauf|Controlling', 'Rollen aus der Kachel, ohne Doppel');
const ein = w(`lkKettenSchritte(lkKachelVonId('k-einkauf'))[0].ein.map(x => x.kachel.name + '/' + x.kette.name).join()`);
ok(ein === 'Disposition/Planung bis Lieferung', `Anschluss von einer anderen Kette (${ein})`);
const aus = w(`lkKettenSchritte(lkKachelVonId('k-einkauf'))[1].aus.map(x => x.kachel.name + '/' + x.kette.name).join()`);
ok(aus === 'Berechtigungen/Governance', `Anschluss an eine andere Kette (${aus})`);
ok(w(`lkKettenSchritte(lkKachelVonId('k-einkauf'))[1].ein.length`) === 0, 'Der Vorgänger in derselben Kette zählt nicht als Anschluss');
ok(w(`lkKettenSchritte(lkKachelVonId('k-leer')).length`) === 0, 'Eine leere Kette hat keine Schritte');
ok(w(`lkKettenSchritte(lkKachelVonId('k-einkauf')).map(s => s.neben).join()`) === 'false,false,false,true', 'Nur der lose Schritt läuft daneben');
ok(w(`lkKettenSchritte(lkKachelVonId('k-plan')).map(s => s.neben).join()`) === 'false', 'Ein einzelner Schritt steht auf der Linie');

/* ── 2) Der Dialog ── */
w(`lkKachelOeffnen('k-einkauf');`);
{
  const typ = w(`lkTypLabel(lkKachelVonId('k-einkauf'), 'unterstuetzung')`);
  const band = w(`_lkBandTitel('unterstuetzung')`);
  const doppelt = String(band).toLowerCase().startsWith(String(typ).toLowerCase());
  ok(modal.includes(`<span class="ic-tag">${band}</span>`) === !doppelt,
    'Der Bereich steht nur als eigenes Etikett, wenn er nicht dasselbe sagt wie der Typ');
}
ok(/class="lk-linie"/.test(modal) && /4 Schritte · 1 beschrieben/.test(modal), 'Die Kette zeigt die Linie mit Zahl der Schritte');
ok(/Verantwortlich: <b><span data-lk-upn="erika\.muster@beispiel\.de">erika\.muster@beispiel\.de<\/span><\/b>/.test(modal), 'Oben steht, wer die Kette verantwortet, mit Adresse zum Nachtragen des Namens');
ok(modal.indexOf('class="lk-linie"') < modal.indexOf('<details class="lk-mehr">') && /Kette \(Ebene 1\)/.test(modal)
  && modal.indexOf('Kette (Ebene 1)') > modal.indexOf('<details class="lk-mehr">'), 'Verwaltung, Verweise und Regelwerke stehen unter „Mehr“');
ok((modal.match(/<details/g) || []).length === (modal.match(/<\/details>/g) || []).length, 'Der Abschnitt „Mehr“ ist geschlossen');
ok(breit === true, 'Der Dialog einer Kette ist breit');
ok((modal.match(/class="lk-hs[ "]/g) || []).length === 4 && /class="lk-hs lk-hs-anfang lk-hs-ja"/.test(modal)
  && /class="lk-hs lk-hs-ende"[^>]*\n?[^>]*lkLinieZeigen\(&quot;k-einkauf&quot;,2\)/.test(modal), 'Vier Punkte, der erste gefüllt, die Linie endet beim dritten');
ok(/Daneben, ohne feste Reihenfolge/.test(modal) && /class="lk-linie lk-linie-lose"[\s\S]*lkLinieZeigen\(&quot;k-einkauf&quot;,3\)/.test(modal),
  'Ein Schritt ohne Vorgänger und Nachfolger steht daneben, nicht auf der Linie');
ok(/wer: offen/.test(modal) && /⇄ 1/.test(modal), 'Ohne Rollen steht „wer: offen“, Anschlüsse als Zahl');
w(`lkKachelOeffnen('k-leer');`);
ok(!/lk-linie/.test(modal) && !/lk-mehr/.test(modal) && breit === false, 'Eine leere Kette bleibt wie bisher');
w(`lkKachelOeffnen('p-melden');`);
ok(!/lk-linie/.test(modal) && breit === false, 'Ein Prozess bleibt wie bisher');

/* ── 3) Ein Schritt im Detail ── */
let d = w(`_lkLinieDetailHtml(lkKachelVonId('k-einkauf'), 0)`);
ok(/P-002 Bedarf melden/.test(d) && /Bedarf erfassen und genehmigen/.test(d) && /Antragsteller, Einkauf, Controlling/.test(d), 'Was passiert und wer es macht');
ok(/1 Modell /.test(d) && /lkModellAusDialog\(&quot;m1&quot;\)/.test(d), 'Der Ablauf lässt sich öffnen');
ok(/Kommt auch von/.test(d) && /Disposition<\/a> <span class="field-hint">· Kette Planung bis Lieferung<\/span>/.test(d), 'Anschluss mit Kette, ohne doppelte Klammer');
ok(/<th scope="row">Danach<\/th><td>Bestellen/.test(d) && /lkWeiter\(&quot;KONZERN&quot;,&quot;p-melden&quot;\)/.test(d), 'Danach folgt der nächste Schritt, der Prozess lässt sich öffnen');
d = w(`_lkLinieDetailHtml(lkKachelVonId('k-einkauf'), 2)`);
ok(/noch nicht beschrieben/.test(d) && /Was passiert<\/th><td><span class="lk-offen">offen/.test(d) && /Alle Standorte · <span class="lk-offen">offen/.test(d),
  'Fehlendes steht als „offen“');
d = w(`_lkLinieDetailHtml(lkKachelVonId('k-einkauf'), 2)`);
ok(/Ende der Kette/.test(d), 'Der letzte Schritt der Linie beendet die Kette');
d = w(`_lkLinieDetailHtml(lkKachelVonId('k-einkauf'), 3)`);
ok(/läuft daneben, ohne feste Reihenfolge/.test(d), 'Ein Schritt daneben hat kein „Danach“');

/* ── 3b) Ohne jede Reihenfolge und Rollen aus den Modellen ── */
w(`lkKacheln().push({ id: 'k-themen', nr: 11, band: 'kern', name: 'Themenkette', art: 'kette', geltung: ['ALLE'],
     verweise: [{ ziel: 'KONZERN:t-a', art: 'unterprozess' }, { ziel: 'KONZERN:t-b', art: 'unterprozess' }] },
   { id: 't-a', nr: 12, band: 'kern', name: 'Thema A', geltung: ['ALLE'], prozesse: [{ id: 'm2' }] },
   { id: 't-b', nr: 13, band: 'kern', name: 'Thema B', geltung: ['ALLE'] });
   _processes.push({ itemId: 'm2', title: 'Thema A ablaufen', ordner: 'KONZERN' });`);
w(`lkKachelOeffnen('k-themen');`);
ok(/>Ohne feste Reihenfolge</.test(modal) && !/Daneben, ohne/.test(modal) && !/class="lk-linie" /.test(modal), 'Ganz ohne „Danach folgt“ stehen alle Schritte ohne Linie');
ok(w(`lkKettenSchritte(lkKachelVonId('k-themen'))[0].rollen.length`) === 0, 'Ohne gelesenes Modell keine Rollen');
w(`var _vwBahnenCache = { m2: [{ name: 'ISB', mensch: true }, { name: 'Power Automate', mensch: false }, { name: 'Geschäftsleitung', mensch: true }] };
   var vwRollenAusBahnen = (listen) => { const o = []; listen.forEach(b => b.forEach(x => { if (x.mensch && !o.includes(x.name)) o.push(x.name); })); return o; };`);
ok(w(`lkKettenSchritte(lkKachelVonId('k-themen'))[0].rollen.join('|')`) === 'ISB|Geschäftsleitung', 'Rollen aus den Bahnen des Modells, ohne Technik');
ok(w(`lkKettenSchritte(lkKachelVonId('k-einkauf'))[0].rollen.join('|')`) === 'Antragsteller|Einkauf|Controlling', 'Gepflegte Rollen gehen vor');
w(`lkLinieZeigen('k-einkauf', 1);`);
ok(/Gibt weiter an/.test(det.innerHTML) && /Berechtigungen/.test(det.innerHTML), 'Ein Klick füllt die Angaben unter der Linie');

/* ── 3c) Namen auf den Kacheln ── */
ok(w(`lkKurzname('erika.muster@beispiel.de')`) === 'Muster', 'Ohne Liste: Nachname aus der Adresse');
ok(w(`lkKurzname('A.von.Waldow@beispiel.de')`) === 'von Waldow', 'Ohne Liste: „von“ gehört zum Nachnamen');
ok(w(`lkKurzname('lissitsa@beispiel.de')`) === 'Lissitsa', 'Ohne Liste: klein geschriebene Adresse wird groß');
ok(w(`lkKurzname('Werksleitung')`) === 'Werksleitung' && w(`lkKurzname('Arbeitsschutz (extern)')`) === 'Arbeitsschutz (extern)',
  'Eine Funktion statt einer Person bleibt ganz stehen');
ok(w(`lkPersonLink('Arbeitsschutz (extern)')`) === 'Arbeitsschutz (extern)' && /^<a href="mailto:erika\.muster@beispiel\.de">/.test(w(`lkPersonLink('erika.muster@beispiel.de')`)),
  'Nur eine Adresse wird zum Mail-Link');
w(`_lkMembers = [{ upn: 'erika.muster@beispiel.de', name: 'Dr. Erika Muster' }, { upn: 'max@beispiel.de', name: 'Mustermann, Max' }];`);
ok(w(`lkKurzname('erika.muster@beispiel.de')`) === 'Muster' && w(`lkKurzname('max@beispiel.de')`) === 'Mustermann',
  'Mit Liste: Nachname, auch bei „Dr.“ davor und bei „Nachname, Vorname“');
w(`renderLandkarte();`);
ok(/<span class="lk-kachel-person" title="Dr\. Erika Muster">👤 <span data-lk-kurz="erika\.muster@beispiel\.de">Muster<\/span>/.test(mount.innerHTML),
  'Die Kachel zeigt den Nachnamen, der volle Name steht im Hinweis');
ok(/title="1 von 4 Schritten mit beschriebenem Ablauf">1\/4 beschrieben</.test(mount.innerHTML),
  'Die Kette zeigt auf der Karte, wie viele Schritte beschrieben sind');
ok((mount.innerHTML.match(/lk-kachel-offen" title="Verantwortlich für die Kette: offen">👤 offen</g) || []).length === 4,
  'Die vier Ketten ohne Verantwortliche (mit der Themenkette) zeigen „👤 offen“, Prozesse ohne Person nicht');
ok(/0\/1 beschrieben/.test(mount.innerHTML) && !/0\/0 beschrieben/.test(mount.innerHTML),
  'Leere Ketten zeigen keine Zahl');
w(`var _altP = _processes; _processes = null; renderLandkarte();`);
ok(!/\d+\/\d+ beschrieben/.test(mount.innerHTML), 'Solange die Modelle fehlen, steht keine falsche Null auf der Karte');
w(`_processes = _altP; renderLandkarte();`);
w(`_lkMembers = null;`);

/* ── 3d) Der Weg zurück zur Kette ── */
w(`lkKachelOeffnen('k-einkauf'); lkLinieZeigen('k-einkauf', 1);`);
ok(!/lk-zurueck/.test(modal), 'Von der Karte geöffnet: kein Zurück');
ok(/lkWeiter\(&quot;KONZERN&quot;,&quot;p-bestellen&quot;\)">Prozess öffnen/.test(det.innerHTML), 'Prozess öffnen merkt sich die Kette');
w(`lkWeiter('KONZERN', 'p-bestellen');`);
ok(/class="btn btn-ghost btn-sm lk-zurueck" onclick="lkZurueck\(\)">← Zurück zur Kette „Bedarf bis Zahlung“/.test(modal),
  'Der Prozess zeigt oben „Zurück zur Kette“');
w(`lkZurueck();`);
ok(/class="lk-linie"/.test(modal) && /P-003 Bestellen<\/b>/.test(det.innerHTML) && !/lk-zurueck/.test(modal),
  'Zurück öffnet die Kette mit demselben Schritt');
w(`lkLinieZeigen('k-einkauf', 0); lkModellAusDialog('m1');`);
ok(geoeffnet[geoeffnet.length - 1] === 'm1' && /onclick="lkZurueckAusModell\(\)">← Zurück zur Kette „Bedarf bis Zahlung“/.test(w(`lkModellZurueckKnopf()`)),
  'Das Modell aus der Linie zeigt den Weg zurück zur Kette');
await w(`lkZurueckAusModell()`);
ok(geoeffnet[geoeffnet.length - 1] === 'karte' && /class="lk-linie"/.test(modal) && /Bedarf melden<\/b>/.test(det.innerHTML),
  'Aus dem Modell zurück: Karte, Kette und derselbe Schritt');
w(`lkLinieZeigen('k-einkauf', 0); lkWeiter('KONZERN', 'p-melden'); lkModellAusDialog('m1');`);
ok(/Zurück zu „Bedarf melden“/.test(w(`lkModellZurueckKnopf()`)), 'Aus dem Prozess geöffnet: zurück zum Prozess');
await w(`lkZurueckAusModell()`);
ok(/Zurück zur Kette „Bedarf bis Zahlung“/.test(modal) && /Bedarf erfassen und genehmigen/.test(modal),
  'Der Prozess kommt wieder, mit seinem Weg zur Kette');
w(`lkHerkunftVergessen();`);
ok(w(`lkModellZurueckKnopf()`) === '', 'Nach der Liste ist der Weg vergessen');

/* ── 3e) Bearbeiten aus dem Prozess: der Weg zur Kette bleibt ── */
w(`var setTimeout = () => 0; var spSaveLandkarte = async () => 't1';`);
w(`lkKachelOeffnen('k-einkauf'); lkLinieZeigen('k-einkauf', 1); lkWeiter('KONZERN', 'p-bestellen');`);
ok(/onclick="lkPflegen\(&quot;p-bestellen&quot;,''\)">Bearbeiten/.test(modal), '„Bearbeiten“ im Prozess merkt sich den Dialog');
w(`lkPflegen('p-bestellen', '');`);
ok(/Prozess bearbeiten/.test(modal) && /onclick="lkEditorAbbrechen\(\)">Abbrechen/.test(modal) && /onclick="lkEditorAbbrechen\(\)">×/.test(modal),
  'Abbrechen und × im Editor führen über den Rückweg');
w(`lkEditorAbbrechen();`);
ok(/Bestellen<\/h3>/.test(modal) && /Zurück zur Kette „Bedarf bis Zahlung“/.test(modal), 'Abbrechen: der Prozess steht wieder da, mit „Zurück zur Kette“');
w(`lkPflegen('p-bestellen', 'lk-verantw');`);
ok(/Prozess bearbeiten/.test(modal), 'Der Stift öffnet den Editor');
await w(`lkEditorSpeichern()`);
ok(/Bestellen<\/h3>/.test(modal) && /Zurück zur Kette „Bedarf bis Zahlung“/.test(modal), 'Gespeichert: der Prozess steht wieder da, mit „Zurück zur Kette“');
w(`lkZurueck();`);
ok(/class="lk-linie"/.test(modal) && /P-003 Bestellen<\/b>/.test(det.innerHTML), 'Und von dort zurück zur Kette, zum selben Schritt');
w(`lkLinieZeigen('k-einkauf', 2); lkPflegen('k-einkauf', ''); lkEditorAbbrechen();`);
ok(/class="lk-linie"/.test(modal) && /Bezahlen<\/b>/.test(det.innerHTML), 'Die Kette selbst bearbeitet: zurück zur Kette mit dem gewählten Schritt');
w(`lkKachelBearbeiten('p-zahlen'); lkEditorAbbrechen();`);
ok(/Prozess bearbeiten/.test(modal), 'Ohne Dialog davor öffnet Abbrechen nichts');
w(`lkPflegen('p-bestellen', ''); _lkEditing.id = ''; lkEditorAbbrechen();`);
ok(/Prozess bearbeiten/.test(modal) && w(`_lkPflegeZurueck`) === null, 'Ein anderer Editor nimmt den gemerkten Dialog nicht mit');
w(`_lkEditing = null;`);

/* ── 3e) Vier Ebenen je Schritt: Regeln und Werkzeug ── */
w(`State.policies = [{ id: 7, title: 'Einkaufsrichtlinie', status: 'Entwurf' }];
  _lkAssetListe = [{ id: 'a1', title: 'Bedarfsanfrage', kategorie: 'Hardware / Software', hersteller: 'DIHAG IT (Eigenentwicklung)' },
                   { id: 'a2', title: 'SAP R/3', kategorie: 'Hardware / Software' }, { id: 'a3', title: 'Server', kategorie: 'server' }];
  lkKachelVonId('p-bestellen').regelwerke = ['7', '99'];
  lkKachelVonId('p-melden').werkzeuge = ['a1'];
  lkKachelVonId('p-zahlen').bcm = { assets: [{ id: 'a2' }, { id: 'a3' }] };
  lkKachelOeffnen('k-einkauf');`);
ok(/4 Schritte · 1 beschrieben · Regeln 1\/4 · Werkzeug 2\/4/.test(modal), 'Der Kopf zählt Ablauf, Regeln und Werkzeug');
ok(/class="lk-hs lk-hs-anfang lk-hs-ja lk-hs-it"/.test(modal) && /<span class="lk-hs-tool" title="Werkzeug der IT">Bedarfsanfrage<\/span>/.test(modal),
  'Ein Werkzeug der IT markiert den Schritt und steht darunter');
ok(/<span class="lk-eb-an" title="2 Regelwerke"><svg class="lk-eb-ic"[^>]*>[^]*?§<\/text><\/svg>2<\/span>/.test(modal)
  && /<span class="" title="Regeln offen"><svg class="lk-eb-ic"[^>]*>[^]*?<\/svg><\/span>/.test(modal),
  'Unter jedem Punkt: Regeln gezählt, fehlende grau');
const kaestchen = (modal.match(/<span class="lk-eb"[^>]*>[^]*?<\/span>\s*(?:<span class="lk-hs-tool|<span class="lk-hs-um|<\/button>)/g) || []).join('');
ok(kaestchen && !/👤|🔀|🛠/.test(kaestchen) && (kaestchen.match(/class="lk-eb-ic"/g) || []).length === 16,
  'Die vier Kästchen tragen gleiche Strichsymbole statt Emojis, die je nach System bunt oder schwarz erschienen');
ok(w(`lkLinieProZeile(['Bestellen', 'Prüfen', 'Zahlen'])`) === 3, 'Kurze Namen: alle in einer Reihe');
ok(w(`lkLinieProZeile(['Organisationsentwicklung', 'Führungsmodell', 'Personalentwicklung', 'Kommunikation & Change', 'Zielvereinbarung', 'Vergütungsmanagement', 'Betriebsratsangelegenheiten'])`) === 4,
  'Lange Wörter: höchstens vier je Reihe, sieben Schritte als vier und drei');
ok(w(`lkLinieProZeile(Array.from({ length: 9 }, () => 'Einkauf'))`) === 5 && w(`lkLinieProZeile(Array.from({ length: 14 }, () => 'Einkauf'))`) === 7,
  'Reihen gleich lang: neun Schritte als fünf und vier, vierzehn als zweimal sieben');
ok(w(`lkLinieProZeile(['Kommunikation & Change Management und Betriebsratsangelegenheiten'])`) === 1, 'Ein einzelner Schritt bleibt eine Reihe');
ok(/Werkzeug der IT<\/div>/.test(modal), 'Die Legende erklärt die Markierung');
w(`lkLinieZeigen('k-einkauf', 1);`);
ok(/Einkaufsrichtlinie<\/a> <span class="field-hint">· Entwurf<\/span>/.test(det.innerHTML) && /Regelwerk 99: nicht gefunden/.test(det.innerHTML),
  'Im Schritt: Regelwerke mit Status, ein fehlendes als „nicht gefunden“');
w(`lkLinieZeigen('k-einkauf', 2);`);
ok(/SAP R\/3/.test(det.innerHTML) && !/Server/.test(det.innerHTML) && /aus den Notfallangaben/.test(det.innerHTML),
  'Ohne eigenes Feld: nur Anwendungen aus den Notfallangaben, keine Server');
w(`lkLinieZeigen('k-einkauf', 0);`);
ok(/Bedarfsanfrage <span class="lk-it-tag">IT<\/span>/.test(det.innerHTML), 'Das Werkzeug der IT trägt die Marke');
w(`lkKachelVonId('p-zahlen').werkzeuge = ['a1']; lkKachelOeffnen('k-einkauf'); lkLinieZeigen('k-einkauf', 2);`);
ok(!/SAP R\/3/.test(det.innerHTML) && /Bedarfsanfrage/.test(det.innerHTML), 'Das eigene Feld hat Vorrang vor den Notfallangaben');
w(`delete lkKachelVonId('p-bestellen').regelwerke; delete lkKachelVonId('p-melden').werkzeuge; delete lkKachelVonId('p-zahlen').werkzeuge;
  delete lkKachelVonId('p-zahlen').bcm; _lkAssetListe = null; State.policies = [];`);

/* ── 3f) Werkzeuge im Editor, Phase am Schritt ── */
w(`_lkAssetListe = [{ id: 'a1', title: 'Bedarfsanfrage', kategorie: 'Hardware / Software', hersteller: 'DIHAG IT (Eigenentwicklung)' },
                   { id: 'a2', title: 'SAP R/3', kategorie: 'Hardware / Software' }, { id: 'a3', title: 'Server', kategorie: 'server' }];
  _lkEditing = JSON.parse(JSON.stringify(lkKachelVonId('p-melden'))); _lkEditing.werkzeuge = [];`);
{
  const liste = w(`_lkWerkzeugListeHtml()`);
  ok(/Bedarfsanfrage<\/b> <span class="lk-it-tag">IT<\/span>/.test(liste) && /SAP R\/3/.test(liste) && !/Server/.test(liste),
    'Der Editor bietet Anwendungen an, keine Server, Eigenentwicklungen mit Marke');
}
w(`lkWerkzeugUmschalten('a1', true);`);
ok(w(`_lkWerkzeugListeHtml()`).indexOf('Bedarfsanfrage') < w(`_lkWerkzeugListeHtml()`).indexOf('SAP R/3'), 'Gewählte stehen oben');
{
  const text = w(`_lkWerkzeugeUebernehmen(lkKachelVonId('p-melden'), _lkEditing)`);
  ok(text === 'Werkzeuge: Bedarfsanfrage' && JSON.stringify(w(`lkKachelVonId('p-melden').werkzeuge`)) === '["a1"]', 'Speichern übernimmt die Kennungen und schreibt den Verlauf');
  w(`_lkEditing.werkzeuge = [];`);
  ok(w(`_lkWerkzeugeUebernehmen(lkKachelVonId('p-melden'), _lkEditing)`) === 'Werkzeuge: keine' && w(`'werkzeuge' in lkKachelVonId('p-melden')`) === false,
    'Leer gespeichert: das Feld entfällt');
}
w(`_lkEditing = null; _lkAssetListe = null;`);
w(`globalThis.pzStatus = (k) => k.status || 'identifiziert';
  globalThis.pzStatusInfo = (s) => ({ label: s === 'poc' ? 'Umsetzung: POC läuft' : 'Identifiziert', kurz: s === 'poc' ? 'POC' : '', farbe: '#F08300' });`);
ok(/class="lk-pz lk-hs-phase" style="--pz-c:#F08300" title="Phase: Umsetzung: POC läuft">POC</.test(w(`_lkHsPhase({ status: 'poc' })`))
  && w(`_lkHsPhase({})`) === '', 'Die Phase steht am Schritt, sobald er mehr als identifiziert ist');
w(`delete globalThis.pzStatus; delete globalThis.pzStatusInfo;`);

/* ── 4) Gestaltung ── */
const css = lies('css/style.css');
ok(/\.lk-linie \{[^}]*grid-template-columns: repeat\(var\(--n\)/.test(css) && /\.lk-hs\.lk-hs-ja \.lk-pkt/.test(css), 'Linie und gefüllte Punkte sind gestaltet');

console.log(`\n${fail ? '✗' : '✓'} ${pass} grün, ${fail} rot`); process.exit(fail ? 1 : 0);
