'use strict';

/**
 * Optimierungswächter – Ansicht „🔎 Wächter" im Reiter Prozesse
 * =============================================================
 * Er sieht alle Prozesse der Landkarten und ihre Modelle durch und meldet, wo sich das
 * Hinsehen lohnt:
 *
 *   Fokus       was den Prozessen im Fokus des Boards noch fehlt
 *   Ablauf      viele Übergaben, kaum Automatik, Handgriffe ohne System, lose Elemente
 *   Kennzahl    nicht gemessen, Ziel offen oder verfehlt, Messung zu alt
 *   Termin      Überprüfung überfällig oder ohne Termin, Stillstand in einer Phase
 *
 * Gerechnet wird bei jedem Öffnen aus den Angaben, die ohnehin da sind: Landkarte, Angaben
 * am Modell und die Zahlen des Ablaufs im gemeinsamen Index (procAblaufZahlen). Es gibt
 * keine Mails und keine eigene Liste. Was der Wächter meldet, ist ein Hinweis; ob sich etwas
 * ändert, entscheidet das SOLL-Konzept am Modell (js/sollkonzept.js).
 *
 * owPruefen und seine Helfer sind rein (getestet ohne Browser).
 */

/** Ab wann der Wächter etwas meldet. Gesetzt am 18.12.2026 nach dem Bestand von 107 Modellen. */
const OW_SCHWELLEN = { uebergaben: 6, aufgabenMin: 5, automatikUnter: 10, tage: 92 };

const OW_GRUPPEN = [
  { key: 'fokus',    symbol: '★',  label: 'Fokus',               text: 'Was den Prozessen im Fokus noch fehlt' },
  { key: 'ablauf',   symbol: '🔀', label: 'Ablauf',              text: 'Übergaben, Automatik, Handgriffe und lose Elemente im IST-Modell' },
  { key: 'kennzahl', symbol: '📊', label: 'Kennzahlen',          text: 'Nicht gemessen, Ziel offen oder verfehlt, Messung älter als drei Monate' },
  { key: 'termin',   symbol: '⏰', label: 'Termine, Stillstand', text: 'Überprüfung überfällig oder ohne Termin, seit drei Monaten ohne Änderung in einer Phase' },
];

/** Phasen, in denen ein Prozess bearbeitet wird: Hier fällt Stillstand auf. */
const OW_IN_ARBEIT = ['analyse', 'soll', 'poc', 'freigegeben'];

const _owMehr = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`;

/** Befunde am Ablauf. z: { a, s, h, u, n } aus procAblaufZahlen, null = unbekannt. */
function owAblaufFunde(z) {
  if (!z) return [];
  const S = OW_SCHWELLEN, out = [];
  const f = (text, gewicht) => out.push({ gruppe: 'ablauf', gewicht, ziel: 'ansicht', text });
  if (z.n) f(`${_owMehr(z.n, 'Element ist', 'Elemente sind')} nicht verbunden`, 3);
  if (z.u >= S.uebergaben) f(`${z.u} Übergaben zwischen Rollen`, 2);
  if (z.h) f(`${_owMehr(z.h, 'Handgriff', 'Handgriffe')} ohne System, ohne Nachweis`, 2);
  if (z.a >= S.aufgabenMin && 100 * z.s / z.a < S.automatikUnter) f(z.s ? `Nur ${z.s} von ${z.a} Aufgaben automatisch` : `Keine von ${z.a} Aufgaben läuft automatisch`, 1);
  return out;
}

/** Befunde an den Kennzahlen einer Liste (pzKpiNormal). */
function owKennzahlFunde(liste, heute) {
  const out = [];
  (liste || []).forEach(k => {
    const f = (text, gewicht) => out.push({ gruppe: 'kennzahl', gewicht, ziel: 'kennzahl', text });
    const tage = pzTageBis(k.stand, heute);
    if (!k.ziel) f(`Zielwert offen: ${k.name}`, 2);
    if (!k.ist) { f(`Noch nicht gemessen: ${k.name}`, 2); return; }
    if (pzKpiBewertung(k) === 'verfehlt') f(`Ziel verfehlt: ${pzKpiText(k)}`, 4);
    if (tage === null) f(`Messung ohne Datum: ${k.name}`, 1);
    else if (-tage > OW_SCHWELLEN.tage) f(`Messung älter als drei Monate: ${k.name} (${k.stand.split('-').reverse().join('.')})`, 2);
  });
  return out;
}

/** Befunde an Terminen. geaendert: letzter bekannter Stand des Prozesses (ISO), leer = unbekannt. */
function owTerminFunde(e, geaendert, heute) {
  const out = [], p = e.pruefung || {};
  const f = (text, gewicht, ziel, still) => out.push({ gruppe: 'termin', gewicht, ziel: ziel || 'termin', text, still: !!still });
  if (!p.ueber && p.stufe === 'ueberfaellig') f(`Überprüfung seit ${_owMehr(-p.tage, 'Tag', 'Tagen')} überfällig`, 3);
  if (!p.ueber && p.stufe === 'fehlt') f('Überprüfungstermin fehlt', 2);
  if (e.status === 'poc' && pzPocLuecken('poc', e.poc, heute).some(t => /Ende/.test(t))) f('Ende des POC überschritten, Ergebnis offen', 3, 'pocErgebnis', true);
  const tage = pzTageBis(String(geaendert || '').slice(0, 10), heute);
  if (OW_IN_ARBEIT.includes(e.status) && tage !== null && -tage > OW_SCHWELLEN.tage) {
    f(`Seit ${-tage} Tagen ohne Änderung in der Phase „${pzStatusInfo(e.status).label.replace(/^Umsetzung: /, '')}"`, 2, 'ansicht', true);
  }
  return out;
}

