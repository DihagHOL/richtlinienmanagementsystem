/**
 * Gesamtkarte der RMS-Prozesse (js/gesamtkarte.js)
 *
 * Worauf es ankommt:
 *   • Jeder Prozess des Katalogs steht genau einmal auf der Karte, in seinem
 *     Thema, und nichts liegt auf etwas anderem.
 *   • Der Baum eines Themas zeigt jeden Prozess unter dem kürzesten Weg vom
 *     Hauptprozess; alles andere sind Querbezüge, keiner geht verloren.
 *   • Die Kette des Gesamtprozesses steht oben vollständig: Start, die zehn
 *     Hauptprozesse in seiner Reihenfolge, Entscheidung, Ende.
 *   • Was die Karte anbietet, ist erlaubt: Reiter nur mit Leserecht,
 *     „Modell öffnen" nur, wenn das Modell im RMS liegt.
 *   • Kopfzeile, Link und Umschalter führen dorthin, und die Zuordnung der
 *     Reiter zu Themen ist in app.js dieselbe wie im Katalog.
 *   • Leicht zu lesen: Von weitem stehen die Themen als gleich große Kacheln,
 *     zwei Linienarten statt sechs, Bezüge zu anderen Prozessen erst beim
 *     Anklicken, Klartext statt BPMN-Begriffen, „kein Modell“ nur als Ausnahme.
 */
import fs from 'fs';
import vm from 'vm';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };
const lies = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').split('\r\n').join('\n');
const { jsArg } = require('../js/util.js');

