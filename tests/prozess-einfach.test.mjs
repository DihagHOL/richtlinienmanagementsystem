/**
 * Die einfache Darstellung: nur der Regelweg, mit BPMN-Zeichen gezeichnet.
 *
 * Geprüft wird vor allem die Wahl an den Entscheidungen. Nimmt die Ansicht dort
 * den falschen Ausgang, zeigt sie einen Ablauf, den es so nicht gibt.
 */
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };
const lies = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').split('\r\n').join('\n');

const S = require(ROOT + '/js/prozessschema.js');
const E = require(ROOT + '/js/prozesseinfach.js');

/** Kleines Modell: knoten [id, typ, name, bahn], fluesse [von, nach, label, standard]. */
function modell(knoten, fluesse) {
  const std = {};
  fluesse.forEach((f, i) => { if (f[3]) std[f[0]] = 'F' + i; });
  const bahnen = [...new Set(knoten.map(k => k[3]).filter(Boolean))];
  return `<bpmn:process id="P1">${bahnen.map((b, i) => `<bpmn:lane id="L${i}" name="${b}">${
    knoten.filter(k => k[3] === b).map(k => `<bpmn:flowNodeRef>${k[0]}</bpmn:flowNodeRef>`).join('')}</bpmn:lane>`).join('')}${
    knoten.map(k => `<bpmn:${k[1]} id="${k[0]}" name="${k[2]}"${std[k[0]] ? ` default="${std[k[0]]}"` : ''}></bpmn:${k[1]}>`).join('')}${
    fluesse.map((f, i) => `<bpmn:sequenceFlow id="F${i}" sourceRef="${f[0]}" targetRef="${f[1]}"${f[2] ? ` name="${f[2]}"` : ''} />`).join('')}</bpmn:process>`;
}
const weg = (xml) => E.peRegelweg(S.prozessAblauf(xml));
const namen = (r) => r.weg.map(x => x.name).join(' > ');

/* ── 1) Die Hausvorlage ── */
const v = weg(S.prozessVorlageXml().xml);
ok(v.weg[0].art === 'start' && v.weg[v.weg.length - 1].name === 'Bedarf gedeckt', 'Von „Bedarf gemeldet" bis „Bedarf gedeckt"');
ok(!v.weg.some(x => /Rahmenvertrag/.test(x.name)), 'Die Abzweigung ist kein eigenes Zeichen');
const frage = v.weg.find(x => x.art === 'frage');
ok(frage.weiter === 'ja' && frage.neben.length === 1 && frage.neben[0].label === 'nein' && /Rahmenvertrag/.test(frage.neben[0].text),
  'Sie steht als Stichwort an der Entscheidung');
ok(v.weg.length < v.gesamt, 'Der Regelweg ist kürzer als das Modell');

/* ── 2) Die Wahl an der Entscheidung ── */
const K = (frageText) => [['s', 'startEvent', 'Start'], ['g', 'exclusiveGateway', frageText], ['a', 'userTask', 'Weitermachen'],
  ['b', 'userTask', 'Nacharbeiten'], ['e', 'endEvent', 'Fertig']];
const F = [['s', 'g'], ['g', 'a', 'ja'], ['g', 'b', 'nein'], ['a', 'e'], ['b', 'e']];
ok(namen(weg(modell(K('Angaben vollständig?'), F))) === 'Start > Angaben vollständig? > Weitermachen > Fertig', 'Ja und nein: ja ist der Regelfall');
ok(/Nacharbeiten/.test(namen(weg(modell(K('Materielle Abweichung?'), F)))), 'Negativ gefragt: nein ist der Regelfall');
ok(/Nacharbeiten/.test(namen(weg(modell(K('Anfrage zurückziehen?'), F)))), 'Auch „zurückziehen" ist nicht der Regelfall');
ok(/Weitermachen/.test(namen(weg(modell(K('Produkt vorrätig?'), F)))), '„vorrätig" ist kein „rot"');
ok(['Warnungen (gelb)?', 'Rückfrage nötig?', 'Frist überschritten?', 'Andere Bankverbindung als im Register?'].every(t => /Nacharbeiten/.test(namen(weg(modell(K(t), F))))), 'Warnung, Rückfrage und überschrittene Frist sind nicht der Regelfall');
ok(/Weitermachen/.test(namen(weg(modell(K('Prüfung ohne Fehler?'), F)))), '„ohne Fehler" ist der gute Fall');
ok(/Weitermachen/.test(namen(weg(modell(K('Textebene vorhanden?'), F.map(f => f[2] === 'nein' ? [f[0], f[1], 'nein, Scan'] : f))))), 'Ein Nein mit Zusatz ist auch ein Nein');

