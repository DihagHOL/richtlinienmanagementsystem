/**
 * Standardisierungsgrad als Mischform.
 *
 * Worauf es ankommt:
 *   • Mehrere Stufen lassen sich zugleich wählen; gespeichert wird in fester
 *     Reihenfolge, Unbekanntes fällt weg. Eine einzelne Stufe bleibt wie bisher.
 *   • Die Beurteilung reist mit: an der Kachel, im Marker des BPMN-Modells und
 *     beim Erben von der Konzernkachel.
 *   • Ältere Modelle ohne Beurteilung lesen sich unverändert.
 *   • Sieben Bausteine statt Prozent: je Baustein gleich, Rahmen oder je Werk.
 *     Stehen alle, folgt die Stufe daraus; der Zusatz reist im selben Feld mit.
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
ok((html.match(/type="radio"/g) || []).length === 28 && (html.match(/ checked/g) || []).length === 7 && !/type="checkbox"|pz-std-anteil/.test(html),
  'Sieben Bausteine mit je vier Knöpfen (offen, gleich, Rahmen, je Werk), keine Prozentfelder mehr');
ok(/data-alt="einheitlich,lokal"/.test(html) && /Bisher ohne Bausteine: Mischform/.test(html), 'Der ältere Eintrag bleibt stehen und wird genannt');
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
ok(/data-alt="einheitlich:55,rahmen:30,lokal:15"/.test(feld) && /onchange="pzStandardHinweis\('y'\)"/.test(feld), 'Geschätzte Anteile bleiben als älterer Eintrag erhalten');

console.log('Sieben Bausteine');
ok(M.PZ_BAUSTEINE.map(b => b.key).join() === 'ergebnis,schnittstellen,kennzahlen,regeln,rollen,ablauf,werkzeug', 'Die sieben Bausteine in fester Reihenfolge');
ok(JSON.stringify(M.pzBausteine('rahmen,bausteine=eeeerrl')) === '{"ergebnis":"einheitlich","schnittstellen":"einheitlich","kennzahlen":"einheitlich","regeln":"einheitlich","rollen":"rahmen","ablauf":"rahmen","werkzeug":"lokal"}',
  'Zusatz lesbar');
ok(M.pzBausteineCode({ ergebnis: 'einheitlich', werkzeug: 'lokal' }) === 'bausteine=e-----l' && M.pzBausteineCode({}) === '', 'Offene Bausteine als Strich, ohne Antwort kein Zusatz');
ok(M.pzStandardWert('bausteine=eeeeeee') === 'einheitlich,bausteine=eeeeeee', 'Alle gleich: gruppeneinheitlich');
ok(M.pzStandardWert('bausteine=lllllll') === 'lokal,bausteine=lllllll', 'Alle je Werk: werksspezifisch');
ok(M.pzStandardWert('bausteine=eeelllr') === 'rahmen,bausteine=eeelllr', 'Ergebnis, Schnittstellen und Kennzahlen gleich: einheitlicher Rahmen');
ok(M.pzStandardWert('bausteine=errelll') === 'einheitlich,rahmen,lokal,bausteine=errelll', 'Sonst Mischform der vorkommenden Stufen');
ok(M.pzStandardWert('lokal,einheitlich,bausteine=eeeerrl') === 'rahmen,bausteine=eeeerrl', 'Volle Bausteine ersetzen den älteren Eintrag');
ok(M.pzStandardWert('einheitlich:55,rahmen:30,lokal:15,bausteine=ee-----') === 'einheitlich:55,rahmen:30,lokal:15,bausteine=ee-----', 'Halb entschieden: der ältere Eintrag gilt weiter');
ok(M.pzStandardWert('bausteine=ee-----') === 'bausteine=ee-----' && M.pzStandardInfo('bausteine=ee-----') === null, 'Halb entschieden ohne älteren Eintrag: offen');
const r = M.pzStandardInfo('rahmen,bausteine=eeeerrl');
ok(r.label === 'einheitlicher Rahmen' && r.bausteine.zaehl === '4 gleich, 2 Rahmen, 1 je Werk', 'Stufe mit Zählung');
ok(r.bausteine.liste === 'gleich: Ergebnis, Schnittstellen, Kennzahlen, Regeln · Rahmen: Rollen, Ablauf · je Werk: Werkzeug', 'Welche Bausteine wie laufen');
const mi = M.pzStandardInfo(M.pzStandardWert('bausteine=errelll'));
ok(mi.misch && mi.label === 'Mischform (2 gleich, 2 Rahmen, 3 je Werk)' && mi.anteile === null, 'Mischform nennt die Zählung statt Prozent');
ok(M.pzBausteineInfo('bausteine=ee-r---').liste === 'gleich: Ergebnis, Schnittstellen · Rahmen: Regeln · offen: Kennzahlen, Rollen, Ablauf, Werkzeug', 'Offene Bausteine stehen dabei');
ok(M.pzStandardHinweisText(['bausteine=eeeerrl']) === 'Ergibt: einheitlicher Rahmen (4 gleich, 2 Rahmen, 1 je Werk).', 'Hinweis: was sich ergibt');
ok(/^2 von 7 Bausteinen entschieden\..*Bis dahin gilt der bisherige Eintrag: gruppeneinheitlich\.$/.test(M.pzStandardHinweisText(['einheitlich', 'bausteine=ee-----'])), 'Hinweis: wie viele stehen, was bis dahin gilt');
const pmB = M.pzPmNormal({ status: 'soll', standardisierung: 'bausteine=eeeerrl' });
ok(pmB.standardisierung === 'rahmen,bausteine=eeeerrl' && M.pzPmAusText(M.pzPmMarker(pmB)).standardisierung === 'rahmen,bausteine=eeeerrl', 'Rundlauf über den Marker im Modell');
const daten3 = { karten: { KONZERN: { kacheln: [{ id: 'k', name: 'Prüfen', standardisierung: 'rahmen,bausteine=eeeerrl' }] }, SHB: { kacheln: [{ id: 's', name: 'Prüfen' }] } } };
ok(M.pzStandard(daten3, 'SHB', daten3.karten.SHB.kacheln[0]).key === 'rahmen,bausteine=eeeerrl', 'Werkkachel erbt die Bausteine');
const fb = M.pzStandardFeldHtml('z', 'rahmen,bausteine=eeeerrl', '', {});
ok(/data-alt=""/.test(fb) && /name="z-werkzeug" value="lokal" data-baustein="werkzeug" checked/.test(fb), 'Gerechnete Stufe ist kein älterer Eintrag, die Antworten sind vorbelegt');

console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen`);
if (fail) process.exit(1);