/* ── Eine kleine Seite: genug DOM, damit die Ansicht sich aufbaut ── */
const elemente = new Map();
const element = (id) => {
  if (!elemente.has(id)) {
    const klassen = new Set();
    elemente.set(id, {
      id, innerHTML: '', textContent: '', value: '', style: {}, dataset: {}, clientWidth: 1200, clientHeight: 700, offsetWidth: 120, offsetHeight: 24,
      classList: { add: (c) => klassen.add(c), remove: (c) => klassen.delete(c), contains: (c) => klassen.has(c),
        toggle: (c, an) => { const soll = an === undefined ? !klassen.has(c) : !!an; if (soll) klassen.add(c); else klassen.delete(c); return soll; } },
      klassen, addEventListener: () => {}, querySelectorAll: () => [], setAttribute: () => {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 180, height: 90 }),
    });
  }
  return elemente.get(id);
};
const gelesen = [];
const ctx = {
  console, JSON, Date, Array, Object, String, Math, Set, Map, Promise, RegExp, Number, parseFloat, encodeURIComponent,
  esc: (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])),
  jsArg,
  document: { getElementById: element, querySelectorAll: () => [], querySelector: () => null },
  window: {}, localStorage: { getItem: () => null, setItem: () => {} },
  canReadTab: (v) => v !== 'einstellungen',
  PAGE_TITLES: { kennzahlen: 'Kennzahlen', risiken: 'Risiko-Register' },
  prozessModusLeiste: (a) => `<leiste aktiv="${a}"></leiste>`,
  State: { policies: [{ id: '7', title: 'Richtlinie Informationssicherheit', status: 'Veröffentlicht' }] },
  procEintragLaden: async (p) => { gelesen.push(p.itemId); return { p: ['7'] }; },
  spProzessDateiname: (n) => String(n || 'Prozess').replace(/[#%&{}\\<>*?/$!'":@+`|=]/g, '_').trim() || 'Prozess',
};
ctx.globalThis = ctx;
vm.createContext(ctx);
['js/prozessschema.js', 'js/rmsprozesse.js', 'js/gesamtkarte.js'].forEach(f => vm.runInContext(lies(f), ctx));
const w = (code) => vm.runInContext(code, ctx);

/* ── 1) Daten ── */
const D = w('gkDaten()');
const katalog = w('RMS_PROZESSE');
ok(D.knoten.size === katalog.length && D.knoten.size === 62, 'Jeder Prozess des Katalogs ist ein Knoten (62)');
ok(D.gesamt === 'Managementsystem im Jahreszyklus steuern (RMS)' && D.kette.length === 10 && D.neben.length === 3,
  'Der Gesamtprozess mit seiner Kette aus zehn Hauptprozessen und drei Nebenprozessen');
ok(D.themen.length === 13 && D.themen.reduce((n, t) => n + t.mitglieder.length, 0) === 61,
  'Dreizehn Themen, zusammen alle 61 Prozesse unter dem Gesamtprozess');
ok(D.themen.slice(0, 10).map(t => t.haupt).join('|') === D.kette.join('|'),
  'Die Themen stehen in der Reihenfolge der Kette, die anlassbezogenen dahinter');
const erwartet = katalog.reduce((n, p) => { const k = w('rmsKinder')(p); return n + k.aufrufe.length + k.unter.length + k.neben.length; }, 0)
  + w('RMS_BEZUEGE').length;
ok(D.kanten.length === erwartet, `Jeder Aufruf, jede Zuordnung und jeder Datenbezug ist eine Kante (${D.kanten.length})`);
ok(D.kanten.filter(k => k.art === 'nutzt').every(k => k.text), 'Jeder Datenbezug sagt, worum es geht');
const massnahme = D.knoten.get('Maßnahme umsetzen (RMS)');
ok(massnahme.thema === 'ziele' && massnahme.ein.filter(k => k.quer).length >= 4,
  'Maßnahme umsetzen steht bei den Zielen und hat Querbezüge aus den anderen Themen');
const sammel = D.knoten.get('Sammelmeldungen versenden (RMS)');
ok(sammel.thema === 'betrieb' && sammel.ein.filter(k => k.art === 'neben').length === 5 && sammel.ein.every(k => k.quer),
  'Die Sammelmeldungen stehen beim Betrieb: Der tägliche Lauf meldet aus fünf Themen, keinem gehört er');
ok(D.knoten.get('Änderung am RMS ausliefern (RMS)').rollen.every(r => r.name !== 'CI-Pipeline' || r.auto)
  && D.knoten.get('Freigabe über Power Automate (RMS)').rollen.every(r => r.name !== 'Power Automate' || r.auto),
  'CI-Pipeline und Power Automate zählen nicht als Rolle');
ok(D.knoten.get('KI-Systeme genehmigen (RMS)').aus.some(k => k.art === 'nutzt' && k.nach === 'Regelwerk einführen und pflegen (RMS)'),
  'Kein Thema steht ohne Bezug: Die KI-Anträge folgen der KI-Richtlinie');
const mitbestimmung = D.knoten.get('Mitbestimmung einholen (RMS)');
ok(mitbestimmung.rollen.some(r => r.name === 'Betriebsrat' && !r.auto) && mitbestimmung.rollen.some(r => r.name === 'System' && r.auto),
  'Rollen kommen aus den Bahnen des Ablaufs, System gilt als Automatik');

/* ── 2) Lage ── */
const L = w('gkLayout(gkDaten())');
ok(L.karten.size === 62, 'Jeder Prozess hat genau eine Karte');
const karten = [...L.karten.entries()];
const ueber = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const drin = (a, b) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
let deckt = 0;
for (let i = 0; i < karten.length; i++) for (let j = i + 1; j < karten.length; j++) if (ueber(karten[i][1], karten[j][1])) deckt++;
ok(deckt === 0, 'Keine Karte liegt auf einer anderen');
ok(karten.filter(([n]) => n !== D.gesamt).every(([, r]) => drin(r, L.themen[r.thema])), 'Jede Karte liegt in ihrem Thema');
const themen = Object.entries(L.themen);
let themenDeckt = 0;
for (let i = 0; i < themen.length; i++) for (let j = i + 1; j < themen.length; j++) if (ueber(themen[i][1], themen[j][1])) themenDeckt++;
ok(themenDeckt === 0, 'Kein Thema liegt auf einem anderen');
ok(D.themen.every(t => drin(L.themen[t.key], L.baender.find(b => b.key === t.phase))), 'Jedes Thema liegt in der Spalte seiner Phase');
ok(L.baender.map(b => b.key).join(',') === 'planen,umsetzen,pruefen,anlass' && L.baender.every((b, i) => i === 0 || b.x >= L.baender[i - 1].x + L.baender[i - 1].w),
  'Die Phasen stehen nebeneinander: Planen, Umsetzen, Prüfen und verbessern, Anlassbezogen');
ok(L.baender.every(b => b.y >= L.gesamt.y + L.gesamt.h) && drin(L.karten.get(D.gesamt), L.gesamt),
  'Der Gesamtprozess steht darüber, mit seiner Karte im Banner');
const glieder = L.gesamt.glieder;
ok(glieder.length === 13 && glieder[0].art === 'start' && glieder[11].art === 'frage' && glieder[12].art === 'ende'
  && glieder.filter(g => g.art === 'thema').map(g => g.name).join('|') === D.kette.join('|'),
  'Die Kette: Start, die zehn Hauptprozesse in Reihenfolge, Entscheidung, Ende');
let gliedDeckt = 0;
glieder.concat(L.gesamt.neben).forEach((a, i, alle) => alle.slice(i + 1).forEach(b => { if (ueber(a, b)) gliedDeckt++; }));
ok(gliedDeckt === 0 && glieder.every(g => !ueber(g, L.karten.get(D.gesamt))), 'Glieder der Kette und Nebenprozesse überdecken sich nicht');
ok(L.w > 0 && L.h > 0 && [...L.karten.values()].every(r => r.x + r.w <= L.w && r.y + r.h <= L.h), 'Alles liegt innerhalb der Welt');

/* Der Baum: jeder Prozess außer dem Hauptprozess hat genau einen Elternteil in seinem Thema, auf kürzestem Weg. */
ok(D.themen.every(t => t.mitglieder.filter(n => n !== t.haupt).every(n => L.baum.filter(k => k.nach === n).length === 1)),
  'Jeder Prozess hängt im Baum genau einmal');
ok(L.baum.every(k => D.knoten.get(k.von).thema === D.knoten.get(k.nach).thema), 'Der Baum bleibt im Thema, Querbezüge sind Linien');
ok(L.baum.find(k => k.nach === 'Regelwerk freigeben lassen (RMS)').von === 'Regelwerk einführen und pflegen (RMS)',
  'Kürzester Weg: Die Freigabe hängt direkt am Regelwerk, nicht unter dem Governance-Entwurf');
ok(Math.max(...karten.filter(([, r]) => r.thema === 'regelwerke').map(([, r]) => r.ebene)) === 3, 'Regelwerke: vier Ebenen tief');
const ersatz = L.baum.filter(k => k.ersatz);
ok(ersatz.length === 1 && ersatz[0].nach === 'Sammelmeldungen versenden (RMS)' && L.karten.get(ersatz[0].nach).ebene === 1,
  'Was der Hauptprozess nicht erreicht, steht in der ersten Ebene seines Themas');
ok(!L.gesamt.text || L.gesamt.text.w <= w('GK_MASS').textMax, 'Die Beschreibung des Gesamtprozesses bleibt in lesbarer Zeilenlänge');

/* Die Übersicht von weitem: jedes Thema eine Kachel, alle gleich groß, in der Spalte seiner Phase. */
const U = L.uebersicht;
const kachelListe = Object.entries(U.kacheln);
ok(kachelListe.length === 13 && D.themen.every(t => U.kacheln[t.key]), 'Jedes der dreizehn Themen hat von weitem eine Kachel');
ok(kachelListe.every(([, r]) => r.w === U.kw && r.h === U.kh) && U.kw > U.kh,
  `Alle Kacheln gleich groß und breiter als hoch (${U.kw} × ${U.kh}), egal wie viele Prozesse ein Thema hat`);
let kachelDeckt = 0;
for (let i = 0; i < kachelListe.length; i++) for (let j = i + 1; j < kachelListe.length; j++) if (ueber(kachelListe[i][1], kachelListe[j][1])) kachelDeckt++;
ok(kachelDeckt === 0, 'Keine Kachel liegt auf einer anderen');
ok(U.spalten.map(x => x.key).join(',') === 'planen,umsetzen,pruefen,anlass'
  && D.themen.every(t => drin(U.kacheln[t.key], U.spalten.find(x => x.key === t.phase))),
  'Jede Kachel steht in der Spalte ihrer Phase, die Phasen in derselben Reihenfolge wie die Bänder');
const flaeche = { x: L.baender[0].x, y: L.baender[0].y, w: L.baender[3].x + L.baender[3].w - L.baender[0].x, h: L.baender[0].h };
ok(U.spalten.every(x => drin(x, flaeche)) && Math.abs(U.spalten[3].x + U.spalten[3].w - (flaeche.x + flaeche.w)) < 1,
  'Die Übersicht nimmt genau die Fläche der Bänder ein: Herauszoomen und Hineinzoomen zeigen dieselbe Gegend');
const proPhase = (k) => D.themen.filter(t => t.phase === k).length;
ok(U.reihen >= 2 && U.spalten.find(x => x.key === 'planen').w > U.spalten.find(x => x.key === 'pruefen').w && proPhase('planen') > U.reihen,
  'Hat eine Phase mehr Themen als Reihen, bekommt sie eine zweite Spalte');
const UE = w('GK_UE');
const klein = w(`gkUebersichtLage({ themen: [{ key: 'a', phase: 'planen' }] }, [{ key: 'planen', titel: 'Planen', farbe: '#000', text: '', x: 0, y: 0, w: 800, h: 3000 }])`);
ok(klein.kacheln.a.h <= klein.kacheln.a.w && klein.kacheln.a.y === UE.kopf, 'Ein einzelnes Thema in einer hohen Fläche wird nicht höher als breit');
ok(w('gkUebersichtLage({ themen: [] }, [])') === null, 'Ohne Bänder keine Übersicht');
/* Silbentrennung ohne Wörterbuch: Von weitem sind Kacheln und Ketten schmal, die eingebaute Ansicht trennt Deutsch nicht selbst. */
const trenn = (t) => w('gkSilben')(t).split(String.fromCharCode(173)).join('-');
ok(trenn('Prozessmanagement') === 'Pro-zess-ma-na-ge-ment' && trenn('Strategieumsetzung') === 'Stra-te-gieum-set-zung'
  && trenn('Deponiebetrieb') === 'Depo-nie-be-trieb' && trenn('Personalstrategie') === 'Per-so-nal-stra-te-gie',
  'Lange Wörter bekommen weiche Trennstellen zwischen den Silben, tr und str bleiben zusammen');
ok(trenn('Risiken') === 'Risiken' && trenn('Ziele, Maßnahmen') === 'Ziele, Maß-nah-men' && trenn('') === '' && trenn(null) === ''
  && trenn('Notfallvorsorge').split('-').every(x => x.length >= 3),
  'Kurze Wörter bleiben ganz, am Rand bleiben mindestens drei Buchstaben');
ok(w('gkSilben')('Strategieumsetzung').split(String.fromCharCode(173)).join('') === 'Strategieumsetzung', 'Der Text selbst bleibt gleich, nur die Trennstellen kommen dazu');

/* ── 3) Suche ── */
const treffer = (q) => [...D.knoten.values()].filter(n => w('gkTrifft')(n, q)).map(n => n.kurz);
ok(treffer('Betriebsrat').includes('Mitbestimmung einholen') && treffer('A.5.24').includes('Sicherheitsvorfälle behandeln'),
  'Die Suche findet nach Rolle und nach Normbezug');
ok(treffer('regelwerk freigeben').includes('Regelwerk freigeben lassen') && treffer('').length === 0, 'Mehrere Wörter müssen alle passen, leer findet nichts');

/* ── 4) Ansicht ── */
w(`_processes = RMS_PROZESSE.filter(p => !p.gesamt).map((p, i) => ({ itemId: 'm' + i, title: p.name, ordner: 'KONZERN', modified: '' }))
   .concat([{ itemId: 'x1', title: 'Managementsystem im Jahreszyklus steuern (RMS)', ordner: 'SHB', modified: '' }]);`);
w('initGesamtkarte()');
const html = element('prozesse-mount').innerHTML;
ok(/<leiste aktiv="gesamt">/.test(html), 'Oben der Umschalter des Reiters, „Gesamtkarte" aktiv');
ok((html.match(/class="gk-karte[^"]*"\s+data-gk="/g) || []).length === 62, 'Alle 62 Prozesse als Karte');
ok((html.match(/class="gk-thema"/g) || []).length === 13 && (html.match(/class="gk-band"/g) || []).length === 4, 'Dreizehn Themen in vier Spalten');
ok(!/gk-stand-da|● Modell/.test(html) && (html.match(/○ kein Modell/g) || []).length === 1,
  'Nur die Ausnahme steht am Prozess: „kein Modell“; ein gleichnamiges Modell in einer anderen Ablage zählt nicht');
