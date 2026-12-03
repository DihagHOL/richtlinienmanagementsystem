/**
 * Mindmap „Gesamtbild“ (js/rmsmindmap.js)
 *
 * Worauf es ankommt:
 *   • Jedes Thema des RMS hat seinen Kasten, kein Kasten erfindet ein Thema.
 *     Kommt ein Thema dazu, fällt es hier auf statt still im Bild zu fehlen.
 *   • Die Abhängigkeiten kommen aus dem Katalog. Jeder Bezug zwischen zwei
 *     Kästen steht im Netz, jede der vier Ketten läuft über echte Kanten.
 *   • Das Gesamtbild braucht den Graphen der Verknüpfungen nicht: Es steht
 *     sofort, ohne ein einziges Modell zu öffnen.
 *   • Die Texte halten den Hausstil: keine Gedankenstriche, keine Ausrufe.
 */
import fs from 'fs';
import vm from 'vm';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { jsArg } = require('../js/util.js');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };
const lies = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').split('\r\n').join('\n');

const mount = { innerHTML: '' };
const modelleGelesen = [];
let lesbar = () => true;
const ctx = {
  console, JSON, Date, Array, Object, String, Math, Set, Map, Promise, RegExp, Number, parseInt, isNaN, encodeURIComponent,
  esc: (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])),
  jsArg,
  toast: () => {},
  canReadTab: (v) => lesbar(v),
  canWriteTab: () => true,
  STANDORTE: ['HOL', 'SHB'],
  State: { user: { name: 'Test' }, policies: [
    { id: '1', title: 'A', status: 'Veröffentlicht' }, { id: '2', title: 'B', status: 'Entwurf' },
    { id: '3', title: 'C', status: 'Veröffentlicht', typ: 'Konzept' }] },
  prozessModusLeiste: () => '<div class="leiste"></div>',
  spLoadLandkarte: async () => null,
  spGetProcessXml: async (id) => { modelleGelesen.push(id); return '<x/>'; },
  document: { getElementById: (id) => (id === 'prozesse-mount' ? mount : null), querySelectorAll: () => [], querySelector: () => null },
};
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
['js/prozessschema.js', 'js/rmsprozesse.js', 'js/gesamtkarte.js', 'js/landkarte.js', 'js/mindmapbaum.js', 'js/verknuepfungen.js', 'js/rmsmindmap.js']
  .forEach(f => vm.runInContext(lies(f), ctx, { filename: f }));
const w = (code) => vm.runInContext(code, ctx);

/* ── 1) Themen und Kästen ── */
const themen = w('RMS_THEMEN.map(t => t.key)');
const kaesten = w('MM_KAESTEN.map(k => ({ id: k.id, thema: k.thema, seite: k.seite }))');
ok(themen.filter(t => t !== 'prozesse').every(t => kaesten.some(k => k.id === t && k.thema === t)),
  'Jedes Thema des RMS hat seinen Kasten (das Prozessmanagement ist die rechte Seite)');
ok(kaesten.every(k => themen.includes(k.thema)), 'Kein Kasten erfindet ein Thema');
ok(kaesten.filter(k => k.thema === 'prozesse').every(k => k.seite === 'prozess') && kaesten.filter(k => k.seite === 'prozess').length >= 4,
  'Die Prozessseite teilt das Prozessmanagement in seine Ansichten');
ok(new Set(kaesten.map(k => k.id)).size === kaesten.length, 'Jeder Kasten steht einmal');
ok(w(`MM_KAESTEN.filter(k => k.modus).every(k => ['karte', 'liste', 'kette', 'backlog'].includes(k.modus))`),
  '„Öffnen“ führt auf der Prozessseite in eine Ansicht, die es im Reiter gibt');

/* ── 2) Katalog und Kästen ── */
const ohneKasten = w(`RMS_PROZESSE.filter(p => !p.gesamt && rmsThemaVon(p.name) && rmsThemaVon(p.name).key === 'prozesse' && !MM_PROZESS_KASTEN[p.name]).map(p => p.name)`);
ok(ohneKasten.length === 0, 'Jeder Prozess des Prozessmanagements hat seinen Kasten' + (ohneKasten.length ? ': fehlt ' + ohneKasten.join(', ') : ''));
ok(w(`Object.keys(MM_PROZESS_KASTEN).every(n => RMS_PROZESSE.some(p => p.name === n))`), 'Die Zuordnung nennt nur Prozesse, die es im Katalog gibt');
ok(w(`RMS_PROZESSE.filter(p => !p.gesamt).every(p => mmKastenVonProzess(p.name) !== '')`), 'Jeder Prozess des Katalogs landet in einem Kasten');