const zurueck = weg(modell([['s', 'startEvent', 'Start'], ['t', 'userTask', 'Prüfen'], ['g', 'exclusiveGateway', 'Nochmal?'], ['e', 'endEvent', 'Fertig']],
  [['s', 't'], ['t', 'g'], ['g', 't', 'ja'], ['g', 'e', 'nein']]));
ok(namen(zurueck) === 'Start > Prüfen > Nochmal? > Fertig', 'Ein Rückweg ist nie der Regelfall');
ok(zurueck.weg[2].neben[0].text === 'zurück zu Prüfen', 'Der Rückweg wird als solcher benannt');

const schlecht = weg(modell([['s', 'startEvent', 'Start'], ['g', 'exclusiveGateway', 'Geprüft?'], ['x', 'endEvent', 'Antrag abgelehnt'], ['e', 'endEvent', 'Antrag genehmigt']],
  [['s', 'g'], ['g', 'x', 'ja'], ['g', 'e', 'nein']]));
ok(/genehmigt$/.test(namen(schlecht)) && schlecht.ergebnisse[0].art === 'abbruch', 'Führt „ja" nur zur Ablehnung, gilt der andere Ausgang');

const arten = weg(modell([['s', 'startEvent', 'Start'], ['g', 'exclusiveGateway', 'Welche Art?'], ['k', 'endEvent', 'Kurz fertig'], ['a', 'userTask', 'Erfassen'], ['b', 'userTask', 'Buchen'], ['e', 'endEvent', 'Gebucht']],
  [['s', 'g'], ['g', 'k', 'klein'], ['g', 'a', 'groß'], ['a', 'b'], ['b', 'e']]));
ok(/Erfassen > Buchen > Gebucht$/.test(namen(arten)), 'Ohne ja und nein: der Ausgang, nach dem am meisten kommt');
const gesetzt = weg(modell(K('Angaben vollständig?'), F.map(f => f[1] === 'b' ? [...f, true] : f)));
ok(/Weitermachen/.test(namen(gesetzt)), 'Der Standardfluss heißt „in allen anderen Fällen" und legt den Regelweg nicht fest');
const kette = ['a', 'b', 'c', 'd', 'f'];
const ausnahme = (frageText) => weg(modell([['s', 'startEvent', 'Start'], ['g', 'exclusiveGateway', frageText], ['k', 'endEvent', 'Ausgenommen'], ...kette.map(x => [x, 'userTask', 'Schritt ' + x]), ['e', 'endEvent', 'Erledigt']],
  [['s', 'g'], ['g', 'k', 'ja'], ['g', 'a', 'nein'], ['a', 'b'], ['b', 'c'], ['c', 'd'], ['d', 'f'], ['f', 'e']]));
ok(/Erledigt$/.test(namen(ausnahme('Kleinbetrag?'))), 'Endet „ja" gleich und folgt nach „nein" der Ablauf, gilt „nein"');
const starts = weg(modell([['s1', 'startEvent', 'Nebenher'], ['s2', 'startEvent', 'Antrag geht ein'], ['a', 'userTask', 'Prüfen'], ['b', 'userTask', 'Buchen'], ['e', 'endEvent', 'Fertig']],
  [['s1', 'b'], ['s2', 'a'], ['a', 'b'], ['b', 'e']]));