/** Was einem Prozess im Fokus fehlt. Termine stehen in ihrer eigenen Gruppe. */
function owFokusFunde(e, kette) {
  if (!pzIstFokus(e)) return [];
  const out = [], f = (text, ziel) => out.push({ gruppe: 'fokus', gewicht: 3, ziel, text });
  const kachel = e.art === 'modell' ? (e.host ? e.host.kachel : null) : e.kachel;
  const bi = pzBausteineInfo(e.standard.key);
  if (!(bi && bi.vollstaendig)) f(bi ? `Standardisierung: ${bi.gesetzt} von ${PZ_BAUSTEINE.length} Bausteinen entschieden` : 'Standardisierung offen', 'kachel');
  if (kachel && Array.isArray(kachel.offen) && kachel.offen.includes('geltung')) f('Geltungsbereich offen', 'kachel');
  if (!e.eigner.upn) f('Prozesseigner offen', 'eigner');
  if (e.art !== 'modell') f('Ablauf noch nicht modelliert', 'modell');
  if (!e.kennzahlen.liste.length && !(kette && pzKpiNormal(kette.kennzahlen).length)) f('Kennzahl offen, weder am Prozess noch an der Kette', 'kennzahl');
  return out;
}

const _owGewicht = (funde) => funde.reduce((s, f) => s + f.gewicht, 0);

/**
 * Alle Prozesse prüfen.
 * opt: { heute, ablaufVon(id) → Zahlen, geaendertVon(id) → ISO, ketteVon(werk, kachelId) → Kette,
 *        ketten: [{ werk, kachel }] }
 * → [{ art, id, werk, name, kachelId, kachelWerk, fokus, rms, konzept, funde, gewicht }], das Dringendste zuerst.
 * Was an der Kachel steht (Standardisierung, Geltung, Eigner, Kennzahlen), meldet er einmal an
 * der Kachel und nicht an jedem ihrer Modelle. Abgelöste IST-Modelle (EOL) bleiben außen vor:
 * An ihnen ändert niemand mehr etwas.
 */
