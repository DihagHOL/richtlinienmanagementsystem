/**
 * Vorführung (js/vorfuehrung.js): das RMS klickt sich selbst durch die Karte.
 *
 * Geprüft wird:
 *   • nur Admins sehen den Knopf und können starten;
 *   • Beispielkette und Kette mit Lücken: gewählt oder aus den Daten;
 *   • die Halte und ihre Texte kommen aus den Daten, mit Namen statt Adressen
 *     und „offen“, wo nichts steht;
 *   • kein Name, keine Adresse und keine Zahl aus dem Haus im Code.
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
        baender: [{ key: 'fuehrung', titel: 'Führungsprozesse' }, { key: 'kern', titel: 'Kernprozesse' }, { key: 'unterstuetzung', titel: 'Unterstützungsprozesse' }],
        kacheln: [
          { id: 'k-einkauf', nr: 1, band: 'unterstuetzung', name: 'Bedarf bis Zahlung', art: 'kette', geltung: ['ALLE'],
            verantwortlich: 'erika.muster@beispiel.de',
            verweise: [{ ziel: 'KONZERN:p-melden', art: 'unterprozess' }, { ziel: 'KONZERN:p-bestellen', art: 'unterprozess' },
                       { ziel: 'KONZERN:p-pruefen', art: 'unterprozess' }] },
          { id: 'p-melden', nr: 2, band: 'unterstuetzung', name: 'Bedarf melden', unter: 'Bedarf erfassen und genehmigen', geltung: ['AAA'],
            verweise: [{ ziel: 'KONZERN:p-bestellen', art: 'folgt' }],
            kette: { ziel: '', werke: ['AAA'], werk: {}, rollen: ['Antragsteller', 'Einkauf'], extra: [] },
            prozesse: [{ id: 'm1' }], regelwerke: ['7'], werkzeuge: ['a1'] },
          { id: 'p-bestellen', nr: 3, band: 'unterstuetzung', name: 'Bestellen', geltung: ['AAA'],
            verweise: [{ ziel: 'KONZERN:p-pruefen', art: 'folgt' }] },
          { id: 'p-pruefen', nr: 4, band: 'unterstuetzung', name: 'Rechnung prüfen', geltung: ['ALLE'], prozesse: [{ id: 'm2' }],
            kette: { ziel: '', werke: [], werk: {}, rollen: ['Kreditoren'], extra: [] },
            kennzahlen: [{ name: 'Rechnungen je Monat', einheit: 'Stück', ist: '120' }], werkzeuge: ['a1', 'a2'] },
          { id: 'k-plan', nr: 6, band: 'kern', name: 'Planung bis Lieferung', art: 'kette', geltung: ['ALLE'],
            verweise: [{ ziel: 'KONZERN:p-dispo', art: 'unterprozess' }, { ziel: 'KONZERN:p-liefern', art: 'unterprozess' }] },
          { id: 'p-dispo', nr: 7, band: 'kern', name: 'Disposition', geltung: ['ALLE'], verweise: [{ ziel: 'KONZERN:p-liefern', art: 'folgt' }] },
          { id: 'p-liefern', nr: 8, band: 'kern', name: 'Liefern', geltung: ['ALLE'] },
          { id: 'k-guss', nr: 9, band: 'kern', name: 'Guss', art: 'kette', geltung: ['ALLE'] },
        ],
      },
    },
  };
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let admin = false;
const ctx = {
  console, JSON, Date, Array, Object, String, Math, Set, Map, Number, RegExp, Promise,
  esc, jsArg, toast: () => {}, fmtDate: (d) => String(d || '').slice(0, 10),
  canWriteTab: () => true, canReadTab: () => true, STANDORTE: ['AAA', 'BBB'],
  State: { user: { name: 'Anna Muster' }, policies: [] },
  document: { getElementById: () => null, querySelectorAll: () => [], querySelector: () => null },
  geltungsbereichLabel: (a) => (!a || !a.length ? '' : a.includes('ALLE') ? 'Alle Standorte' : a.join(', ')),
  isCurrentUserAdmin: () => admin,
  _processes: [{ itemId: 'm1', title: 'Bedarf erfassen', ordner: 'KONZERN' }, { itemId: 'm2', title: 'Rechnung prüfen', ordner: 'KONZERN' }],
};
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(lies('js/landkarte.js'), ctx);
vm.runInContext(lies('js/vorfuehrung.js'), ctx);
const w = (a) => vm.runInContext(a, ctx);
ctx.__daten = karte();
w(`_lkDaten = __daten; _lkGeladen = true; _lkWerk = 'KONZERN';
   _lkMembers = [{ upn: 'erika.muster@beispiel.de', name: 'Erika Muster' }];
   _lkAssetListe = [{ id: 'a1', title: 'Bestellportal', kategorie: 'Hardware / Software', hersteller: 'Eigenentwicklung' },
                    { id: 'a2', title: 'Buchhaltung', kategorie: 'Hardware / Software', hersteller: 'Fremd' }];`);

console.log('Nur für Admins');
ok(w('vfDarf()') === false, 'Ohne Admin-Recht keine Vorführung');
admin = true;
ok(w('vfDarf()') === true, 'Admins dürfen');
const prozesse = lies('js/prozesse.js');
ok(/typeof vfProzesseStarten === 'function' && typeof isCurrentUserAdmin === 'function' && isCurrentUserAdmin\(\) \?/.test(prozesse) && /onclick="prozVorfuehren\(\)"[^>]*>▶ Vorführung/.test(prozesse) && !/🖥 Vorstellen/.test(prozesse),
  'Der Knopf heißt Vorführung und steht nur bei Admins in der Leiste');
const quelle = lies('js/vorfuehrung.js');
ok(/async function vfProzesseStarten\(\) \{\n  if \(!vfDarf\(\)\)/.test(quelle), 'Auch ein Link startet sie nur für Admins');
ok(/if \(da\) vfProzesseStarten\(\)/.test(lies('js/app.js')), 'Der Link ?ansicht=prozesse&vorstellen=1 startet die Vorführung');
ok(/'notfall', 'vorfuehrung'\]\)/.test(lies('js/module.js')), 'Im Modul-Lader für Prozesse');

console.log('Welche Ketten');
ok(w(`vfKetten().map(x => x.k.id).join()`) === 'k-einkauf,k-plan', 'Nur Ketten mit Schritten (die leere fehlt)');
ok(w(`vfWahl().beispiel.k.id`) === 'k-einkauf' && w(`vfWahl().luecke.k.id`) === 'k-plan', 'Ohne Wahl: Kette mit Verantwortlichem und Beschriebenem, dazu eine ohne');
ok(w(`vfWahl({ kette: 'k-plan', luecke: 'k-einkauf' }).beispiel.k.id`) === 'k-plan' && w(`vfWahl({ kette: 'k-plan', luecke: 'k-einkauf' }).luecke.k.id`) === 'k-einkauf', 'Die gespeicherte Wahl gilt');
ok(w(`vfWahl({ kette: 'gibt-es-nicht' }).beispiel.k.id`) === 'k-einkauf', 'Eine verschwundene Kette fällt auf die eigene Wahl zurück');

console.log('Die Halte');
const halte = w(`vfProzesseRoute({})`);
const keys = halte.map(h => h.key).join();
ok(keys === 'karte,bereiche,kette,schritt,prozess,zurueck,ebenen,it,hebel,luecke,kern,fragen', `Route von oben bis zum Schritt und zurück (${keys})`);
const t = (k) => (halte.find(h => h.key === k) || {}).text || '';
ok(/3 Bereiche: Führungsprozesse, Kernprozesse und Unterstützungsprozesse/.test(t('bereiche')), 'Die Bereiche aus der Karte');
ok(/verantwortet Erika Muster/.test(t('kette')) && /die 3 Schritte/.test(t('kette')) && /bisher 2 von 3/.test(t('kette')), 'Kette: Person mit Namen, Schritte, beschrieben');
ok(!/@/.test(halte.map(h => h.text + (h.liste || []).join(' ')).join(' ')), 'Keine Adresse in den Texten');
ok(/Bedarf melden: Bedarf erfassen und genehmigen\./.test(t('schritt')) && /Antragsteller und Einkauf/.test(t('schritt')) && /Danach: Bestellen/.test(t('schritt')), 'Schritt: was, wer, danach');
ok(/1 Modell hinterlegt/.test(t('prozess')) && /1 Regelwerk/.test(t('prozess')) && /Werkzeug: Bestellportal/.test(t('prozess')), 'Prozess: Ablauf, Regeln, Werkzeug');
w(`lkKachelVonId('p-melden').regelwerke = ['7', '99']; State.policies = [{ id: '7', title: 'Richtlinie' }]`);
ok(/Die Regeln, also was dabei gilt: 1 Regelwerk\./.test(w(`vfProzesseRoute({}).find(h => h.key === 'prozess').text`)), 'Ein Regelwerk, das es nicht gibt, zählt nicht mit');
w(`lkKachelVonId('p-melden').regelwerke = ['7']; State.policies = []`);
ok(/Bedarf melden macht, gehört zur Kette Bedarf bis Zahlung, und die verantwortet Erika Muster/.test(t('zurueck')), 'Der Weg zurück');
ok(/1 von 3 Schritten Regeln und 2 von 3 ein Werkzeug/.test(t('ebenen')), 'Vier Ebenen mit Zahlen der Kette');
ok(/hier Bestellportal/.test(t('it')) && /2 Prozesse mit Werkzeugen, die die IT selbst gebaut hat: Bestellportal/.test(t('it')), 'Beitrag der IT: nur Eigenentwicklungen');
ok(/Rechnung prüfen gilt für Alle Standorte, Kennzahl Rechnungen je Monat: 120 Stück/.test(t('hebel')) && /Kreditoren/.test(t('hebel')), 'Hebel: beschriebener Schritt, der überall gilt, mit Kennzahl aus den Daten');
ok(/Planung bis Lieferung: 2 Schritte, kein Punkt gefüllt/.test(t('luecke')), 'Kette mit Lücken');
w(`lkKachelVonId('p-pruefen').geltung = ['AAA', 'BBB', 'CCC', 'DDD', 'EEE']`);
ok(/Rechnung prüfen gilt für 5 Gesellschaften, von AAA bis EEE/.test(w(`vfProzesseRoute({}).find(h => h.key === 'hebel').text`)), 'Lange Geltung kurz: Zahl und Spanne');
w(`lkKachelVonId('p-pruefen').geltung = ['ALLE']`);
ok(/2 Ketten/.test(t('kern')) && /Bei allen steht „offen“/.test(t('kern')) && /0 von 2 Schritten/.test(t('kern')), 'Kerngeschäft: Ketten, offen, beschrieben');
ok(/die 2 Ketten im Kerngeschäft ohne Verantwortlichen/.test((halte.find(h => h.key === 'fragen').liste || []).join(' ')), 'Offene Fragen aus den Zahlen');
ok(halte.every(h => typeof h.aufbau === 'function' && typeof h.ziel === 'function'), 'Jeder Halt weiß, was er öffnet und was er zeigt');
ok(['kette', 'schritt', 'prozess', 'zurueck', 'hebel', 'luecke'].every(k => typeof halte.find(h => h.key === k).klick === 'function'), 'Vorwärts klickt das RMS sichtbar');

console.log('Ohne Beispiel');
w(`_lkDaten.karten.KONZERN.kacheln.find(k => k.id === 'p-pruefen').prozesse = []`);
const ohneHebel = w(`vfProzesseRoute({}).map(h => h.key).join()`);
ok(!/hebel/.test(ohneHebel), 'Ohne zweiten beschriebenen Schritt kein Hebel');
w(`_lkDaten.karten.KONZERN.kacheln = _lkDaten.karten.KONZERN.kacheln.filter(k => k.art !== 'kette')`);
ok(w(`vfProzesseRoute({}).map(h => h.key).join()`) === 'karte,bereiche,fragen', 'Ohne Ketten bleiben Karte, Bereiche und Fragen');

console.log('Sauber');
ok(!/@dihag|DIHAG|Gießerei|Lissitsa|Waldow|3\.440/i.test(quelle), 'Kein Firmenname, keine Person, keine Zahl aus dem Haus im Code');
ok(!/[–—]/.test(quelle.replace(/^\s*(\/\/|\/\*|\*).*$/gm, '')), 'Kein Gedankenstrich in den Texten');

console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen`);
if (fail) process.exit(1);
