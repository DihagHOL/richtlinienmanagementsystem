/**
 * Schreibrecht im RMS und Schreibrecht in SharePoint.
 *
 * Anlass (03.12.2026): Eine Person bekam in den Einstellungen „S“ auf die
 * Governance-Struktur und sah beim Speichern nur „Upload 403: accessDenied“.
 * Das RMS vergibt das Recht auf den Reiter, SharePoint prüft die Datei dahinter
 * selbst. Jetzt nennt die Meldung die Datei und das fehlende Recht, und die
 * Einstellungen warnen schon beim Vergeben von „S“.
 */
import fs from 'fs';
import vm from 'vm';
import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lies = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').split('\r\n').join('\n');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };

/* ── 1) Die Meldung beim Upload ── */
let antwort = { status: 403, text: '{"error":{"code":"accessDenied","message":"Access denied"}}' };
const ctx = { console, JSON, Date, TextEncoder, Object, Array, Number, String, Math, Set, Map, Promise, encodeURIComponent, decodeURIComponent, setTimeout };
ctx.window = ctx; ctx.globalThis = ctx; ctx.location = { origin: '', pathname: '' };
ctx.fetch = async () => ({
  ok: antwort.status < 300, status: antwort.status,
  text: async () => antwort.text, json: async () => ({ id: 'x' }), headers: { get: () => null },
});
vm.createContext(ctx);
vm.runInContext(lies('js/sharepoint.js'), ctx);
const lauf = (code) => vm.runInContext(code, ctx);

const fehler = async (code) => { try { await lauf(code); return ''; } catch (e) { return String(e.message); } };

let m = await fehler('_uploadFile("tok", "Richtlinienmanagement/governance-struktur.json", new Uint8Array(1), "application/json")');
ok(/governance-struktur\.json/.test(m), '403: Die Meldung nennt die Datei');
ok(/Keine Schreibrechte in SharePoint/.test(m) && /Bearbeiten/.test(m), '403: und sagt, welches Recht fehlt');
ok(/RMS reicht dafür nicht/.test(m), '403: und dass das Recht im RMS allein nicht genügt');
ok(!/accessDenied/.test(m), '403: Der rohe Fehlertext von Graph steht nicht mehr in der Meldung');
ok(!/[–—]/.test(m) && !/!/.test(m), '403: ohne Gedankenstrich und Ausrufezeichen');

m = lauf('spUploadFehler(403, "", "Richtlinienmanagement/Proze%C3%9F%20A.bpmn")');
ok(/„Prozeß A\.bpmn“/.test(m), 'Ein kodierter Pfad erscheint lesbar');
m = lauf('spUploadFehler(403, "", "")');
ok(/auf diese Datei/.test(m), 'Ohne Pfad heißt es „diese Datei“');

antwort = { status: 500, text: 'kaputt' };
m = await fehler('_uploadFile("tok", "Richtlinienmanagement/wissen.json", new Uint8Array(1), "application/json")');
ok(/^Upload 500: kaputt/.test(m), 'Andere Fehler bleiben, wie sie waren');

/* ── 2) Welche Reiter in Dateien der App-Site schreiben ── */
const dateien = (v) => JSON.parse(lauf(`JSON.stringify(spReiterDateien(${JSON.stringify(v)}))`));
ok(dateien('govstruktur').join() === 'governance-struktur.json', 'Governance-Struktur schreibt governance-struktur.json');
ok(dateien('prozesse').includes('prozesslandkarte.json') && dateien('prozesse').includes('prozessindex.json'), 'Prozesse schreiben Landkarte und Index');
ok(dateien('notfall').join() === 'prozesslandkarte.json', 'Notfall schreibt in die Landkarte');
ok(dateien('wissen').join() === 'wissen.json' && dateien('vorfaelle').join() === 'vorfaelle.json', 'Wissen und Vorfälle haben je ihre Datei');
ok(dateien('handbuch').join() === 'managementhandbuch.json', 'Das Handbuch schreibt managementhandbuch.json');
ok(dateien('abdeckung').includes('soa-config.json') && dateien('abdeckung').includes('reifegrad-config.json'), 'Abdeckung schreibt SoA und Reifegrad');
ok(dateien('risiken').length === 0 && dateien('meine').length === 0, 'Reiter mit Listen statt Dateien stehen nicht drin');
lauf('spReiterDateien("wissen").push("x")');
ok(dateien('wissen').length === 1, 'Die Liste lässt sich von außen nicht verändern');

