/**
 * Ein Modell mit allen Unterprozessen herunterladen. Ein Unterprozess ist ein
 * eigenes Modell, im Ablauf eingebunden (⊞) oder zugeordnet (↳). Das Paket ist
 * ein ZIP mit jeder Datei der Gliederung, je einem Bild und einer Übersicht.
 * Jede Datei liegt einmal darin, auch wenn sie in mehreren Zweigen steht, und
 * ein Kreis in der Gliederung führt nicht in eine Endlosschleife.
 */
import fs from 'fs';
import vm from 'vm';
import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };
const lies = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').split('\r\n').join('\n');

/** Eine Funktion samt Rumpf aus dem Quelltext schneiden (Klammern zählen). */
function funktion(src, name) {
  const start = src.search(new RegExp(`(async )?function ${name}\\(`));
  if (start < 0) return '';
  let i = src.indexOf('{', src.indexOf(')', start)), tiefe = 0;
  for (; i < src.length; i++) {
    if (src[i] === '{') tiefe++;
    else if (src[i] === '}' && --tiefe === 0) return src.slice(start, i + 1);
  }
  return '';
}
const zeile = (src, re) => (src.match(re) || [''])[0];

const proc = lies('js/prozesse.js');
const ctx = {};
vm.createContext(ctx);
vm.runInContext([
  zeile(proc, /^const PROC_MODELL_MARKER = .*$/m),
  zeile(proc, /^const PROC_MODELL_MARKER_ALLE = .*$/m),
  zeile(proc, /^const PROC_GL_MARKER = .*$/m),
  ...['_xmlUnesc', '_xmlZeichen', 'procUnterAusXml', '_procGlIds', 'procGliederungAusText', 'procGliederungAusEintrag',
    'procAufrufeAusXml', 'procPaketSammeln', 'procDateiTitel', 'procPaketUebersicht'].map(n => funktion(proc, n)),
  // Im Browser liest procEintragAusXml noch mehr aus der Datei; für die Gliederung reicht das hier.
  'function procEintragAusXml(x) { return { u: procUnterAusXml(x), g: procGliederungAusText(x) }; }',
].join('\n'), ctx);

const modell = (doku, inhalt) => `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL"><bpmn:process id="P">
<bpmn:documentation>${doku}</bpmn:documentation>${inhalt}</bpmn:process></bpmn:definitions>`;
const aufruf = (id, name, ziel) => `<bpmn:callActivity id="${id}" name="${name}" calledElement="X">
<bpmn:documentation>Unterprozess: ${ziel}
[[rms:modell=${ziel}]]</bpmn:documentation></bpmn:callActivity>`;

const DATEIEN = {
  A: modell('Unterprozesse: C\n[[rms:unter=C]]\nNebenprozesse: D\n[[rms:neben=D]]',
    '<bpmn:callActivity id="leer" name="ohne Inhalt" />' + aufruf('ca1', 'Freigabe &amp; Prüfung', 'B')),
  B: modell('', aufruf('ca2', 'Betrag > 5000 prüfen', 'C')),
  C: modell('[[rms:unter=A,E]]', ''),
};

console.log('\nAufrufe aus dem XML');
const aufrufe = ctx.procAufrufeAusXml(DATEIEN.A);
ok(aufrufe.length === 1 && aufrufe[0].id === 'B', 'eine ⊞ mit Verweis, die leere <callActivity /> davor zählt nicht');
ok(aufrufe[0].schritt === 'Freigabe & Prüfung', 'Name des Schritts, &amp; aufgelöst');
ok(ctx.procAufrufeAusXml(DATEIEN.B)[0].schritt === 'Betrag > 5000 prüfen', 'ein > im Namen bricht den Schritt nicht ab');
ok(ctx.procAufrufeAusXml('').length === 0, 'leeres XML: keine Aufrufe');

console.log('\nGliederung sammeln');
const gelesen = [];
const erg = await ctx.procPaketSammeln('A', async (id) => {
  gelesen.push(id);
  if (!DATEIEN[id]) throw new Error('Prozess laden fehlgeschlagen (404)');
  return DATEIEN[id];
});
const kurz = erg.modelle.map(m => `${m.tiefe}${m.id}${m.doppelt ? '=' : ''}${m.fehler ? '!' : ''}`).join(' ');
ok(kurz === '0A 1B 2C 3A= 3E! 1C=', `Reihenfolge der Gliederung, erst eingebunden, dann zugeordnet (${kurz})`);
ok(gelesen.slice().sort().join() === 'A,B,C,E', 'jede Datei einmal gelesen, Nebenprozess D gar nicht');
ok(erg.modelle[1].quelle === 'ablauf' && erg.modelle[1].schritte.join() === 'Freigabe & Prüfung', 'B ist im Schritt „Freigabe & Prüfung" eingebunden');
ok(erg.modelle[2].schritte.join() === 'Betrag > 5000 prüfen', 'C ist in B eingebunden, mit Schritt');
ok(erg.modelle[5].quelle === 'zuordnung' && erg.modelle[5].doppelt && !erg.modelle[5].xml, 'C unter A zugeordnet: steht schon weiter oben, ohne zweite Datei');
ok(erg.modelle[3].doppelt, 'Kreis C → A endet, statt sich zu wiederholen');
ok(/404/.test(erg.modelle[4].fehler), 'nicht lesbares Modell E: Fehler steht dabei, das Paket entsteht trotzdem');
ok(erg.neben.length === 1 && erg.neben[0].id === 'D', 'Nebenprozess D nur genannt');

