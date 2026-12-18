'use strict';

/**
 * SOLL-Konzept am IST-Modell
 * ==========================
 * Ein Modell zeigt, wie ein Prozess heute läuft (IST). Was anders werden soll, steht als
 * Konzept daran: ein Ziel, je Schritt die Änderung mit Grund, neue Schritte und die
 * Zielwerte der Kennzahlen. Ein zweites, gezeichnetes SOLL-Modell gibt es dafür nicht.
 *
 * Der Weg: IST aufnehmen, analysieren, Konzept schreiben, im POC erproben, freigeben,
 * einführen. Erst dann wird das Modell neu gezeichnet. Es ist damit wieder das IST, und
 * das Konzept bekommt das Datum der Umsetzung. Frühere Fassungen von Modell und Konzept
 * stehen im Versionsverlauf der Datei.
 *
 * Gespeichert wird in der BPMN-Datei des Modells (pm.konzept, js/prozessmodell.js).
 * Modelle, die vor Dezember 2026 als eigenes SOLL gezeichnet wurden, behalten den
 * Vergleich mit ihrem IST (js/prozessvergleich.js).
 */

/** Schritte, die ein Konzept ändern kann: Aufgaben und Entscheidungen. */
const SK_ARTEN = ['mensch', 'automatik', 'handgriff', 'unter', 'ohne', 'frage'];

/**
 * Die Marken für das Bild: je Element Text und Farbe. Neue Schritte stehen an dem
 * Schritt, nach dem sie kommen. → { [Element]: { text, farbe, titel, neu } }
 */
function skMarken(konzept) {
  const n = pzKonzeptNormal(konzept), out = {};
  n.schritte.filter(s => s.el && s.art !== 'neu').forEach(s => {
    const a = pzVglArtInfo(s.art);
    out[s.el] = { text: a.label, farbe: a.farbe, titel: [s.name + ': ' + a.label, s.was, s.grund].filter(Boolean).join(' · '), neu: 0 };
  });
  n.schritte.filter(s => s.el && s.art === 'neu').forEach(s => {
    const m = out[s.el] || (out[s.el] = { text: '', farbe: '', titel: '', neu: 0 });
    m.neu++;
    m.titel = [m.titel, 'danach neu: ' + s.name].filter(Boolean).join(' · ');
  });
  return out;
}

/** Eine Änderung am Konzept, ohne das übergebene zu verändern. „bleibt" nimmt den Schritt heraus. */
function skSchrittSetzen(konzept, schritt, feld, wert) {
  const k = konzept || {};
  const schritte = (k.schritte || []).map(s => Object.assign({}, s));
  let s = schritte.find(x => x.art !== 'neu' && x.el === schritt.id);
  if (feld === 'art' && (!wert || wert === 'bleibt')) return Object.assign({}, k, { schritte: schritte.filter(x => x !== s) });
  if (!s) {
    if (feld !== 'art') return k;
    s = { art: '', el: schritt.id, name: schritt.name || '(ohne Namen)', was: '', grund: '' };
    schritte.push(s);
  }
  s[feld] = String(wert || '');
  return Object.assign({}, k, { schritte });
}

/** Für Word und Übersicht: je Änderung eine Zeile [Schritt, Änderung, Im SOLL, Grund], in der Reihenfolge des Ablaufs. */
function skZeilen(konzept, ablauf) {
  const platz = new Map(((ablauf && ablauf.schritte) || []).map((s, i) => [s.id, i]));
  const rang = (s) => (platz.has(s.el) ? platz.get(s.el) : 9999) + (s.art === 'neu' ? 0.5 : 0);
  return pzKonzeptNormal(konzept).schritte.slice().sort((a, b) => rang(a) - rang(b))
    .map(s => [s.name, pzVglArtInfo(s.art).label, s.was, s.grund]);
}

/* ── In der Modellansicht ── */

function _skDarf() { return typeof canWriteTab !== 'function' || canWriteTab('prozesse'); }
function _skTag(iso) { return String(iso || '').split('-').reverse().join('.'); }