function owPruefen(eintraege, opt) {
  const o = opt || {}, heute = o.heute || new Date();
  const ruf = (fn, ...a) => (typeof fn === 'function' ? fn(...a) : null);
  const out = [], anKachel = new Map();   // Werk:Kachel → { host, kette, funde, fokus, rms }
  (eintraege || []).filter(e => e.status !== 'eol').forEach(e => {
    const modell = e.art === 'modell', id = e.kachel.id;
    const host = modell ? e.host : { werk: e.werk, kachel: e.kachel };
    const kette = host ? ruf(o.ketteVon, host.werk, host.kachel.id) : null;
    // Geerbte Ziele der Konzernkachel sind eine Vorgabe: Gemessen wird im Werk.
    const vonKachel = modell && !!host && e.kennzahlen.geerbt && pzKpiNormal(host.kachel.kennzahlen).length > 0;
    const geaendert = modell ? ruf(o.geaendertVon, id) : e.kachel.statusSeit;
    const rms = /\(RMS\)/.test(String(e.kachel.name || ''));
    const kennzahlen = e.kennzahlen.geerbt && !vonKachel ? [] : owKennzahlFunde(e.kennzahlen.liste, heute);
    const fokus = owFokusFunde(e, kette);
    if (modell && host) {
      const key = host.werk + ':' + host.kachel.id;
      const k = anKachel.get(key) || { host, kette, funde: [], fokus: false, rms: true };
      fokus.concat(vonKachel ? kennzahlen : []).forEach(f => { if (!k.funde.some(x => x.text === f.text)) k.funde.push(f); });
      k.fokus = k.fokus || pzIstFokus(e);
      k.rms = k.rms && rms;
      anKachel.set(key, k);
    }
    const funde = (modell && host ? [] : fokus)
      .concat(modell ? owAblaufFunde(ruf(o.ablaufVon, id)) : [])
      .concat(vonKachel ? [] : kennzahlen)
      .concat(owTerminFunde(e, geaendert, heute));
    if (!funde.length) return;
    out.push({ art: e.art, id, werk: e.werk, name: String(e.kachel.name || ''), status: e.status,
      nr: host ? pzNrText(host.kachel) : '', kachelId: host ? host.kachel.id : '', kachelWerk: host ? host.werk : '',
      kette: kette ? String(kette.name || '') : '', fokus: pzIstFokus(e), rms,
      konzept: modell && pzKonzeptOffen(e.konzept), funde, gewicht: _owGewicht(funde) });
  });
  anKachel.forEach(({ host, kette, funde, fokus, rms }) => {
    if (funde.length) out.push({ art: 'kachel', id: host.kachel.id, werk: host.werk, name: String(host.kachel.name || ''), status: '', nr: pzNrText(host.kachel),
      kachelId: host.kachel.id, kachelWerk: host.werk, kette: kette ? String(kette.name || '') : '', fokus, rms, konzept: false, funde, gewicht: _owGewicht(funde) });
  });
  (o.ketten || []).forEach(({ werk, kachel }) => {
    const funde = owKennzahlFunde(pzKpiNormal(kachel.kennzahlen), heute);
    if (funde.length) out.push({ art: 'kette', id: kachel.id, werk, name: String(kachel.name || ''), status: '', nr: pzNrText(kachel), kachelId: kachel.id,
      kachelWerk: werk, kette: '', fokus: false, rms: false, konzept: false, funde, gewicht: _owGewicht(funde) });
  });
  return out.sort((a, b) => (Number(b.fokus) - Number(a.fokus)) || (b.gewicht - a.gewicht) || a.name.localeCompare(b.name, 'de'));
}

/**
 * Für die Board-Mappe einer Karte: Ablauf, Kennzahlen und Stillstand. Fokus und fällige
 * Überprüfungen haben dort eigene Abschnitte.
 */
function owFuerMappe(treffer, werk, hoechstens) {
  return (treffer || []).filter(x => (x.kachelWerk || x.werk) === werk && !x.rms)
    .map(x => { const funde = x.funde.filter(f => f.gruppe === 'ablauf' || f.gruppe === 'kennzahl' || f.still); return Object.assign({}, x, { funde, gewicht: _owGewicht(funde) }); })
    .filter(x => x.funde.length)
    .sort((a, b) => b.gewicht - a.gewicht || a.name.localeCompare(b.name, 'de'))
    .slice(0, hoechstens || 8);
}

/* ── Im RMS ── */

let _owGruppe = '';      // '' = alle, sonst der Schlüssel einer Gruppe
let _owWerk = '';
let _owRms = false;      // auch die Prozesse des RMS selbst
let _owAlle = false;     // mehr als die ersten Karten zeigen
const OW_ZUERST = 24;

/** Die Treffer aus dem, was gerade geladen ist. */
function owTreffer() {
  if (typeof pzEintraege !== 'function' || typeof _lkDaten === 'undefined' || !_lkDaten) return [];
  const werke = (typeof lkWerkeSichtbar === 'function') ? lkWerkeSichtbar() : null;
  const karten = Object.entries(_lkDaten.karten || {}).filter(([w]) => !werke || werke.includes(w));
  const jeWerk = new Map(karten.map(([w, k]) => [w, pzKetten(k.kacheln)]));
  const modelle = (typeof pbModelle === 'function') ? pbModelle() : [];
  return owPruefen(pzEintraege(_lkDaten, werke, undefined, modelle), {
    ablaufVon: (id) => { const e = procEintragVon(procModellVon(id)); return e ? e.z : null; },
    geaendertVon: (id) => { const p = procModellVon(id); return p ? p.modified : ''; },
    ketteVon: (w, id) => { const k = jeWerk.get(w); return k ? (k.ketteVon.get(id) || null) : null; },
    ketten: karten.flatMap(([werk]) => jeWerk.get(werk).ketten.map(kachel => ({ werk, kachel }))),
  });
}

