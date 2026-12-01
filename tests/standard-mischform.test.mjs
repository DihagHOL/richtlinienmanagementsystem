/**
 * Standardisierungsgrad als Mischform.
 *
 * Worauf es ankommt:
 *   • Mehrere Stufen lassen sich zugleich wählen; gespeichert wird in fester
 *     Reihenfolge, Unbekanntes fällt weg. Eine einzelne Stufe bleibt wie bisher.
 *   • Die Beurteilung reist mit: an der Kachel, im Marker des BPMN-Modells und
 *     beim Erben von der Konzernkachel.
 *   • Ältere Modelle ohne Beurteilung lesen sich unverändert.
 */
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const M = require('../js/prozessmodell.js');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };

console.log('Stufen');
ok(M.pzStandardWert('lokal,einheitlich') === 'einheitlich,lokal', 'Reihenfolge fest, egal wie gewählt');
ok(M.pzStandardWert(['rahmen', 'quatsch', 'rahmen']) === 'rahmen', 'Unbekanntes und Doppeltes fällt weg');
ok(M.pzStandardWert('') === '' && M.pzStandardInfo('') === null, 'Leer bleibt offen');
ok(M.pzStandardInfo('einheitlich').label === 'gruppeneinheitlich', 'Eine Stufe wie bisher');
const misch = M.pzStandardInfo('einheitlich,lokal');
ok(misch && misch.misch && misch.kurz === 'Mischform' && misch.teile.length === 2, 'Zwei Stufen sind eine Mischform');
ok(misch.label === 'Mischform (gruppeneinheitlich, werksspezifisch)', 'Die Bezeichnung nennt die Stufen');

console.log('Erben');
const daten = { karten: {
  KONZERN: { kacheln: [{ id: 'k1', name: 'Rechnungseingang', standardisierung: 'lokal,einheitlich', standardBeurteilung: 'Eingang einheitlich, Kontierung im Werk' }] },
  SHB: { kacheln: [{ id: 's1', name: 'Rechnungseingang' }, { id: 's2', name: 'Rechnungseingang', standardisierung: 'rahmen' }] },
} };
const geerbt = M.pzStandard(daten, 'SHB', daten.karten.SHB.kacheln[0]);
ok(geerbt.key === 'einheitlich,lokal' && geerbt.geerbt && geerbt.beurteilung === 'Eingang einheitlich, Kontierung im Werk', 'Werkkachel erbt Mischform samt Beurteilung');
const eigen = M.pzStandard(daten, 'SHB', daten.karten.SHB.kacheln[1]);
ok(eigen.key === 'rahmen' && !eigen.geerbt && eigen.beurteilung === '', 'Eigener Eintrag hat Vorrang, ohne fremde Beurteilung');

console.log('Marker im Modell');
const pm = M.pzPmNormal({ status: 'soll', standardisierung: 'lokal,rahmen', standardBeurteilung: 'Freigabe | gleich [x]' });
ok(pm.standardisierung === 'rahmen,lokal', 'Mischform normalisiert');
ok(pm.standardBeurteilung === 'Freigabe   gleich  x', 'Trenner und Klammern fallen aus der Beurteilung');
const marker = M.pzPmMarker(pm);
const zurueck = M.pzPmAusText(marker);
ok(zurueck.standardisierung === 'rahmen,lokal' && zurueck.standardBeurteilung === 'Freigabe   gleich  x', 'Rundlauf über den Marker');
ok(M.pzPmKlartext(pm).includes('Mischform (einheitlicher Rahmen, werksspezifisch) (Freigabe'), 'Klartext nennt Mischform und Beurteilung');
const alt = M.pzPmAusText('[[rms:pm=soll|a@b.de|einheitlich|hoch|2027-03-01]]');
ok(alt.standardisierung === 'einheitlich' && alt.standardBeurteilung === '', 'Altes Format mit fünf Feldern liest sich wie bisher');
ok(M.pzPmMarker({ status: 'soll', standardisierung: 'einheitlich' }).split('|').length === 5, 'Ohne Beurteilung bleibt der Marker kurz');