/* ── 3) Abhängigkeiten ── */
const kanten = w('mmKanten()');
const ids = new Set(kaesten.map(k => k.id));
ok(kanten.length >= 20 && kanten.every(e => ids.has(e.von) && ids.has(e.nach) && e.von !== e.nach && e.texte.length),
  `Das Netz hat ${kanten.length} Abhängigkeiten zwischen echten Kästen, jede mit Grund`);
const fehlt = w(`RMS_BEZUEGE.filter(b => { const a = mmKastenVonProzess(b.von), z = mmKastenVonProzess(b.nach);
  return a !== z && !mmKanten().some(e => e.von === a && e.nach === z && e.texte.includes(b.text)); }).map(b => b.text)`);
ok(fehlt.length === 0, 'Jeder Bezug des Katalogs zwischen zwei Kästen steht im Netz' + (fehlt.length ? ': ' + fehlt.join('; ') : ''));
ok(w(`MM_FESTE_BEZUEGE.every(b => mmKasten(b.von) && mmKasten(b.nach) && mmKanten().some(e => e.von === b.von && e.nach === b.nach))`),
  'Die festen Bezüge aus Kachel, Modell und Kette stehen im Netz');
ok(kanten.some(e => e.von === 'unterweisung' && e.nach === 'regelwerke' && e.texte.some(t => /Kenntnisnahme bestätigen/.test(t))),
  'Auch Aufrufe zählen: Die Unterweisung bindet die Kenntnisnahme der Regelwerke ein');
ok(kanten.some(e => e.von === 'lebenszyklus' && e.nach === 'regelwerke' && e.texte.some(t => /Regelwerk freigeben lassen/.test(t))),
  'Ein Prozess wird über ein Regelwerk freigegeben');
const n = w(`mmNachbarn('risiken')`);
ok(n.braucht.some(x => x.id === 'assets' && x.texte.includes('verknüpft je Risiko die betroffenen Assets'))
  && n.gebrauchtVon.some(x => x.id === 'wirksamkeit'), 'Risiken: hängen an Assets, die Wirksamkeit baut auf ihnen auf');

/* ── 4) Ketten ── */
const ketten = w('MM_KETTEN');
const verbunden = (a, z) => kanten.some(e => (e.von === a && e.nach === z) || (e.von === z && e.nach === a));
ketten.forEach(c => {
  const luecke = c.schritte.slice(1).map((z, i) => [c.schritte[i], z]).filter(([a, z]) => !verbunden(a, z));
  ok(c.schritte.every(s => ids.has(s)) && luecke.length === 0,
    `Kette „${c.titel}“ läuft über echte Abhängigkeiten` + (luecke.length ? ': fehlt ' + luecke.map(p => p.join(' ↔ ')).join(', ') : ''));
});

/* ── 5) Hausstil ── */
const texte = w(`[MM_EINLEITUNG, ...MM_KAESTEN.flatMap(k => k.punkte), ...MM_KETTEN.flatMap(c => [c.titel, c.text]),
  ...MM_VERGLEICH.flat(), ...MM_FESTE_BEZUEGE.map(b => b.text), ...Object.values(MM_SEITEN).flatMap(s => [s.titel, s.unter])]`);
ok(texte.every(t => !/[–—]/.test(t)), 'Keine Gedankenstriche in den Texten');
ok(texte.every(t => !t.includes('!')), 'Keine Ausrufezeichen');
ok(!/nicht nur .* sondern|darüber hinaus|zusammenfassend/i.test(texte.join(' ')), 'Keine Floskeln aus der Liste des Hausstils');

/* ── 6) Zeichnen ohne Graphen ── */
ok(w('_vkAnsicht') === 'gesamtbild', 'Die Mindmap beginnt mit dem Gesamtbild');
await w('initVerknuepfungen()');
let html = mount.innerHTML;
ok(/class="mm"/.test(html) && modelleGelesen.length === 0 && w('_vkGraph') === null,
  'Das Gesamtbild steht sofort, ohne ein Modell zu öffnen oder den Graphen zu bauen');