/** Das Konzept unter dem Diagramm. Ohne Konzept steht nur der Knopf da, und der nur mit Schreibrecht. */
function skPanelHtml(itemId, konzept, ablauf) {
  const darf = _skDarf();
  const knopf = (text) => `<button type="button" class="btn btn-outline btn-sm" onclick="skOeffnen(${jsArg(itemId)},'ansicht')">${text}</button>`;
  const kopf = (rest) => `<div style="display:flex;align-items:center;gap:8px;margin-top:16px"><h4 class="pa-titel" style="margin:0">SOLL-Konzept</h4><span style="flex:1"></span>${rest}</div>`;
  if (pzKonzeptLeer(konzept)) {
    return darf ? kopf(knopf('📐 Konzept schreiben')) + '<p class="pa-note">Das Modell zeigt den Ablauf von heute. Was sich ändern soll, steht im Konzept.</p>' : '';
  }
  const n = pzKonzeptNormal(konzept);
  const zeilen = skZeilen(n, ablauf);
  const chip = (label) => {
    const a = PZ_VGL_ARTEN.find(x => x.label === label) || PZ_VGL_ARTEN[1];
    return `<span class="pa-chip" style="color:#fff;background:${a.farbe};border-color:${a.farbe}">${esc(a.label)}</span>`;
  };
  return kopf(knopf(darf && !n.umgesetztAm ? '✎ Bearbeiten' : 'Öffnen')) + `
    <p class="pa-note">${n.umgesetztAm ? `<b>Umgesetzt am ${esc(_skTag(n.umgesetztAm))}.</b> Das Modell zeigt den neuen Ablauf. ` : ''}${esc(n.ziel)}</p>
    ${zeilen.length && !n.umgesetztAm ? `<table class="pa-regeln">${zeilen.map(z => `<tr><td style="width:1%;white-space:nowrap">${chip(z[1])}</td>
      <td><b>${esc(z[0])}</b>${z[2] ? ': ' + esc(z[2]) : ''}${z[3] ? `<div class="pa-warum">${esc(z[3])}</div>` : ''}</td></tr>`).join('')}</table>` : ''}
    ${n.werte.length ? `<p class="pa-note">Zielwerte: ${n.werte.map(w => `${esc(w.kpi)} <b>${esc(w.ziel)}</b>`).join(' · ')}</p>` : ''}`;
}

/* ── Die Arbeitsseite ── */

let _sk = null;   // { id, titel, von, ablauf, weg, konzept, ausDatei, kpis, hinweise, geaendert }

/** Das Konzept eines Modells öffnen. `von`: 'backlog', 'waechter' oder 'ansicht' (wohin „← Zurück" führt). */
async function skOeffnen(itemId, von) {
  const mount = document.getElementById('prozesse-mount');
  const p = (typeof procModellVon === 'function') ? procModellVon(itemId) : null;
  if (!mount) return;
  if (!p) { toast('Modell nicht gefunden. Bitte neu laden.', 'error'); return; }
  if (typeof _destroyModeler === 'function') _destroyModeler();
  mount.innerHTML = '<div class="doc-loading">Konzept wird geladen …</div>';
  try {
    const xml = await spGetProcessXml(itemId);
    const pm = procPmAusXml(xml) || pzPmNormal({});
    const ablauf = prozessAblauf(xml);
    const e = (typeof procModellEintraegeAlle === 'function') ? procModellEintraegeAlle().find(x => String(x.kachel.id) === String(itemId)) : null;
    _sk = { id: String(itemId), titel: p.title, von: von || 'ansicht', ablauf,
      weg: (typeof peRegelweg === 'function') ? peRegelweg(ablauf) : null,
      konzept: pzKonzeptNormal(pm.konzept), ausDatei: JSON.stringify(pzKonzeptNormal(pm.konzept)),
      // Die eigenen Kennzahlen aus der Datei, sonst die der Kachel (der Index kann noch leer sein).
      kpis: pm.kennzahlen.length ? pm.kennzahlen : ((e && e.kennzahlen && e.kennzahlen.liste) || []),
      hinweise: (typeof owAblaufFunde === 'function' && typeof procAblaufZahlen === 'function') ? owAblaufFunde(procAblaufZahlen(xml)) : [],
      geaendert: false };
    _skRender();
  } catch (err) {
    mount.innerHTML = `<div class="field-hint" style="color:#b91c1c">Konzept nicht ladbar: ${esc(err.message)}</div>`;
  }
}

