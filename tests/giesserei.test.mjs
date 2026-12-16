/**
 * Vorführung „Das RMS als Gießerei“ (js/giesserei.js): eine Halle in 3D,
 * dazwischen dieselbe Stelle im RMS an zwei Schritten einer Kette.
 *
 * Geprüft wird:
 *   • Beispielkette und Beispiele: gewählt oder aus den Daten;
 *   • die Route wechselt zwischen Halle und RMS, jede Station hat ihren Halt;
 *   • die Texte rechnen mit den Daten (Namen statt Adressen, „offen“ wo nichts steht);
 *   • nur Admins, three.js aus vendor/ (keine fremde Verbindung, CSP unverändert);
 *   • gespeichert wird nur eine geänderte Wahl, die Halle verschwindet mit der Vorführung;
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
          { id: 'p-melden', nr: 2, band: 'unterstuetzung', name: 'Bedarf melden', geltung: ['AAA'], status: 'poc',
            verweise: [{ ziel: 'KONZERN:p-bestellen', art: 'folgt' }],
            kette: { ziel: '', werke: ['AAA'], werk: {}, rollen: ['Antragsteller', 'Einkauf'], extra: [] },
            prozesse: [{ id: 'm1' }], regelwerke: ['7'], werkzeuge: ['a1'] },
          { id: 'p-bestellen', nr: 3, band: 'unterstuetzung', name: 'Bestellen', geltung: ['AAA'],
            verweise: [{ ziel: 'KONZERN:p-pruefen', art: 'folgt' }] },
          { id: 'p-pruefen', nr: 4, band: 'unterstuetzung', name: 'Rechnung prüfen', geltung: ['AAA', 'BBB', 'CCC', 'DDD', 'EEE'], prozesse: [{ id: 'm2' }],
            status: 'ausgerollt', reifegrad: '2', naechsteUeberpruefung: '2027-03-31',
            kette: { ziel: '', werke: [], werk: {}, rollen: ['Kreditoren'], extra: [] },
            kennzahlen: [{ name: 'Rechnungen je Monat', einheit: 'Stück', ist: '120' }], werkzeuge: ['a1', 'a2'] },
          { id: 'k-plan', nr: 6, band: 'kern', name: 'Planung bis Lieferung', art: 'kette', geltung: ['ALLE'],
            verweise: [{ ziel: 'KONZERN:p-dispo', art: 'unterprozess' }] },
          { id: 'p-dispo', nr: 7, band: 'kern', name: 'Disposition', geltung: ['ALLE'] },
          { id: 'k-guss', nr: 9, band: 'kern', name: 'Guss', art: 'kette', geltung: ['ALLE'] },
        ],
      },
    },
  };
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ctx = {
  console, JSON, Date, Array, Object, String, Math, Set, Map, Number, RegExp, Promise,
  esc, jsArg, toast: () => {}, fmtDate: (d) => String(d || '').slice(0, 10),
  canWriteTab: () => true, canReadTab: () => true, STANDORTE: ['AAA', 'BBB'],
  State: { user: { name: 'Anna Muster' }, policies: [{ id: '7', title: 'Richtlinie Einkauf', status: 'Entwurf' }] },
  document: { getElementById: () => null, querySelectorAll: () => [], querySelector: () => null },
  geltungsbereichLabel: (a) => (!a || !a.length ? '' : a.includes('ALLE') ? 'Alle Standorte' : a.join(', ')),
  isCurrentUserAdmin: () => true,
  _processes: [{ itemId: 'm1', title: 'Bedarf erfassen', ordner: 'KONZERN' }, { itemId: 'm2', title: 'Rechnung prüfen', ordner: 'KONZERN' }],
};
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(lies('js/prozessmodell.js'), ctx);
vm.runInContext(lies('js/landkarte.js'), ctx);
vm.runInContext(lies('js/vorfuehrung.js'), ctx);
vm.runInContext(lies('js/giesserei.js'), ctx);
const w = (a) => vm.runInContext(a, ctx);
ctx.__daten = karte();
w(`_lkDaten = __daten; _lkGeladen = true; _lkWerk = 'KONZERN';
   _lkMembers = [{ upn: 'erika.muster@beispiel.de', name: 'Erika Muster' }];
   _lkAssetListe = [{ id: 'a1', title: 'Bestellportal', kategorie: 'Hardware / Software', hersteller: 'Eigenentwicklung' },
                    { id: 'a2', title: 'Buchhaltung', kategorie: 'Hardware / Software', hersteller: 'Fremd' }];`);

console.log('Die Beispiele');
{
  const b = w(`(() => { const b = gzBeispiele({}); return [b.x.k.id, b.x.s[b.ia].kachel.id, b.x.s[b.ib].kachel.id].join(); })()`);
  ok(b === 'k-einkauf,p-melden,p-pruefen', `Ohne Wahl: Beispielkette der Vorführung, ihre ersten beiden beschriebenen Schritte (${b})`);
  const g = w(`(() => { const b = gzBeispiele({ kette: 'k-einkauf', a: 'KONZERN:p-bestellen', b: 'KONZERN:p-melden' }); return [b.x.s[b.ia].kachel.id, b.x.s[b.ib].kachel.id].join(); })()`);
  ok(g === 'p-bestellen,p-melden', 'Die gespeicherte Wahl gilt, auch ein Schritt ohne Ablauf');
  const gleich = w(`(() => { const b = gzBeispiele({ a: 'KONZERN:p-pruefen', b: 'KONZERN:p-pruefen' }); return [b.x.s[b.ia].kachel.id, b.x.s[b.ib].kachel.id].join(); })()`);
  ok(gleich === 'p-pruefen,p-melden', 'Zweimal derselbe Schritt: das zweite Beispiel wird ein anderer');
  ok(w(`gzBeispiele({ kette: 'gibt-es-nicht' }).x.k.id`) === 'k-einkauf', 'Eine verschwundene Kette fällt auf die Beispielkette zurück');
}

console.log('Die Route');
const halte = w(`gzRoute({})`);
const keys = halte.map(h => h.key).join();
ok(keys === 'start,hallenplan,karte,lager,programm,meister,kette,modell,ablauf,vorschrift,schrittA,erstmuster,serie,mischform,schrittB,pruefen,prozessB,ruecklauf,anlagen,stoerfall,leitstand',
  `Halle und RMS im Wechsel, jede Station mit Halt (${keys})`);
const t = (k) => (halte.find(h => h.key === k) || {}).text || '';
const gz = halte.filter(h => h.gz).map(h => h.gz).join();
ok(gz === 'gesamt,hallenplan,lager,programm,meister,s1,s2,s3,s4,mischung,s5,s6,anlagen,stoerfall,leitstand', `In der Halle: jede Station einmal (${gz})`);
ok(halte.every(h => typeof h.aufbau === 'function' && typeof h.ziel === 'function'), 'Jeder Halt weiß, was er öffnet und was er zeigt');
ok(halte.filter(h => !h.gz).every(h => typeof h.vorKlick === 'function'), 'Jeder Halt im RMS räumt vorher die Halle weg');
ok(['kette', 'ablauf', 'schrittA', 'schrittB', 'prozessB'].every(k => typeof halte.find(h => h.key === k).klick === 'function'), 'Vorwärts klickt das RMS sichtbar');
ok(/Beispiele: Bedarf melden und Rechnung prüfen\./.test(t('start')), 'Einstieg nennt die beiden Beispiele');
ok(/3 Ketten in 3 Bereichen/.test(t('hallenplan')), 'Hallenplan: Ketten und Bereiche aus der Karte');
ok(/Benannt: 1 von 3\./.test(t('meister')), 'Meister: benannte Ketten gezählt');
ok(/Verantwortlich: Erika Muster\./.test(t('kette')) && /hier 2 von 3\./.test(t('kette')), 'Kette: Person mit Namen, beschriebene Schritte');
ok(!/@/.test(halte.map(h => h.text).join(' ')), 'Keine Adresse in den Texten');
ok(/Bedarf melden: 1 Modell\. Rechnung prüfen: 1 Modell\./.test(t('modell')), 'Modellbau: Abläufe beider Beispiele');
ok(/Bedarf melden: 1 Regelwerk, Stand Entwurf\./.test(t('vorschrift')) && /Rechnung prüfen: Regeln offen\./.test(t('vorschrift')),
  'Gießvorschrift: Regelwerke mit Status, sonst offen');
ok(/wer, Ablauf, Regeln, Werkzeug/.test(t('schrittA')), 'Schritt im RMS: die vier Ebenen');
ok(/Bedarf melden: Phase POC, gilt für AAA\./.test(t('erstmuster')), 'Erstmuster: Phase und Geltung des ersten Beispiels');
ok(/Rechnung prüfen: Phase Betrieb, gilt für 5 Gesellschaften\./.test(t('serie')), 'Serienguss: Phase und lange Geltung kurz');
ok(/Rechnung prüfen: misst Rechnungen je Monat, Ist 120 Stück, Reifegrad 2 gesteuert, Überprüfung am 31\.03\.2027\./.test(t('pruefen')),
  `Prüfen: Kennzahl, Reifegrad und Termin aus den Daten (${t('pruefen').slice(-110)})`);
ok(/Bedarf melden: Bestellportal\. Rechnung prüfen: Bestellportal und Buchhaltung\./.test(t('anlagen')), 'Anlagen: Werkzeuge beider Beispiele');

ok(w(`_gzPlanZeilen().map(z => z.n).join()`) === '0,2,1', 'Die Tafel im Hallenplan zählt die Ketten je Bereich aus der Karte');
{
  const z = w(`(() => { const k = lkKachelVonId('k-plan'); const alt = k.name; k.name = 'Planung bis Lieferung (Plan to Deliver)';
    const z = _gzPlanZeilen('k-einkauf'); k.name = alt; return z; })()`);
  ok(z[2].ketten.length === 1 && z[2].ketten[0].hervor && z[2].ketten[0].name === 'Bedarf bis Zahlung', 'Auf der Tafel: jede Kette mit Namen, die Beispielkette hervorgehoben');
  ok(z[1].titel === 'Kernprozesse' && z[1].ketten[0].name === 'Planung bis Lieferung' && !z[1].ketten.some(k => k.hervor), 'Klammerzusatz fällt auf der Tafel weg, andere Ketten normal');
}
ok(/Weiß: Bedarf bis Zahlung\./.test(t('hallenplan')), 'Der Halt nennt die hervorgehobene Kette');
ok(/Vorher: Bestellen\. Letzter Schritt der Kette\./.test(t('schrittB')), `Zweiter Schritt: Nachbarn in der Kette (${t('schrittB')})`);
{
  const z = w(`(() => { const alt = _lkDaten.karten.KONZERN.baender; _lkDaten.karten.KONZERN.baender = [{ key: 'fuehrung' }, { key: 'kern-a' }, { key: 'kern-b' }, { key: 'kern-c' }, { key: 'kern-d' }, { key: 'unterstuetzung' }];
    const z = _gzPlanZeilen().map(x => x.farbe).join(); _lkDaten.karten.KONZERN.baender = alt; return z; })()`);
  ok(z === '#1A2644,#F08300,#F08300,#F08300,#F08300,#17509E', `Sechs Bereiche: alle auf der Tafel, Kernprozesse orange (${z})`);
}
ok(!/\[\['#1A2644', \d+\]/.test(lies('js/giesserei.js')), 'Keine feste Zahl je Bereich auf der Tafel');

console.log('Erkennen und Reihenfolge');
{
  const e = w(`gzErkannt()`);
  ok(e.prozesse === 4 && e.beschrieben === 2, `Modelllager: jeder Prozess einmal, mit und ohne Ablauf (${e.prozesse}/${e.beschrieben})`);
  ok(e.faecher.map(f => f.name + ':' + f.kaesten.length).join() === 'Planung bis Lieferung:1,Guss:0,Bedarf bis Zahlung:3', 'Je Kette ein Fach in der Reihenfolge der Karte, auch das leere');
  ok(/Erkannt: 4 Prozesse, 2 davon mit Ablauf\./.test(t('lager')), 'Der Halt nennt beide Zahlen aus der Karte');
  ok(e.beispiel === null && !/Beispiel:/.test(t('lager')), 'Fehlt das Beispiel auf der Karte, steht keins im Modelllager');
  const bsp = w(`(() => { const alt = PZ_FOKUS_BEISPIEL.id; PZ_FOKUS_BEISPIEL.id = 'p-bestellen'; const r = { b: gzErkannt().beispiel, text: gzRoute({}).find(h => h.key === 'lager').text }; PZ_FOKUS_BEISPIEL.id = alt; return r; })()`);
  ok(bsp.b && bsp.b.name === 'Bestellen' && bsp.b.kette === 'Bedarf bis Zahlung' && bsp.b.fach === 2 && bsp.b.kasten === 1 && /^P-\d{3}$/.test(bsp.b.nr), `Das Beispiel aus der Beschreibung, mit Kette, Nummer und Platz (${JSON.stringify(bsp.b)})`);
  ok(/Beispiel: .*Bedarf bis Zahlung, P-\d{3} Bestellen\.$/.test(bsp.text), `Der Halt zeigt den Suchweg (${bsp.text.slice(-70)})`);
  ok(w(`(() => { const k = lkKachelVonId('p-bestellen'); k.prioritaet = 'hoch'; const r = gzErkannt().beispiel; delete k.prioritaet; return r; })()`) === null, 'Der Fokus ändert das Beispiel nicht');
  const rest = w(`(() => { const l = lkKacheln(); l.push({ id: 'p-lose', nr: 20, band: 'kern', name: 'Ohne Kette', geltung: ['AAA'] }); const r = gzErkannt(); l.pop(); return r; })()`);
  ok(rest.prozesse === 5 && rest.faecher[3].name === '' && rest.faecher[3].kaesten.length === 1, 'Ein Prozess ohne Kette fehlt nicht, er liegt im letzten Fach');
}
{
  const leer = w(`gzProgramm({})`);
  ok(leer.fokus.length === 0 && leer.betrieb.join() === 'Rechnung prüfen' && leer.empfohlen === null, 'Gießprogramm ohne Fokus: nur was schon läuft');
  ok(leer.beispiel === 'Investitionsprozess' && /oder große Wirkung hat, zum Beispiel der Investitionsprozess\. Danach die ganze Kette\. Im Betrieb: 1\./.test(t('programm')), `Ohne Fokus steht das Beispiel da, als Beispiel (${t('programm').slice(-95)})`);
  const pm = w(`(() => { const k = lkKachelVonId('p-bestellen'), alt = GZ_KEIN_HEBEL.slice(); GZ_KEIN_HEBEL.push(k.id); k.prioritaet = 'hoch'; const r = gzProgramm({}); delete k.prioritaet; GZ_KEIN_HEBEL.length = 0; GZ_KEIN_HEBEL.push(...alt); return r; })()`);
  ok(w(`GZ_KEIN_HEBEL.join()`) === 'prozessmanagement,betrieb-des-rms' && !pm.fokus.length && pm.beispiel === 'Investitionsprozess', 'Das Prozessmanagement selbst steht nicht unter den Hebeln');
  ok(leer.kette.name === 'Bedarf bis Zahlung' && leer.kette.schritte.map(s => s.stand).join() === 'beschrieben,offen,betrieb', 'Die Beispielkette als Ganzes, Schritt für Schritt mit Stand');
  w(`const PBM_FOKUS_EMPFOHLEN = [6, 8]; lkKachelVonId('p-bestellen').prioritaet = 'hoch'; lkKachelVonId('p-pruefen').prioritaet = 'hoch';`);
  const voll = w(`gzProgramm({})`);
  ok(voll.fokus.join() === 'Bestellen,Rechnung prüfen' && !voll.betrieb.length && voll.kette.schritte[2].stand === 'fokus', 'Fokus heißt Priorität hoch und steht nicht noch einmal unter Betrieb');
  ok(voll.beispiel === '', 'Sobald das Board gewählt hat, verschwindet das Beispiel');
  ok(/Im Fokus: 2\. Empfohlen: 6 bis 8\. Im Betrieb: 0\./.test(w(`gzRoute({})`).find(h => h.key === 'programm').text), 'Die Empfehlung kommt aus der Board-Mappe');
  ok(w(`(() => { const k = lkKachelVonId('k-einkauf'); k.prioritaet = 'hoch'; const n = gzProgramm({}).fokus.length; delete k.prioritaet; return n; })()`) === 2, 'Eine Kette zählt nicht als Hebel');
  w(`delete lkKachelVonId('p-bestellen').prioritaet; delete lkKachelVonId('p-pruefen').prioritaet;`);
  const was = w(`PZ_FOKUS_WAS`);
  ok(['js/landkartebericht.js', 'js/dokumentation.js'].every(f => lies(f).includes(was)) && lies('js/prozessboard.js').split('PZ_FOKUS_WAS').length === 4, `Was in den Fokus gehört, heißt überall gleich: „${was}“`);
  ok(/^const PBM_FOKUS_EMPFOHLEN = \[\d+, \d+\];/m.test(lies('js/prozessboard.js')), 'Die Empfehlung steht an einer Stelle, in js/prozessboard.js');
}

console.log('Mischform');
ok(/Rechnung prüfen: noch nicht entschieden\./.test(t('mischform')) && /Rechnung prüfen: noch nicht entschieden\./.test(t('prozessB')),
  'Ohne Eintrag: noch nicht entschieden, in der Halle und im Prozess');
{
  const misch = (wert) => w(`(() => { const k = lkKachelVonId('p-pruefen'); const alt = k.standardisierung; k.standardisierung = ${JSON.stringify(wert)};
    const r = { text: _gzMischText(gzBeispiele({}).x.s[2]), m: _gzMischung(gzBeispiele({}).x.s[2]) }; k.standardisierung = alt; return r; })()`);
  const a = misch('einheitlich:55,rahmen:30,lokal:15');
  ok(a.text === 'Rechnung prüfen: 55 % gleich, 30 % Rahmen, 15 % je Werk.' && a.m.map(x => x.anteil).join() === '55,30,15', `Mischform mit Anteilen (${a.text})`);
  ok(misch('einheitlich,rahmen').text === 'Rechnung prüfen: Mischform aus gleich und Rahmen, Anteile offen.', 'Mischform ohne Anteile');
  const e = misch('rahmen');
  ok(e.text === 'Rechnung prüfen: einheitlicher Rahmen.' && e.m[0].anteil === 100, 'Eine Stufe: das ganze Teil');
  const bs = misch('rahmen,bausteine=eeeerrl');
  ok(bs.text === 'Rechnung prüfen: einheitlicher Rahmen, 4 gleich, 2 Rahmen, 1 je Werk.', `Mit Bausteinen: Stufe und Zählung (${bs.text})`);
  ok(bs.m.map(x => x.key + ':' + x.bausteine.length).join() === 'einheitlich:4,rahmen:2,lokal:1' && bs.m[2].bausteine[0] === 'Werkzeug', 'Das Gussteil zeigt die Bausteine je Zone');
  ok(misch('bausteine=ee-----').text === 'Rechnung prüfen: 2 von 7 Bausteinen entschieden.', 'Halb entschieden: wie viele stehen');
  ok(misch('bausteine=errelll').text === 'Rechnung prüfen: Mischform (2 gleich, 2 Rahmen, 3 je Werk).', 'Mischform aus den Bausteinen');
}
{
  const z = w(`_lkPzStandardWert({ key: 'rahmen,bausteine=eeeerrl', geerbt: false, beurteilung: 'Werkzeug je Gesellschaft' }, pzStandardInfo('rahmen,bausteine=eeeerrl'), '')`);
  ok(/^einheitlicher Rahmen<div class="field-hint">gleich: Ergebnis, Schnittstellen, Kennzahlen, Regeln · Rahmen: Rollen, Ablauf · je Werk: Werkzeug<\/div><div class="field-hint">Werkzeug je Gesellschaft<\/div>$/.test(z),
    'Im Prozess: Stufe, Bausteine und Begründung');
  ok(/noch nicht entschieden, 2 von 7 Bausteinen stehen/.test(w(`_lkPzStandardWert({ key: 'bausteine=e-r----', geerbt: false, beurteilung: '' }, null, '')`)), 'Im Prozess: wie viele Bausteine stehen');
}
ok(/ziel: _gzStdZeile \}\)\);/.test(lies('js/giesserei.js')) && /data-pz="\$\{feld\}"/.test(lies('js/landkarte.js')), 'Im Prozess zeigt die Vorführung auf die Zeile Standardisierung');

console.log('Andere Wahl');
{
  const r = w(`gzRoute({ kette: 'k-einkauf', a: 'KONZERN:p-bestellen', b: 'KONZERN:p-pruefen' })`);
  ok(!r.some(h => h.key === 'ablauf'), 'Ohne Ablauf am ersten Beispiel kein Halt im Modell');
  ok(/Bestellen: Ablauf offen\./.test(r.find(h => h.key === 'modell').text), 'Und der Text sagt es');
  ok(/Bestellen: Regeln offen\./.test(r.find(h => h.key === 'vorschrift').text), 'Regeln offen');
  ok(/Bestellen: offen\./.test(r.find(h => h.key === 'anlagen').text), 'Werkzeug offen');
}
w(`_lkDaten.karten.KONZERN.kacheln = _lkDaten.karten.KONZERN.kacheln.filter(k => k.art !== 'kette')`);
{
  const r = w(`gzRoute({})`);
  ok(r.map(h => h.key).join() === 'start,hallenplan,karte,lager,programm,meister,modell,vorschrift,erstmuster,serie,mischform,pruefen,ruecklauf,anlagen,stoerfall,leitstand',
    'Ohne Ketten bleibt die Halle mit der Landkarte');
  ok(/Abläufen und Regeln\.$/.test(r[0].text) && !/Beispiel/.test(r[0].text), 'Ohne Beispiele kein Beispiel im Text');
}

console.log('Rahmen');
const q = lies('js/giesserei.js');
const vf = lies('js/vorfuehrung.js');
ok(/async function gzVorfuehren\(\) \{\n  if \(!vfDarf\(\)\)/.test(q), 'Nur Admins starten die Halle');
ok(/await _vfDatenLaden\(\);[^\n]*\n  const gesp = /.test(q), 'Die gespeicherte Wahl wird erst gelesen, wenn die Landkarte da ist');
ok(/typeof gzStartZeile === 'function' \? gzStartZeile\(\) : ''/.test(vf), 'Der Einstieg steht in der Startblase der Vorführung');
ok(/if \(typeof gzBuehneWeg === 'function'\) gzBuehneWeg\(\);/.test(vf.slice(vf.indexOf('function vfEnde'))), 'Mit der Vorführung verschwindet die Halle');
ok(/kk\.vorfuehrung = Object\.assign\(\{\}, alt, \{ kette, luecke \}\)/.test(vf), 'Die Wahl der Karte überschreibt die der Halle nicht');
ok(/_gzWahl && _gzWahl\.geaendert && kk/.test(q) && /giesserei: neu/.test(q), 'Gespeichert wird nur eine geänderte Wahl, an der Konzern-Landkarte');
ok(/'notfall', 'vorfuehrung', 'giesserei'\]\)/.test(lies('js/module.js')), 'Im Modul-Lader für Prozesse');
ok(/const GZ_THREE = 'vendor\/three\/0\.160\.0\/';/.test(q) && !/https?:\/\//.test(q), 'three.js kommt aus vendor/, keine fremde Adresse');
const csp = /Content-Security-Policy" content="([^"]+)"/.exec(lies('index.html'))[1];
ok(/script-src 'self' 'unsafe-inline';/.test(csp) && !/jsdelivr|unpkg/.test(csp), 'Die Sicherheitsregel der Seite bleibt unverändert');
for (const f of ['three.module.min.js', 'OrbitControls.js', 'CSS2DRenderer.js', 'LICENSE']) ok(fs.existsSync(path.join(ROOT, 'vendor/three/0.160.0', f)), `vendor/three/0.160.0/${f} liegt bei`);
ok(['OrbitControls.js', 'CSS2DRenderer.js'].every(f => /from '\.\/three\.module\.min\.js';/.test(lies('vendor/three/0.160.0/' + f)) && !/from 'three'/.test(lies('vendor/three/0.160.0/' + f))),
  'Die Zusätze laden three.js aus demselben Ordner (ohne Import-Map)');
const css = lies('css/style.css');
const z = (sel) => Number((new RegExp(sel.replace('.', '\\.') + ' \\{[^}]*z-index: (\\d+)').exec(css) || [])[1]);
ok(z('.gz-buehne') > z('.vf-spot') && z('.gz-buehne') < z('.vf-blase'), 'Die Halle liegt über dem RMS und unter der Sprechblase');
ok(/class="lk-pz-block"/.test(lies('js/landkarte.js')), 'Der Block Prozessmanagement ist auffindbar');
ok(!/@dihag|DIHAG|Lissitsa|Waldow|Bedarfsanfrage|E-Rechnung|3\.155|3\.440/i.test(q) && !/\b(SHB|MEG|WGC|ZAI|EIS|EWA|LEG|SCH|HOL)\b/.test(q), 'Kein Firmenname, keine Person, kein Prozess und keine Zahl aus dem Haus im Code');
ok(!/[–—]/.test(halte.map(h => h.text + h.titel).join(' ')), 'Keine Gedankenstriche in den Texten');
ok(halte.every(h => h.text.split(/\s+/).length <= 30), `Jeder Halt in höchstens 30 Wörtern (längster: ${Math.max(...halte.map(h => h.text.split(/\s+/).length))})`);

console.log(`\n${fail ? '✗' : '✓'} ${pass} grün, ${fail} rot`); process.exit(fail ? 1 : 0);