ok(kaesten.every(k => html.includes(`data-mm-kasten="${k.id}"`)), 'Jeder Kasten ist im Bild');
ok(['regelwerk', 'prozess', 'quer', 'rms'].every(k => html.includes(`data-mm-knoten="${k}"`)), 'Die vier Knoten: RMS, Regelwerke, Prozesse, Querschnitt');
ok(/🧠 Gesamtbild/.test(html) && /🌳 Übersicht/.test(html) && /🎯 Nahsicht/.test(html), 'Die Leiste führt zu den anderen Ansichten');
ok(/Woran sich Regelwerk und Prozess unterscheiden/.test(html) && /vier Wege durch das RMS/.test(html), 'Vergleich und Ketten stehen darin');
ok(!/undefined|NaN|\[object/.test(html), 'Kein undefined, NaN oder [object …] im Bild');
ok(/1 veröffentlicht/.test(html), 'Der Kasten Regelwerke zählt veröffentlichte Regelwerke, ohne Konzepte');
ok(/data-mm-lage="links"/.test(html) && /data-mm-lage="rechts"/.test(html) && /data-mm-lage="quer"/.test(html), 'Jeder Kasten kennt seinen Platz für die Linien');

/* ── 7) Auswahl und Öffnen ── */
w(`mmWahl('risiken')`);
ok(w('_mmWahl') === 'risiken', 'Ein Klick wählt den Kasten');
const info = w('_mmInfoHtml()');
ok(/Hängt ab von/.test(info) && /Darauf baut auf/.test(info) && /Öffnen: /.test(info), 'Die Auswahl zeigt beide Richtungen und den Weg in den Reiter');
w(`mmWahl('risiken')`);
ok(w('_mmWahl') === '', 'Ein zweiter Klick hebt die Auswahl auf');
w(`mmWahl('gibtesnicht')`);
ok(w('_mmWahl') === '', 'Unbekannte Kästen werden nicht gewählt');
lesbar = () => false;
ok(w(`mmZiel(mmKasten('risiken'))`) === null && w(`mmZiel(mmKasten('landkarte')).ziel`) === 'karte',
  'Ohne Leserecht kein „Öffnen“ in fremde Reiter; die Ansichten dieses Reiters gehen immer');
lesbar = () => true;
ok(w(`mmZiel(mmKasten('ziele')).ziel`) === 'ziele', '„Öffnen“ nimmt den ersten lesbaren Reiter des Themas');

/* ── 8) Kurven ── */
const r = (l, t, lage) => ({ l, r: l + 200, t, b: t + 80, lage });
const bogen = w(`mmKurve(${JSON.stringify(r(0, 0, 'links'))}, ${JSON.stringify(r(0, 300, 'links'))})`);
const zahlen = bogen.match(/-?\d+(\.\d+)?/g).map(Number);
ok(/^M200 40 C\d/.test(bogen) && zahlen[2] > 200, 'In derselben Spalte links läuft der Bogen rechts neben der Spalte');
ok(/^M200 40 C/.test(w(`mmKurve(${JSON.stringify(r(0, 0, 'links'))}, ${JSON.stringify(r(500, 0, 'quer'))})`)),
  'Nach rechts beginnt die Kurve an der rechten Kante');
ok(/^M100 80 C/.test(w(`mmKurve(${JSON.stringify(r(0, 0, 'quer'))}, ${JSON.stringify(r(50, 300, 'quer'))})`)),
  'Übereinander läuft sie von unten nach oben, auch im Querschnitt');

/* ── 9) Andere Ansichten und Sprünge aus der Landkarte ── */
w(`vkFokusWunsch('prozess:HOL:x')`);
ok(w('_vkAnsicht') === 'fokus' && w('_vkFokus') === 'prozess:HOL:x', 'Aus der Landkarte: Nahsicht vormerken, bevor der Reiter umschaltet');
w(`vkAbhaengigWunsch('prozess:HOL:x')`);
ok(w('_vkAnsicht') === 'abhaengig', 'Der Sprung in die Abhängigkeiten bleibt, wie er war');
const lk = lies('js/landkarte.js');
ok(/vkFokusWunsch\('prozess:' \+ _lkWerk \+ ':' \+ id\);\s*setProzessModus\('netz'\)/.test(lk), 'lkZuVerknuepfungen merkt erst vor und schaltet dann um');
ok(/'mindmapbaum', 'rmsmindmap', 'verknuepfungen'/.test(lies('js/module.js')), 'Die Datei lädt mit dem Reiter „Prozesse“');
ok(/knopf\('netz', '🧠 Mindmap'/.test(lies('js/prozesse.js')), 'Der Umschalter im Reiter heißt „🧠 Mindmap“');
ok(/🧠 Mindmap/.test(lies('js/dokumentation.js')) && /Gesamtbild/.test(lies('js/dokumentation.js')), 'Die Dokumentation beschreibt die Mindmap mit dem Gesamtbild');

console.log(`\n${pass} grün, ${fail} rot`);
process.exit(fail ? 1 : 0);