ok(!/data-gk-reiter="einstellungen"/.test(html) && /data-gk-reiter="risiken"/.test(html), 'Reiter-Knöpfe nur für Reiter mit Leserecht');
ok(/class="gk-kettenlinie"/.test(html) && !/gk-pfeil-daten/.test(html)
  && (html.match(/class="gk-linie [^"]*gk-querlinie[^"]*"[^>]*marker-end="url\(#gk-pfeil-quer\)"/g) || []).length === (html.match(/gk-querlinie/g) || []).length,
  'Zwei Linienarten: Der Baum ist grau, jeder andere Bezug blau, auch die Datenbezüge');
ok(/class="gk-flaeche gk-ohne-quer"/.test(html) && /↔ Alle Bezüge/.test(html),
  'Beim Öffnen stehen nur die Bäume da; die übrigen Bezüge kommen beim Anklicken oder mit „↔ Alle Bezüge“');
ok(/gehört zum Thema/.test(html) && /Bezug zu einem anderen Prozess, erscheint beim Anklicken/.test(html)
  && !/⊞ bindet ein|↳ Unterprozess|nutzt Daten<\/span>/.test(html.split('gk-legende')[1].split('</div>')[0]),
  'Die Legende kennt zwei Linien statt sechs');
ok(/class="gk-lesehilfe"/.test(html) && /Ein Klick auf eine Kachel zoomt ins Thema/.test(html), 'Ein Satz Lesehilfe über der Karte');
ok((html.match(/class="gk-kachel"/g) || []).length === 13 && (html.match(/class="gk-ue-spalte"/g) || []).length === 4,
  'Von weitem dreizehn Kacheln in vier Spalten');