function _skSchritte() { return _sk.ablauf.schritte.filter(s => SK_ARTEN.includes(s.art)); }

function _skRender() {
  const mount = document.getElementById('prozesse-mount');
  if (!mount || !_sk) return;
  const k = _sk.konzept, fertig = !!k.umgesetztAm, darf = _skDarf() && !fertig;
  mount.innerHTML = `<div class="pv-seite">
      <div class="pv-kopf">
        <button type="button" class="btn btn-outline btn-sm" onclick="skZurueck()">← Zurück</button>
        <h2>📐 SOLL-Konzept: ${esc(_sk.titel)}</h2>
        <div class="toolbar-spacer"></div>
        ${fertig && _skDarf() ? '<button type="button" class="btn btn-outline btn-sm" onclick="skNeu()">Neues Konzept beginnen</button>' : ''}
        ${darf && !pzKonzeptLeer(k) ? '<button type="button" class="btn btn-outline btn-sm" onclick="skUmgesetzt()" title="Der neue Ablauf ist eingeführt, und das Modell zeigt ihn">✓ Umgesetzt</button>' : ''}
        ${darf ? `<button type="button" class="btn btn-primary btn-sm" id="sk-speichern" onclick="skSpeichern()"${_sk.geaendert ? '' : ' disabled'}>💾 Speichern</button>` : ''}
      </div>
      <div class="view-desc" style="margin:0">${fertig
        ? `<b>Umgesetzt am ${esc(_skTag(k.umgesetztAm))}.</b> Das Modell zeigt seitdem den neuen Ablauf.`
        : 'Das Modell bleibt, wie der Prozess heute läuft. Hier steht, was sich ändert. Gezeichnet wird der neue Ablauf erst nach der Einführung.'}</div>
      ${_sk.hinweise.length && !fertig ? `<div class="pa-chips"><span class="field-hint">Der Wächter meldet:</span>${_sk.hinweise.map(h => `<span class="pa-chip t-warn">${esc(h.text)}</span>`).join('')}</div>` : ''}
      <div class="pv-block">
        <label for="sk-ziel" class="pa-titel" style="display:block;margin-bottom:6px">Was soll besser werden?</label>
        <textarea id="sk-ziel" class="sk-ziel" rows="2" placeholder="z. B. Rechnungen ohne Abtippen buchen, Durchlaufzeit von acht auf drei Tage"${darf ? '' : ' disabled'} oninput="skFeld('ziel',this.value)">${esc(k.ziel)}</textarea>
      </div>
      <div class="pv-block"><div class="pv-block-kopf"><h3>Ablauf heute, mit den Änderungen</h3><span class="field-hint" id="sk-kurz"></span></div>
        <div id="sk-bild" class="pe-bild"></div></div>
      <div class="pv-block"><div class="pv-block-kopf"><h3>Schritt für Schritt</h3></div>${_skTabelleHtml(darf)}</div>
      <div class="pv-block">
        <div class="pv-block-kopf"><h3>Neue Schritte</h3>${darf ? '<button type="button" class="btn btn-ghost btn-sm" onclick="skNeuerSchritt()">+ Schritt</button>' : ''}</div>
        <div id="sk-neu">${_skNeuHtml(darf)}</div></div>
      <div class="pv-block"><div class="pv-block-kopf"><h3>Zielwerte</h3></div>${_skWerteHtml(darf)}</div>
    </div>`;
  _skZeichnen();
}