ok(starts.weg[0].name === 'Antrag geht ein', 'Bei mehreren Auslösern der, von dem aus am meisten folgt');
const lose = weg(modell([['s', 'startEvent', 'Start'], ['e', 'endEvent', 'Fertig'], ['x', 'userTask', 'Lose']], [['s', 'e']]));
ok(/1 Element ist im Modell nicht mit dem Auslöser verbunden und fehlt hier\./.test(E.peHinweis(lose)), 'Lose Elemente werden genannt, nicht verschwiegen');

/* ── 3) Zusammenführen, Parallelität, Endlosschleife, leeres Modell ── */
const par = weg(modell([['s', 'startEvent', 'Start'], ['p', 'parallelGateway', ''], ['a', 'userTask', 'A tun'], ['b', 'userTask', 'B tun'], ['q', 'parallelGateway', ''], ['e', 'endEvent', 'Fertig']],
  [['s', 'p'], ['p', 'a'], ['p', 'b'], ['a', 'q'], ['b', 'q'], ['q', 'e']]));
ok(par.weg.filter(x => x.art === 'parallel').length === 1, 'Das Aufteilen bleibt, das Zusammenführen ohne Namen fällt weg');
ok(par.weg[1].neben[0].label === 'gleichzeitig' && par.weg[1].neben[0].text === 'B tun', 'Der zweite Weg steht als „gleichzeitig" daran');
const kreis = weg(modell([['s', 'startEvent', 'Start'], ['a', 'userTask', 'A'], ['b', 'userTask', 'B']], [['s', 'a'], ['a', 'b'], ['b', 'a']]));
ok(namen(kreis) === 'Start > A > B', 'Ein Kreis ohne Ergebnis endet, statt endlos zu laufen');
ok(E.peRegelweg({ schritte: [] }).weg.length === 0 && E.peRegelweg(null).weg.length === 0, 'Ein leeres Modell hat keinen Regelweg');

const fehlerweg = weg(modell([['s', 'startEvent', 'Start'], ['a', 'serviceTask', 'Senden'], ['k', 'userTask', 'Korrigieren'], ['e', 'endEvent', 'Fertig']],
  [['s', 'a'], ['a', 'e'], ['r', 'k'], ['k', 'a']]).replace('</bpmn:process>', '<bpmn:boundaryEvent id="r" attachedToRef="a"></bpmn:boundaryEvent></bpmn:process>'));
ok(fehlerweg.lose === 0 && fehlerweg.rand === 1, 'Was am Fehlerausgang einer Aufgabe hängt, ist nicht lose');
ok(namen(fehlerweg) === 'Start > Senden > Fertig' && /zeigt nur das vollständige BPMN/.test(E.peHinweis(fehlerweg)) && !/nicht mit dem Auslöser/.test(E.peHinweis(fehlerweg)), 'Es gehört nicht zum Regelweg, der Hinweis sagt, wo es steht');

/* ── 4) Text in Zeilen ── */
ok(E.peZeilen('Angebote einholen und vergleichen', 22, 4).join('|') === 'Angebote einholen und|vergleichen', 'Umbruch an Wortgrenzen');
ok(E.peZeilen('Donaudampfschifffahrtsgesellschaft', 12).every(z => z.length <= 12), 'Zu lange Wörter werden getrennt');
ok(E.peZeilen('Auslagerungs-Vereinbarung prüfen', 15)[0] === 'Auslagerungs-', 'Am Bindestrich, wenn es einen gibt');
const lang = E.peZeilen('eins zwei drei vier fünf sechs sieben acht', 9, 2);
ok(lang.length === 2 && lang[1].endsWith('…'), 'Was nicht passt, endet mit drei Punkten');