/** Wie viele Modelle noch nicht gelesen sind. */
function owOffeneModelle() {
  const liste = (typeof _processes !== 'undefined' && Array.isArray(_processes)) ? _processes : [];
  return liste.filter(p => { const e = procEintragVon(p); return !e || e.alt; }).length;
}

async function initOptimierungswaechter() {
  const mount = document.getElementById('prozesse-mount');
  if (!mount) return;
  mount.innerHTML = `${prozessModusLeiste('waechter')}<div class="doc-loading">Prozesse werden gelesen …</div>`;
  if (typeof lkDatenLaden === 'function') { try { await lkDatenLaden(); } catch (e) { /* Startbestand reicht */ } }
  if (typeof _processes !== 'undefined' && !_processes) { try { _processes = await spListProcesses(); } catch (e) { /* dann nur die Landkarten */ } }
  const da = () => typeof _prozModus !== 'undefined' && _prozModus === 'waechter' && !!document.querySelector('#prozesse-mount .ow-gruppen, #prozesse-mount .doc-loading');
  if (!da()) return;
  const offen = owOffeneModelle();
  renderOptimierungswaechter();
  if (!offen) return;
  try { await procEintraegeLaden(_processes); } catch (e) { /* gezeigt wird, was da ist */ }
  if (da()) renderOptimierungswaechter();
}

function renderOptimierungswaechter() {
  const mount = document.getElementById('prozesse-mount');
  if (!mount) return;
  const alle = owTreffer(), offen = owOffeneModelle();
  const rms = alle.filter(x => x.rms).length;
  const sicht = alle.filter(x => (_owRms || !x.rms) && (!_owWerk || x.werk === _owWerk || x.kachelWerk === _owWerk));
  const inGruppe = (x, g) => x.funde.some(f => f.gruppe === g);
  const liste = _owGruppe ? sicht.filter(x => inGruppe(x, _owGruppe)) : sicht;
  const zeigen = _owAlle ? liste : liste.slice(0, OW_ZUERST);
  const werke = [...new Set(alle.map(x => x.werk).filter(Boolean))];
  const label = (w) => (typeof lkWerkLabel === 'function') ? lkWerkLabel(w) : w;
  const S = OW_SCHWELLEN;
  mount.innerHTML = `${prozessModusLeiste('waechter')}
    <div class="view-desc" style="margin:0 0 12px">Der Optimierungswächter prüft bei jedem Öffnen alle Prozesse der Landkarten und ihre Modelle.
      <b>${sicht.length} ${sicht.length === 1 ? 'Prozess fällt' : 'Prozesse fallen'} auf.</b>${offen ? ` ${_owMehr(offen, 'Modell wird', 'Modelle werden')} noch gelesen.` : ''}</div>
    <div class="ow-gruppen">${OW_GRUPPEN.map(g => `<button type="button" class="ow-gruppe${_owGruppe === g.key ? ' aktiv' : ''}" aria-pressed="${_owGruppe === g.key}"
        onclick="owGruppe(${jsArg(g.key)})" title="${esc(g.text)}"><b>${sicht.filter(x => inGruppe(x, g.key)).length}</b>${g.symbol} ${esc(g.label)}</button>`).join('')}</div>
    <div class="view-toolbar" style="margin-bottom:10px">
      <select class="ow-wahl" aria-label="Landkarte" onchange="owWerk(this.value)"><option value="">Alle Landkarten und Ablagen</option>${werke.map(w =>
        `<option value="${esc(w)}"${w === _owWerk ? ' selected' : ''}>${esc(label(w))}</option>`).join('')}</select>
      ${rms ? `<label class="ack-check" style="display:inline-flex;font-weight:500"><input type="checkbox"${_owRms ? ' checked' : ''} onchange="owRms(this.checked)"><span>auch die Prozesse des RMS selbst (${rms})</span></label>` : ''}
      ${_owGruppe ? '<button class="btn btn-ghost btn-sm" onclick="owGruppe(\'\')">Alle Gruppen zeigen</button>' : ''}
    </div>
    ${zeigen.length ? `<div class="ow-liste">${zeigen.map(_owKarteHtml).join('')}</div>` : '<p class="field-hint">Hier fällt nichts auf.</p>'}
    ${liste.length > zeigen.length ? `<button class="btn btn-outline btn-sm" style="margin-top:12px" onclick="owAlle()">${liste.length - zeigen.length} weitere zeigen</button>` : ''}
    <details style="margin-top:16px"><summary style="cursor:pointer;font-weight:600">Wann meldet der Wächter etwas?</summary>
      <ul class="field-hint" style="line-height:1.6;margin:8px 0 0;padding-left:18px">
        <li><b>Fokus:</b> Standardisierung, Geltungsbereich, Prozesseigner, Modell oder Kennzahl fehlen an einem Prozess mit Priorität „hoch".</li>
        <li><b>Ablauf:</b> ab ${S.uebergaben} Übergaben zwischen Rollen; weniger als ${S.automatikUnter} Prozent automatisch bei mindestens ${S.aufgabenMin} Aufgaben; jeder Handgriff ohne System; jedes Element, das vom Start aus nicht erreichbar ist.</li>
        <li><b>Kennzahlen:</b> kein Zielwert, kein Messwert, Ziel verfehlt, Messung älter als drei Monate. Auch die Kennzahlen der Ketten zählen.</li>
        <li><b>Termine, Stillstand:</b> Überprüfung überfällig oder ohne Termin, Ende des POC überschritten, seit drei Monaten ohne Änderung in Analyse, Konzept oder Umsetzung.</li>
        <li>Abgelöste IST-Modelle prüft er nicht. Mails verschickt er keine.</li>
      </ul></details>`;
}

