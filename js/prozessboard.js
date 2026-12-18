'use strict';

/**
 * Board-Mappe für das Prozess-Board
 * =================================
 * Vor jeder Sitzung stellt das RMS zusammen, was zur Entscheidung ansteht:
 *
 *   1. die Prozesse im Fokus (Priorität hoch) und was ihnen noch fehlt,
 *   2. fällige und fehlende Überprüfungen,
 *   3. Ketten ohne Kennzahl (eine je Kette genügt),
 *   4. Ketten, in denen der Geltungsbereich offen ist,
 *   5. angefangene Standardisierungen außerhalb des Fokus,
 *   6. was der Optimierungswächter an Ablauf, Kennzahlen und Stillstand meldet,
 *   7. was sich seit der letzten Sitzung an der Karte geändert hat.
 *
 * Je Punkt gibt es ein Feld für den Beschluss. Gespeichert wird er an der
 * Kachel (beschluesse: [{ datum, text, von }]), die Sitzung an der Karte
 * (board.sitzungen), beides in den Daten der Landkarte auf SharePoint. Was nur
 * identifiziert und nicht im Fokus ist, ruht: Es wird gezählt, nicht aufgeführt.
 *
 * pbmDaten und pbmDruckHtml sind rein (getestet ohne Browser), pbmOeffnen ist
 * der Knopf in der Leiste der Landkarte. Vorerst nur für Admins (lkNurAdmin).
 */