/* ── 5) Das Bild ── */
const ctx = { console }; vm.createContext(ctx);
vm.runInContext(lies('js/prozessschema.js') + '\n' + lies('js/prozesseinfach.js'), ctx);
const svg = (x, opt) => { ctx.__x = x; ctx.__o = opt; return vm.runInContext('peSvg(peRegelweg(prozessAblauf(__x)), __o)', ctx); };
const bild = svg(S.prozessVorlageXml().xml, { proZeile: 5, klick: 'procEinfachKlick' });
ok((bild.match(/<g data-schritt=/g) || []).length === v.weg.length, 'Ein Zeichen je Element des Regelwegs');
ok(/fill="#FFE3C8" stroke="#C2410C"/.test(bild) && /fill="#D8E8F8" stroke="#17509E"/.test(bild), 'In den Farben der Ansicht');
ok(/>Einkauf<\/text>/.test(bild), 'Die Rolle steht an der Aufgabe');
ok(/onclick="procEinfachKlick\(this\.getAttribute\('data-schritt'\)\)"/.test(bild) && !/onclick/.test(svg(S.prozessVorlageXml().xml, {})), 'Klickbar nur in der Ansicht, nicht im Export');
const zahlen = [...bild.matchAll(/<rect x="([\d.]+)"[^>]*width="(\d+)"/g)].map(m => Number(m[1]) + Number(m[2]));
ok(Math.max(...zahlen) <= Number(bild.match(/width="(\d+)"/)[1]), 'Nichts ragt rechts aus dem Bild');
const je = {};
[...bild.matchAll(/<(?:rect|circle|path) (?:x="([\d.]+)" y="([\d.]+)"|cx="[\d.]+" cy="([\d.]+)" r="19")/g)].forEach(m => { const y = m[2] ? Number(m[2]) + 38 : Number(m[3]); je[y] = (je[y] || 0) + 1; });
ok(Object.keys(je).length === Math.ceil(v.weg.length / 5), 'In so vielen Zeilen wie nötig');
const gefaehrlich = svg(modell([['s', 'startEvent', 'A &#60;img src=x onerror=1&#62;'], ['e', 'endEvent', 'Ende']], [['s', 'e']]), {});
ok(!/<img/.test(gefaehrlich) && /&lt;img/.test(gefaehrlich), 'Namen aus dem Modell sind maskiert');
ok(!/NaN|undefined/.test(bild + gefaehrlich), 'Keine Lücken in den Koordinaten');
const mitDok = svg(S.prozessVorlageXml().xml, { klick: 'procEinfachKlick', klickbar: new Set([v.weg[1].id]), dokKlick: 'procElementDocsZeigen', dokumente: { [v.weg[1].id]: 2 } });
ok((mitDok.match(/class="pe-z pe-klick"/g) || []).length === 1, 'Anklickbar ist nur, was etwas öffnet');
ok(/data-dok="[^"]+" onclick="event\.stopPropagation\(\);procElementDocsZeigen\(this\.getAttribute\('data-dok'\)\)"/.test(mitDok) && />📎 2<\/text>/.test(mitDok), 'Dokumente am Schritt tragen eine Büroklammer mit der Anzahl');
ok(!/📎/.test(bild), 'Ohne Dokumente keine Büroklammer');
const mitSprung = svg(S.prozessVorlageXml().xml, { klick: 'procEinfachKlick', sprungKlick: 'procEinfachSprung', spruenge: { [v.weg[v.weg.length - 1].id]: 'Zahlung & Mahnung' } });
ok(/<title>Weiter zu Zahlung &amp; Mahnung<\/title>/.test(mitSprung) && />↦<\/text>/.test(mitSprung), 'Geht es in einem anderen Prozess weiter, führt ↦ dorthin');
ok(/aria-label="Ablauf: Bedarf gemeldet, /.test(bild), 'Der Ablauf steht auch als Text am Bild, für Vorleseprogramme');
const pfeiltext = svg(modell([['s', 'startEvent', 'Start'], ['a', 'userTask', 'A'], ['b', 'userTask', 'B'], ['e', 'endEvent', 'Ende']], [['s', 'a'], ['a', 'b', 'nach Anhang'], ['b', 'e']]), {});
ok(!/nach Anhang/.test(pfeiltext) && />ja<\/text>/.test(bild), 'Text am Pfeil nur hinter einer Entscheidung');

/* ── 6) Der Satz darunter ── */
ok(new RegExp(`${v.weg.length} von ${v.gesamt} Elementen`).test(E.peHinweis(v)), 'Sagt, wie viel gezeigt wird');
ok(/hat keine Abzweigungen/.test(E.peHinweis(weg(modell([['s', 'startEvent', 'S'], ['e', 'endEvent', 'E']], [['s', 'e']])))), 'Und wenn nichts fehlt');
ok(/Andere Ergebnisse: Antrag abgelehnt\./.test(E.peHinweis(schlecht)), 'Nennt die anderen Ergebnisse');

/* ── 7) Eingebaut ── */
const P = lies('js/prozesse.js'), MO = lies('js/module.js'), css = lies('css/style.css');
ok((MO.match(/'prozesseinfach'/g) || []).length === 2, 'Das Modul lädt mit den Prozessen und mit dem Notfall');
let speicher = null;
const pctx = { console, window: {}, document: { getElementById: () => null, querySelectorAll: () => [] }, State: { policies: [] }, localStorage: { getItem: () => speicher, setItem: () => {} } };
vm.createContext(pctx);
vm.runInContext(['js/util.js', 'js/prozessschema.js', 'js/prozesseinfach.js', 'js/prozesse.js'].map(lies).join('\n'), pctx);
const zuerst = (x) => { pctx.__x = x; return vm.runInContext('_procAblauf = prozessAblauf(__x); procEinfachZuerst()', pctx); };
ok(zuerst(S.prozessVorlageXml().xml) === true, 'Die Ansicht beginnt einfach');
speicher = '0'; ok(zuerst(S.prozessVorlageXml().xml) === false, 'Wer das vollständige BPMN gewählt hat, bekommt es wieder');
speicher = null;
const unfertig = modell([['s', 'startEvent', 'Start'], ['e', 'endEvent', 'Ende'], ...Array.from({ length: 12 }, (_, i) => ['x' + i, 'userTask', 'Lose ' + i])], [['s', 'e']]);
ok(zuerst(unfertig) === false, 'Ein unfertiges Modell mit losen Elementen beginnt vollständig');
ok(zuerst('<bpmn:process id="P"></bpmn:process>') === false, 'Ein leeres auch');
ok(/new ResizeObserver\(\(\) => \{\n    if \(_procEinfach && [^\n]*!== box\.dataset\.peSpalten\) _procEinfachZeichnen\(\);/.test(P), 'Ändert sich die Breite, bricht der Ablauf neu um, aber nur dann');
ok(/if \(typeof procEinfachSetzen === 'function'\) procEinfachSetzen\(false\);\n  let el, canvas, reg;/.test(lies('js/verantwortung.js')), 'Der Sprung auf eine Bahn zeigt das vollständige BPMN');
ok(/if \(_procAnsicht && _procEinfach && [^\n]*procEinfachSetzen\(false\);\n  let reg, canvas;/.test(P), 'Eine Stelle abseits des Regelwegs schaltet auf das vollständige BPMN');
ok(/\.pa-ist-einfach #bpmn-canvas \{ visibility: hidden; \}/.test(css), 'Das Diagramm bleibt geladen, nur unsichtbar');
ok(!/ [–—] /.test(lies('js/prozesseinfach.js')), 'Ohne Gedankenstrich');

console.log(`\n${fail ? '✗' : '✓'} ${pass} grün, ${fail} rot`);
process.exit(fail ? 1 : 0);