function _owKarteHtml(x) {
  const modell = x.art === 'modell', gr = (k) => OW_GRUPPEN.find(g => g.key === k);
  const schreiben = typeof canWriteTab !== 'function' || canWriteTab('prozesse');
  const auf = modell ? `pbModellOeffnen(${jsArg(x.id)})` : `pbOeffnen(${jsArg(x.werk)},${jsArg(x.id)})`;
  const ort = x.werk ? ((typeof lkWerkLabel === 'function') ? lkWerkLabel(x.werk) : x.werk) : 'ohne Ablage';
  const zeile = (f) => {
    const geht = schreiben && x.art !== 'kette' && !!PZ_SCHRITT_ZIELE[f.ziel];
    const klick = geht ? `pbSchrittOeffnen(${jsArg(x.art)},${jsArg(x.werk)},${jsArg(x.id)},${jsArg(f.ziel)},'')` : auf;
    return `<li><span title="${esc(gr(f.gruppe).label)}">${gr(f.gruppe).symbol}</span><a href="#" onclick="event.preventDefault();${klick}" title="${geht ? 'Dorthin, wo es eingetragen wird' : 'Öffnen'}">${esc(f.text)}</a></li>`;
  };
  const anlass = x.funde.some(f => f.gruppe === 'ablauf' || f.gruppe === 'kennzahl');
  const konzept = !modell ? '' : x.konzept
    ? `<button type="button" class="btn btn-outline btn-sm" onclick="skOeffnen(${jsArg(x.id)},'waechter')">📐 SOLL-Konzept in Arbeit</button>`
    : schreiben && anlass ? `<button type="button" class="btn btn-ghost btn-sm" onclick="skOeffnen(${jsArg(x.id)},'waechter')">📐 Konzept schreiben</button>` : '';
  return `<div class="ow-karte${x.fokus ? ' ow-fokus' : ''}">
      <div class="ow-kopf"><a href="#" onclick="event.preventDefault();${auf}">${x.art === 'kette' ? '⛓' : modell ? '🔀' : '🗺'} ${esc(x.name)}</a>
        ${x.nr ? `<span class="pb-nr">${esc(x.nr)}</span>` : ''}${x.fokus ? '<span class="lk-fokus-marke" title="Im Fokus des Prozess-Boards">★</span>' : ''}</div>
      <div class="field-hint">${esc([ort, x.kette, x.status && x.status !== 'identifiziert' ? pzStatusInfo(x.status).kurz : ''].filter(Boolean).join(' · '))}</div>
      <ul>${x.funde.map(zeile).join('')}</ul>${konzept}
    </div>`;
}

function owGruppe(g) { _owGruppe = _owGruppe === g ? '' : g; _owAlle = false; renderOptimierungswaechter(); }
function owWerk(w) { _owWerk = w || ''; _owAlle = false; renderOptimierungswaechter(); }
function owRms(an) { _owRms = !!an; renderOptimierungswaechter(); }
function owAlle() { _owAlle = true; renderOptimierungswaechter(); }

/* Node-Export nur für Tests. */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { OW_SCHWELLEN, OW_GRUPPEN, owAblaufFunde, owKennzahlFunde, owTerminFunde, owFokusFunde, owPruefen, owFuerMappe };
}