ok(!/data-gk-ort="thema:|data-gk-ort="band:/.test(html), 'Keine Schilder für Themen und Bänder mehr, die sich gegenseitig verdecken könnten');
ok(!/Unterprozess, eingebunden|Unterprozess, zugeordnet/.test(html) && /<span class="gk-art">Teilprozess<\/span>/.test(html)
  && /<span class="gk-art">Nebenprozess<\/span>/.test(html),
  'Auf den Karten Klartext: Teilprozess oder Nebenprozess, keine BPMN-Begriffe');
ok(!/↔ andere Themen|Bezuge/.test(html) && /[0-9]+ Bezüge zu anderen Themen/.test(html) && /· 1 Bezug zu anderen Themen/.test(html), 'Die Zahl der Bezüge in Worten, Einzahl und Mehrzahl');
ok(!/Modelle im RMS: \d+ von/.test(html) && /class="gk-kachel"[\s\S]*?ohne Modell/.test(html) === html.includes('ohne Modell'),
  'Im Themenkopf steht nur, wie viele Prozesse ohne Modell sind');
ok(!/gk-ampel/.test(html.split('gk-legende')[1].split('</div>')[0]) && !/Lage wird gelesen/.test(html),
  'Ohne themenampel.js keine Ampel und kein Warten auf sie');