/** Tag als JJJJ-MM-TT in Ortszeit. */
function _pbmTag(d) {
  const x = (d instanceof Date) ? d : new Date(d);
  const p = (n) => String(n).padStart(2, '0');
  return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}`;
}
/** JJJJ-MM-TT → TT.MM.JJJJ */
function _pbmDatum(s) { return String(s || '').slice(0, 10).split('-').reverse().join('.'); }

/** Wie lange zurück die Mappe ohne frühere Sitzung schaut. */
const PBM_TAGE_OHNE_SITZUNG = 28;
/** So viele Prozesse sind ein Fokus; mehr ist eine Liste. */
const PBM_FOKUS_EMPFOHLEN = [6, 8];

/**
 * Die Punkte der Mappe für eine Karte.
 * opt: { heute (Date), seit ('JJJJ-MM-TT', sonst letzte Sitzung oder vier Wochen),
 *        waechter: Treffer aus owFuerMappe (js/optimierungswaechter.js) }
 */
function pbmDaten(daten, werk, opt) {
  const o = opt || {};
  const heute = o.heute || new Date();
  const karte = (daten && daten.karten && daten.karten[werk]) || { kacheln: [] };
  const kacheln = Array.isArray(karte.kacheln) ? karte.kacheln : [];
  const prozesse = kacheln.filter(pzIstAblauf);
  const { ketten, ketteVon, inKette } = pzKetten(kacheln);
  const offenGeltung = (k) => Array.isArray(k.offen) && k.offen.includes('geltung');
  const sitzungen = (karte.board && Array.isArray(karte.board.sitzungen)) ? karte.board.sitzungen.map(String).sort() : [];
  const letzte = sitzungen.length ? sitzungen[sitzungen.length - 1] : '';
  const vorher = new Date(heute.getTime()); vorher.setDate(vorher.getDate() - PBM_TAGE_OHNE_SITZUNG);
  const seit = String(o.seit || letzte || _pbmTag(vorher)).slice(0, 10);
  const beschluss = (k) => { const b = Array.isArray(k.beschluesse) ? k.beschluesse.filter(x => x && x.text) : []; return b.length ? b[b.length - 1] : null; };
  const punkt = (k, extra) => Object.assign({ id: k.id, nr: pzNrText(k), name: k.name || '',
    kette: (ketteVon.get(k.id) || {}).name || '', beschluss: beschluss(k) }, extra || {});

  const fokus = prozesse.filter(pzIstFokus).map(k => punkt(k, { offen: pzFokusOffen(daten, werk, k, ketteVon.get(k.id) || null, heute) }));

  const rang = { ueberfaellig: 0, fehlt: 1, bald: 2 };
  const faellig = prozesse.map(k => ({ k, p: pzUeberpruefung(k, heute) }))
    .filter(x => x.p.stufe in rang)
    .sort((a, b) => (rang[a.p.stufe] - rang[b.p.stufe]) || ((a.p.tage || 0) - (b.p.tage || 0)) || String(a.k.name).localeCompare(String(b.k.name), 'de'))
    .map(x => punkt(x.k, { stufe: x.p.stufe, datum: x.p.datum, tage: x.p.tage }));

  const kettenOhneKpi = ketten.filter(kt => !pzKpiNormal(kt.kennzahlen).length)
    .map(kt => punkt(kt, { kette: '', prozesse: (inKette.get(kt.id) || []).length }));

  const geltung = ketten.map(kt => {
    const ps = inKette.get(kt.id) || [];
    return { id: kt.id, nr: pzNrText(kt), name: kt.name || '', gesamt: ps.length, offen: ps.filter(offenGeltung).length };
  }).filter(x => x.offen);
  const geltungOhneKette = prozesse.filter(p => !ketteVon.has(p.id) && offenGeltung(p)).length;

  const angefangen = prozesse.filter(k => !pzIstFokus(k)).map(k => ({ k, bi: pzBausteineInfo(k.standardisierung) }))
    .filter(x => x.bi && !x.bi.vollstaendig)
    .map(x => punkt(x.k, { gesetzt: x.bi.gesetzt }));

  // Ein Beschluss braucht eine Kachel dieser Karte. Was nur als Modell da ist, steht ohne Feld.
  // Mehrere Modelle einer Kachel stehen in einem Punkt: Beschlossen wird an der Kachel.
  const waechter = [];
  (Array.isArray(o.waechter) ? o.waechter : []).forEach(t => {
    const k = kacheln.find(x => x.id === t.kachelId);
    const teil = { name: t.art === 'modell' ? t.name : '', modell: t.art === 'modell' ? t.id : '', texte: t.funde.map(f => f.text) };
    const da = k && waechter.find(x => x.kachel && x.id === k.id);
    if (da) da.teile.push(teil);
    else waechter.push(k ? Object.assign(punkt(k), { kachel: true, teile: [teil] })
      : { id: t.id, nr: '', name: t.name, kette: '', beschluss: null, kachel: false, teile: [teil] });
  });

  const ruhen = prozesse.filter(k => !pzIstFokus(k) && pzStatus(k) === 'identifiziert').length;

  const aenderungen = (daten && Array.isArray(daten.historie) ? daten.historie : [])
    .filter(h => h && (!h.werk || h.werk === werk) && String(h.datum || '').slice(0, 10) >= seit)
    .slice().reverse().slice(0, 40)
    .map(h => ({ datum: String(h.datum || '').slice(0, 10), name: String(h.name || ''), was: String(h.was || '') }));

  return {
    werk, stand: _pbmTag(heute), seit, letzte, sitzungen,
    zahlen: { prozesse: prozesse.length, fokus: fokus.length, ruhen, ketten: ketten.length,
      kettenMitKpi: ketten.length - kettenOhneKpi.length,
      geltungOffen: prozesse.filter(offenGeltung).length },
    fokus, faellig, kettenOhneKpi, geltung, geltungOhneKette, angefangen, waechter, aenderungen,
  };
}

const PBM_STUFE = { ueberfaellig: 'überfällig', fehlt: 'Termin fehlt', bald: 'bald fällig' };

/**
 * Die Druckfassung. o: { kopf, schrift: [woff2-Adressen], werkLabel, entwurf: { 'abschnitt:id': Text } }
 * Ohne Entwurf steht unter jedem Punkt eine leere Zeile für den Beschluss.
 */
function pbmDruckHtml(m, o) {
  const opt = o || {};
  const e = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const entwurf = opt.entwurf || {};
  const schrift = (Array.isArray(opt.schrift) ? opt.schrift : []).map(u =>
    `@font-face { font-family: 'Exo'; src: url('${e(u)}') format('woff2'); font-weight: 100 900; }`).join('\n');
  const zeile = (abschnitt, x, unter) => `<li><b>${x.nr ? e(x.nr) + ' ' : ''}${e(x.name)}</b>${x.kette ? ` <span class="klein">${e(x.kette)}</span>` : ''}
      ${unter ? `<div>${unter}</div>` : ''}
      ${x.beschluss ? `<div class="klein">Zuletzt beschlossen am ${e(_pbmDatum(x.beschluss.datum))}: ${e(x.beschluss.text)}</div>` : ''}
      ${x.kachel === false ? '' : `<div class="beschluss">Beschluss: ${entwurf[abschnitt + ':' + x.id] ? e(entwurf[abschnitt + ':' + x.id]) : ''}</div>`}</li>`;
  const z = m.zahlen;
  let nr = 4;   // Die Abschnitte danach stehen nur da, wenn sie etwas enthalten.
  return `<!doctype html><html lang="de"><head><meta charset="utf-8">