console.log('Eingabe');
const html = M.pzStandardFeldHtml('x', 'einheitlich,lokal', 'A "B"', {});
ok((html.match(/type="checkbox"/g) || []).length === 3 && (html.match(/ checked/g) || []).length === 2, 'Drei Kästchen, zwei angekreuzt');
ok(html.includes('value="A &quot;B&quot;"'), 'Beurteilung wird maskiert');

console.log('Anteile in Prozent');
ok(M.pzStandardWert('lokal:15,einheitlich:55,rahmen:30') === 'einheitlich:55,rahmen:30,lokal:15', 'Anteile in fester Reihenfolge gespeichert');
ok(JSON.stringify(M.pzStandardAnteile('einheitlich:55,rahmen:30,lokal:15')) === '{"einheitlich":55,"rahmen":30,"lokal":15}', 'Anteile je Stufe lesbar');
ok(M.pzStandardKeys('einheitlich:55,rahmen:30,lokal:15').join() === 'einheitlich,rahmen,lokal', 'Stufen mit Anteil sind dieselben Stufen');
const pro = M.pzStandardInfo('einheitlich:55,rahmen:30,lokal:15');
ok(pro.misch && pro.label === 'Mischform (gruppeneinheitlich 55 %, einheitlicher Rahmen 30 %, werksspezifisch 15 %)', 'Bezeichnung nennt die Anteile');
ok(M.pzStandardWert('einheitlich:50,lokal:40') === 'einheitlich,lokal' && M.pzStandardAnteile('einheitlich:50,lokal:40') === null, 'Nicht 100: Stufen bleiben, Anteile fallen weg');
ok(M.pzStandardWert('einheitlich:50,lokal') === 'einheitlich,lokal', 'Anteil fehlt bei einer Stufe: nur die Stufen');
ok(M.pzStandardWert('rahmen:100') === 'rahmen' && M.pzStandardInfo('rahmen:100').label === 'einheitlicher Rahmen', 'Eine Stufe braucht keinen Anteil');
ok(M.pzStandardWert('einheitlich:100,lokal:0') === 'einheitlich', 'Eine Stufe mit 0 % ist nicht gewählt');
const pmA = M.pzPmNormal({ status: 'freigegeben', standardisierung: 'rahmen:30,einheitlich:55,lokal:15' });
ok(M.pzPmAusText(M.pzPmMarker(pmA)).standardisierung === 'einheitlich:55,rahmen:30,lokal:15', 'Rundlauf der Anteile über den Marker');
const daten2 = { karten: { KONZERN: { kacheln: [{ id: 'k', name: 'Ausgang', standardisierung: 'einheitlich:65,rahmen:10,lokal:25' }] }, SHB: { kacheln: [{ id: 's', name: 'Ausgang' }] } } };
ok(M.pzStandard(daten2, 'SHB', daten2.karten.SHB.kacheln[0]).key === 'einheitlich:65,rahmen:10,lokal:25', 'Werkkachel erbt die Anteile');
ok(/Die Anteile ergeben 90 %/.test(M.pzStandardHinweisText(['einheitlich:50', 'lokal:40'])), 'Hinweis nennt die falsche Summe');
ok(/jede angekreuzte Stufe/.test(M.pzStandardHinweisText(['einheitlich:50', 'lokal'])), 'Hinweis, wenn ein Anteil fehlt');
ok(/als Anteile geschätzt/.test(M.pzStandardHinweisText(['einheitlich:60', 'lokal:40'])), 'Stimmt die Summe, gilt die Mischform mit Anteilen');
const feld = M.pzStandardFeldHtml('y', 'einheitlich:55,rahmen:30,lokal:15', '', { onchange: "pzStandardHinweis('y')" });
ok((feld.match(/class="pz-std-anteil"/g) || []).length === 3 && /value="55"/.test(feld) && /oninput="pzStandardHinweis\('y'\)"/.test(feld), 'Je Stufe ein Feld für den Anteil, vorbelegt');

console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen`);
if (fail) process.exit(1);
