/**
 * Wissen: Beiträge nur für bestimmte Rollen, und der Weg zwischen Notfall und Wissen.
 *
 * Anlass (01.12.2026): Präsentationen für die Geschäftsführung (Lagebild,
 * Entscheidungsvorlagen) sollen in Wissen liegen, aber nicht für alle sichtbar
 * sein. Bis dahin ließ sich ein Beitrag nur nach Werk eingrenzen. Dazu soll der
 * Reiter Notfall auf das Thema Notfall in Wissen zeigen und Wissen auf die
 * Vorstellung im Notfall-Reiter.
 */
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const lies = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').split('\r\n').join('\n');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };

/* ── 1) Das Modell ── */
const M = require(path.join(ROOT, 'js/wissenmodell.js'));
ok(M.WI_ROLLEN.map(r => r.key).join() === 'gl,genehmiger,konzern,pruefer,admin', 'Fünf Rollen aus den Einstellungen: Geschäftsleitung, Genehmiger, Konzernsicht, Prüfer, Administration');
const d = M.wiNormalisieren({ beitraege: [
  { id: 'a', art: 'link', titel: 'Für alle', url: 'https://example.org' },
  { id: 'g', art: 'link', titel: 'Lagebild', url: 'https://example.org', fuer: ['gl', 'gl', 'konzern', 'chef', 7] },
] });
const alle = M.wiBeitrag(d, 'a'), gl = M.wiBeitrag(d, 'g');
ok(Array.isArray(alle.fuer) && alle.fuer.length === 0, 'Ohne Angabe ist ein Beitrag für alle (leere Rollenliste)');
ok(gl.fuer.join() === 'gl,konzern', 'Doppelte und unbekannte Rollen fallen beim Normalisieren weg');
ok(M.wiRollenText(gl) === 'Geschäftsleitung, Konzernsicht' && M.wiRollenText(alle) === '', 'Die Karte nennt die Rollen lesbar, bei „für alle“ nichts');

const hatGl = { rolleHat: (k) => k === 'gl' };
const hatNichts = { rolleHat: () => false };
ok(M.wiSichtbar(alle, hatNichts) && M.wiSichtbar(alle, {}), 'Ein Beitrag für alle bleibt für alle sichtbar, auch ohne Rollenprüfung');
ok(M.wiSichtbar(gl, hatGl) && !M.wiSichtbar(gl, hatNichts), 'Mit der Rolle sichtbar, ohne nicht');
ok(!M.wiSichtbar(gl, {}) && !M.wiSichtbar(gl), 'Fehlt die Rollenprüfung ganz, bleibt ein eingeschränkter Beitrag verborgen');
ok(!M.wiSichtbar(gl, { rolleHat: () => true, geltungSichtbar: () => false }), 'Der Geltungsbereich (Werke) gilt weiter zusätzlich');
ok(!M.wiSichtbar(Object.assign({}, gl, { aktiv: false }), hatGl), 'Inaktiv bleibt inaktiv, auch mit passender Rolle');
ok(M.WI_THEMA_NOTFALL === 'notfall', 'Das Thema, das der Notfall-Reiter öffnet, heißt „notfall“');

/* ── 2) Der Reiter Wissen ── */
const wi = lies('js/wissen.js');
ok(/const _WI_SICHT = \{ geltungSichtbar: _wiGeltungSichtbar, rolleHat: _wiRolleHat \}/.test(wi)
  && (wi.match(/wiSichtbar\(b, _WI_SICHT\)/g) || []).length === 2 && !/wiSichtbar\(b, \{ geltungSichtbar: _wiGeltungSichtbar \}\)/.test(wi),
  'Liste und Einzelansicht prüfen beide Werk und Rolle');
ok(/isCurrentUserGeschaeftsleitung/.test(wi) && /hatKonzernsicht/.test(wi) && /isCurrentUserAdmin/.test(wi) && /isCurrentUserGenehmiger/.test(wi) && /isCurrentUserPruefer/.test(wi),
  'Die Rollen kommen aus den Prüfungen der Einstellungen (access.js)');
const acc = lies('js/access.js');
ok(['isCurrentUserGeschaeftsleitung', 'isCurrentUserGenehmiger', 'hatKonzernsicht', 'isCurrentUserPruefer', 'isCurrentUserAdmin'].every(f => new RegExp('function ' + f + '\\(').test(acc)),
  'Jede dieser Prüfungen gibt es in access.js');
ok(/<label>Sichtbar für<\/label>/.test(wi) && /function wiEditFuer\(rolle, an\)/.test(wi) && /WI_ROLLEN\.map/.test(wi), 'Der Dialog hat „Sichtbar für“ mit „Alle“ und den Rollen');
ok(/🔒 \$\{esc\(rollen\)\}/.test(wi), 'Die Karte zeigt 🔒 mit den Rollen');
ok(/w\._wiThemaWunsch/.test(wi) && /_wiFilter\.thema = thema/.test(wi), 'Ein Thema aus einem Link oder einem anderen Reiter wird als Filter gesetzt');

/* ── 3) Notfall und Links ── */
const nf = lies('js/notfall.js');
ok(/onclick="nfWissenOeffnen\(\)"[^>]*>📚 In Wissen</.test(nf) && /function nfWissenOeffnen\(\)/.test(nf) && /switchView\('wissen'\)/.test(nf),
  'Der Notfall-Reiter hat „📚 In Wissen“ und öffnet dort das Thema Notfall');
const app = lies('js/app.js');
ok(/\(window\)\._wiThemaWunsch = String\(params\.get\('thema'\)/.test(app), '?ansicht=wissen&thema=… setzt das Thema');
ok(/ansicht === 'notfall' && params\.get\('vorstellen'\)/.test(app) && /vfNotfallStarten\(\)/.test(app), '?ansicht=notfall&vorstellen=1 startet die Vorführung (Admins), die Folien kommen aus ihrer Startblase');
const doku = lies('js/dokumentation.js');
ok(/„Sichtbar für"<\/b> auf Rollen/.test(doku) && /📚 In Wissen:<\/b>/.test(doku), 'Die Dokumentation beschreibt beides');

console.log(`\n${fail ? '✗' : '✓'} ${pass} grün, ${fail} rot`);
process.exit(fail ? 1 : 0);