function _skTabelleHtml(darf) {
  const k = _sk.konzept, aus = darf ? '' : ' disabled';
  const imModell = new Set(_sk.ablauf.schritte.map(s => s.id));
  const zeile = (s) => {
    const z = k.schritte.find(x => x.art !== 'neu' && x.el === s.id);
    const art = z ? z.art : 'bleibt', weg = z ? '' : ' style="visibility:hidden"';
    const was = [s.bahn || '', s.art === 'handgriff' ? '✋ ohne System' : s.art === 'automatik' ? '⚙ automatisch' : '', s.uebergabeVon ? 'Übergabe von ' + s.uebergabeVon : ''].filter(Boolean);
    return `<tr id="sk-z-${esc(s.id)}"><td><b>${s.nr}. ${esc(s.name || '(ohne Namen)')}</b><div class="field-hint">${esc(was.join(' · '))}</div></td>
        <td><select aria-label="Änderung an ${esc(s.name)}"${aus} onchange="skSchritt(${jsArg(s.id)},'art',this.value)">${PZ_VGL_ARTEN.filter(a => a.key !== 'neu')
          .map(a => `<option value="${a.key}"${art === a.key ? ' selected' : ''} title="${esc(a.text)}">${esc(a.label)}</option>`).join('')}</select></td>
        <td><input type="text" class="sk-f"${weg} value="${esc(z ? z.was : '')}" aria-label="Was gilt im SOLL" placeholder="z. B. Das System liest die Rechnung aus"${aus} oninput="skSchritt(${jsArg(s.id)},'was',this.value)"></td>
        <td><input type="text" class="sk-f"${weg} value="${esc(z ? z.grund : '')}" aria-label="Grund" placeholder="z. B. Abtippen verursacht Fehler"${aus} oninput="skSchritt(${jsArg(s.id)},'grund',this.value)"></td></tr>`;
  };
  // Wird das Modell neu gezeichnet, verschwinden Schritte. Was das Konzept zu ihnen sagt, bleibt lesbar.
  const verwaist = k.schritte.filter(s => s.art !== 'neu' && !imModell.has(s.el));
  return `<table class="pv-tabelle sk-tabelle"><thead><tr><th>Schritt im IST</th><th>Änderung</th><th>Was gilt im SOLL</th><th>Grund</th></tr></thead><tbody>
      ${_skSchritte().map(zeile).join('')}
      ${verwaist.map(s => `<tr><td><b>${esc(s.name)}</b><div class="field-hint">nicht mehr im Modell</div></td><td>${esc(pzVglArtInfo(s.art).label)}</td><td>${esc(s.was)}</td><td>${esc(s.grund)}</td></tr>`).join('')}
    </tbody></table>`;
}

function _skNeuHtml(darf) {
  const aus = darf ? '' : ' disabled';
  const neu = _sk.konzept.schritte.filter(s => s.art === 'neu');
  if (!neu.length) return '<p class="pa-note">Keine. Was es heute nicht gibt, kommt hier dazu.</p>';
  const schritte = _sk.ablauf.schritte.filter(s => s.name);
  const feld = (i, name, wert, text) => `<td><input type="text" value="${esc(wert)}" aria-label="${text}" placeholder="${text}"${aus} oninput="skNeuFeld(${i},${jsArg(name)},this.value)"></td>`;
  return `<table class="pv-tabelle sk-tabelle"><thead><tr><th>Neuer Schritt</th><th>Kommt nach</th><th>Wer und womit</th><th>Grund</th><th></th></tr></thead><tbody>${neu.map((s, i) => `<tr>
      ${feld(i, 'name', s.name, 'Neuer Schritt')}
      <td><select aria-label="Kommt nach"${aus} onchange="skNeuFeld(${i},'el',this.value)">${schritte.map(x => `<option value="${esc(x.id)}"${x.id === s.el ? ' selected' : ''}>${x.nr}. ${esc(x.name)}</option>`).join('')}</select></td>
      ${feld(i, 'was', s.was, 'Wer und womit')}
      ${feld(i, 'grund', s.grund, 'Grund')}
      <td>${darf ? `<button type="button" class="btn btn-ghost btn-sm" onclick="skNeuWeg(${i})" aria-label="Neuen Schritt entfernen" title="Entfernen">✕</button>` : ''}</td></tr>`).join('')}</tbody></table>`;
}