const handler = [...html.matchAll(/on\w+="([a-zA-Z_]\w*)\(/g)].map(m => m[1]);
ok(handler.every(f => typeof w(`typeof ${f}`) === 'string' && w(`typeof ${f}`) === 'function'), 'Jeder Inline-Handler zeigt auf eine Funktion');
ok(!/undefined|NaN/.test(html), 'Weder undefined noch NaN im Bild');
ok(w('_gkT') && w('_gkT.k') > 0 && w('_gkT.k') < 0.5, 'Beim ersten Öffnen passt die ganze Karte hinein');

/* Ein Prozess gewählt: Seitenspalte mit allem, was dazugehört. */
w(`gkWaehlen('Kennzahl messen (RMS)', false)`);
await new Promise(r => setTimeout(r, 10));
const panel = element('gk-panel');
ok(panel.klassen.has('offen') && /Kennzahl messen/.test(panel.innerHTML), 'Ein Klick öffnet die Seitenspalte zum Prozess');
ok(/Nutzt Daten von/.test(panel.innerHTML) && /misst offene hohe Risiken/.test(panel.innerHTML) && /Teilprozesse/.test(panel.innerHTML) && !/Bindet ein/.test(panel.innerHTML),
  'Sie nennt seine Teilprozesse und welche Daten er nutzt, mit dem Grund');
ok(/Modell öffnen/.test(panel.innerHTML) && /→ Kennzahlen/.test(panel.innerHTML), 'Modell öffnen und der Reiter, in dem der Prozess läuft');
ok(gelesen.length === 1 && /Richtlinie Informationssicherheit/.test(element('gk-regelwerke').innerHTML),
  'Die Regelwerke am Modell werden erst jetzt gelesen, einmal');
w(`gkWaehlen('Managementsystem im Jahreszyklus steuern (RMS)', false)`);
ok(/Noch kein Modell im RMS/.test(panel.innerHTML) && /<details class="gk-ablauf" open>/.test(panel.innerHTML),
  'Der Gesamtprozess ohne Modell: Hinweis auf „Standard-Prozesse", der Ablauf steht offen');
w(`gkWaehlen('Sammelmeldungen versenden (RMS)', false)`);
ok(!/data-von="RMS betreiben und ändern \(RMS\)" data-nach="Sammelmeldungen/.test(html) && /gk-querlinie[^"]*" data-von="Sicherheitsvorfälle behandeln \(RMS\)" data-nach="Sammelmeldungen/.test(html),
  'Ohne Eltern im Thema keine Baumlinie, die echten Bezüge kommen als Querlinien');
ok(w(`gkArtVon('Sammelmeldungen versenden (RMS)')`) === 'Nebenprozess' && !/RMS betreiben und ändern<\/a>/.test(panel.innerHTML.split('gk-panel-titel')[0]),
  'Sie heißt Nebenprozess, wie die anderen sie nennen, und der Pfad erfindet keinen Elternteil');
w('gkAbwaehlen()');
ok(!panel.klassen.has('offen') && panel.innerHTML === '', 'Esc oder ✕ schließt die Spalte');

/* Von den Kacheln in die Bäume: Wer über einer Kachel hineinzoomt, landet in ihrem Thema. */
w('gkEinpassen(false)');
const kRisiko = w('_gkLage.uebersicht.kacheln.risiken');
const t0 = w('({ ..._gkT })');
const px = t0.x + (kRisiko.x + kRisiko.w / 2) * t0.k, py = t0.y + (kRisiko.y + kRisiko.h / 2) * t0.k;
w(`gkZoomen(${(0.5 / t0.k).toFixed(6)}, ${px}, ${py})`);
const r = w('_gkLage.themen.risiken'), t1 = w('_gkT');
const mitte = { x: (600 - t1.x) / t1.k, y: (350 - t1.y) / t1.k };
ok(t1.k >= 0.42 && mitte.x >= r.x && mitte.x <= r.x + r.w && mitte.y >= r.y && mitte.y <= r.y + r.h,
  'Über der Kachel „Risiken“ hineingezoomt: Die Sicht steht auf dem Baum der Risiken');
const t2 = w('({ ..._gkT })');
w(`gkZoomen(1.2, ${px}, ${py})`);
ok(w('_gkT.k') === t2.k, 'Während die Sicht ins Thema gleitet, wartet das Mausrad');
w('_gkSprungBis = 0; gkEinpassen(false)');
const vorher = w('({ ..._gkT })');
w(`gkZoomen(${(0.5 / vorher.k).toFixed(6)}, 2, 2)`);
ok(Math.abs(w('_gkT.k') - 0.5) < 1e-6, 'Außerhalb der Kacheln zoomt das Mausrad wie immer');

/* Gewählt und gesucht: Die Kacheln zeigen es auch von weitem. */
const kacheln = new Map();
const kachelEl = (key) => { const k = new Set(); return { dataset: { gkThema: key }, classList: { toggle: (c, an) => { if (an) k.add(c); else k.delete(c); } }, k }; };
D.themen.forEach(t => kacheln.set(t.key, kachelEl(t.key)));
element('gk-welt').querySelectorAll = (sel) => sel === '.gk-kachel' ? [...kacheln.values()] : [];
w(`gkWaehlen('Kennzahl messen (RMS)', false)`);
ok(kacheln.get('ziele').k.has('gk-gewaehlt') && kacheln.get('risiken').k.has('gk-nachbar') && !kacheln.get('assets').k.has('gk-nachbar'),
  'Ein gewählter Prozess: seine Kachel leuchtet, dazu die Themen seiner Nachbarn');
w('gkAbwaehlen()');
w(`_gkSuche = 'Betriebsrat'; _gkSucheAnwenden(false)`);
ok(kacheln.get('regelwerke').k.has('gk-treffer') && !kacheln.get('assets').k.has('gk-treffer'), 'Die Suche markiert die Kacheln der Themen mit Treffern');
w(`_gkSuche = ''; _gkSucheAnwenden(false)`);
element('gk-welt').querySelectorAll = () => [];

/* Wunsch von außen: Thema oder Prozess, auch mit Prozess-Kennung. */
w(`var _prozModus = 'karte'; gkWunschSetzen({ thema: '', prozess: 'Process_RMS_vorfall' }); initGesamtkarte();`);
ok(w('_prozModus') === 'gesamt' && w('_gkWahl') === 'Sicherheitsvorfälle behandeln (RMS)', 'Ein Link mit Prozess-Kennung wählt den Prozess');
ok(w('_gkWunsch') === null, 'Der Wunsch gilt einmal');

/* ── 5) Verdrahtung ── */
const app = lies('js/app.js');
const zuordnung = vm.runInNewContext('(' + app.match(/const GK_REITER_THEMA = (\{[\s\S]*?\});/)[1] + ')');
const ausKatalog = {};
w('RMS_THEMEN').forEach(t => t.reiter.forEach(v => { if (!['meine', 'anleitung', 'ki', 'prozesse'].includes(v)) ausKatalog[v] = t.key; }));
ok(JSON.stringify(Object.keys(zuordnung).sort().map(k => [k, zuordnung[k]])) === JSON.stringify(Object.keys(ausKatalog).sort().map(k => [k, ausKatalog[k]])),
  'Die Kopfzeile ordnet die Reiter denselben Themen zu wie der Katalog');
ok(/_gkKopfLink\(view\);/.test(app) && /canReadTab\('prozesse'\)/.test(app.match(/function _gkKopfLink[\s\S]*?\n}/)[0]),
  'Bei jedem Reiterwechsel steht der Knopf, nur mit Leserecht auf „Prozesse"');
ok(/params\.get\('karte'\) === 'gesamt'/.test(app) && /async function gesamtkarteOeffnen/.test(app), 'Der Link ?ansicht=prozesse&karte=gesamt öffnet die Karte');
const pjs = lies('js/prozesse.js');
ok(/knopf\('gesamt', '🧭 Gesamtkarte'/.test(pjs) && /_prozModus === 'gesamt' && typeof initGesamtkarte === 'function'/.test(pjs),
  'Der Umschalter im Reiter hat die Gesamtkarte');
ok(/'verknuepfungen', 'themenampel', 'gesamtkarte', 'notfall'(, 'vorfuehrung')?(, 'giesserei')?]/.test(lies('js/module.js')), 'Die Karte lädt mit dem Reiter „Prozesse", ihre Ampel davor');
ok(/\.gk-flaeche\b/.test(lies('css/style.css')) && /\.gk-fern\b/.test(lies('css/style.css')), 'Die Stile stehen in style.css');

console.log(`\n${fail ? '✗' : '✓'} ${pass} grün, ${fail} rot`); process.exit(fail ? 1 : 0);