// Jeder Save der App-Site, der _uploadFile nutzt, gehört zu einem Reiter der Liste.
const sp = lies('js/sharepoint.js');
for (const [fn, datei] of [['spSaveGovStruktur', 'governance-struktur.json'], ['spSaveLandkarte', 'prozesslandkarte.json'],
  ['spSaveWissen', 'wissen.json'], ['spSaveVorfallBewertung', 'vorfaelle.json'], ['spSaveHandbuch', 'managementhandbuch.json'],
  ['spSaveSoa', 'soa-config.json'], ['spSaveReifegrad', 'reifegrad-config.json']]) {
  ok(new RegExp(`async function ${fn}\\(`).test(sp), `${fn} gibt es noch (${datei})`);
}

/* ── 3) Einstellungen: Warnung beim Vergeben von „S“ ── */
const toasts = [];
const ectx = {
  console, JSON, Object, Array, String, Number, Math, Set, Map,
  document: { getElementById: () => null, addEventListener: () => {} },
  esc: (s) => String(s), jsArg: (s) => JSON.stringify(s),
  toast: (msg, typ, dauer) => toasts.push({ msg, typ, dauer }),
  spReiterDateien: (v) => ({ govstruktur: ['governance-struktur.json'], prozesse: ['prozesslandkarte.json', 'prozessindex.json'] })[v] || [],
  istGruppenEintrag: (k) => String(k).startsWith('gruppe:'),
  istDomaenenEintrag: (k) => String(k).startsWith('domaene:'),
  GOVERNABLE_TABS: [
    { view: 'govstruktur', label: 'Governance-Struktur', kurz: 'Gov-Struktur' },
    { view: 'prozesse', label: 'Prozesse & Landkarte', kurz: 'Prozesse' },
    { view: 'risiken', label: 'Risiko-Register', kurz: 'Risiken' },
  ],
};
ectx.globalThis = ectx;
vm.createContext(ectx);
vm.runInContext(lies('js/einstellungen.js'), ectx);
const e = (code) => vm.runInContext(code, ectx);
e('_cfgEdit = { reiterRechte: {} }');

e('_rrSetzen("govstruktur", "person@example.org", "L")');
ok(toasts.length === 0, 'Nur Lesen: keine Warnung');
e('_rrSetzen("govstruktur", "person@example.org", "S")');
ok(toasts.length === 1 && /governance-struktur\.json/.test(toasts[0].msg) && /die Person/.test(toasts[0].msg), 'Schreiben auf Gov-Struktur: Warnung mit Datei');
ok(toasts[0].dauer >= 8000, 'Die Warnung bleibt lange genug stehen');
e('_rrSetzen("govstruktur", "person@example.org", "S")');
ok(toasts.length === 1, 'Schon Schreiben: keine zweite Warnung');
e('_rrSetzen("risiken", "person@example.org", "S")');
ok(toasts.length === 1, 'Reiter ohne Datei: keine Warnung');
e('_rrSetzen("prozesse", "gruppe:abc", "S")');
ok(toasts.length === 2 && /prozesslandkarte\.json und prozessindex\.json/.test(toasts[1].msg) && /die Gruppe/.test(toasts[1].msg) && /diese Dateien/.test(toasts[1].msg), 'Gruppe auf Prozesse: beide Dateien, Mehrzahl');

const hinweis = e('_rrSharePointHinweis()');
ok(/Gov-Struktur, Prozesse/.test(hinweis) && !/Risiken/.test(hinweis), 'Der Hinweiskasten nennt nur Reiter mit Dateien');
ok(!/[–—!]/.test(hinweis + toasts.map(t => t.msg).join(' ')), 'Texte ohne Gedankenstrich und Ausrufezeichen');

const eins = lies('js/einstellungen.js');
ok(/\$\{_rrSharePointHinweis\(\)\}/.test(eins), 'Der Hinweis steht im Kasten über der Matrix');
ok(/\$\{dateien\.length \? '\*' : ''\}/.test(eins), 'Reiter mit Dateien tragen in der Matrix ein Sternchen');

/* ── 4) Lange Meldungen bleiben länger stehen ── */
const app = lies('js/app.js');
ok(/function toast\(msg, type = '', dauer\)/.test(app) && /length \* 60/.test(app), 'toast: Dauer richtet sich ohne Angabe nach der Länge');

console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen`);
if (fail) process.exit(1);