// X ordnet Y als Nebenprozess zu, Y ist aber über Z ein Unterprozess und liegt damit im Paket.
const ZWEI = { X: modell('[[rms:unter=Z]]\n[[rms:neben=Y]]', ''), Z: modell('[[rms:unter=Y]]', ''), Y: modell('', '') };
const xy = await ctx.procPaketSammeln('X', async (id) => ZWEI[id]);
ok(xy.modelle.map(m => m.id).join() === 'X,Z,Y' && xy.neben.length === 0, 'ein Nebenprozess, der auch Unterprozess im Paket ist, steht nicht doppelt da');

console.log('\nDateinamen');
const t = ctx.procDateiTitel('Bestellung: Freigabe/Prüfung?.bpmn');
ok(!/[\\/:*?"<>|]/.test(t) && t.startsWith('Bestellung') && t.includes('Prüfung'), `verbotene Zeichen ersetzt, Umlaute bleiben (${t})`);
ok(ctx.procDateiTitel('') === 'Modell' && ctx.procDateiTitel('Ende. ') === 'Ende', 'leer wird „Modell", Punkt am Ende fällt weg');

console.log('\nÜbersicht');
const TITEL = { A: 'Gesamt', B: 'Teil B', C: 'Teil C', D: 'Neben D' };
const info = (id) => ({ titel: TITEL[id] || 'Modell fehlt', werk: TITEL[id] ? 'Konzern' : '', link: TITEL[id] ? `https://rms.example/?ansicht=prozesse&modell=${id}` : '' });
const text = ctx.procPaketUebersicht(erg, new Map([['A', '01'], ['B', '02'], ['C', '03']]), info, '14.12.2026');
const zeilen = text.split('\r\n');
ok(zeilen[0] === 'Gesamt mit Unterprozessen' && zeilen[1].includes('14.12.2026'), 'Kopf mit Titel und Stand');
ok(zeilen.includes('01 Gesamt (Konzern)'), 'Gesamtprozess mit Nummer und Werk');
ok(zeilen.includes('   ⊞ 02 Teil B (Konzern), eingebunden im Schritt „Freigabe & Prüfung"'), 'eingebunden: ⊞, Nummer, Schritt');
ok(zeilen.includes('     https://rms.example/?ansicht=prozesse&modell=B'), 'Link ins RMS unter dem Modell');
ok(zeilen.some(z => z.startsWith('         ↳ Modell fehlt, zugeordnet, nicht im Paket: ')), 'nicht lesbar: steht in der Übersicht');
ok(zeilen.includes('   ↳ 03 Teil C (Konzern), zugeordnet, steht schon weiter oben'), 'doppelt: mit der Nummer der Datei weiter oben, ohne Link');
ok(zeilen.includes('Nebenprozesse, nicht im Paket') && zeilen.includes('⇢ Neben D (Konzern)'), 'Nebenprozesse genannt');
ok(text.endsWith('\r\n') && !/[–—]/.test(text), 'Zeilenenden für Windows, keine Gedankenstriche');

console.log('\nEinbau');
const ansicht = funktion(proc, 'openProcessAnsicht'), lade = proc.slice(proc.indexOf('procDokMarker();\n  _procAnsichtenLeiste(itemId, herkunft);'));
ok(/id="pa-paket" hidden onclick="procPaketHerunterladen\(/.test(ansicht), 'Ansicht: Knopf „⬇ mit Unterprozessen", zunächst verborgen');
ok(/paket\.hidden = !procGliederungAusEintrag\(itemId, procEintragAusXml\(xml\)\)\.some\(k => k\.art === 'unter'\)/.test(lade),
  'Ansicht zeigt ihn nur, wenn das Modell Unterprozesse hat');
ok(/procGliederungKinder\(id\)\.some\(k => k\.art === 'unter'\) \? `<button[^`]*procPaketHerunterladen\(/.test(funktion(proc, '_procBaumKnoten')),
  'Gliederung: Knopf an jedem Modell mit Unterprozessen');
const herunter = funktion(proc, 'procPaketHerunterladen');
ok(/_procPfeileRichten\(m\.xml\)\.xml/.test(herunter), 'Dateien wie der Download der Ansicht (Pfeile gerichtet)');
ok(/_baZip\(teile\)/.test(herunter) && /typeof _baZip !== 'function'/.test(herunter), 'ZIP über _baZip, mit Prüfung, ob es geladen ist');

// _baZip steht in bpmnanleitung.js: Jede Gruppe, die die Prozesse lädt, muss es mitladen.
const modul = lies('js/module.js');
const gruppen = [...modul.matchAll(/^\s+(\w+):\s+.*\[([^\]]*)\]/gm)].filter(g => /'prozesse'/.test(g[2]));
ok(gruppen.length > 0 && gruppen.every(g => /'bpmnanleitung'/.test(g[2])),
  `bpmnanleitung wird überall mit den Prozessen geladen (${gruppen.map(g => g[1]).join(', ')})`);

console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen`);
if (fail) process.exit(1);
