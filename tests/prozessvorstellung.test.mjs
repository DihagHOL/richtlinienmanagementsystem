/**
 * Vorstellung der Prozesse: Folien aus den Daten des RMS (js/prozessvorstellung.js)
 *
 * Die Folien sind für Geschäftsführung und Führungskreis. Sie behaupten nichts,
 * was nicht in den Daten steht: Fehlt eine Angabe, steht „offen" da. Namen und
 * Mengen kommen aus SharePoint, nie aus dem Code (das Repo ist öffentlich).
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };
const lies = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').split('\r\n').join('\n');

const V = require(ROOT + '/js/prozessvorstellung.js');
const html = (liste, k) => (liste.find(f => f.key === k) || { html: '' }).html;

console.log('Angaben');
const leer = V.pvsAngaben(null);
ok(V.PVS_FELDER.every(f => leer[f.key] === '') && leer.beispiele.length === 0, 'Ohne Angaben ist alles leer');
ok(V.pvsAngaben({ beispiele: ['a', 'b', 'c', 'd'] }).beispiele.length === 3, 'Höchstens drei Beispiele');
ok(V.pvsZeilen('- Eins\n2) Zwei\n\n• Drei').join('|') === 'Eins|Zwei|Drei', 'Zeilen ohne Aufzählungszeichen und Nummern');
ok(V.pvsSchluessel({ art: 'modell', kachel: { id: '42' } }) === 'm:42' && V.pvsSchluessel({ art: 'kachel', werk: 'SHB', kachel: { id: 'k1' } }) === 'k:SHB:k1', 'Kennung für Modell und Kachel');

console.log('Ohne Daten nichts erfinden');
const nichts = V.pvsFolien({ datum: '01.12.2026', zahlen: {}, stufen: [], ketten: [], laeuft: [], laeuftText: [], beispiele: [], luecken: [], schritte: [] });
ok(nichts.map(f => f.key).join() === 'titel,fragen,stand,standard,laeuft,weiter', 'Ohne Ketten und Beispiele sechs Folien');
ok(/Prozesse in der Gruppe/.test(html(nichts, 'titel')), 'Titel ohne Angabe: allgemein');
ok(/vs-offen/.test(html(nichts, 'laeuft')) && /Noch kein Prozess steht in Betrieb/.test(html(nichts, 'laeuft')), 'Nichts in Betrieb wird als offen gesagt');
ok(/Keine offenen Punkte/.test(html(nichts, 'weiter')) && /vs-offen/.test(html(nichts, 'weiter')), 'Ohne Schritte steht offen');
ok(!/In der Verantwortung/.test(html(nichts, 'stand')), 'Ohne Verantwortung keine Zeile dazu');

console.log('Mit Daten');
const daten = {
  titel: 'RMS & <Prozesse>', datum: '01.12.2026',
  zahlen: { gesamt: 10, ausgerollt: 3, mitEigner: 4, standardEntschieden: 5, misch: 2, stellen: 66, besetzt: 6 },
  stufen: [{ label: 'gruppeneinheitlich', text: 'gleich' }, { label: 'werksspezifisch', text: 'eigen' }],
  ketten: Array.from({ length: 10 }, (_, i) => ({ name: 'Kette ' + i, eigner: i ? 'Person' : '', standard: i === 1 ? 'Mischform (a, b)' : '', beurteilung: i === 1 ? 'Eingang einheitlich' : '' })),
  laeuft: [{ name: 'Rechnungseingang', werke: ['A', 'B'] }],
  laeuftText: ['100 Rechnungen im Monat, Stand 30.11.'],
  beispiele: [{ name: 'Rechnungseingang', werke: ['A'], phase: 'Betrieb', eigner: '', ablauf: 'BPMN im RMS: Rechnungseingang', regeln: ['GoBD'], systeme: [], wirksam: ['Reifegrad 3'], standard: 'Mischform (a, b)', beurteilung: 'Prüfung einheitlich' }],
  luecken: ['6 Prozesse haben keinen Prozesseigner.'], schritte: ['Eigner benennen'],
};
const f = V.pvsFolien(daten);
ok(f.map(x => x.key).join() === 'titel,fragen,stand,standard,ketten,laeuft,beispiel-1,weiter', 'Ketten und Beispiel kommen dazu, ohne Modell keine Ablauf-Folie');
const mitModell = V.pvsFolien(Object.assign({}, daten, { beispiele: [Object.assign({}, daten.beispiele[0], { modellId: 'm-1', modellName: 'Rechnungseingang <neu>' })] }));
ok(mitModell.map(x => x.key).join() === 'titel,fragen,stand,standard,ketten,laeuft,beispiel-1,ablauf-1,weiter', 'Mit Modell folgt die Ablauf-Folie');
ok(/class="vs-bpmn" data-modell="m-1"/.test(html(mitModell, 'ablauf-1')) && /Rechnungseingang &lt;neu&gt;/.test(html(mitModell, 'ablauf-1')), 'Platzhalter für das live gezeichnete Modell');
const zp = V.pvsZiele({ beispiele: [{ modellId: 'm-1' }, { modellId: '' }] });
ok(['fragen', 'stand', 'standard', 'anteile', 'ketten', 'laeuft', 'weiter', 'beispiel-1', 'ablauf-1'].every(k => typeof zp[k].oeffnen === 'function' && zp[k].url) && !zp['beispiel-2'] && !zp.titel, 'Sprungziele: Landkarte, Backlog, Verantwortung, Matrix und das Modell');
ok(zp.stand.url === '?ansicht=prozesse&modus=backlog' && zp['ablauf-1'].url === '?modell=m-1', 'Adressen für den neuen Tab');
const app = lies('js/app.js');
ok(/\['karte', 'gesamt', 'netz', 'matrix', 'kette', 'backlog', 'waechter', 'liste'\]\.includes\(pm\)/.test(app) && /ansicht === 'notfall' && \(params\.get\('werk'\) \|\| params\.get\('modus'\) \|\| params\.get\('kachel'\)\)/.test(app) && /function nfDeepLink\(z\)/.test(lies('js/notfall.js')), 'Die App liest modus, werk, asset und kachel aus der Adresse');
ok(/RMS &amp; &lt;Prozesse&gt;/.test(html(f, 'titel')), 'Text wird maskiert');
ok(/4\/10/.test(html(f, 'stand')) && /2 davon Mischform/.test(html(f, 'stand')) && /6 von 66 Stellen/.test(html(f, 'stand')), 'Stand mit Eigner, Mischform und Verantwortung');
ok(/9\/10/.test(html(f, 'ketten')) && /<li>Kette 0<\/li>/.test(html(f, 'ketten')) && !/<li>Kette 1<\/li>/.test(html(f, 'ketten')), 'Ketten: Zahl mit verantwortlicher Person, offen nur die ohne');
ok(!/Standardisierung|Beurteilung|Mischform/.test(html(f, 'ketten')), 'Keine Standardisierung je Kette, die wird je Prozess geschätzt');
ok(/Jede Kette hat eine verantwortliche Person/.test(html(V.pvsFolien(Object.assign({}, daten, { ketten: [{ name: 'K', eigner: 'P' }] })), 'ketten')), 'Alle besetzt: ein Satz statt einer Liste');
const mitEbenen = V.pvsFolien(Object.assign({}, daten, {
  ebenen: [{ bereich: 'Unterstützungsprozesse', name: 'P-002 Bedarf bis Zahlung', person: 'Erika Muster', n: 6, ablauf: 2, regeln: 6, werkzeug: 0, it: ['Bedarfsanfrage'] },
           { bereich: 'Kernprozesse', name: 'P-001 Lead <to> Cash', person: '', n: 6, ablauf: 1, regeln: 2, werkzeug: 3, it: [] }],
  platzhalter: 5,
  beitrag: [{ werkzeug: 'RMS', prozesse: [{ name: 'P-047 Regelwerke', phase: 'POC' }, { name: 'B' }, { name: 'C' }, { name: 'D' }, { name: 'E' }] },
            { werkzeug: 'Bedarfsanfrage', prozesse: [{ name: 'P-012 Bedarfsanforderung', phase: 'Betrieb' }] }],
}));
ok(mitEbenen.map(x => x.key).join() === 'titel,fragen,stand,standard,ketten,ebenen,beitrag,laeuft,beispiel-1,weiter', 'Vier Ebenen und Beitrag der IT folgen auf die Ketten');
{
  const e = html(mitEbenen, 'ebenen');
  ok(/vs-e vs-e1">2\/6/.test(e) && /vs-e vs-e2">6\/6/.test(e) && /vs-e vs-e0">0\/6/.test(e), 'Farbe je Anteil: nichts grau, teils gelb, alles grün');
  ok(/class="vs-bereich"><td colspan="6">Unterstützungsprozesse/.test(e) && /class="vs-bereich"><td colspan="6">Kernprozesse/.test(e), 'Ketten nach Bereich gegliedert');
  ok(/Lead &lt;to&gt; Cash<\/td><td><span class="vs-offen">offen<\/span>/.test(e) && /<span class="vs-it">Bedarfsanfrage<\/span>/.test(e), 'Ohne Person „offen“, Werkzeuge der IT als Marke, alles maskiert');
  ok(/5 Ketten sind noch Platzhalter ohne Schritte/.test(e), 'Platzhalter werden gezählt, nicht verschwiegen');
  const b = html(mitEbenen, 'beitrag');
  ok(/P-047 Regelwerke <span class="vs-klein">POC<\/span>, B, C <span class="vs-klein">und 2 weitere<\/span>/.test(b) && /P-012 Bedarfsanforderung <span class="vs-klein">Betrieb<\/span>/.test(b),
    'Beitrag der IT: Prozesse mit Phase, lange Listen gekürzt');
}
ok(V.pvsZiele(daten).ebenen.text === 'Landkarte' && V.pvsZiele(daten).beitrag.text === 'Landkarte', 'Beide Folien zeigen im RMS auf die Landkarte');
const mitAnteil = V.pvsFolien(Object.assign({}, daten, { anteile: [{ name: 'Rechnungseingang <E>', werke: ['Konzern'], anteile: { einheitlich: 55, rahmen: 30, lokal: 15 }, beurteilung: 'Prüfung gleich' }] }));
ok(mitAnteil.map(x => x.key).join() === 'titel,fragen,stand,standard,anteile,ketten,laeuft,beispiel-1,weiter', 'Eingeschätzte Prozesse: Folie mit Balken nach den Stufen');
const ba = html(mitAnteil, 'anteile');
ok(/class="vs-b-einheitlich" style="width:55%"/.test(ba) && /class="vs-b-rahmen" style="width:30%"/.test(ba) && /class="vs-b-lokal" style="width:15%"/.test(ba), 'Je Stufe ein Teil des Balkens mit seinem Anteil');
ok(/Rechnungseingang &lt;E&gt;/.test(ba) && /Prüfung gleich/.test(ba) && /1 von 10 Prozessen/.test(ba), 'Name maskiert, Beurteilung darunter, Zahl der eingeschätzten');
{
  const mitBs = V.pvsFolien(Object.assign({}, daten, { anteile: [{ name: 'Rechnungsprüfung', werke: [], anteile: { einheitlich: 57.1, rahmen: 28.6, lokal: 14.3 }, zaehl: { einheitlich: 4, rahmen: 2, lokal: 1 }, beurteilung: '' }] }));
  const bb = html(mitBs, 'anteile');
  ok(/style="width:57.1%"[^>]*>4 gleich</.test(bb) && /style="width:14.3%"[^>]*>1 je Werk</.test(bb) && !/\d %</.test(bb), 'Mit Bausteinen: Breite nach Anzahl, Aufschrift „4 gleich“ statt Prozent');
  ok(/sieben Bausteine einzeln/.test(html(mitBs, 'standard')) && !/Prozent schätzen/.test(html(mitBs, 'standard')), 'Die Folie zur Standardisierung erklärt die Bausteine');
}
ok(/100 Rechnungen im Monat/.test(html(f, 'laeuft')) && /A, B/.test(html(f, 'laeuft')), 'Mengen aus den Angaben und Werke aus dem Backlog');
const b = html(f, 'beispiel-1');
ok(/Prozesseigner <span class="vs-offen">/.test(b), 'Fehlender Prozesseigner steht als offen');
ok(/Welche Systeme\?<\/td><td><span class="vs-offen">/.test(b), 'Keine Systeme: offen');
ok(/Prüfung einheitlich/.test(b) && /Phase: Betrieb/.test(b), 'Beurteilung und Phase am Beispiel');

console.log('Lücken');
const l = V.pvsLuecken({ gesamt: 10, mitEigner: 9, kettenOhneEigner: 2, mischOhneBeurteilung: 1, stellen: 66, besetzt: 6, ueberfaellig: 0, ohneTermin: 1 });
ok(l[0] === '1 Prozess hat keinen Prozesseigner.' && l.some(x => /2 Prozessketten haben keine/.test(x)) && l.some(x => /1 Mischform hat/.test(x)), 'Einzahl und Mehrzahl stimmen');
ok(l.some(x => /60 von 66 Stellen offen/.test(x)) && !l.some(x => /überfällig/.test(x)), 'Nur was zählt, keine Nullen');
ok(V.pvsLuecken({ gesamt: 0 }).length === 0, 'Ohne Prozesse keine Lücken');

console.log('Namen aus der Adresse');
{
  const f = require(ROOT + '/js/landkartebericht.js').lkNameAusAdresse;
  ok(f && f('e.von.muster@example.com') === 'E. von Muster', 'Adresse ohne Eintrag in der Mitarbeiterliste: lesbarer Name');
  ok(f && f('max.mustermann@example.com') === 'Max Mustermann' && f('Erika Muster') === 'Erika Muster', 'Namen bleiben, wie sie sind');
  ok(/lkNameAusAdresse\(n\)/.test(quelleN = lies('js/notfall.js')) && /lkNameAusAdresse\(n\)/.test(lies('js/prozessvorstellung.js')), 'Krisenstab und Prozess-Vorstellung nutzen den Rückfall');
}
var quelleN;
console.log('Eingebunden');
const quelle = lies('js/prozessvorstellung.js');
ok(!/@dihag|DIHAG|Gießerei/i.test(quelle), 'Kein Firmenname und keine Adresse im Code');
ok(/'prozessvorstellung'/.test(lies('js/module.js')), 'Im Modul-Lader für Prozesse');
ok(/onclick="vfFolien\(\)"/.test(lies('js/vorfuehrung.js')) && /function vfFolien\(\) \{ vfEnde\(\); if \(typeof pvsOeffnen === 'function'\) pvsOeffnen\(\); \}/.test(lies('js/vorfuehrung.js')) && /ansicht === 'prozesse' && params\.get\('vorstellen'\)/.test(lies('js/app.js')), 'Folien aus der Vorführung heraus, Link ?vorstellen startet die Vorführung');
ok(/async function pvsOeffnen\(start\) \{\n  if \(typeof isCurrentUserAdmin !== 'function' \|\| !isCurrentUserAdmin\(\)\)/.test(quelle)
  && /async function vsOeffnen\(start\) \{\n  if \(typeof isCurrentUserAdmin !== 'function' \|\| !isCurrentUserAdmin\(\)\)/.test(lies('js/vorstellung.js')),
  'Beide Vorstellungen öffnen nur für Admins');
ok(/typeof vfNotfallStarten === 'function' && typeof isCurrentUserAdmin === 'function' && isCurrentUserAdmin\(\) \? '<button/.test(lies('js/notfall.js')), 'Den Knopf im Notfall sehen nur Admins');

console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen`);
if (fail) process.exit(1);