<title>Board-Mappe ${e(opt.werkLabel || m.werk)} (${e(_pbmDatum(m.stand))})</title>
<style>
${schrift}
@page { size: A4; margin: 15mm 14mm 16mm 14mm; }
* { box-sizing: border-box; }
body { font-family: Exo, 'Segoe UI', Arial, sans-serif; color: #424241; font-size: 10pt; line-height: 1.45; margin: 24px; }
@media print { body { margin: 0; } .noprint { display: none; } li { break-inside: avoid; } h2 { break-after: avoid; } }
.titel { background: #1A2644; color: #fff; padding: 14px 16px 12px; border-bottom: 4px solid #F08300; margin: 10px 0 12px; }
.titel .ueber { color: #99B7CD; font-size: 8.5pt; letter-spacing: .08em; text-transform: uppercase; }
.titel h1 { margin: 2px 0 3px; font-size: 19pt; line-height: 1.2; }
.titel .unter { color: #99B7CD; font-size: 9pt; }
h2 { color: #1A2644; font-size: 12.5pt; margin: 16px 0 6px; padding-bottom: 3px; border-bottom: 1.5px solid #99B7CD; }
.klein { font-size: 8pt; color: #6b7280; }
.offen { color: #b45309; }
ol { margin: 4px 0 0; padding-left: 18px; } li { margin: 0 0 9px; }
.beschluss { margin-top: 3px; border-bottom: 1px solid #99B7CD; min-height: 16pt; padding-bottom: 2px; }
.zahlen { display: flex; gap: 6px; margin: 0 0 10px; }
.zahlen div { flex: 1; border: 1px solid #DCE3EC; border-top: 3px solid #17509E; padding: 6px 8px; font-size: 8pt; }
.zahlen b { display: block; font-size: 15pt; color: #1A2644; }
</style></head><body>
<div class="noprint"><button onclick="window.print()" style="padding:8px 16px;font-size:13px;cursor:pointer">🖨 Drucken / als PDF speichern</button></div>
${opt.kopf || ''}
<div class="titel"><div class="ueber">Sitzung des Prozess-Boards · Intern</div>
  <h1>Board-Mappe ${e(opt.werkLabel || m.werk)}</h1>
  <div class="unter">Stand ${e(_pbmDatum(m.stand))} · Änderungen seit ${e(_pbmDatum(m.seit))}${m.letzte ? ` · letzte Sitzung ${e(_pbmDatum(m.letzte))}` : ' · erste Sitzung'}</div></div>
<div class="zahlen">
  <div><b>${z.fokus}</b>Prozesse im Fokus</div>
  <div><b>${z.ruhen}</b>ruhen (identifiziert, nicht im Fokus)</div>
  <div><b>${z.kettenMitKpi}/${z.ketten}</b>Ketten mit Kennzahl</div>
  <div><b>${z.geltungOffen}</b>Prozesse mit offenem Geltungsbereich</div>
</div>
<h2>1. Fokus</h2>
${m.fokus.length ? `<ol>${m.fokus.map(x => zeile('fokus', x, x.offen.length
    ? `<span class="offen">${e(x.offen.map(y => y.text).join(' · '))}</span>` : 'Nichts offen.')).join('')}</ol>`
  : `<p>Noch kein Prozess im Fokus. Zu beschließen: ${PBM_FOKUS_EMPFOHLEN[0]} bis ${PBM_FOKUS_EMPFOHLEN[1]} Prozesse, ${e(PZ_FOKUS_WAS)}.</p><div class="beschluss">Beschluss:</div>`}
<h2>2. Überprüfungen</h2>
${m.faellig.length ? `<ol>${m.faellig.map(x => zeile('faellig', x,
    `<span class="offen">${e(PBM_STUFE[x.stufe])}</span>${x.datum ? ` (Termin ${e(_pbmDatum(x.datum))})` : ''}`)).join('')}</ol>` : '<p>Nichts fällig.</p>'}
<h2>3. Kennzahl je Kette</h2>
${m.kettenOhneKpi.length ? `<p class="klein">Eine Kennzahl je Kette genügt, etwa die Durchlaufzeit vom ersten bis zum letzten Schritt.</p>
<ol>${m.kettenOhneKpi.map(x => zeile('kpi', x, `${x.prozesse} Prozess${x.prozesse === 1 ? '' : 'e'}, noch ohne Kennzahl`)).join('')}</ol>` : '<p>Jede Kette hat eine Kennzahl.</p>'}
<h2>4. Geltungsbereich</h2>
${m.geltung.length || m.geltungOhneKette ? `<ol>${m.geltung.map(x => `<li><b>${x.nr ? e(x.nr) + ' ' : ''}${e(x.name)}</b>: ${x.offen} von ${x.gesamt} Prozessen offen</li>`).join('')}${
    m.geltungOhneKette ? `<li>Ohne Kette: ${m.geltungOhneKette} Prozess${m.geltungOhneKette === 1 ? '' : 'e'} offen</li>` : ''}</ol>` : '<p>Überall festgelegt.</p>'}
${m.angefangen.length ? `<h2>${++nr}. Standardisierung angefangen</h2>
<ol>${m.angefangen.map(x => zeile('standard', x, `${x.gesetzt} von 7 Bausteinen entschieden`)).join('')}</ol>` : ''}
${m.waechter.length ? `<h2>${++nr}. Vom Optimierungswächter gemeldet</h2>
<ol>${m.waechter.map(x => zeile('waechter', x, x.teile.map(t => `${t.name && x.kachel ? e(t.name) + ': ' : ''}<span class="offen">${e(t.texte.join(' · '))}</span>`).join('<br>'))).join('')}</ol>` : ''}
<h2>${++nr}. Seit ${e(_pbmDatum(m.seit))} geändert</h2>
${m.aenderungen.length ? `<ol>${m.aenderungen.map(x => `<li><span class="klein">${e(_pbmDatum(x.datum))}${x.name ? ' · ' + e(x.name) : ''}</span><br>${e(x.was)}</li>`).join('')}</ol>` : '<p>Keine Änderungen.</p>'}
<p class="klein" style="margin-top:14px">Erzeugt aus der Prozesslandkarte des RMS. Beschlüsse werden an der Kachel des Prozesses gespeichert.</p>
</body></html>`;
}

/* ── Im RMS ─────────────────────────────────────────────────────────── */

let _pbmSeit = '';       // gewählter Beginn der Änderungen, '' = letzte Sitzung
let _pbmEntwurf = {};    // 'abschnitt:id' → Text, bleibt beim Hin und Her erhalten

function _pbmBereit() {
  return typeof _lkDaten !== 'undefined' && !!_lkDaten && typeof _lkWerk !== 'undefined'
    && typeof pzFokusOffen === 'function' && (typeof lkNurAdmin !== 'function' || lkNurAdmin());
}

/** Was der Optimierungswächter zu dieser Karte meldet, gerechnet aus dem, was geladen ist. */
function _pbmWaechter() {
  return (typeof owTreffer === 'function' && typeof owFuerMappe === 'function') ? owFuerMappe(owTreffer(), _lkWerk) : [];
}

/** Die Zahlen der Modelle nachladen, falls sie noch fehlen. Danach zeichnet sich die Mappe einmal neu. */
let _pbmModelleGeladen = false;
function _pbmModelleLaden() {
  if (_pbmModelleGeladen || typeof owOffeneModelle !== 'function' || typeof procEintraegeLaden !== 'function') return;
  _pbmModelleGeladen = true;
  if (typeof _processes === 'undefined' || !_processes || !owOffeneModelle()) return;
  procEintraegeLaden(_processes).then(() => { if (document.querySelector('.pbm')) pbmOeffnen(); }).catch(() => {});
}

/** Die Mappe öffnen. */
function pbmOeffnen() {
  if (!_pbmBereit()) return;
  _pbmModelleLaden();
  const m = pbmDaten(_lkDaten, _lkWerk, { seit: _pbmSeit || undefined, waechter: _pbmWaechter() });
  let nr = 4;   // Die Abschnitte danach stehen nur da, wenn sie etwas enthalten.
  const schreiben = typeof lkDarfSchreiben === 'function' && lkDarfSchreiben();
  const feld = (abschnitt, x) => {
    const key = abschnitt + ':' + x.id;
    return `<input type="text" class="pbm-beschluss" maxlength="500" value="${esc(_pbmEntwurf[key] || '')}"${schreiben ? '' : ' disabled'}
      aria-label="Beschluss zu ${esc(x.name)}" placeholder="Beschluss" oninput="pbmEntwurf(${jsArg(key)},this.value)">`;
  };
  const kopf = (x) => `<a href="#" onclick="closeModal();lkKachelOeffnen(${jsArg(x.id)});return false">${x.nr ? `<span class="lk-unter-nr">${esc(x.nr)}</span> ` : ''}${esc(x.name)}</a>${
    x.kette ? ` <span class="field-hint">${esc(x.kette)}</span>` : ''}`;
  const zuletzt = (x) => x.beschluss ? `<div class="field-hint">Zuletzt beschlossen am ${esc(_pbmDatum(x.beschluss.datum))}: ${esc(x.beschluss.text)}</div>` : '';
  const punkt = (abschnitt, x, unter) => `<li class="pbm-punkt"><div>${kopf(x)}</div>${unter ? `<div>${unter}</div>` : ''}${zuletzt(x)}${feld(abschnitt, x)}</li>`;
  // Der Wächter meldet auch Modelle ohne Kachel: Sie öffnen sich im Modell, ein Beschluss hätte keinen Platz.
  const gemeldet = (x) => {
    const teile = x.teile.map(t => `<div>${t.modell ? `<button class="btn btn-ghost btn-sm" onclick="closeModal();openProcessAnsicht(${jsArg(t.modell)})" title="Modell öffnen">🔀 ${esc(t.name)}</button> ` : ''}${
      t.texte.map(f => `<span class="pbm-offen">${esc(f)}</span>`).join(' ')}</div>`).join('');
    return x.kachel ? punkt('waechter', x, teile) : `<li class="pbm-punkt">${teile}</li>`;
  };
  const z = m.zahlen;
  const kz = (zahl, text, warn) => `<div class="pm-kpi"${warn ? ' style="border-color:#fca5a5"' : ''}><b${warn ? ' style="color:#b91c1c"' : ''}>${zahl}</b>${text}</div>`;
  const [vonN, bisN] = PBM_FOKUS_EMPFOHLEN;
  openModal(`
    <div class="modal-header">
      <h3>🗂 Board-Mappe: ${esc(typeof lkWerkLabel === 'function' ? lkWerkLabel(_lkWerk) : _lkWerk)}</h3>
      <button class="modal-close" onclick="closeModal()">×</button>
    </div>
    <div class="modal-body pbm">
      <p class="field-hint" style="margin:0 0 8px">Was in der Sitzung des Prozess-Boards zu entscheiden ist. Beschlüsse werden an der Kachel gespeichert.
        ${m.letzte ? `Letzte Sitzung am ${esc(_pbmDatum(m.letzte))}.` : 'Noch keine Sitzung vermerkt.'}
        Was nur identifiziert und nicht im Fokus ist, ruht und wird hier nur gezählt.</p>
      <div class="pm-kpis">
        ${kz(z.fokus, 'im Fokus', !z.fokus)}
        ${kz(z.ruhen, 'ruhen')}
        ${kz(`${z.kettenMitKpi}/${z.ketten}`, 'Ketten mit Kennzahl', z.kettenMitKpi < z.ketten)}
        ${kz(z.geltungOffen, 'Geltungsbereich offen', z.geltungOffen > 0)}
      </div>

      <h4 class="pbm-h">1. Fokus <span class="field-hint">(${vonN} bis ${bisN} Prozesse, ${esc(PZ_FOKUS_WAS)})</span>
        ${schreiben ? '<button class="btn btn-outline btn-sm" onclick="pbmFokusDialog()">★ Fokus wählen</button>' : ''}</h4>
      ${m.fokus.length ? `<ol class="pbm-liste">${m.fokus.map(x => punkt('fokus', x, x.offen.length
          ? x.offen.map(y => `<span class="pbm-offen">${esc(y.text)}</span>`).join('') : '<span class="field-hint">Nichts offen.</span>')).join('')}</ol>`
        : '<p class="field-hint">Noch kein Prozess im Fokus. Mit „Fokus wählen“ legt das Board ihn fest (Priorität hoch).</p>'}

      <h4 class="pbm-h">2. Überprüfungen</h4>
      ${m.faellig.length ? `<ol class="pbm-liste">${m.faellig.map(x => punkt('faellig', x,
          `<span class="pbm-offen">${esc(PBM_STUFE[x.stufe])}</span>${x.datum ? ` <span class="field-hint">Termin ${esc(_pbmDatum(x.datum))}</span>` : ''}`)).join('')}</ol>`
        : '<p class="field-hint">Nichts fällig.</p>'}

      <h4 class="pbm-h">3. Kennzahl je Kette <span class="field-hint">(eine je Kette genügt, etwa die Durchlaufzeit)</span></h4>
      ${m.kettenOhneKpi.length ? `<ol class="pbm-liste">${m.kettenOhneKpi.map(x => punkt('kpi', x,
          `<span class="field-hint">${x.prozesse} Prozess${x.prozesse === 1 ? '' : 'e'}, noch ohne Kennzahl</span>`)).join('')}</ol>`
        : '<p class="field-hint">Jede Kette hat eine Kennzahl.</p>'}

      <h4 class="pbm-h">4. Geltungsbereich</h4>
      ${m.geltung.length || m.geltungOhneKette ? `<ol class="pbm-liste">${m.geltung.map(x => `<li class="pbm-punkt pbm-zeile">
          <span style="flex:1">${x.nr ? `<span class="lk-unter-nr">${esc(x.nr)}</span> ` : ''}${esc(x.name)}: <b>${x.offen}</b> von ${x.gesamt} Prozessen offen</span>
          ${schreiben ? `<button class="btn btn-ghost btn-sm" onclick="lkKetteGeltungDialog(${jsArg(x.id)})">Festlegen</button>` : ''}</li>`).join('')}${
          m.geltungOhneKette ? `<li class="pbm-punkt">Ohne Kette: ${m.geltungOhneKette} Prozess${m.geltungOhneKette === 1 ? '' : 'e'} offen</li>` : ''}</ol>`
        : '<p class="field-hint">Überall festgelegt.</p>'}

      ${m.angefangen.length ? `<h4 class="pbm-h">${++nr}. Standardisierung angefangen</h4>
      <ol class="pbm-liste">${m.angefangen.map(x => punkt('standard', x, `<span class="field-hint">${x.gesetzt} von 7 Bausteinen entschieden</span>`)).join('')}</ol>` : ''}

      ${m.waechter.length ? `<h4 class="pbm-h">${++nr}. Vom Optimierungswächter gemeldet <span class="field-hint">(die ${m.waechter.length} auffälligsten Prozesse)</span></h4>
      <ol class="pbm-liste">${m.waechter.map(gemeldet).join('')}</ol>` : ''}

      <h4 class="pbm-h">${++nr}. Seit
        <input type="date" value="${esc(m.seit)}" onchange="pbmSeit(this.value)" aria-label="Änderungen seit" style="width:auto;display:inline-block">
        geändert</h4>
      ${m.aenderungen.length ? `<ul class="pbm-aenderungen">${m.aenderungen.map(x => `<li><span class="field-hint">${esc(_pbmDatum(x.datum))}${x.name ? ' · ' + esc(x.name) : ''}</span> ${esc(x.was)}</li>`).join('')}</ul>`
        : '<p class="field-hint">Keine Änderungen.</p>'}
    </div>
    <div class="modal-footer">
      <button class="btn btn-outline" onclick="pbmDrucken()">🖨 Drucken</button>
      <span style="flex:1"></span>
      <button class="btn btn-ghost" onclick="closeModal()">Schließen</button>
      ${schreiben ? '<button class="btn btn-primary" onclick="pbmSpeichern()" title="Die Beschlüsse an den Kacheln speichern und die Sitzung mit dem heutigen Datum vermerken">Sitzung speichern</button>' : ''}
    </div>`, true, { label: 'Board-Mappe' });
}

function pbmEntwurf(key, text) { _pbmEntwurf[key] = String(text || ''); }
function pbmSeit(wert) { _pbmSeit = /^\d{4}-\d{2}-\d{2}$/.test(String(wert || '')) ? String(wert) : ''; pbmOeffnen(); }

/** Druckfassung in einem eigenen Fenster, mit den Beschlüssen, die schon eingetragen sind. */
function pbmDrucken() {
  if (!_pbmBereit()) return;
  const w = window.open('', '_blank');
  if (!w) { if (typeof toast === 'function') toast('Bitte Pop-ups für diese Seite erlauben.', 'error'); return; }
  const m = pbmDaten(_lkDaten, _lkWerk, { seit: _pbmSeit || undefined, waechter: _pbmWaechter() });
  w.document.open();
  w.document.write(pbmDruckHtml(m, {
    kopf: typeof druckKopf === 'function' ? druckKopf('Prozessmanagement') : '',
    schrift: typeof rmsAssetUrl === 'function' ? [rmsAssetUrl('fonts/exo-latin.woff2')] : [],
    werkLabel: typeof lkWerkLabel === 'function' ? lkWerkLabel(_lkWerk) : _lkWerk,
    entwurf: _pbmEntwurf,
  }));
  w.document.close();
}

/**
 * Beschlüsse aus dem Entwurf an die Kacheln schreiben und die Sitzung vermerken.
 * Rein bis auf die Daten: gibt die Zahl der Beschlüsse zurück. Tag als JJJJ-MM-TT.
 */
function pbmBeschluesseUebernehmen(karte, entwurf, tag, von) {
  const kacheln = Array.isArray(karte.kacheln) ? karte.kacheln : [];
  let n = 0;
  Object.keys(entwurf || {}).forEach(key => {
    const text = String(entwurf[key] || '').replace(/\s+/g, ' ').trim().slice(0, 500);
    if (!text) return;
    const id = key.slice(key.indexOf(':') + 1);
    const k = kacheln.find(x => x.id === id);
    if (!k) return;
    if (!Array.isArray(k.beschluesse)) k.beschluesse = [];
    k.beschluesse.push({ datum: tag, text, von: String(von || '') });
    if (k.beschluesse.length > 20) k.beschluesse = k.beschluesse.slice(-20);
    n++;
  });
  if (!karte.board || typeof karte.board !== 'object') karte.board = {};
  if (!Array.isArray(karte.board.sitzungen)) karte.board.sitzungen = [];
  if (!karte.board.sitzungen.includes(tag)) karte.board.sitzungen.push(tag);
  return n;
}

async function pbmSpeichern() {
  if (!_pbmBereit() || typeof lkDarfSchreiben !== 'function' || !lkDarfSchreiben()) return;
  const tag = _pbmTag(new Date());
  const u = (typeof State !== 'undefined' && State.user) ? State.user : {};
  const n = pbmBeschluesseUebernehmen(lkKarte(), _pbmEntwurf, tag, u.upn || u.name || '');
  const ok = await lkSpeichern(`Sitzung gespeichert, ${n} Beschluss${n === 1 ? '' : 'e'} ✓`,
    `Sitzung des Prozess-Boards am ${_pbmDatum(tag)}: ${n} Beschluss${n === 1 ? '' : 'e'} an den Kacheln`);
  if (!ok) return;
  _pbmEntwurf = {};
  _pbmSeit = '';
  pbmOeffnen();
}

/* ── Fokus wählen ────────────────────────────────────────────────────── */

/** Prozesse dieser Karte nach Kette, zum Ankreuzen. */
function pbmFokusDialog() {
  if (!_pbmBereit() || typeof lkDarfSchreiben !== 'function' || !lkDarfSchreiben()) return;
  const kacheln = lkKacheln();
  const gesehen = new Set();
  const gruppen = kacheln.filter(lkIstKette).map(kt => {
    const ps = lkKettenProzesse(kt).filter(p => !gesehen.has(p.id));
    ps.forEach(p => gesehen.add(p.id));
    return { titel: kt.name, ps };
  }).filter(g => g.ps.length);
  const rest = kacheln.filter(k => lkIstProzess(k) && !gesehen.has(k.id));
  if (rest.length) gruppen.push({ titel: gruppen.length ? 'Ohne Kette' : 'Prozesse', ps: rest });
  const n = kacheln.filter(k => lkIstProzess(k) && pzIstFokus(k)).length;
  const [vonN, bisN] = PBM_FOKUS_EMPFOHLEN;
  openModal(`
    <div class="modal-header">
      <h3>★ Fokus wählen</h3>
      <button class="modal-close" onclick="pbmOeffnen()">×</button>
    </div>
    <div class="modal-body">
      <p class="field-hint" style="margin:0 0 10px">Angekreuzt heißt Priorität hoch. Empfohlen sind ${vonN} bis ${bisN} Prozesse, ${esc(PZ_FOKUS_WAS)}.
        Wer herausfällt, ist danach nicht mehr priorisiert.</p>
      ${gruppen.map(g => `<details class="pbm-gruppe"${g.ps.some(pzIstFokus) ? ' open' : ''}><summary><b>${esc(g.titel)}</b>
          <span class="field-hint">${g.ps.length} Prozess${g.ps.length === 1 ? '' : 'e'}${g.ps.some(pzIstFokus) ? `, ${g.ps.filter(pzIstFokus).length} im Fokus` : ''}</span></summary>
        ${g.ps.map(p => `<label class="ack-check"><input type="checkbox" class="pbm-fokus" value="${esc(p.id)}"${pzIstFokus(p) ? ' checked' : ''} onchange="pbmFokusZaehlen()">
          <span>${pzNrText(p) ? `<span class="lk-unter-nr">${esc(pzNrText(p))}</span> ` : ''}${esc(p.name)}</span></label>`).join('')}</details>`).join('')}
    </div>
    <div class="modal-footer">
      <span id="pbm-fokus-zahl" class="field-hint" style="flex:1">${n} gewählt</span>
      <button class="btn btn-outline" onclick="pbmOeffnen()">Abbrechen</button>
      <button class="btn btn-primary" onclick="pbmFokusSpeichern()">Speichern</button>
    </div>`, true, { label: 'Fokus wählen' });
}

function pbmFokusZaehlen() {
  const n = document.querySelectorAll('.pbm-fokus:checked').length;
  const el = document.getElementById('pbm-fokus-zahl');
  const [, bisN] = PBM_FOKUS_EMPFOHLEN;
  if (el) el.textContent = `${n} gewählt${n > bisN ? `, mehr als ${bisN} ist eher eine Liste als ein Fokus` : ''}`;
}

/** Fokus setzen: angekreuzt → Priorität hoch, herausgenommen → nicht priorisiert. → { neu, raus } */
function pbmFokusSetzen(kacheln, ids) {
  const neu = [], raus = [];
  (kacheln || []).filter(pzIstAblauf).forEach(k => {
    const war = pzIstFokus(k), wird = ids.has(k.id);
    if (wird && !war) { k.prioritaet = PZ_FOKUS_PRIO; neu.push(k.name); }
    if (!wird && war) { delete k.prioritaet; raus.push(k.name); }
  });
  return { neu, raus };
}

async function pbmFokusSpeichern() {
  if (!_pbmBereit() || typeof lkDarfSchreiben !== 'function' || !lkDarfSchreiben()) return;
  const ids = new Set(/** @type {HTMLInputElement[]} */ ([...document.querySelectorAll('.pbm-fokus:checked')]).map(x => x.value));
  const { neu, raus } = pbmFokusSetzen(lkKacheln(), ids);
  if (neu.length || raus.length) {
    const ok = await lkSpeichern('Fokus gespeichert ✓',
      `Fokus des Prozess-Boards: ${[neu.length ? 'neu ' + neu.join(', ') : '', raus.length ? 'heraus ' + raus.join(', ') : ''].filter(Boolean).join('; ')}`);
    if (!ok) return;
  }
  pbmOeffnen();
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { pbmDaten, pbmDruckHtml, pbmBeschluesseUebernehmen, pbmFokusSetzen, PBM_FOKUS_EMPFOHLEN };
}