function _skWerteHtml(darf) {
  if (!_sk.kpis.length) {
    return '<p class="pa-note">Dieser Prozess hat noch keine Kennzahl. Ohne sie lässt sich später nicht zeigen, ob das Konzept wirkt. Kennzahlen stehen im Prozess-Editor.</p>';
  }
  return `<table class="pv-tabelle"><thead><tr><th>Kennzahl</th><th>Heute</th><th>Im SOLL</th></tr></thead><tbody>${_sk.kpis.map(x => {
    const w = _sk.konzept.werte.find(y => y.kpi === x.name);
    const heute = x.ist ? esc(x.ist + (x.einheit ? ' ' + x.einheit : '')) : '<span class="field-hint">nicht gemessen</span>';
    return `<tr><td><b>${esc(x.name)}</b></td><td>${heute}${x.ziel ? ` <span class="field-hint">Ziel ${esc(x.ziel)}</span>` : ''}</td>
        <td><input type="text" value="${esc(w ? w.ziel : '')}" aria-label="Zielwert für ${esc(x.name)}"${darf ? '' : ' disabled'} oninput="skWert(${jsArg(x.name)},this.value)"></td></tr>`;
  }).join('')}</tbody></table>`;
}

/** Nur das Bild und die Summe: Beim Tippen darf das Feld den Fokus nicht verlieren. */
function _skZeichnen() {
  const bild = document.getElementById('sk-bild'), kurz = document.getElementById('sk-kurz');
  if (kurz) kurz.textContent = pzKonzeptKurz(_sk.konzept) || 'noch keine Änderung';
  if (!bild || !_sk.weg || typeof peSvg !== 'function') return;
  const proZeile = Math.max(2, Math.min(8, Math.floor(((bild.clientWidth || 1160) - 20) / PE_FELD)));
  bild.innerHTML = peSvg(_sk.weg, { proZeile, marken: skMarken(_sk.konzept) });
}

function _skGeaendert() {
  _sk.geaendert = true;
  const knopf = document.getElementById('sk-speichern');
  if (knopf) knopf.disabled = false;
  _skZeichnen();
}

function skFeld(feld, wert) { if (!_sk) return; _sk.konzept[feld] = String(wert || ''); _skGeaendert(); }

function skSchritt(id, feld, wert) {
  const s = _sk && _sk.ablauf.schritte.find(x => x.id === id);
  if (!s) return;
  _sk.konzept = skSchrittSetzen(_sk.konzept, s, feld, wert);
  const zeile = feld === 'art' ? document.getElementById('sk-z-' + id) : null;
  if (zeile) zeile.querySelectorAll('.sk-f').forEach(f => { f.style.visibility = wert === 'bleibt' ? 'hidden' : ''; if (wert === 'bleibt') f.value = ''; });
  _skGeaendert();
}

function skWert(kpi, wert) {
  if (!_sk) return;
  const w = String(wert || '').trim();
  _sk.konzept.werte = _sk.konzept.werte.filter(x => x.kpi !== kpi).concat(w ? [{ kpi, ziel: w }] : []);
  _skGeaendert();
}

function _skNeuZeigen() { const c = document.getElementById('sk-neu'); if (c) c.innerHTML = _skNeuHtml(true); }
function _skNeuerVon(i) { return _sk ? _sk.konzept.schritte.filter(x => x.art === 'neu')[i] : null; }

function skNeuerSchritt() {
  if (!_sk) return;
  const letzter = _skSchritte().slice(-1)[0];
  _sk.konzept.schritte.push({ art: 'neu', el: letzter ? letzter.id : '', name: '', was: '', grund: '' });
  _skNeuZeigen();
  const felder = document.querySelectorAll('#sk-neu td:first-child input');
  if (felder.length) felder[felder.length - 1].focus();
}
function skNeuFeld(i, feld, wert) {
  const s = _skNeuerVon(i);
  if (!s) return;
  s[feld] = String(wert || '');
  _skGeaendert();
}
function skNeuWeg(i) {
  const s = _skNeuerVon(i);
  if (!s) return;
  _sk.konzept.schritte = _sk.konzept.schritte.filter(x => x !== s);
  _skNeuZeigen();
  _skGeaendert();
}

