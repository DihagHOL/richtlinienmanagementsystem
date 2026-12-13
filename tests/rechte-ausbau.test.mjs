/**
 * Ausbau der Rechteverwaltung (13.12.2026), nach dem Abgleich mit der Landkarte:
 *   1. Vertrauliche Ablage: Vorfälle, SoA, Reifegrad und Krisenstab nicht mehr im Ordner,
 *      den alle lesen. Der Krisenstab wird aus der Landkarte herausgelöst.
 *   2. Gleiche Bündel: viele Personen mit denselben Reitern auf eine Gruppe übertragen.
 *   5. Abgleich mit dem Krisenstab: wer darin steht, bekommt „Notfall“ zum Lesen.
 *   7. Schreibrecht je Kette: vorbereitet, Schalter aus.
 *   8. Landkarte für Gäste, die selbst darin stehen, über den Gast-Dienst.
 */
import fs from 'fs';
import vm from 'vm';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗', m); } };
const lies = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').split('\r\n').join('\n');

const acc = lies('js/access.js');
const sp = lies('js/sharepoint.js');
const eins = lies('js/einstellungen.js');
const gast = lies('js/gast.js');

function umgebung(cfg) {
  const ctx = {
    console, JSON, Object, Array, String, Set, Map,
    document: { getElementById: () => null, addEventListener: () => {} },
    State: { myRoles: [], myGroups: [], user: { upn: 'anna@beispiel.de' } },
    getAuthUser: () => ({ username: 'anna@beispiel.de' }),
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(acc, ctx);
  if (cfg) { ctx.__cfg = cfg; vm.runInContext('setRuntimeConfig(accessConfigNormal(__cfg))', ctx); }
  return ctx;
}
const run = (ctx, a) => vm.runInContext(a, ctx);

/* ══ 5) Krisenstab in den Personen der Landkarte ══ */
{
  const ctx = umgebung();
  ctx.__d = { karten: {
    KONZERN: { kacheln: [{ id: 'k1', art: 'kette', name: 'Lead to Cash', verantwortlich: 'anna@beispiel.de' }],
      krisenstab: { mitglieder: [
        { rolle: 'Leitung Krisenstab', name: 'Bert@Beispiel.de', mobil: '0' },
        { rolle: 'IT / OT', name: 'carl@beispiel.de', vertretung: 'bert@beispiel.de' },
        { rolle: 'Produktion', name: 'Werksleitung' },
      ] } },
    SHB: { kacheln: [], krisenstab: { mitglieder: [{ rolle: 'Leitung Krisenstab', name: '' }] } },
  } };
  const lp = run(ctx, 'landkartePersonen(__d)');
  ok(lp.krisenstab.length === 2, 'Krisenstab: nur Einträge mit Adresse, jede Person einmal');
  const bert = lp.krisenstab.find(p => p.key === 'bert@beispiel.de');
  ok(bert && bert.rollen.length === 2 && bert.rollen.some(r => /Vertretung/.test(r.kachel)) && bert.rollen.every(r => /Konzern/.test(r.kachel)),
    'Rolle und Vertretung mit Werk, Adresse klein geschrieben');
  ok(lp.personen.length === 1 && lp.personen[0].key === 'anna@beispiel.de', 'Der Krisenstab zählt nicht zu den Personen der Landkarte (anderer Reiter)');
}
ok(/function _rrKsFehlend\(\)/.test(eins) && /personHatReiter\('notfall', k, _cfgEdit\)/.test(eins)
  && /_rrSetzen\('notfall', k, 'L', true\)/.test(eins) && !/_rrSetzen\('notfall', k, 'S'/.test(eins),
  'Abgleich Krisenstab: fehlend ist, wer „Notfall“ nicht hat; vergeben wird nur Lesen');
ok(/krisenstabZugriff/.test(eins) && /function rrKrisenstabEntziehen/.test(eins), 'Wer nicht mehr im Krisenstab steht, lässt sich wieder entziehen');
ok(/\(\(_rrLk && _rrLk\.krisenstab\) \|\| \[\]\)\.forEach\(p => keys\.add\(p\.key\)\)/.test(eins), 'Konten des Krisenstabs werden mit nachgeschlagen');

/* ══ 1) Vertrauliche Ablage ══ */
ok(/vertraulichOrdner: 'Vertraulich'/.test(sp) && /krisenstabDatei: 'krisenstab\.json'/.test(sp), 'Unterordner und Datei für den Krisenstab');
ok(/function _vorfaellePfad\(\) \{ return _cfgPfad\(SP\.vorfaelleDatei\); \}/.test(sp)
  && /_cfgPfad\('soa-config\.json'\)/.test(sp) && /_cfgPfad\('reifegrad-config\.json'\)/.test(sp),
  'Vorfälle, SoA und Reifegrad werden über den Schalter gelesen');
ok(/await _cfgPfadZumSchreiben\(token, 'soa-config\.json'\)/.test(sp) && /await _cfgPfadZumSchreiben\(token, 'reifegrad-config\.json'\)/.test(sp)
  && /const ziel = await _cfgPfadZumSchreiben\(token, SP\.vorfaelleDatei\)/.test(sp),
  'Geschrieben wird nie zurück in den offenen Ordner, wenn die Datei schon geschützt liegt (alte Sitzung)');
ok(/istVertraulichAktiv\(\)\) await _krisenstabEinmischen\(token, daten\)/.test(sp) && /await _krisenstabAbtrennen\(token, daten\) : daten/.test(sp),
  'Landkarte: Krisenstab beim Laden eingemischt, beim Speichern abgetrennt');
ok(/if \(!_krisenstab\.lesbar\) \{\s*if \(Object\.keys\(stab\)\.length\) throw/.test(sp),
  'Wer den Krisenstab nicht lesen darf, kann ihn auch nicht überschreiben');
ok(/await _patch\(`\$\{basis\}\/items\/\$\{item\.id\}`, token, \{ parentReference: \{ id: ziel\.id \} \}\)/.test(sp),
  'Umzug verschiebt (frühere Fassungen gehen mit), statt zu kopieren');
ok(/if \(st\.geschuetzt !== true\) throw/.test(sp), 'Kein Umzug, solange der Ordner noch die Rechte des offenen Ordners hat');
ok(/Vertrauliche Ablage: \$\{n\.vertraulichAktiv \? 'in Betrieb' : 'außer Betrieb'\}/.test(acc), 'Der Schalter kommt ins Protokoll');

// Einmischen und Abtrennen nachgespielt
{
  const start = sp.indexOf('let _krisenstab = {');
  const ende = sp.indexOf('/** Dateien, die in die vertrauliche Ablage gehören');
  const code = sp.slice(start, ende);
  const geschrieben = [];
  const ctx = { JSON, Object, SP: { graphBase: 'g', configFolder: 'R', vertraulichOrdner: 'Vertraulich', krisenstabDatei: 'krisenstab.json' },
    _sp: { appDriveId: 'd' }, TextEncoder,
    _vertraulichPfad: (d) => 'R/Vertraulich/' + d,
    _uploadFile: async (t, p, bytes) => { geschrieben.push({ p, d: JSON.parse(new TextDecoder().decode(bytes)) }); return {}; } };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(code + '\nthis._ks = () => _krisenstab;', ctx);
  const datei = { version: 1, karten: { KONZERN: { mitglieder: [{ rolle: 'Leitung', name: 'a@b.de', mobil: '1' }] } } };
  ctx.fetch = async () => ({ ok: true, json: async () => JSON.parse(JSON.stringify(datei)) });
  const lk = { karten: { KONZERN: { kacheln: [{ id: 'k1' }], krisenstab: { mitglieder: [{ name: 'alt', mobil: '9' }] } }, SHB: { kacheln: [] } } };
  await ctx._krisenstabEinmischen('t', lk);
  ok(lk.karten.KONZERN.krisenstab.mitglieder[0].name === 'a@b.de', 'Laden: Krisenstab kommt aus krisenstab.json, Reste in der Landkarte zählen nicht');
  const raus = await ctx._krisenstabAbtrennen('t', lk);
  ok(!JSON.stringify(raus).includes('krisenstab') && raus.karten.KONZERN.kacheln.length === 1, 'Speichern: Landkarte ohne Krisenstab');
  ok(geschrieben.length === 0, 'Unveränderter Krisenstab wird nicht neu geschrieben');
  lk.karten.KONZERN.krisenstab.mitglieder[0].mobil = '2';
  await ctx._krisenstabAbtrennen('t', lk);
  ok(geschrieben.length === 1 && geschrieben[0].p === 'R/Vertraulich/krisenstab.json' && geschrieben[0].d.karten.KONZERN.mitglieder[0].mobil === '2',
    'Geänderter Krisenstab landet in der vertraulichen Ablage');
  ctx.fetch = async () => ({ ok: false, status: 404, json: async () => ({}) });
  const ohne = { karten: { KONZERN: { kacheln: [], krisenstab: { mitglieder: [{ name: 'x' }] } } } };
  await ctx._krisenstabEinmischen('t', ohne);
  ok(!ohne.karten.KONZERN.krisenstab, 'Ohne Leserecht: Karte ohne Krisenstab, auch ohne Reste aus der Landkarte');
  let fehler = '';
  ohne.karten.KONZERN.krisenstab = { mitglieder: [{ name: 'neu' }] };
  try { await ctx._krisenstabAbtrennen('t', ohne); } catch (e) { fehler = e.message; }
  ok(/nicht lesen/.test(fehler), 'Ohne Leserecht wird ein Krisenstab nicht geschrieben');
  delete ohne.karten.KONZERN.krisenstab;
  let ok2 = true;
  try { await ctx._krisenstabAbtrennen('t', ohne); } catch (e) { ok2 = false; }
  ok(ok2, 'Ohne Leserecht und ohne Krisenstab speichert die Landkarte ganz normal');
}
ok(/function rrRenderVertraulich\(\)/.test(eins) && /function _rrVtBrauchen\(\)/.test(eins) && /VERTRAULICH_REITER/.test(eins),
  'Einstellungen zeigen, wer die Ablage braucht und ob SharePoint es erlaubt');
ok(/rrVertraulichUmziehen\(\)/.test(eins) && /_cfgStabil\(_cfgBasis\) !== _cfgStabil\(_cfgEdit\)/.test(eins) && /uiConfirm\(/.test(eins),
  'Umzug nur ohne andere offene Änderungen und nach Rückfrage');

/* ══ 2) Gleiche Bündel ══ */
{
  const rr = {
    cockpit: { lesen: ['a@x.de', 'b@x.de', 'c@x.de', 'd@x.de'], schreiben: [] },
    governance: { lesen: ['a@x.de', 'b@x.de', 'c@x.de', 'd@x.de'], schreiben: ['a@x.de', 'b@x.de', 'c@x.de', 'd@x.de'] },
    prozesse: { lesen: ['a@x.de', 'b@x.de', 'c@x.de', 'd@x.de', 'e@x.de'], schreiben: ['d@x.de'] },
    zapp: { lesen: ['c@x.de'], schreiben: [] },
  };
  const ctx = umgebung();
  ctx.__rr = rr;
  const b = run(ctx, "rechteBuendel(__rr, ['cockpit','governance','prozesse','zapp'], ['a@x.de','b@x.de','c@x.de','d@x.de','e@x.de'], 2)");
  ok(b.length === 1 && b[0].personen.join() === 'a@x.de,b@x.de' && b[0].reiter.governance === 'S' && b[0].reiter.prozesse === 'L',
    'Gleiches Bündel gefunden (a, b); wer abweicht, gehört nicht dazu');
  ok(b[0].obermengen.join() === 'c@x.de,d@x.de', 'Obermengen: c (dazu ZAPP) und d (Prozesse schreibend) verlieren nichts, e (weniger) gehört nicht dazu');
  ctx.__b = b[0];
  const r = run(ctx, "buendelAufGruppe(__rr, __b.reiter, 'gruppe:g1', ['a@x.de','c@x.de','d@x.de'])");
  const st = (v, k) => run(ctx, `_stufeIn(${JSON.stringify(r.reiterRechte)}, '${v}', '${k}')`);
  ok(!r.fehler && st('governance', 'gruppe:g1') === 'S' && st('cockpit', 'gruppe:g1') === 'L', 'Die Gruppe trägt das Bündel');
  ok(st('cockpit', 'a@x.de') === '-' && st('governance', 'a@x.de') === '-', 'a: Einzeleinträge fallen weg');
  ok(st('cockpit', 'b@x.de') === 'L', 'b: nicht als Mitglied bestätigt, bleibt einzeln');
  ok(st('zapp', 'c@x.de') === 'L' && st('cockpit', 'c@x.de') === '-', 'c: ZAPP bleibt einzeln, der Rest kommt über die Gruppe');
  ok(st('prozesse', 'd@x.de') === 'S', 'd: Schreiben auf Prozesse bleibt einzeln');
  ok(st('prozesse', 'e@x.de') === 'L', 'Unbeteiligte bleiben unberührt');
  ok(JSON.stringify(rr.cockpit.lesen) === JSON.stringify(['a@x.de', 'b@x.de', 'c@x.de', 'd@x.de']), 'Das Original bleibt unverändert (Entwurf erst nach Übernahme)');
  ctx.__rr2 = { cockpit: { lesen: ['gruppe:g1'], schreiben: ['gruppe:g1'] } };
  const r2 = run(ctx, "buendelAufGruppe(__rr2, { cockpit: 'L', governance: 'S' }, 'gruppe:g1', ['a@x.de'])");
  ok(/außerhalb/.test(r2.fehler), 'Hat die Gruppe schon mehr, wird nichts übertragen');
}
{
  // Nach dem Übertragen auf eine Gruppe darf der Abgleich die Personen nicht als „fehlt“ zählen.
  const ctx = umgebung();
  ctx.__cfg = { reiterRechte: { prozesse: { lesen: ['gruppe:g1', 'gruppe:g2'], schreiben: ['gruppe:g2'], domaenen: ['x.de'] } } };
  ok(run(ctx, "personHatReiter('prozesse', 'a@x.de', __cfg)") === '', 'Ohne Gruppen: kein Recht');
  ok(run(ctx, "personHatReiter('prozesse', 'a@x.de', __cfg, ['g1'])") === 'L' && run(ctx, "personHatReiter('prozesse', 'a@x.de', __cfg, ['g1','g2'])") === 'S',
    'Mit Gruppen: Lesen bzw. Schreiben über die Gruppe');
  ok(run(ctx, "personHatReiter('prozesse', 'a@y.de', __cfg, ['g1'])") === '', 'Die Sperre nach Gesellschaft gilt auch über Gruppen');
}
ok((eins.match(/personHatReiter\(/g) || []).length === 1 && /function _rrHat\(view, key\)/.test(eins) && /spGruppenMitglieder\(konten, gIds\.slice\(i, i \+ 20\)\)/.test(eins),
  'Einstellungen: alle Abgleiche rechnen mit den Gruppen der Matrix');
ok(/function rrBuendelUebertragen\(i\)/.test(eins) && /spGruppenMitglieder\(konten, \[gId\]\)/.test(eins),
  'Übertragen nur für bestätigte Mitglieder (checkMemberGroups)');
ok(/async function spGruppenMitglieder\(konten, gruppenIds\)/.test(sp) && /checkMemberGroups/.test(sp), 'Mitgliedschaft über Graph geprüft');

/* ══ 7) Schreibrecht je Kette ══ */
{
  const cfgAus = { admins: ['chef@x.de'], reiterRechte: { prozesse: { lesen: ['anna@x.de', 'bert@x.de'], schreiben: ['lena@x.de'] } } };
  const ctx = umgebung(cfgAus);
  const k1 = { id: 'k1', art: 'kette', name: 'Lead to Cash', verantwortlich: 'anna@x.de', kette: { ziel: 'alt' } };
  const k2 = { id: 'k2', art: 'kette', name: 'Source to Pay', verantwortlich: 'bert@x.de', vertretung: 'anna@x.de' };
  const k3 = { id: 'p1', name: 'Einkauf', verantwortlich: 'anna@x.de' };
  ctx.__alt = { karten: { KONZERN: { kacheln: [k1, k2, k3], baender: [{ key: 'b' }] } }, vorlagen: [], historie: [] };
  const neu = (f) => { const n = JSON.parse(JSON.stringify(ctx.__alt)); f(n); return n; };
  ok(run(ctx, "darfKetteSchreiben(__alt.karten.KONZERN.kacheln[0], 'anna@x.de')") === false, 'Schalter aus: Verantwortliche schreiben nicht');
  ok(run(ctx, "darfKetteSchreiben(__alt.karten.KONZERN.kacheln[0], 'lena@x.de')") === true && run(ctx, "darfKetteSchreiben(__alt.karten.KONZERN.kacheln[0], 'chef@x.de')") === true,
    'Wer den Reiter schreibt oder Admin ist, darf immer');
  ctx.__n = neu(n => { n.karten.KONZERN.kacheln[0].kette.ziel = 'neu'; });
  ok(run(ctx, "kettenAenderungErlaubt(__alt, __n, 'anna@x.de').ok") === false, 'Schalter aus: keine Änderung erlaubt');
  ctx.__cfg = Object.assign({}, cfgAus, { kettenSchreibrecht: true });
  run(ctx, 'setRuntimeConfig(accessConfigNormal(__cfg))');
  ok(run(ctx, "darfKetteSchreiben(__alt.karten.KONZERN.kacheln[0], 'anna@x.de')") && run(ctx, "darfKetteSchreiben(__alt.karten.KONZERN.kacheln[1], 'anna@x.de')")
    && !run(ctx, "darfKetteSchreiben(__alt.karten.KONZERN.kacheln[0], 'bert@x.de')"), 'Eingeschaltet: eigene Kette (verantwortlich oder Vertretung), keine fremde');
  const e = run(ctx, "kettenAenderungErlaubt(__alt, __n, 'anna@x.de')");
  ok(e.ok && e.ketten.join() === 'Lead to Cash', 'Ziel der eigenen Kette ändern: erlaubt');
  ctx.__n = neu(n => { n.karten.KONZERN.kacheln[0].kette.ziel = 'neu'; n.historie.push({ was: 'x' }); });
  ok(run(ctx, "kettenAenderungErlaubt(__alt, __n, 'anna@x.de').ok"), 'Der Verlauf darf mitwachsen');
  for (const [text, f] of [
    ['fremde Kette', n => { n.karten.KONZERN.kacheln[1].name = 'X'; n.karten.KONZERN.kacheln[1].vertretung = ''; }],
    ['Prozesskachel', n => { n.karten.KONZERN.kacheln[2].name = 'X'; }],
    ['Verantwortung', n => { n.karten.KONZERN.kacheln[0].verantwortlich = 'anna2@x.de'; }],
    ['neue Kachel', n => { n.karten.KONZERN.kacheln.push({ id: 'neu' }); }],
    ['Bänder', n => { n.karten.KONZERN.baender[0].titel = 'X'; }],
    ['Krisenstab', n => { n.karten.KONZERN.krisenstab = { mitglieder: [] }; }],
    ['Vorlagen', n => { n.vorlagen.push({}); }],
  ]) {
    ctx.__n = neu(f);
    ok(run(ctx, "kettenAenderungErlaubt(__alt, __n, 'anna@x.de').ok") === false, `Abgelehnt: ${text}`);
  }
  ctx.__n = neu(n => { n.karten.KONZERN.kacheln[1].kette = { ziel: 'Vertretung pflegt' }; });
  ok(run(ctx, "kettenAenderungErlaubt(__alt, __n, 'anna@x.de').ok"), 'Die Vertretung darf die Kette pflegen');
  const v = run(ctx, 'kettenSchreibVorschau(__alt)');
  ok(v.find(p => p.key === 'anna@x.de').ketten.length === 2 && v.find(p => p.key === 'bert@x.de').ketten.length === 1,
    'Vorschau: wer welche Ketten pflegen dürfte');
  ctx.State.gast = true;
  ok(run(ctx, "darfKetteSchreiben(__alt.karten.KONZERN.kacheln[0], 'anna@x.de')") === false, 'Gäste nie');
}
ok(/<input type="checkbox" disabled \$\{an \? 'checked' : ''\}>/.test(eins), 'Einstellungen: Schalter sichtbar, aber gesperrt (vorbereitet)');
ok(!/kettenAenderungErlaubt|darfKetteSchreiben/.test(lies('js/landkarte.js')), 'Die Landkarte nutzt es noch nicht: nichts ist eingeschaltet');

/* ══ 8) Landkarte für Gäste ══ */
{
  const ctx = umgebung();
  ctx.State.gast = true;
  ok(run(ctx, "canReadTab('wissen')") === true && run(ctx, "canReadTab('prozesse')") === false, 'Gast ohne Freigabe: nur Wissen');
  ctx.State.gastReiter = ['prozesse'];
  ok(run(ctx, "canReadTab('prozesse')") === true && run(ctx, "canReadTab('notfall')") === false && run(ctx, "canWriteTab('prozesse')") === false,
    'Gast in der Landkarte: Prozesse lesen, sonst nichts, nie schreiben');
}
ok(/await gastLandkarteFreischalten\(\);\n\s*initRoleNav\(\);/.test(gast), 'Gast: erst nachfragen, dann die Leiste zeichnen');
ok(/w\.spSaveLandkarte = async \(\) => \{ throw/.test(gast) && /w\.spListProcesses = async \(\) => \[\]/.test(gast),
  'Gast: kein Speichern, keine Modelle aus SharePoint');

const kern = require('../gast-api/src/kern.js');
ok(kern.heimatAdresse('anna.muster_firma.de#EXT#@dihag.onmicrosoft.com') === 'anna.muster@firma.de' && kern.heimatAdresse('A@B.de') === 'a@b.de',
  'Gastkennung aus dem Verzeichnis wird auf die Heimatadresse zurückgeführt');
const lkGast = { karten: {
  KONZERN: { baender: [{ key: 'b', titel: 'Führung', form: 'x', geheim: 1 }],
    kacheln: [{ id: 'k1', art: 'kette', name: 'L2C', verantwortlich: 'gast@firma.de', bcm: { rto: 4 }, kette: { ziel: 'z' }, neuesFeld: 1 }],
    krisenstab: { mitglieder: [{ name: 'x', mobil: '0170' }] }, vorfuehrung: {}, prozessVorstellung: {}, ergebnisse: [{ a: 1 }] } },
  historie: [{ name: 'Admin' }], notfall: { rto: 1 }, vorlagen: [{}] };
ok(kern.gastInLandkarte(lkGast, ['gast@firma.de']) && kern.gastInLandkarte(lkGast, ['gast_firma.de#ext#@dihag.onmicrosoft.com'])
  && !kern.gastInLandkarte(lkGast, ['andere@firma.de']) && !kern.gastInLandkarte(lkGast, []),
  'Nur wer selbst in der Karte steht, bekommt sie');
const fuer = kern.landkarteFuerGast(lkGast);
const t = JSON.stringify(fuer);
ok(!/krisenstab|0170|historie|Admin|vorlagen|bcm|rto|vorfuehrung|prozessVorstellung|neuesFeld|geheim/.test(t),
  'Gekürzt: ohne Krisenstab, Notfalldaten, Verlauf, Vorlagen, Vorführung und unbekannte Felder');
ok(fuer.karten.KONZERN.kacheln[0].name === 'L2C' && fuer.karten.KONZERN.kacheln[0].kette.ziel === 'z' && fuer.karten.KONZERN.baender[0].titel === 'Führung'
  && fuer.karten.KONZERN.ergebnisse.length === 1, 'Erhalten: Bänder, Kacheln mit Kette, Ergebnisse');
const api = lies('gast-api/src/functions/gast.js');
ok(/app\.http\('landkarte'/.test(api) && /kern\.gastInLandkarte\(daten, nutzer\.adressen\)/.test(api) && /\{ jederGast: true \}/.test(api)
  && /status: 403/.test(api), 'Endpunkt /api/landkarte: Gast, in der Karte, sonst 403');
ok(/opt && opt\.jederGast\) \? !idp\.includes\(String\(e\.tenant\)\.toLowerCase\(\)\)/.test(lies('gast-api/src/kern.js')),
  'Für die Landkarte zählt jeder Gast (nicht nur die Schulungs-Gesellschaft), eigene Konten nicht');

console.log(`\n${fail ? '✗' : '✓'} ${pass} grün, ${fail} rot`);
if (fail) process.exit(1);