/** Am Modell speichern, ausgehend vom Stand der Datei: Alle anderen Angaben bleiben. */
async function skSpeichern(aendern) {
  if (!_sk || !_skDarf()) return false;
  const knopf = document.getElementById('sk-speichern');
  if (knopf) knopf.disabled = true;
  try {
    const p = procModellVon(_sk.id);
    if (!p) throw new Error('Modell nicht gefunden, bitte neu laden.');
    const xml = await spGetProcessXml(_sk.id);
    const pm = procPmAusXml(xml) || pzPmNormal({});
    if (JSON.stringify(pzKonzeptNormal(pm.konzept)) !== _sk.ausDatei && typeof uiConfirm === 'function'
      && !await uiConfirm('Jemand anderes hat das Konzept inzwischen gespeichert. Ihr Stand ersetzt den anderen, der bleibt im Versionsverlauf der Datei.',
        { title: 'Trotzdem speichern?', okLabel: 'Ersetzen' })) {
      if (knopf) knopf.disabled = false;
      return false;
    }
    const k = pzKonzeptNormal(Object.assign({}, _sk.konzept, aendern || {}));
    if (!pzKonzeptLeer(k) && !k.begonnenAm) {
      k.begonnenAm = pzTerminVorschlag(new Date(), 0);
      k.von = (typeof State !== 'undefined' && State.user && State.user.upn) || '';
    }
    pm.konzept = k;
    const neu = procXmlDokuNeu(xml, { pm: pzPmNormal(pm) });
    await spSaveProcess(p.title, neu, p.ordner || '');
    try { _processes = await spListProcesses(); } catch (e) { /* dann mit der alten Liste */ }
    const q = procModellVon(_sk.id);
    if (q && typeof procLinksMerken === 'function') procLinksMerken(q.itemId + '|' + q.modified, procEintragAusXml(neu));
    _sk.konzept = k;
    _sk.ausDatei = JSON.stringify(k);
    _sk.geaendert = false;
    toast(`Konzept gespeichert ✓${pzKonzeptKurz(k) ? ' (' + pzKonzeptKurz(k) + ')' : ''}`, 'success');
    _skRender();
    return true;
  } catch (e) {
    toast('Speichern fehlgeschlagen: ' + e.message, 'error');
    if (knopf) knopf.disabled = false;
    return false;
  }
}

/** Der neue Ablauf ist eingeführt und gezeichnet: Das Konzept ist erledigt. */
async function skUmgesetzt() {
  if (!_sk) return;
  if (typeof uiConfirm === 'function' && !await uiConfirm('Die Werke arbeiten nach dem neuen Ablauf, und das Modell zeigt ihn. Ist das Modell noch nicht neu gezeichnet, holen Sie das zuerst nach.',
    { title: 'Konzept als umgesetzt eintragen?', okLabel: 'Umgesetzt' })) return;
  await skSpeichern({ umgesetztAm: pzTerminVorschlag(new Date(), 0) });
}

/** Nach einer Umsetzung beginnt die nächste Runde mit einem leeren Konzept. Das alte steht im Versionsverlauf. */
function skNeu() {
  if (!_sk) return;
  _sk.konzept = pzKonzeptNormal({});
  _sk.geaendert = true;
  _skRender();
}

async function skZurueck() {
  if (_sk && _sk.geaendert && typeof uiConfirm === 'function'
    && !await uiConfirm('Das Konzept hat ungespeicherte Änderungen. Ohne Speichern gehen sie verloren.', { title: 'Konzept verlassen?', okLabel: 'Verwerfen' })) return;
  const s = _sk;
  _sk = null;
  if (s && s.von === 'ansicht' && typeof openProcessAnsicht === 'function') openProcessAnsicht(s.id);
  else if (typeof setProzessModus === 'function') setProzessModus(s && s.von === 'waechter' ? 'waechter' : 'backlog');
}

/* Node-Export nur für Tests. */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { SK_ARTEN, skMarken, skSchrittSetzen, skZeilen };
}
