'use strict';

/**
 * Reiter „Prozesse" (BPMN 2.0)
 * ============================
 * Prozesse im Camunda-Stil selbst modellieren (bpmn-js, self-hosted unter
 * vendor/bpmn-js) und mit Richtlinien verknüpfen. Speicherung als .bpmn-Datei
 * im Ordner „Prozesse" der ISMS-Dokumentbibliothek. Die Verknüpfung zu
 * Richtlinien liegt im BPMN-XML selbst (Prozess-Dokumentation, Marker
 * [[rms:policies=…]]) – keine zusätzliche SharePoint-Liste/Spalte nötig.
 */

let _processes = null;          // geladene Prozessliste (Cache)
let _processesLoading = false;
let _bpmnModeler = null;        // aktive Modeler-Instanz (im Editor)
let _procDirty = false;         // seit dem letzten Speichern (oder Öffnen) am Diagramm geändert?
let _procEditing = null;        // { itemId, origName } des aktuell bearbeiteten Prozesses
let _bpmnLibLoading = null;     // Promise beim Nachladen der Bibliothek
let _procLinkCache = {};        // itemId|modified → [policyId,…] (spart Refetch beim Filtern)
const PROC_LINK_SPEICHER = 'rms_proc_links';   // derselbe Cache, aber über die Sitzung hinaus
const PROC_LINK_MAX = 400;                     // mehr Modelle wird es auf Jahre nicht geben

/**
 * Verknüpfungen aus dem lokalen Speicher übernehmen. Sie stecken im BPMN-XML,
 * das dafür Datei für Datei gelesen werden muss – ohne diesen Cache zahlt jede
 * Sitzung den Preis erneut. Schlüssel ist die Kennung samt Änderungsstempel:
 * eine geänderte Datei fällt damit automatisch aus dem Cache.
 */
function procLinksLaden() {
  try {
    const roh = localStorage.getItem(PROC_LINK_SPEICHER);
    if (roh) Object.assign(_procLinkCache, JSON.parse(roh) || {});
  } catch (e) { /* gesperrt oder defekt – dann eben ohne */ }
}

function procLinksMerken(key, ids, ohneSpeichern) {
  if (key !== null) _procLinkCache[key] = ids;
  if (ohneSpeichern) return;   // wer viele auf einmal merkt, speichert danach einmal (procLinksMerken(null))
  try {
    const keys = Object.keys(_procLinkCache);
    const knapp = {};
    keys.slice(-PROC_LINK_MAX).forEach(k => { knapp[k] = _procLinkCache[k]; });
    localStorage.setItem(PROC_LINK_SPEICHER, JSON.stringify(knapp));
  } catch (e) { /* Speicher voll oder gesperrt – der Cache lebt dann nur im Tab */ }
}

/** Nachschlagen im Cache; die Form macht procLinkEintrag() (js/util.js). */
function procLinksVon(key) { return procLinkEintrag(_procLinkCache[key]); }

const PROC_POLICY_MARKER = /\[\[rms:policies=([^\]]*)\]\]/;

/* ── Hinterlegte Dokumente ──
   Ein Modell zeigt den Ablauf, aber nicht das Beiwerk: Merkblatt, Formular,
   Kundeninformation. Diese Verweise stehen – wie die Richtlinien – im BPMN
   selbst. Wer die Datei exportiert oder in ein anderes Werk verschiebt, nimmt
   sie mit; eine zusätzliche SharePoint-Liste braucht es dafür nicht.
   Format je Dokument: [[rms:doc=Name|Adresse|Bibliothek|Kennung]] */
const PROC_DOC_MARKER = /\[\[rms:doc=([^\]]*)\]\]/g;
let _procDocs = [];             // Anlagen des gerade offenen Modells
let _procPm = null;             // Prozessmanagement des offenen Modells (Status, Eigner …)

/** Ein Feld für den Marker tauglich machen: Trenner und Klammern raus. */
function _docFeld(s) { return String(s == null ? '' : s).replace(/[|\[\]\r\n]/g, ' ').trim(); }

/** Gegenstück zu _xmlEsc – im gespeicherten XML stehen die Entitäten.
 *  Auch &apos; (so schreibt der Generator in prozessschema.js ein Apostroph)
 *  und Zahlen-Entitäten, wie sie fremde Modeler schreiben. */
function _xmlUnesc(s) {
  return String(s == null ? '' : s)
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (g, n) => _xmlZeichen(parseInt(n, 10), g))
    .replace(/&#x([0-9a-fA-F]+);/g, (g, n) => _xmlZeichen(parseInt(n, 16), g))
    .replace(/&amp;/g, '&');   // zuletzt, sonst entstehen aus &amp;lt; spitze Klammern
}
/** Ein Zeichen aus seiner Nummer; Unsinniges bleibt als Text stehen. */
function _xmlZeichen(n, sonst) {
  return (n > 0 && n <= 0x10FFFF) ? String.fromCodePoint(n) : sonst;
}

/** Die Anlagen eines Modells aus seinem BPMN-XML lesen. */
function _parseProcessDocs(xml) {
  const re = new RegExp(PROC_DOC_MARKER.source, 'g');
  const out = [];
  let m;
  while ((m = re.exec(String(xml || '')))) {
    const t = _xmlUnesc(m[1]).split('|').map(x => (x || '').trim());
    if (!(t[0] || t[1])) continue;
    const d = { name: t[0] || 'Dokument', url: t[1] || '', driveId: t[2] || '', itemId: t[3] || '' };
    // Dieselbe Anlage an zwei Stellen (Prozess und Kollaboration) zählt einmal.
    if (!out.some(x => x.name === d.name && x.url === d.url)) out.push(d);
  }
  return out;
}

function _procDocMarker(d) {
  return `[[rms:doc=${_docFeld(d.name)}|${_docFeld(d.url)}|${_docFeld(d.driveId)}|${_docFeld(d.itemId)}]]`;
}

/**
 * Der Text, der Verknüpfungen und Anlagen im Modell festhält: erst im Klartext
 * (damit auch ein fremder Modeler sie zeigt), dann als Marker.
 */
function _procDokuText(ids, docs, pm, gl) {
  ids = (ids || []).map(String);
  docs = (docs || []).filter(d => d && (d.name || d.url));
  const zeilen = [];
  // Status, Prozesseigner und Co. (js/prozessmodell.js) – ein Modell ist ein
  // Prozess, auch ohne Kachel. Fehlt das Modul, bleibt die Zeile weg; ein
  // vorhandener Marker wird dann aber auch nicht gelöscht (siehe procXmlDokuNeu).
  if (pm && typeof pzPmZeilen === 'function') zeilen.push(...pzPmZeilen(pm));
  if (ids.length) {
    const pols = (typeof State !== 'undefined' && State.policies) || [];
    const namen = ids.map(id => {
      const pol = pols.find(x => String(x.id) === String(id));
      return pol ? pol.title : ('Richtlinie ' + id);
    });
    zeilen.push(`Im Einklang mit den Richtlinien: ${namen.join('; ')}`);
    zeilen.push(`[[rms:policies=${ids.join(',')}]]`);
  }
  if (docs.length) {
    zeilen.push(`Hinterlegte Dokumente: ${docs.map(d => _docFeld(d.name)).join('; ')}`);
    docs.forEach(d => zeilen.push(_procDocMarker(d)));
  }
  // Zugeordnete Unter- und Nebenprozesse (Gliederung der Modelle, siehe unten).
  zeilen.push(..._procGliederungZeilen(gl));
  return zeilen.join('\n');
}

/** Gehört die Zeile zu dem, was _procDokuText schreibt? Alles andere ist Beschreibung und bleibt stehen. */
function _procIstDokuZeile(z) {
  const t = String(z || '').trim();
  return /^\[\[rms:(policies|doc|pm|kpi|poc|pockrit|vgl|vglnotiz|soll|sollschritt|sollwert|unter|neben)=/.test(t)
    || /^(Im Einklang mit den Richtlinien|Hinterlegte Dokumente|Prozessmanagement|Kennzahlen|POC|POC-Kriterien|Vergleich mit dem IST|Anmerkungen zum Vergleich|SOLL-Konzept|SOLL-Zielwerte|Unterprozesse|Nebenprozesse):/.test(t);
}

// Leeres Start-Diagramm (ein Start-Ereignis) – Basis für „Neuer Prozess".
const DEFAULT_BPMN = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" id="Definitions_1" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="Process_1" isExecutable="false">
    <bpmn:startEvent id="StartEvent_1" name="Start" />
  </bpmn:process>
  <bpmndi:BPMNDiagram id="BPMNDiagram_1">
    <bpmndi:BPMNPlane id="BPMNPlane_1" bpmnElement="Process_1">
      <bpmndi:BPMNShape id="StartEvent_1_di" bpmnElement="StartEvent_1">
        <dc:Bounds x="173" y="102" width="36" height="36" />
      </bpmndi:BPMNShape>
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>`;

/** bpmn-js (self-hosted) bei Bedarf nachladen (CSS + JS). Wird nur beim ersten
 *  Öffnen des Editors geholt – belastet den Start der App nicht. */
function _ensureBpmnLib() {
  if (window.BpmnJS) return Promise.resolve();
  if (_bpmnLibLoading) return _bpmnLibLoading;
  _bpmnLibLoading = new Promise((resolve, reject) => {
    ['vendor/bpmn-js/assets/diagram-js.css',
     'vendor/bpmn-js/assets/bpmn-js.css',
     'vendor/bpmn-js/assets/bpmn-font/bpmn-embedded.css'].forEach(href => {
      if (!document.querySelector(`link[data-bpmn="${href}"]`)) {
        const l = document.createElement('link');
        l.rel = 'stylesheet'; l.href = href; l.setAttribute('data-bpmn', href);
        document.head.appendChild(l);
      }
    });
    const s = document.createElement('script');
    s.src = 'vendor/bpmn-js/bpmn-modeler.production.min.js';
    s.onload = () => resolve();
    s.onerror = () => { _bpmnLibLoading = null; reject(new Error('bpmn-js konnte nicht geladen werden (vendor/bpmn-js).')); };
    document.head.appendChild(s);
  });
  return _bpmnLibLoading;
}

function _destroyModeler() {
  if (_bpmnModeler) { try { _bpmnModeler.destroy(); } catch (e) { /* egal */ } _bpmnModeler = null; }
}

/** Kürzel nur, solange der Editor zu sehen ist und kein Dialog darüber liegt. */
function _procTastaturAktiv() {
  const view = document.getElementById('view-prozesse');
  return !!(view && view.classList.contains('active') && document.getElementById('proc-editor')
    && !document.querySelector('.modal-overlay'));
}

/** Editor und Ansicht sprechen Deutsch, sobald die Tabelle aus js/bpmndeutsch.js da ist. */
function _procSprachmodule() {
  return typeof BPMN_DEUTSCH_MODUL !== 'undefined' ? [BPMN_DEUTSCH_MODUL] : [];
}

/* Zwei Sichten auf dieselben Prozesse: die Landkarte zeigt die Landschaft,
   die Liste die Modelle. Beide brauchen dieselbe Prozessliste – deshalb ein
   Reiter mit Umschalter statt zweier Reiter. */
let _prozModus = 'karte';   // 'karte' | 'gesamt' | 'netz' | 'matrix' | 'kette' | 'backlog' | 'waechter' | 'liste'
let _procNichtLesbar = '';   // Fehlertext, wenn die Modelle (sites/ISMS) für dieses Konto nicht lesbar sind

/** Umschalter, den beide Ansichten oben einblenden. */
function prozessModusLeiste(aktiv) {
  const knopf = (key, label, titel) => `<button class="btn btn-sm ${aktiv === key ? 'btn-primary' : 'btn-ghost'}"
      onclick="setProzessModus(${jsArg(key)})" title="${titel}">${label}</button>`;
  return `<div style="display:flex;gap:6px;margin:0 0 12px;flex-wrap:wrap">
      ${knopf('karte', '🗺 Landkarte', 'Prozesslandschaft mit Geltungsbereich und Modell')}
      ${knopf('gesamt', '🧭 Gesamtkarte', 'Konzernkarte und alle Prozesse des RMS auf einer Karte: Bereiche, Ketten, Gesamtprozess, Themen, Unter- und Nebenprozesse, Abhängigkeiten. Zum Hineinzoomen')}
      ${knopf('netz', '🧠 Mindmap', 'Was das RMS ist und was wovon abhängt: Gesamtbild, Übersicht als Baum, Abhängigkeiten, Nahsicht')}
      ${knopf('matrix', '👤 Matrix', 'Wer ist für welchen Prozess zuständig, und wo fehlt noch etwas')}
      ${knopf('kette', '🏛 Verantwortung', 'Wer verantwortet den Prozess: Holding, Werk und Rollen im Ablauf')}
      ${knopf('backlog', '📌 Backlog', 'Woran gerade gearbeitet wird: Lebenszyklus, Priorität, Prozesseigner, Überprüfung')}
      ${knopf('waechter', '🔎 Wächter', 'Optimierungswächter: prüft alle Prozesse und Modelle und zeigt, wo sich das Hinsehen lohnt')}
      ${knopf('liste', '📋 Modelle', 'Alle BPMN-Modelle als Liste')}
      ${typeof vfProzesseStarten === 'function' && typeof isCurrentUserAdmin === 'function' && isCurrentUserAdmin() ? '<span style="flex:1"></span><button class="btn btn-sm btn-outline" onclick="prozVorfuehren()" title="Das RMS klickt sich Schritt für Schritt durch die Karte und erklärt jeden Halt. Nur für Admins">▶ Vorführung</button>' : ''}
    </div>`;
}


/** Die Vorführung der Prozesse (js/vorfuehrung.js), nur wo sie geladen ist. */
function prozVorfuehren() { if (typeof vfProzesseStarten === 'function') vfProzesseStarten(); }

function setProzessModus(m) {
  _prozModus = ['liste', 'gesamt', 'netz', 'matrix', 'kette', 'backlog', 'waechter', 'karte'].includes(m) ? m : 'karte';
  renderProzesseAktuell();
}

/** Die gerade gewählte Ansicht zeichnen. */
function renderProzesseAktuell() {
  if (_prozModus === 'karte' && typeof initLandkarte === 'function') { initLandkarte(); return; }
  if (_prozModus === 'gesamt' && typeof initGesamtkarte === 'function') { initGesamtkarte(); return; }
  if (_prozModus === 'netz' && typeof initVerknuepfungen === 'function') { initVerknuepfungen(); return; }
  if (_prozModus === 'matrix' && typeof initProzessMatrix === 'function') { initProzessMatrix(); return; }
  if (_prozModus === 'kette' && typeof initVerantwortung === 'function') { initVerantwortung(); return; }
  if (_prozModus === 'backlog' && typeof initProzessBacklog === 'function') { initProzessBacklog(); return; }
  if (_prozModus === 'waechter' && typeof initOptimierungswaechter === 'function') { initOptimierungswaechter(); return; }
  renderProzesseList();
}

async function initProzesse() {
  const mount = document.getElementById('prozesse-mount');
  if (!mount) return;
  _destroyModeler();   // evtl. offenen Editor beenden → zurück zur Liste
  _procAnsicht = false;
  _procPfad = [];      // der Weg durch die Unterprozesse endet mit der Liste
  if (typeof lkHerkunftVergessen === 'function') lkHerkunftVergessen();   // „Zurück zur Kette“ gilt nur bis hier
  if (_processes) renderProzesseAktuell();
  else mount.innerHTML = '<div class="doc-loading">Lade Prozesse …</div>';
  procLinksLaden();
  _processesLoading = true;
  try {
    _processes = await spListProcesses();
  } catch (e) {
    _processesLoading = false;
    if (_processes) { toast('Aktualisieren fehlgeschlagen: ' + e.message, 'error'); return; }
    // Die Landkarte liegt woanders als die Modelle (sites/IT statt sites/ISMS). Wer die
    // ISMS-Ablage nicht lesen darf, etwa eine Kettenverantwortliche ohne ISMS-Rolle,
    // sah bisher nur diese Fehlermeldung statt der Karte, auf der sie selbst steht.
    // Die Karte kommt deshalb ohne Modelle, die Liste sagt, warum sie leer ist.
    _processes = [];
    _procNichtLesbar = e.message || 'nicht lesbar';
    renderProzesseAktuell();
    toast('Die Prozessmodelle sind für Ihr Konto nicht lesbar. Landkarte und Ketten sehen Sie trotzdem.', 'info', 8000);
    return;
  }
  _procNichtLesbar = '';
  _processesLoading = false;
  renderProzesseAktuell();
}

async function refreshProzesse() { _processes = null; _procLinkCache = {}; await initProzesse(); }

/** Warten, bis die Modellliste geladen ist, höchstens wartenMs. Für Links, die gleich nach dem Start greifen. */
async function procListeAbwarten(wartenMs = 10000) {
  const ende = Date.now() + wartenMs;
  while ((_processesLoading || !_processes) && Date.now() < ende) await new Promise(r => setTimeout(r, 150));
}

/**
 * Deep-Link ?modell=<Datei-Kennung>: das Modell in der Ansicht öffnen. Erst
 * wartet er, bis die Liste geladen ist – sonst zeichnet sie sich gleich über
 * die Ansicht. Die Liste statt der Landkarte, damit „Zurück" dort landet,
 * wo das Modell steht.
 */
async function procDeepLink(itemId, wartenMs = 10000) {
  if (!itemId) return;
  _prozModus = 'liste';
  await procListeAbwarten(wartenMs);
  await openProcessAnsicht(String(itemId));
}

function renderProzesseList() {
  const mount = document.getElementById('prozesse-mount');
  if (!mount) return;
  const canWrite = typeof canWriteTab !== 'function' || canWriteTab('prozesse');
  mount.innerHTML = `
    ${(typeof prozessModusLeiste === 'function') ? prozessModusLeiste('liste') : ''}
    <div class="view-desc" style="margin:0 0 12px">
      Prozesse (BPMN 2.0) im Camunda-Stil selbst modellieren und mit Richtlinien verknüpfen,
      „<b>im Einklang mit den Richtlinien</b>". Gespeichert als <b>.bpmn</b> im Ordner „Prozesse" der ISMS-Bibliothek, je Werk ein Unterordner.
    </div>
    ${_procNichtLesbar ? `<div class="col-warning" style="display:block;margin-bottom:12px">Die Modelle sind für Ihr Konto nicht lesbar.
      Sie liegen in der ISMS-Ablage, das Leserecht dort vergeben deren Besitzer. Landkarte und Ketten sind davon nicht betroffen.
      <br><span class="field-hint">${esc(_procNichtLesbar)}</span></div>` : ''}
    <div class="view-toolbar">
      <div class="search-box">
        <svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M8 4a4 4 0 100 8 4 4 0 000-8zM2 8a6 6 0 1110.89 3.476l4.817 4.817a1 1 0 01-1.414 1.414l-4.816-4.816A6 6 0 012 8z" clip-rule="evenodd"/></svg>
        <input type="text" id="search-proc" placeholder="Prozess suchen …" oninput="_renderProcCards()">
      </div>
      <div class="pg-form" role="group" aria-label="Darstellung der Modelle">
        <button class="btn btn-sm ${_procListeAlsKacheln() ? 'btn-ghost' : 'btn-primary'}" onclick="procListFormSetzen('baum')"
          title="Nach Gesamtprozess gegliedert, darunter Unter- und Nebenprozesse">🌳 Gliederung</button>
        <button class="btn btn-sm ${_procListeAlsKacheln() ? 'btn-primary' : 'btn-ghost'}" onclick="procListFormSetzen('kacheln')"
          title="Alle Modelle als Kacheln, nach Werk">▦ Kacheln</button>
      </div>
      <div class="toolbar-spacer"></div>
      <button class="btn btn-sm btn-ghost" onclick="refreshProzesse()" title="Aktualisieren">↻ Aktualisieren</button>
      ${canWrite && (_processes || []).length ? `<button class="btn btn-outline btn-sm" onclick="prozessPfeilePruefen()" title="Alle Modelle auf Pfeile prüfen, die ins Leere oder durch den eigenen Kasten laufen, und sie korrigieren. Erst nach Rückfrage wird gespeichert.">↪ Pfeile prüfen</button>` : ''}
      ${canWrite && (_processes || []).some(p => !(p.ordner || '')) ? `<button class="btn btn-outline btn-sm" onclick="prozessAblageAufraeumen()" title="Modelle, die noch direkt im Prozesse-Ordner liegen, in den Ordner ihres Werks verschieben">🗂 Ablage aufräumen</button>` : ''}
      ${canWrite ? `<button class="btn btn-outline btn-sm" onclick="seedStandardProcesses()" title="Die Prozesse des RMS selbst als BPMN-Modelle anlegen: ${typeof RMS_PROZESSE !== 'undefined' ? RMS_PROZESSE.length + ' Modelle, ' : ''}der Gesamtprozess über 13 Hauptprozessen mit Unter- und Nebenprozessen, in der Ablage des Konzerns. Vorhandene werden übersprungen oder auf Wunsch aktualisiert.">📋 Standard-Prozesse</button>` : ''}
      ${canWrite ? `<button class="btn btn-outline btn-sm" onclick="openProcessDraftPicker()" title="Starter-Prozess (Entwurf) aus einer Richtlinie erzeugen">✨ Aus Richtlinie</button>` : ''}
      ${canWrite ? `<button class="btn btn-outline btn-sm" onclick="document.getElementById('proc-import-input').click()" title="BPMN-Datei (.bpmn/.xml) importieren">⬆ Importieren</button>` : ''}
      ${canWrite ? `<button class="btn btn-primary btn-sm" onclick="openProcessEditor(null)">+ Neuer Prozess</button>` : ''}
      <input type="file" id="proc-import-input" accept=".bpmn,.xml" style="display:none" onchange="importBpmnFile(this)">
    </div>
    <div id="proc-cards"></div>`;
  _renderProcCards();
}

/** Nur die Kartenliste (neu) rendern – Toolbar/Suchfeld bleiben erhalten (kein Fokusverlust). */
function _renderProcCards() {
  const host = document.getElementById('proc-cards');
  if (!host) return;
  const all = _processes || [];
  if (all.length && !_procListeAlsKacheln()) { _renderProcBaum(host); return; }
  const q = (document.getElementById('search-proc')?.value || '').toLowerCase().trim();
  const rows = q ? all.filter(p => (p.title || '').toLowerCase().includes(q)) : all;
  if (!rows.length) {
    host.innerHTML = typeof emptyState === 'function'
      ? emptyState(all.length ? 'Keine Treffer.' : 'Noch keine Prozesse. Oben „+ Neuer Prozess".', all.length ? '🔍' : '🔀')
      : '<div class="field-hint">Keine Prozesse.</div>';
    return;
  }
  const karte = (p) => `
    <div class="item-card" style="cursor:pointer" onclick="openProcessAnsicht(${jsArg(p.itemId)})" title="Ansehen: Diagramm, Schritte und Befunde">
      <div class="ic-top"><div class="ic-title">🔀 ${esc(p.title)}</div>
        <button type="button" class="ic-png" onclick="event.stopPropagation();procModellPng(${jsArg(p.itemId)})" title="Als PNG herunterladen, in den Farben der Ansicht">🖼 PNG</button></div>
      <div class="ic-tags"><span class="ic-tag">.bpmn</span>${p.modifiedBy ? `<span class="ic-tag">${esc(p.modifiedBy)}</span>` : ''}${p.modified ? `<span class="ic-tag">${esc(fmtDate(p.modified))}</span>` : ''}</div>
      <div id="proc-link-${esc(p.itemId)}" style="margin-top:8px;font-size:.8rem;color:var(--c-muted)">…</div>
    </div>`;
  // Nach Werk gruppiert – ein Prozess gehört zu dem Werk, dessen Landkarte ihn führt.
  host.innerHTML = _procGruppen(rows).map(g => `
    <div style="margin-bottom:18px">
      <div style="font-weight:700;font-size:.9rem;color:var(--c-navy,#1A2644);margin:0 0 8px;display:flex;align-items:center;gap:8px">
        <span>${g.key ? '🏭' : '📄'} ${esc(g.titel)}</span>
        <span class="field-hint" style="font-weight:500">${g.rows.length} Modell${g.rows.length === 1 ? '' : 'e'}</span>
      </div>
      <div class="item-cards">${g.rows.map(karte).join('')}</div>
    </div>`).join('');
  // Verknüpfte Richtlinien pro Karte (aus dem BPMN-XML) – progressiv, mit Cache.
  rows.forEach(p => {
    const key = p.itemId + '|' + p.modified;
    const e = procLinksVon(key);
    // Nur ein vollständiger Eintrag darf den erneuten Griff zur Datei sparen.
    // Ältere Stände kannten weder Anlagen noch Unterprozesse – die werden einmal
    // nachgelesen, sonst bliebe die Warnung bei genau den Modellen aus, die
    // gerade im Cache liegen.
    if (e && !e.alt) _renderCardLink(p.itemId, e);
  });
  // Was fehlt, wird gelesen – fünf Dateien nebeneinander, nicht alle auf einmal:
  // Bei vierzig Modellen drosselt SharePoint sonst, und die ersten Karten
  // sollen nicht auf die letzte warten. Jede Karte zieht nach, sobald ihr
  // Eintrag da ist.
  procEintraegeLaden(rows, (p, e) => {
    if (e) _renderCardLink(p.itemId, e);
    else { const el = document.getElementById('proc-link-' + p.itemId); if (el) el.textContent = ''; }
  }).catch(() => {});
}

/** Ablage zur Auswahl: die Karten der Landkarte (ohne die leere Holding). Liegt
 *  ein Modell schon in einem anderen sichtbaren Ordner, etwa HOL, bleibt er wählbar. */
function _procAblageWerke(proc) {
  const sichtbar = (typeof lkWerkeSichtbar === 'function') ? lkWerkeSichtbar() : [];
  const werke = (typeof lkWerkeAuswahl === 'function') ? lkWerkeAuswahl() : sichtbar;
  const ordner = proc && proc.ordner;
  return (ordner && !werke.includes(ordner) && sichtbar.includes(ordner)) ? werke.concat(ordner) : werke;
}

/** Prozesse nach Werk gruppieren: erst die Werke in ihrer üblichen Reihenfolge,
 *  unbekannte Ordner danach, ganz zuletzt die Dateien ohne Werk. */
function _procGruppen(rows) {
  const werke = (typeof lkWerkeSichtbar === 'function') ? lkWerkeSichtbar()
    : ((typeof LK_WERKE !== 'undefined') ? LK_WERKE : []);
  // Bei aktiver Trennung nach Gesellschaft bleiben die Modelle fremder Werke
  // draußen. „Ohne Zuordnung" bleibt sichtbar: Diese Dateien gehören noch
  // niemandem, und wer sie versteckt, sorgt dafür, dass sie nie einsortiert werden.
  if (typeof trennungGreift === 'function' && trennungGreift()) {
    rows = rows.filter(p => !p.ordner || werke.includes(p.ordner));
  }
  const rang = (k) => { if (!k) return 9999; const i = werke.indexOf(k); return i < 0 ? 500 : i; };
  const label = (k) => k ? ((typeof lkWerkLabel === 'function') ? lkWerkLabel(k) : k) : 'Ohne Zuordnung';
  return [...new Set(rows.map(p => p.ordner || ''))]
    .sort((a, b) => rang(a) - rang(b) || a.localeCompare(b, 'de'))
    .map(k => ({ key: k, titel: label(k), rows: rows.filter(p => (p.ordner || '') === k) }));
}

/* ═══════════════════════════════════════════════════
   Gliederung der Modelle: Gesamtprozess → Unter- und Nebenprozesse
   ═══════════════════════════════════════════════════
   Die Liste zeigt die Modelle eines Werks als Baum. Oben stehen die
   Gesamtprozesse: Modelle, die in keinem anderen Modell desselben Werks
   stehen. Darunter, beliebig tief:
     ⊞ Unterprozess, im Ablauf eingebunden: ein Schritt im Diagramm ruft ihn auf
     ↳ Unterprozess, zugeordnet: gehört dazu, ohne dass ein Schritt ihn aufruft
     ⇢ Nebenprozess: läuft neben dem übergeordneten her, mit eigenem Ablauf
   Die Zuordnung steht wie die Regelwerke in der Dokumentation des Prozesses,
   und zwar beim übergeordneten Modell:
     Unterprozesse: Angebot; Auftrag
     [[rms:unter=<Datei-Kennung>,…]]
     Nebenprozesse: Reklamation
     [[rms:neben=<Datei-Kennung>,…]]
   Das untergeordnete Modell weiß davon nichts und muss nichts davon wissen.
   So kann ein Modell in mehreren Gesamtprozessen stehen und wird trotzdem
   einmal gepflegt, dieselbe Regel wie bei den Unterprozessen der Landkarte. */

const PROC_GL_MARKER = { u: /\[\[rms:unter=([^\]]*)\]\]/, n: /\[\[rms:neben=([^\]]*)\]\]/ };
const PROC_GL_ARTEN = {
  unter: { zeichen: '↳', label: 'Unterprozess', mehrzahl: 'Unterprozesse', titel: 'Teil des übergeordneten Prozesses' },
  neben: { zeichen: '⇢', label: 'Nebenprozess', mehrzahl: 'Nebenprozesse', titel: 'läuft neben dem übergeordneten Prozess her, mit eigenem Ablauf' },
};
const PROC_KACHELN_SPEICHER = 'rms_proc_kacheln';
let _procKacheln = null;             // Liste als Kacheln statt als Gliederung? (null = noch nicht gelesen)
let _procBaumOffen = new Set();      // aufgeklappte Zeilen, als Weg der Kennungen „A/B/C"
let _procBaumZeigen = new Set();     // Modelle, die überall aufgeklappt stehen sollen (gerade etwas zugeordnet)
let _procBaumVersucht = new Set();   // schon angefragte Dateien (Kennung|Stand): eine unlesbare wird nicht endlos nachgefragt
let _procBaumLaden = 0;              // laufende Lesevorgänge der Gliederung
let _procBaumTimer = null;
let _procGlDialog = null;            // { elternId, art } des offenen Zuordnen-Dialogs

function _procGlIds(text, re) {
  // Alle Stellen: Ältere Modelle mit Pool trugen die Angaben auch an der Kollaboration.
  const ids = [...String(text || '').matchAll(new RegExp(re.source, 'g'))].flatMap(m => m[1].split(','));
  return [...new Set(ids.map(s => s.trim()).filter(Boolean))];
}

/** Die zugeordneten Unter- (u) und Nebenprozesse (n) aus der Dokumentation oder dem ganzen XML. */
function procGliederungAusText(text) {
  const u = _procGlIds(text, PROC_GL_MARKER.u);
  return { u, n: _procGlIds(text, PROC_GL_MARKER.n).filter(id => !u.includes(id)) };
}

/** Klartext und Marker für die Dokumentation: erst lesbar für Menschen, dann für die App. */
function _procGliederungZeilen(gl) {
  const zeilen = [];
  [['u', 'unter'], ['n', 'neben']].forEach(([k, art]) => {
    const ids = [...new Set(((gl && Array.isArray(gl[k])) ? gl[k] : []).map(x => String(x).trim()).filter(Boolean))];
    if (!ids.length) return;
    const namen = ids.map(id => { const m = procModellVon(id); return _docFeld(m ? m.title : id); });
    zeilen.push(`${PROC_GL_ARTEN[art].mehrzahl}: ${namen.join('; ')}`);
    zeilen.push(`[[rms:${art}=${ids.join(',')}]]`);
  });
  return zeilen;
}

/**
 * Die Kinder eines Modells aus seinem Cache-Eintrag: erst die im Ablauf
 * eingebundenen (⊞), dann die zugeordneten Unter- und die Nebenprozesse.
 * Jedes Modell steht nur einmal da, eingebunden geht vor zugeordnet.
 * @returns {{id: string, art: string, quelle: string}[]} art 'unter' | 'neben', quelle 'ablauf' | 'zuordnung'
 */
function procGliederungAusEintrag(itemId, e) {
  const out = [];
  if (!e) return out;
  const eigen = String(itemId);
  const dazu = (id, art, quelle) => {
    id = String(id || '').trim();
    if (id && id !== eigen && !out.some(k => k.id === id)) out.push({ id, art, quelle });
  };
  (e.u || []).forEach(id => dazu(id, 'unter', 'ablauf'));
  ((e.g && e.g.u) || []).forEach(id => dazu(id, 'unter', 'zuordnung'));
  ((e.g && e.g.n) || []).forEach(id => dazu(id, 'neben', 'zuordnung'));
  return out;
}

/** Die Kinder eines Modells der Liste (leer, solange seine Datei ungelesen ist). */
function procGliederungKinder(itemId) {
  return procGliederungAusEintrag(itemId, procEintragVon(procModellVon(itemId)));
}

/** In welchen Modellen dieses als Unter- oder Nebenprozess steht. */
function procGliederungEltern(itemId) {
  const id = String(itemId);
  const out = [];
  (_processes || []).forEach(p => {
    const k = String(p.itemId) !== id && procGliederungKinder(p.itemId).find(x => x.id === id);
    if (k) out.push({ modell: p, art: k.art, quelle: k.quelle });
  });
  return out;
}

/** Steht `ziel` über beliebig viele Stufen unterhalb von `start`? Die Kreisprüfung. */
function procGliederungUnterhalb(start, ziel, gesehen) {
  const g = gesehen || new Set();
  for (const k of procGliederungKinder(start)) {
    if (k.id === String(ziel)) return true;
    if (g.has(k.id)) continue;
    g.add(k.id);
    if (procGliederungUnterhalb(k.id, ziel, g)) return true;
  }
  return false;
}

/**
 * Die Gesamtprozesse einer Gruppe (eines Werks): die Modelle, die in keinem
 * anderen Modell derselben Gruppe stehen. Steht ein Modell nur unter einem
 * Modell eines anderen Werks, bleibt es in seinem eigenen Werk oben, sonst
 * fände man es dort nicht mehr. Was nur über einen Kreis erreichbar wäre
 * (A in B, B in A), rückt ebenfalls nach oben: Verschwinden darf kein Modell.
 * @param {object[]} rows die Modelle der Gruppe, in der Reihenfolge der Liste
 * @param {(id: string) => {id: string}[]} kinderVon
 * @returns {string[]} Datei-Kennungen der obersten Modelle
 */
function procGliederungWurzeln(rows, kinderVon) {
  const ids = rows.map(p => String(p.itemId));
  const hier = new Set(ids);
  const kinder = (id) => kinderVon(id).map(k => String(k.id)).filter(k => hier.has(k) && k !== id);
  const unten = new Set();
  ids.forEach(id => kinder(id).forEach(k => unten.add(k)));
  const wurzeln = ids.filter(id => !unten.has(id));
  const erreicht = new Set();
  const lauf = (id) => { if (erreicht.has(id)) return; erreicht.add(id); kinder(id).forEach(lauf); };
  wurzeln.forEach(lauf);
  ids.forEach(id => { if (!erreicht.has(id)) { wurzeln.push(id); lauf(id); } });
  return wurzeln;
}

/* ── Die Liste als Gliederung ── */

function _procListeAlsKacheln() {
  if (_procKacheln === null) _procKacheln = _procGemerkt(PROC_KACHELN_SPEICHER, false);
  return _procKacheln;
}

function procListFormSetzen(form) {
  _procKacheln = form === 'kacheln';
  _procMerken(PROC_KACHELN_SPEICHER, _procKacheln);
  renderProzesseList();
}

/** Was eine Zeichnung der Gliederung braucht: Suche, Recht, sichtbare Modelle, wer wie oft eingeordnet ist. */
function _procBaumCtx(q) {
  const gruppen = _procGruppen(_processes || []);   // berücksichtigt die Trennung nach Gesellschaft
  const sichtbar = new Set();
  gruppen.forEach(g => g.rows.forEach(p => sichtbar.add(String(p.itemId))));
  const elternZahl = new Map();
  sichtbar.forEach(id => procGliederungKinder(id).forEach(k => {
    if (sichtbar.has(k.id)) elternZahl.set(k.id, (elternZahl.get(k.id) || 0) + 1);
  }));
  return { q: String(q || '').toLowerCase().trim(), gruppen, sichtbar, elternZahl, treffer: new Map(),
    canWrite: typeof canWriteTab !== 'function' || canWriteTab('prozesse') };
}

function _procTitelVon(id) { const p = procModellVon(id); return p ? String(p.title || '') : ''; }

/** Die Kinder, die in dieser Sicht erscheinen: sichtbare Modelle, dazu Zuordnungen auf gelöschte. */
function _procBaumKinder(id, ctx) {
  return procGliederungKinder(id)
    .filter(k => ctx.sichtbar.has(k.id) || (k.quelle === 'zuordnung' && !procModellVon(k.id)))
    .sort((a, b) => (a.art === b.art ? 0 : (a.art === 'unter' ? -1 : 1))
      || _procTitelVon(a.id).localeCompare(_procTitelVon(b.id), 'de'));
}

/** Trifft die Suche dieses Modell oder eines darunter? Dann steht es da, aufgeklappt bis zum Treffer. */
function _procBaumTrifft(id, ctx, pfad) {
  if (ctx.treffer.has(id)) return ctx.treffer.get(id);
  let ja = _procTitelVon(id).toLowerCase().includes(ctx.q);
  if (!ja && !pfad.includes(id)) ja = _procBaumKinder(id, ctx).some(k => _procBaumTrifft(k.id, ctx, pfad.concat(id)));
  ctx.treffer.set(id, ja);
  return ja;
}

/** Eine Zeile der Gliederung und, wenn sie aufgeklappt ist, alles darunter. */
function _procBaumKnoten(id, pfad, kante, gruppe, ctx) {
  const tiefe = pfad.length;
  const eltern = tiefe ? pfad[tiefe - 1] : '';
  const art = kante ? PROC_GL_ARTEN[kante.art] : null;
  const kanteHtml = kante
    ? `<span class="pg-art pg-art-${kante.art}" title="${esc(kante.quelle === 'ablauf'
        ? 'Unterprozess, im Ablauf eingebunden: Ein Schritt im Diagramm ruft dieses Modell auf. Lösen lässt es sich dort.'
        : art.label + ': ' + art.titel)}">${kante.quelle === 'ablauf' ? '⊞' : art.zeichen} ${art.label}</span>` : '';
  const loesen = (kante && kante.quelle === 'zuordnung' && ctx.canWrite)
    ? `<button type="button" class="pg-knopf" onclick="procGliederungLoesen(${jsArg(eltern)}, ${jsArg(id)})"
        title="Zuordnung lösen, das Modell selbst bleibt">✕</button>` : '';
  const p = procModellVon(id);
  if (!p) {
    return `<div class="pg-zeile pg-fehlt" style="--pg-tiefe:${tiefe}">
      <span class="pg-auf"></span>${kanteHtml}
      <div class="pg-haupt"><span class="pg-titel">Modell fehlt</span>
        <div class="pg-info">Zugeordnet, aber nicht mehr vorhanden, vielleicht gelöscht. ✕ entfernt die Zuordnung.</div></div>
      <div class="pg-aktionen">${loesen}</div></div>`;
  }
  const kreis = pfad.includes(id);
  const kinder = kreis ? [] : _procBaumKinder(id, ctx)
    .filter(k => !ctx.q || _procBaumTrifft(k.id, ctx, pfad.concat(id)));
  const schluessel = pfad.concat(id).join('/');
  const offen = !!kinder.length && (!!ctx.q || _procBaumOffen.has(schluessel) || _procBaumZeigen.has(id));
  const nU = kinder.filter(k => k.art === 'unter').length, nN = kinder.length - nU;
  const zahl = [nU ? `${nU} ${nU === 1 ? 'Unterprozess' : 'Unterprozesse'}` : '',
    nN ? `${nN} ${nN === 1 ? 'Nebenprozess' : 'Nebenprozesse'}` : ''].filter(Boolean).join(' · ');
  const fremd = (p.ordner || '') !== (gruppe || '')
    ? `<span class="ic-tag" title="liegt im Ordner eines anderen Werks">🏭 ${esc(_procWerkLabel(p) || 'ohne Werk')}</span>` : '';
  const geteilt = ctx.elternZahl.get(String(id)) || 0;
  const zeile = `<div class="pg-zeile${tiefe ? '' : ' pg-oben'}" style="--pg-tiefe:${tiefe}">
      <button type="button" class="pg-auf" ${kinder.length
        ? `onclick="procBaumUmschalten(${jsArg(schluessel)}, ${jsArg(id)})" aria-expanded="${offen}" title="${offen ? 'Zuklappen' : 'Aufklappen'}"`
        : 'disabled tabindex="-1"'}>${kinder.length ? (offen ? '▾' : '▸') : ''}</button>
      ${kanteHtml}
      <div class="pg-haupt">
        <button type="button" class="pg-titel" onclick="openProcessAnsicht(${jsArg(id)})" title="Ansehen: Diagramm, Schritte und Befunde">🔀 ${esc(p.title)}</button>
        ${zahl ? `<span class="pg-zahl">${zahl}</span>` : ''}
        ${fremd}${geteilt > 1 ? `<span class="ic-tag" title="steht in ${geteilt} Prozessen, einmal gepflegt, gilt für alle">⇄ ${geteilt}</span>` : ''}
        ${kreis ? '<span class="ic-tag" style="background:#fef3c7;color:#92400e" title="Dieses Modell steht in diesem Zweig schon weiter oben">↻ Kreis</span>' : ''}
        ${!kreis && typeof pfUeberHtml === 'function' && (tiefe || !pfIstHauptprozess(id)) ? pfUeberHtml(id, tiefe ? pfad[0] : '') : ''}
        <div class="pg-info" data-proc-link="${esc(id)}"></div>
      </div>
      <div class="pg-aktionen">
        <button type="button" class="pg-knopf" onclick="procModellPng(${jsArg(id)})" title="Als PNG herunterladen, in den Farben der Ansicht">🖼 PNG</button>
        ${!kreis && procGliederungKinder(id).some(k => k.art === 'unter') ? `<button type="button" class="pg-knopf" onclick="procPaketHerunterladen(${jsArg(id)})"
          title="Mit allen Unterprozessen als ZIP: jede BPMN-Datei, je ein Bild und eine Übersicht der Gliederung">⬇ mit Unterprozessen</button>` : ''}
        ${!tiefe && typeof pfStatusHtml === 'function' && pfIstHauptprozess(id) ? pfStatusHtml(id) : ''}
        ${ctx.canWrite && !kreis ? `<button type="button" class="pg-knopf" onclick="procGliederungDialog(${jsArg(id)})"
          title="Ein vorhandenes Modell als Unter- oder Nebenprozess zuordnen oder ein neues anlegen">+ Unter-/Nebenprozess</button>` : ''}
        ${loesen}
      </div>
    </div>`;
  return zeile + (offen ? kinder.map(k => _procBaumKnoten(k.id, pfad.concat(id), k, gruppe, ctx)).join('') : '');
}

/** Die Gliederung zeichnen: je Werk erst die Gesamtprozesse, dann die Modelle, die noch für sich stehen. */
function _renderProcBaum(host) {
  const q = (document.getElementById('search-proc')?.value || '');
  // Erst lesen, was fehlt: Die Gliederung steht in den Dateien. Danach baut
  // sie sich neu auf (siehe _procBaumBald).
  const zuLesen = (_processes || []).filter(p => {
    const e = procEintragVon(p);
    return (!e || e.alt) && !_procBaumVersucht.has(p.itemId + '|' + p.modified);
  });
  if (zuLesen.length) {
    zuLesen.forEach(p => _procBaumVersucht.add(p.itemId + '|' + p.modified));
    _procBaumLaden++;
    procEintraegeLaden(zuLesen, () => _procBaumBald())
      .catch(() => {})
      .finally(() => { _procBaumLaden--; _procBaumBald(); });
  }
  const ctx = _procBaumCtx(q);
  const block = (titel, ids, gruppe) => ids.length ? `
      ${titel ? `<div class="pg-unterkopf">${titel}</div>` : ''}
      <div class="pg-baum">${ids.map(id => _procBaumKnoten(id, [], null, gruppe, ctx)).join('')}</div>` : '';
  const gruppenHtml = ctx.gruppen.map(g => {
    const wurzeln = procGliederungWurzeln(g.rows, procGliederungKinder)
      .filter(id => !ctx.q || _procBaumTrifft(id, ctx, []));
    if (!wurzeln.length) return '';
    const gesamt = wurzeln.filter(id => _procBaumKinder(id, ctx).length);
    const einzeln = wurzeln.filter(id => !gesamt.includes(id));
    return `<div class="pg-gruppe">
      <div class="pg-gruppe-kopf">
        <span>${g.key ? '🏭' : '📄'} ${esc(g.titel)}</span>
        <span class="field-hint">${g.rows.length} Modell${g.rows.length === 1 ? '' : 'e'}${
          gesamt.length ? ` · ${gesamt.length} Gesamtprozess${gesamt.length === 1 ? '' : 'e'}` : ''}</span>
      </div>
      ${block(gesamt.length ? 'Gesamtprozesse' : '', gesamt, g.key)}
      ${block(gesamt.length ? 'Weitere Modelle, noch ohne Unter- oder Nebenprozess' : '', einzeln, g.key)}
    </div>`;
  }).join('');
  host.innerHTML = `
    <div class="pg-kopf">
      <span class="field-hint">Oben die Gesamtprozesse, darunter ⊞ eingebundene und ↳ zugeordnete Unterprozesse sowie ⇢ Nebenprozesse, beliebig tief.${
        _procBaumLaden ? ' <b>Die Gliederung wird noch aus den Modellen gelesen …</b>' : ''}</span>
      <span class="toolbar-spacer"></span>
      <button type="button" class="btn btn-ghost btn-sm" onclick="procBaumAlle(true)">Alle aufklappen</button>
      <button type="button" class="btn btn-ghost btn-sm" onclick="procBaumAlle(false)">Alle zuklappen</button>
    </div>
    ${gruppenHtml || (typeof emptyState === 'function' ? emptyState('Keine Treffer.', '🔍') : '<div class="field-hint">Keine Treffer.</div>')}`;
  (_processes || []).forEach(p => { const e = procEintragVon(p); if (e && !e.alt) _renderCardLink(p.itemId, e); });
}

/** Neu zeichnen, sobald weitere Dateien gelesen sind – gebündelt, nicht je Datei. */
function _procBaumBald() {
  clearTimeout(_procBaumTimer);
  _procBaumTimer = setTimeout(() => {
    if (_prozModus === 'liste' && !_procListeAlsKacheln() && document.getElementById('proc-cards')) _renderProcCards();
  }, 300);
}

function procBaumUmschalten(schluessel, id) {
  const offen = _procBaumOffen.has(schluessel) || _procBaumZeigen.has(String(id));
  _procBaumZeigen.delete(String(id));
  if (offen) _procBaumOffen.delete(schluessel); else _procBaumOffen.add(schluessel);
  _renderProcCards();
}

function procBaumAlle(auf) {
  _procBaumOffen = new Set();
  _procBaumZeigen = new Set();
  if (auf) {
    const ctx = _procBaumCtx('');
    const sammeln = (id, pfad) => {
      if (pfad.includes(id)) return;
      const kinder = _procBaumKinder(id, ctx);
      if (!kinder.length) return;
      const weg = pfad.concat(id);
      _procBaumOffen.add(weg.join('/'));
      kinder.forEach(k => sammeln(k.id, weg));
    };
    ctx.gruppen.forEach(g => procGliederungWurzeln(g.rows, procGliederungKinder).forEach(id => sammeln(id, [])));
  }
  _renderProcCards();
}

/* ── Zuordnen, lösen, neu anlegen ── */

/**
 * Ein Modell einem anderen als Unter- oder Nebenprozess zuordnen oder die
 * Zuordnung lösen (art leer). Geschrieben wird nur die Datei des
 * übergeordneten Modells, und dort nur die Dokumentation des Prozesses:
 * Diagramm, Regelwerke, Anlagen und Beschreibung bleiben, wie sie sind.
 * @returns {Promise<boolean>} gespeichert?
 */
async function procGliederungSetzen(elternId, kindId, art) {
  if (typeof canWriteTab === 'function' && !canWriteTab('prozesse')) { toast('Nur Lesezugriff auf „Prozesse".', 'error'); return false; }
  const eltern = procModellVon(elternId);
  const kind = String(kindId || '');
  if (!eltern || !kind) { toast('Modell nicht gefunden, bitte neu laden.', 'error'); return false; }
  if (art && (kind === String(elternId) || procGliederungUnterhalb(kind, elternId))) {
    toast('Das ergäbe einen Kreis: Dieses Modell steht bereits über dem gewählten.', 'error');
    return false;
  }
  try {
    const xml = await spGetProcessXml(eltern.itemId);
    if (!/<(\w+:)?definitions[\s>]/i.test(String(xml || ''))) throw new Error('Die Datei enthält kein Diagramm. Erst öffnen und speichern.');
    const gl = procGliederungAusText(xml);
    gl.u = gl.u.filter(x => x !== kind);
    gl.n = gl.n.filter(x => x !== kind);
    if (art === 'unter') gl.u.push(kind);
    if (art === 'neben') gl.n.push(kind);
    const neu = procXmlDokuNeu(xml, { gl });
    await spSaveProcess(eltern.title, neu, eltern.ordner || '');
    try { _processes = await spListProcesses(); } catch (e) { /* dann mit der alten Liste */ }
    const q = procModellVon(eltern.itemId);
    if (q) procLinksMerken(q.itemId + '|' + q.modified, procEintragAusXml(neu));
    // Zeigt die Ansicht gerade dieses Modell, gibt ihr Download die neue Datei heraus.
    if (_procAnsicht && _procEditing && String(_procEditing.itemId) === String(eltern.itemId)) _procAnsichtXml = _procPfeileRichten(neu).xml;
    return true;
  } catch (e) {
    toast('Speichern fehlgeschlagen: ' + e.message, 'error');
    return false;
  }
}

/** Nach einer Änderung die Sicht auffrischen, aus der sie kam: Liste oder Ansicht. */
function _procGliederungNachher() {
  if (_procAnsicht && document.getElementById('proc-ansicht') && _procEditing) {
    _procAnsichtenLeiste(_procEditing.itemId, _procPfad.length ? procModellVon(_procPfad[_procPfad.length - 1]) : null);
    return;
  }
  if (document.getElementById('proc-cards')) _renderProcCards();
}

async function procGliederungLoesen(elternId, kindId) {
  const e = procModellVon(elternId), k = procModellVon(kindId);
  if (!e) { toast('Modell nicht gefunden, bitte neu laden.', 'error'); return; }
  const ok = await uiConfirm(
    `${k ? '„' + esc(k.title) + '"' : 'Die Zuordnung auf das fehlende Modell'} nicht mehr unter „${esc(e.title)}" führen?<br>
     <span class="field-hint">Das Modell selbst bleibt, wie es ist. Nur die Zuordnung in „${esc(e.title)}" fällt weg.</span>`,
    { title: 'Zuordnung lösen', okLabel: 'Lösen', html: true });
  if (!ok) return;
  if (await procGliederungSetzen(elternId, kindId, '')) {
    toast('Zuordnung gelöst ✓', 'success');
    _procGliederungNachher();
  }
}

/** Modelle, die sich zuordnen lassen: nicht das eigene, nicht schon darunter, kein Kreis. Das eigene Werk zuerst. */
function procGlKandidaten(elternId, filter) {
  const eigen = String(elternId);
  const eltern = procModellVon(eigen);
  const schon = new Set(procGliederungKinder(eigen).map(k => k.id));
  const f = String(filter || '').trim().toLowerCase();
  const werke = (typeof lkWerkeSichtbar === 'function') ? lkWerkeSichtbar() : [];
  const getrennt = typeof trennungGreift === 'function' && trennungGreift();
  const hier = (p) => Number((p.ordner || '') === ((eltern && eltern.ordner) || ''));
  return (_processes || [])
    .filter(p => String(p.itemId) !== eigen && !schon.has(String(p.itemId)))
    .filter(p => !getrennt || !p.ordner || werke.includes(p.ordner))
    .filter(p => !procGliederungUnterhalb(p.itemId, eigen))
    .filter(p => !f || [p.title, p.ordner, _procWerkLabel(p)].join(' ').toLowerCase().includes(f))
    .sort((a, b) => (hier(b) - hier(a)) || String(a.title).localeCompare(String(b.title), 'de'));
}

async function procGliederungDialog(elternId) {
  if (typeof canWriteTab === 'function' && !canWriteTab('prozesse')) { toast('Nur Lesezugriff auf „Prozesse".', 'error'); return; }
  const eltern = procModellVon(elternId);
  if (!eltern) { toast('Dieses Modell gibt es nicht mehr, bitte neu laden.', 'error'); return; }
  _procGlDialog = { elternId: String(elternId), art: 'unter' };
  const name = esc(eltern.title);
  openModal(`
    <div class="modal-header"><h3>Unter- oder Nebenprozess zu „${name}"</h3>
      <button class="modal-close" onclick="closeModal()">×</button></div>
    <div class="modal-body">
      <div class="pg-arten">
        <label class="pg-artwahl"><input type="radio" name="pg-art" value="unter" checked onchange="procGlArtWahl(this.value)">
          <span><b>↳ Unterprozess</b><br><span class="field-hint">ein Teil von „${name}". Soll ein bestimmter Schritt ihn aufrufen, binden Sie ihn im Modeler an diesem Schritt als ⊞ ein.</span></span></label>
        <label class="pg-artwahl"><input type="radio" name="pg-art" value="neben" onchange="procGlArtWahl(this.value)">
          <span><b>⇢ Nebenprozess</b><br><span class="field-hint">läuft neben „${name}" her, mit eigenem Ablauf, etwa die Reklamation neben der Auftragsabwicklung.</span></span></label>
      </div>
      <div class="form-group full"><label for="pg-suche">Vorhandenes Modell zuordnen</label>
        <input type="text" id="pg-suche" class="form-control" placeholder="Name oder Werk …" autocomplete="off"
          oninput="procGlListe()" onkeydown="procGlTaste(event)"></div>
      <div id="pg-liste" class="pg-liste"><div class="field-hint">Die Modelle werden gelesen …</div></div>
      <div class="form-group full" style="margin-top:14px"><label for="pg-neu">Oder neu anlegen</label>
        <div style="display:flex;gap:6px">
          <input type="text" id="pg-neu" class="form-control" placeholder="Name des neuen Modells" onkeydown="procGlNeuTaste(event)">
          <button type="button" class="btn btn-outline btn-sm" onclick="procGlNeu()">+ Anlegen</button>
        </div>
        <div class="field-hint">Ein Grundgerüst im Ordner ${eltern.ordner ? 'von ' + esc(_procWerkLabel(eltern)) : 'ohne Werk'}, gleich zugeordnet. Modelliert wird es danach im Modeler.</div>
      </div>
    </div>
    <div class="modal-footer"><button class="btn btn-outline" onclick="closeModal()">Schließen</button></div>`);
  setTimeout(() => { const f = document.getElementById('pg-suche'); if (f) f.focus(); }, 30);
  // Die Kreisprüfung braucht die Gliederung aller Modelle.
  try { await procEintraegeLaden(); } catch (e) { /* dann mit dem, was da ist */ }
  procGlListe();
}

function procGlArtWahl(art) {
  if (!_procGlDialog) return;
  _procGlDialog.art = art === 'neben' ? 'neben' : 'unter';
  procGlListe();
}

function procGlListe() {
  const host = document.getElementById('pg-liste');
  const d = _procGlDialog;
  if (!host || !d) return;
  const f = (document.getElementById('pg-suche') || {}).value || '';
  const liste = procGlKandidaten(d.elternId, f);
  const art = PROC_GL_ARTEN[d.art];
  if (!liste.length) {
    host.innerHTML = `<div class="field-hint">${f ? 'Kein passendes Modell. Unten lässt es sich neu anlegen.' : 'Kein weiteres Modell steht zur Wahl.'}</div>`;
    return;
  }
  host.innerHTML = liste.slice(0, 40).map(p => {
    const schonIn = procGliederungEltern(p.itemId);
    return `<button type="button" class="pg-wahl" onclick="procGlZuordnen(${jsArg(p.itemId)})" title="Als ${art.label} zuordnen">
      <span class="pg-wahl-name">🔀 ${esc(p.title)}</span>
      <span class="field-hint">${esc(_procWerkLabel(p) || 'ohne Werk')}${schonIn.length ? ' · steht schon unter ' + esc(schonIn.map(x => x.modell.title).join(', ')) : ''}</span>
      <span class="pg-wahl-art">${art.zeichen} als ${art.label}</span>
    </button>`;
  }).join('') + (liste.length > 40 ? `<div class="field-hint">… und ${liste.length - 40} weitere. Die Suche grenzt ein.</div>` : '');
}

/** Eingabetaste in der Suche: Bleibt genau ein Treffer, wird er zugeordnet. */
function procGlTaste(ev) {
  if (!ev || ev.key !== 'Enter' || !_procGlDialog) return;
  ev.preventDefault();
  const liste = procGlKandidaten(_procGlDialog.elternId, (document.getElementById('pg-suche') || {}).value || '');
  if (liste.length === 1) procGlZuordnen(liste[0].itemId);
}

function procGlNeuTaste(ev) {
  if (!ev || ev.key !== 'Enter') return;
  ev.preventDefault();
  procGlNeu();
}

async function procGlZuordnen(kindId) {
  const d = _procGlDialog;
  if (!d) return;
  const k = procModellVon(kindId), e = procModellVon(d.elternId);
  if (!(await procGliederungSetzen(d.elternId, kindId, d.art))) return;
  closeModal();
  _procBaumZeigen.add(String(d.elternId));
  toast(`„${k ? k.title : 'Modell'}" steht jetzt als ${PROC_GL_ARTEN[d.art].label} unter „${e ? e.title : ''}" ✓`, 'success');
  _procGliederungNachher();
}

/** Ein neues Modell anlegen (Grundgerüst nach Hausschema, im Ordner des übergeordneten) und gleich zuordnen. */
async function procGlNeu() {
  const d = _procGlDialog;
  if (!d) return;
  if (typeof canWriteTab === 'function' && !canWriteTab('prozesse')) { toast('Nur Lesezugriff auf „Prozesse".', 'error'); return; }
  const name = String((document.getElementById('pg-neu') || {}).value || '').trim();
  if (!name) { toast('Bitte einen Namen angeben.', 'error'); return; }
  const eltern = procModellVon(d.elternId);
  if (!eltern) { toast('Modell nicht gefunden, bitte neu laden.', 'error'); return; }
  const werk = eltern.ordner || '';
  const doppel = procNamensDoppel(name).find(p => (p.ordner || '') === werk);
  if (doppel) {
    toast(`Ein Modell „${doppel.title}" gibt es hier schon. Es steht oben in der Liste zum Zuordnen.`, 'error');
    const f = document.getElementById('pg-suche');
    if (f) { f.value = doppel.title; procGlListe(); }
    return;
  }
  try {
    const erzeugt = _bpmnFromText('', name, []);
    const item = await spSaveProcess(name, erzeugt.xml, werk);
    if (!item || !item.id) throw new Error('keine Kennung erhalten');
    try { _processes = await spListProcesses(); } catch (e) { /* unten nachgetragen */ }
    if (!procModellVon(item.id)) {
      (_processes = _processes || []).push({ itemId: String(item.id), name: name + '.bpmn', title: name, ordner: werk,
        modified: item.lastModifiedDateTime || '', modifiedBy: '' });
    }
    const m = procModellVon(item.id);
    procLinksMerken(m.itemId + '|' + (m.modified || ''), procEintragAusXml(erzeugt.xml));
    if (!(await procGliederungSetzen(d.elternId, item.id, d.art))) return;
    closeModal();
    _procBaumZeigen.add(String(d.elternId));
    toast(`„${name}" angelegt und als ${PROC_GL_ARTEN[d.art].label} zugeordnet ✓`, 'success');
    _procGliederungNachher();
  } catch (e) {
    toast('Anlegen fehlgeschlagen: ' + e.message, 'error');
  }
}

/**
 * Modelle, die noch direkt im Prozesse-Ordner liegen, in den Ordner ihres Werks
 * verschieben. Welches Werk gemeint ist, sagt die Landkarte: das Werk, dessen
 * Kachel auf das Modell zeigt. Zeigen Kacheln aus zwei Werken darauf, bleibt es
 * liegen – diese Entscheidung kann die App nicht treffen.
 */
async function prozessAblageAufraeumen() {
  if (typeof canWriteTab === 'function' && !canWriteTab('prozesse')) { toast('Nur Lesezugriff auf „Prozesse".', 'error'); return; }
  if (typeof lkDatenLaden === 'function') { try { await lkDatenLaden(); } catch (e) { /* Startbestand reicht */ } }
  const kacheln = (typeof lkAlleKacheln === 'function') ? lkAlleKacheln() : [];
  const offen = (_processes || []).filter(p => !(p.ordner || ''));
  const plan = [], mehrdeutig = [];
  offen.forEach(p => {
    const passt = (v) => v.id === p.itemId
      || (!!v.name && String(v.name).trim().toLowerCase() === String(p.title).trim().toLowerCase());
    const werke = [...new Set(kacheln
      .filter(x => ((typeof lkModellVerweise === 'function') ? lkModellVerweise(x.kachel) : []).some(passt))
      .map(x => x.werk))];
    if (werke.length === 1) plan.push({ p, werk: werke[0] });
    else if (werke.length > 1) mehrdeutig.push(p);
  });
  const rest = offen.length - plan.length;
  if (!plan.length) {
    toast(offen.length ? 'Kein Modell lässt sich eindeutig einem Werk zuordnen. Bitte im Modell selbst wählen.' : 'Alle Modelle liegen bereits im Ordner ihres Werks.',
      plan.length ? 'success' : 'error');
    return;
  }
  const ok = await uiConfirm(
    `${plan.length} Modell(e) in den Ordner ihres Werks verschieben?<br><span class="field-hint">Die Kennung der Dateien bleibt erhalten. Landkarte, Mindmap und Regelwerks-Verknüpfungen überstehen den Umzug.${
      rest ? ` ${rest} weitere(s) bleibt liegen${mehrdeutig.length ? `, davon ${mehrdeutig.length} von mehreren Werken verknüpft` : ''}.` : ''}</span>`,
    { title: 'Ablage aufräumen', okLabel: `${plan.length} verschieben`, html: true });
  if (!ok) return;
  let done = 0, fail = 0;
  for (const e of plan) {
    try { await spMoveProcess(e.p.itemId, e.werk); done++; }
    catch (err) { console.warn('Umzug fehlgeschlagen:', e.p.title, err.message); fail++; }
  }
  await refreshProzesse();
  toast(`${done} Modell(e) einsortiert${fail ? `, ${fail} fehlgeschlagen` : ''} ✓`, fail ? 'error' : 'success');
}

/* ── Pfeile aus dem alten Generator ──
   Die Reparatur selbst steht in js/prozessschema.js (prozessPfeileReparieren):
   Sie führt nur Pfeile neu, die ins Leere oder durch den eigenen Kasten laufen. */
function _procPfeileRichten(xml) {
  return typeof prozessPfeileReparieren === 'function' ? prozessPfeileReparieren(xml) : { xml, repariert: [] };
}

function _procPfeileSatz(n) {
  return n === 1 ? 'Ein Pfeil lief ins Leere oder durch den eigenen Kasten und ist jetzt richtig gezogen.'
    : `${n} Pfeile liefen ins Leere oder durch den eigenen Kasten und sind jetzt richtig gezogen.`;
}

/**
 * Alle Modelle auf solche Pfeile prüfen und sie in der Datei korrigieren.
 * Erst wird nur gelesen und gezählt, gespeichert wird nach Rückfrage.
 * SharePoint legt je Modell eine neue Version an, die alte bleibt im
 * Versionsverlauf und lässt sich dort wiederherstellen.
 */
async function prozessPfeilePruefen() {
  if (typeof canWriteTab === 'function' && !canWriteTab('prozesse')) { toast('Nur Lesezugriff auf „Prozesse".', 'error'); return; }
  if (!_processes) { try { _processes = await spListProcesses(); } catch (e) { toast('Modelle nicht lesbar: ' + e.message, 'error'); return; } }
  const alle = (_processes || []).slice();
  if (!alle.length) { toast('Es gibt noch keine Modelle.', 'error'); return; }
  toast(`${alle.length} Modelle werden gelesen …`);
  const plan = [], unlesbar = [];
  let naechstes = 0;
  // Zu viert lesen: schnell genug für hundert Modelle, ohne Graph zu drosseln.
  await Promise.all([0, 1, 2, 3].map(async () => {
    while (naechstes < alle.length) {
      const p = alle[naechstes++];
      try {
        const r = _procPfeileRichten(await spGetProcessXml(p.itemId));
        if (r.repariert.length) plan.push({ p, xml: r.xml, n: r.repariert.length, quer: r.repariert.filter(x => x.ueberschneidung).length });
      } catch (e) { unlesbar.push(p.title); }
    }
  }));
  const nichtGelesen = unlesbar.length ? ` ${unlesbar.length} Modell(e) waren nicht lesbar: ${unlesbar.join(', ')}.` : '';
  if (!plan.length) {
    toast(`Alle ${alle.length - unlesbar.length} gelesenen Modelle sind in Ordnung.${nichtGelesen}`, unlesbar.length ? 'error' : 'success');
    return;
  }
  plan.sort((a, b) => String(a.p.title).localeCompare(String(b.p.title), 'de'));
  const pfeile = plan.reduce((s, e) => s + e.n, 0);
  const ok = await uiConfirm(
    `In ${plan.length} von ${alle.length} Modellen laufen ${pfeile} Pfeil(e) ins Leere oder durch den eigenen Kasten:
     <ul style="margin:8px 0 8px 18px;padding:0;max-height:240px;overflow:auto">${plan.map(e =>
       `<li>${esc(e.p.title)}${e.p.ordner ? ` <span class="field-hint">(${esc(e.p.ordner)})</span>` : ''}: ${e.n} Pfeil${e.n > 1 ? 'e' : ''}${
         e.quer ? ` <span class="field-hint">, davon ${e.quer} mit Überschneidung</span>` : ''}</li>`).join('')}</ul>
     <span class="field-hint">Nur diese Pfeile werden neu gezogen, alles andere bleibt, wie es ist. SharePoint legt je Modell eine neue Version an, die alte bleibt im Versionsverlauf.${esc(nichtGelesen)}</span>`,
    { title: '↪ Pfeile prüfen', okLabel: `${plan.length} Modell${plan.length > 1 ? 'e' : ''} korrigieren`, html: true });
  if (!ok) return;
  let fertig = 0;
  const fehlgeschlagen = [];
  for (const e of plan) {
    try { await spSaveProcess(e.p.title, e.xml, e.p.ordner || ''); fertig++; }
    catch (err) { console.warn('Pfeile speichern fehlgeschlagen:', e.p.title, err.message); fehlgeschlagen.push(e.p.title); }
  }
  await refreshProzesse();
  toast(`${fertig} Modell(e) korrigiert ✓${fehlgeschlagen.length ? ` Nicht gespeichert: ${fehlgeschlagen.join(', ')}` : ''}`,
    fehlgeschlagen.length ? 'error' : 'success');
}

/** Die Zeile unter einer Karte: Richtlinien, Anlagen, Unterprozesse – aus dem Cache-Eintrag. */
function _renderCardLink(itemId, e) {
  // Eine Karte (Kacheln) oder jede Zeile der Gliederung, in der das Modell
  // steht – ein geteiltes Modell steht dort unter mehreren Gesamtprozessen.
  const ziele = [document.getElementById('proc-link-' + itemId),
    ...document.querySelectorAll('[data-proc-link="' + String(itemId).replace(/"/g, '') + '"]')].filter(Boolean);
  if (!ziele.length) return;
  const html = _procKarteZeileHtml(itemId, e);
  ziele.forEach(z => { z.innerHTML = html; });
}

function _procKarteZeileHtml(itemId, e) {
  const ids = e.p, docs = e.d, kaputt = e.k;
  const anlagen = docs ? `<span class="ic-tag" title="hinterlegte Dokumente">📎 ${docs}</span>` : '';
  // ⊞ n: bindet n Modelle ein · ↰ n: ist in n Modellen eingebunden – wer das
  // Modell ändert, ändert es dort mit.
  const unter = (e.u || []).length
    ? `<span class="ic-tag" style="background:#e6eef8;color:#1A2644" title="bindet ${e.u.length} Unterprozess${e.u.length > 1 ? 'e' : ''} ein">⊞ ${e.u.length}</span>` : '';
  const oben = procEingebundenIn(itemId);
  const drin = oben.length
    ? `<span class="ic-tag" style="background:#e6eef8;color:#1A2644" title="eingebunden in: ${esc(oben.map(p => p.title).join(', '))}">↰ ${oben.length}</span>` : '';
  const pmInfo = (e.m && e.m.status && typeof pzStatusInfo === 'function') ? pzStatusInfo(e.m.status) : null;
  const status = pmInfo ? `<span class="ic-tag" style="background:${pmInfo.farbe};color:#fff" title="Status im Prozessmanagement">${esc(pmInfo.label)}</span>` : '';
  const extra = [status, anlagen, unter, drin].filter(Boolean).join(' ');
  if (kaputt) {
    return `<span class="ic-tag" style="background:#fef3c7;color:#92400e"
      title="Die Datei enthält kein Diagramm. Öffnen und speichern repariert sie, die Verknüpfungen bleiben.">⚠ kein Diagramm: öffnen und speichern</span> ${extra}`;
  }
  if (!ids || !ids.length) return `<span style="color:var(--c-faint)">keine Richtlinie verknüpft</span> ${extra}`;
  return '🔗 ' + ids.map(id => {
    const pol = policyZuId(id);
    return `<span class="ic-tag" style="background:#eef2ff;color:#3730a3">${esc(pol ? pol.title : 'Richtlinie ' + id)}</span>`;
  }).join(' ') + (extra ? ' ' + extra : '');
}

function _parsePolicyIds(xml) {
  // Alle Stellen zusammen (Prozess und, bei älteren Modellen mit Pool, Kollaboration).
  const ids = [...String(xml || '').matchAll(new RegExp(PROC_POLICY_MARKER.source, 'g'))].flatMap(m => m[1].split(','));
  return [...new Set(ids.map(s => s.trim()).filter(Boolean))];
}

/**
 * Der Cache-Eintrag eines Modells aus seinem XML – die eine Stelle, die die
 * Form bestimmt (Prozessliste, Mindmap und Editor lesen alle hierüber).
 * @returns {{p:string[], d:number, k:boolean, i:string, u:string[]}}
 */
function procEintragAusXml(xml) {
  const s = String(xml || '');
  return {
    p: _parsePolicyIds(s),
    d: _parseProcessDocs(s).length,
    k: !/<(bpmn:)?definitions[\s>]/i.test(s),
    i: procKennungAusXml(s),
    u: procUnterAusXml(s),
    m: (typeof pzPmAusText === 'function') ? pzPmAusText(_xmlUnesc(s)) : null,
    g: procGliederungAusText(s),
    h: procInhaltHash(s),
    z: procAblaufZahlen(s),
  };
}

/** Der Ablauf in Zahlen für den Optimierungswächter: Aufgaben (a), automatisch (s), von Hand (h), Übergaben (u), unverbunden (n). */
function procAblaufZahlen(xml) {
  if (typeof prozessAblauf !== 'function') return null;
  try {
    const z = prozessAblauf(String(xml || '')).zahlen;
    return { a: z.mensch + z.automatik + z.handgriff, s: z.automatik, h: z.handgriff, u: z.uebergaben, n: z.unerreichbar };
  } catch (e) { return null; }
}

/**
 * Ein Fingerabdruck des Ablaufs: was ein Modell als Arbeitsanweisung aussagt.
 * Die Lage im Bild zählt nicht mit (Pfeile richten ändert nichts am Ablauf),
 * und auch nicht die Dokumentation des Prozesses: Dort stehen Regelwerke,
 * Status, Anlagen und Gliederung, die sich ändern, ohne dass sich am Ablauf
 * etwas ändert. Schritte, Namen, Bahnen, Verbindungen und was an den Schritten
 * hängt, zählen. Die Freigabe eines Prozesses vergleicht damit, ob ihr
 * Dokument noch zum Modell passt (js/prozessfreigabe.js).
 */
function procInhaltHash(xml) {
  const s = String(xml || '')
    .replace(/<(\w+:)?BPMNDiagram\b[\s\S]*?<\/(\w+:)?BPMNDiagram>/g, '')
    .replace(/(<(\w+:)?process\b[^>]*>)\s*<(\w+:)?documentation\b[^>]*>[\s\S]*?<\/(\w+:)?documentation>/, '$1')
    .replace(/(<(\w+:)?collaboration\b[^>]*>)\s*<(\w+:)?documentation\b[^>]*>[\s\S]*?<\/(\w+:)?documentation>/, '$1')
    .replace(/\s+/g, ' ').trim();
  let h = 0x811c9dc5;   // FNV-1a, 32 Bit: kurz, schnell, für einen Vergleich genug
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return s ? h.toString(16).padStart(8, '0') : '';
}

/** Die Angaben zum Prozessmanagement aus dem XML eines Modells (null = keine). */
function procPmAusXml(xml) {
  return (typeof pzPmAusText === 'function') ? pzPmAusText(_xmlUnesc(String(xml || ''))) : null;
}

/**
 * Die Dokumentation des Prozesses im XML ersetzen, ohne den Modeler zu öffnen.
 * Sie ist laut Schema das erste Kindelement von <process>.
 */
function procXmlDokuErsetzen(xml, text) {
  const esc2 = (x) => (typeof _xmlEsc === 'function') ? _xmlEsc(x)
    : String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const proc = String(xml).match(/<(\w+:)?process\b[^>]*>/);
  if (!proc) return xml;
  const prefix = proc[1] || '';
  const pos = proc.index + proc[0].length;
  const rest = xml.slice(pos);
  const doku = rest.match(/^(\s*)<(\w+:)?documentation\b[^>]*>[\s\S]*?<\/(\w+:)?documentation>/);
  if (doku) {
    const ersatz = text ? `${doku[1]}<${prefix}documentation>${esc2(text)}</${prefix}documentation>` : '';
    return xml.slice(0, pos) + ersatz + rest.slice(doku[0].length);
  }
  if (!text) return xml;
  return xml.slice(0, pos) + `\n    <${prefix}documentation>${esc2(text)}</${prefix}documentation>` + rest;
}

/**
 * Die Dokumentation neu schreiben: was nicht übergeben wird, bleibt, wie es in
 * der Datei steht. So löscht „Regelwerk zuordnen" keine Anlagen und keinen
 * Status, und „Status setzen" keine Regelwerke.
 */
function procXmlDokuNeu(xml, teile) {
  const t = teile || {};
  const ids = Array.isArray(t.ids) ? t.ids : _parsePolicyIds(xml);
  const docs = Array.isArray(t.docs) ? t.docs : _parseProcessDocs(xml);
  const pm = ('pm' in t) ? t.pm : procPmAusXml(xml);
  const gl = ('gl' in t) ? t.gl : procGliederungAusText(xml);
  // Den freien Text (Beschreibung) erhalten – nur Marker und ihre Klartextzeilen werden neu geschrieben.
  const m = String(xml || '').match(/<(\w+:)?process\b[^>]*>\s*<(\w+:)?documentation\b[^>]*>([\s\S]*?)<\/(\w+:)?documentation>/);
  const frei = m ? _xmlUnesc(m[3]).split('\n').filter(z => z.trim() && !_procIstDokuZeile(z)) : [];
  // Die Angaben stehen an einer Stelle, am Prozess. Ältere Fassungen des
  // Editors schrieben sie bei einem Modell mit Pool an die Kollaboration; die
  // Kopie dort verschwindet, ein freier Text von dort wandert mit an den Prozess.
  const k = PROC_KOLLAB_DOKU.exec(String(xml || ''));
  const ohneKollab = k ? String(xml).replace(PROC_KOLLAB_DOKU, '$1') : xml;
  if (k) _xmlUnesc(k[4]).split('\n').filter(z => z.trim() && !_procIstDokuZeile(z) && !frei.includes(z)).forEach(z => frei.push(z));
  const marker = _procDokuText(ids, docs, pm, gl);
  const text = frei.concat(marker ? [marker] : []).join('\n');
  return procXmlDokuErsetzen(ohneKollab, text);
}

/** Die Dokumentation einer Kollaboration (Modell mit Pools): $1 Öffnendes Element, $4 Text. */
const PROC_KOLLAB_DOKU = /(<(\w+:)?collaboration\b[^>]*>)\s*<(\w+:)?documentation\b[^>]*>([\s\S]*?)<\/(\w+:)?documentation>/;

/* ═══════════════════════════════════════════════════
   Übergänge auf Element-Ebene
   ═══════════════════════════════════════════════════
   Ein Verweis an der Landkarten-Kachel sagt „nach dem Vertrieb kommt die
   Fertigung". Er sagt nicht, an welcher Stelle. Genau das steht im Modell: an
   der Aufgabe, mit der der Ablauf das Haus verlässt.

   Der Marker liegt deshalb in der Dokumentation des Elements – wie die
   Richtlinien in der des Prozesses. Er wandert mit der Datei, übersteht Export
   und Umzug in ein anderes Werk und braucht keine zusätzliche Liste.
   Format: [[rms:prozess=WERK:KACHEL]] */
const PROC_KACHEL_MARKER = /\[\[rms:prozess=([^\]]*)\]\]/;
const PROC_SPRUNG_TYP = 'rms-sprung';       // Overlay-Kennung im Modeler
const PROC_SPRUNG_TEXTZEILE = 'Weiter im Prozess: ';

/** Dokumentationstext eines Elements (BPMN erlaubt mehrere – wir führen eine). */
function _elemDokuText(el) {
  const d = el && el.businessObject && el.businessObject.documentation;
  return (Array.isArray(d) && d.length && d[0].text) ? String(d[0].text) : '';
}

/** Das Sprungziel eines Elements ('' = keins). */
function procElementZiel(el) {
  const m = String(_elemDokuText(el)).match(PROC_KACHEL_MARKER);
  return m ? m[1].trim() : '';
}

/** Ein Element, das der Nutzer meint: bei einem Textfeld das beschriftete Element. */
function _procGemeint(el) { return (el && el.labelTarget) ? el.labelTarget : el; }

/**
 * Ziel setzen oder lösen. Die übrige Dokumentation bleibt stehen – dort steht
 * womöglich der Text, der die Aufgabe erklärt.
 */
function procElementZielSetzen(el, ziel) {
  if (!_bpmnModeler || !el || !el.businessObject) return false;
  const behalten = _elemDokuText(el).split('\n')
    .filter(z => !PROC_KACHEL_MARKER.test(z) && z.indexOf(PROC_SPRUNG_TEXTZEILE) !== 0);
  if (ziel) {
    const treffer = (typeof lkKachelVonZiel === 'function') ? lkKachelVonZiel(ziel) : null;
    behalten.push(PROC_SPRUNG_TEXTZEILE + (treffer ? treffer.kachel.name : ziel));
    behalten.push('[[rms:prozess=' + ziel + ']]');
  }
  const text = behalten.join('\n').trim();
  const moddle = _bpmnModeler.get('moddle');
  // Über den commandStack, damit Rückgängig funktioniert und das Modell als
  // geändert gilt – eine direkte Zuweisung ginge beim Speichern zwar mit, wäre
  // aber nicht widerrufbar.
  _bpmnModeler.get('modeling').updateProperties(el, {
    documentation: text ? [moddle.create('bpmn:Documentation', { text })] : undefined,
  });
  return true;
}

/** Alle Elemente des offenen Modells, die ein Sprungziel tragen. */
function procSprungElemente() {
  if (!_bpmnModeler) return [];
  try {
    return _bpmnModeler.get('elementRegistry')
      .filter(el => !el.labelTarget && el.type !== 'label' && !!procElementZiel(el));
  } catch (e) { return []; }
}

/**
 * Das sichtbare Zeichen: ein ↦ am Element. Ohne das wüsste niemand, dass dort
 * etwas anklickbar ist – ein Verweis, den man nicht sieht, ist keiner.
 */
function procSprungMarker() {
  if (!_bpmnModeler) return;
  let overlays;
  try { overlays = _bpmnModeler.get('overlays'); } catch (e) { return; }
  try { overlays.remove({ type: PROC_SPRUNG_TYP }); } catch (e) { /* noch keine */ }
  procSprungElemente().forEach(el => {
    const ziel = procElementZiel(el);
    const treffer = (typeof lkKachelVonZiel === 'function') ? lkKachelVonZiel(ziel) : null;
    const name = treffer ? treffer.kachel.name : ziel;
    const werk = treffer ? treffer.werk : '';
    const titel = treffer
      ? ('Weiter zu „' + name + '"' + (werk ? ' (' + ((typeof lkWerkLabel === 'function') ? lkWerkLabel(werk) : werk) + ')' : ''))
      : ('Ziel „' + ziel + '" gibt es nicht mehr');
    try {
      overlays.add(el.id, PROC_SPRUNG_TYP, {
        position: { top: -10, right: 10 },
        html: `<div onclick="procSprungOeffnen(${jsArg(ziel)})" title="${esc(titel)}"
                 style="cursor:pointer;background:${treffer ? '#17509E' : '#b45309'};color:#fff;border-radius:11px;
                        padding:1px 7px;font:600 12px/1.5 system-ui,sans-serif;box-shadow:0 1px 3px rgba(0,0,0,.3);
                        white-space:nowrap">↦ ${esc(name)}</div>`,
      });
    } catch (e) { /* Element ohne Darstellung – dann eben ohne Zeichen */ }
  });
}

/**
 * Dem Sprung folgen. Vorher fragen, wenn im Editor etwas ungespeichert ist:
 * Die Landkarte ersetzt die Ansicht, das Diagramm wäre weg.
 */
async function procSprungOeffnen(ziel) {
  const teile = (typeof lkZielTeile === 'function') ? lkZielTeile(ziel) : null;
  if (!teile) return;
  if (typeof lkKachelVonZiel === 'function' && !lkKachelVonZiel(ziel)) {
    toast('Dieser Prozess steht nicht mehr in der Landkarte. Vielleicht wurde er gelöscht.', 'error');
    return;
  }
  if (_procUngespeichert() && typeof uiConfirm === 'function') {
    const weiter = await uiConfirm(
      'Im Diagramm gibt es ungespeicherte Änderungen. Der Sprung in die Landkarte verwirft sie.',
      { title: 'Weiterspringen?', okLabel: 'Trotzdem springen' });
    if (!weiter) return;
  }
  if (typeof lkDeepLink === 'function') await lkDeepLink(teile.werk, teile.id);
}

/** Auswahlliste aller Kacheln – über alle Werke, ein Übergang darf die Gesellschaft wechseln. */
function _procZielOptionen(aktuell) {
  const alle = (typeof lkAlleKacheln === 'function') ? lkAlleKacheln() : [];
  return alle
    .map(x => ({ ziel: lkZielSchluessel(x.werk, x.kachel.id), werk: x.werk, name: x.kachel.name }))
    .sort((a, b) => (a.werk + a.name).localeCompare(b.werk + b.name, 'de'))
    .map(x => `<option value="${esc(x.ziel)}"${x.ziel === aktuell ? ' selected' : ''}>${
      esc(x.name)}${x.werk ? ' · ' + esc((typeof lkWerkLabel === 'function') ? lkWerkLabel(x.werk) : x.werk) : ''}</option>`)
    .join('');
}

/** Der Kasten in der Seitenspalte – er folgt der Auswahl im Diagramm. */
function _renderElementSprung(canWrite) {
  const host = document.getElementById('proc-elem-link');
  if (!host) return;
  let auswahl = [];
  try { auswahl = _bpmnModeler ? _bpmnModeler.get('selection').get() : []; } catch (e) { /* kein Modeler */ }
  const el = _procGemeint(auswahl.length === 1 ? auswahl[0] : null);

  if (!el) {
    const wieviele = procSprungElemente().length;
    host.innerHTML = `<span class="field-hint">${auswahl.length > 1
      ? 'Mehrere Elemente ausgewählt. Bitte genau eines anklicken.'
      : 'Ein Element im Diagramm anklicken.'}${
      wieviele ? ` Aktuell ${wieviele} Übergang${wieviele > 1 ? 'e' : ''} im Modell.` : ''}</span>`;
    return;
  }
  const ziel = procElementZiel(el);
  const name = (el.businessObject && el.businessObject.name) || el.id;
  host.innerHTML = `
    <div style="font-weight:600;font-size:.82rem;margin-bottom:6px;overflow:hidden;text-overflow:ellipsis">${esc(name)}</div>
    <select id="proc-elem-ziel" onchange="procElementSprungWaehlen(this.value)" ${canWrite ? '' : 'disabled'}>
      <option value="">— kein Übergang —</option>
      ${_procZielOptionen(ziel)}
    </select>
    ${ziel ? `<button class="btn btn-outline btn-sm" style="margin-top:6px"
        onclick="procSprungOeffnen(${jsArg(ziel)})">↦ Dorthin springen</button>` : ''}`;
}

/** Auswahl im Kasten übernehmen: Marker schreiben, Zeichen neu setzen. */
function procElementSprungWaehlen(ziel) {
  if (typeof canWriteTab === 'function' && !canWriteTab('prozesse')) { toast('Nur Lesezugriff auf „Prozesse".', 'error'); return; }
  let auswahl = [];
  try { auswahl = _bpmnModeler ? _bpmnModeler.get('selection').get() : []; } catch (e) { /* kein Modeler */ }
  const el = _procGemeint(auswahl.length === 1 ? auswahl[0] : null);
  if (!el) return;
  procElementZielSetzen(el, ziel || '');
  procSprungMarker();
  _renderElementSprung(true);
}

/* ═══════════════════════════════════════════════════
   Unterprozesse einbinden – ein Modell im Modell
   ═══════════════════════════════════════════════════
   „Auftragserfassung" läuft in Lead to Cash und in Design to Operate. Wer den
   Ablauf in beide Modelle hineinzeichnet, hat ihn zweimal – und nach der
   ersten Änderung zwei verschiedene. BPMN hat dafür die Aufrufaktivität
   (Call Activity, ⊞): ein Kasten, der sagt „hier läuft dieser Prozess", und
   der auf ein eigenes Modell zeigt. Das Modell gibt es einmal; eingebunden
   wird es so oft wie nötig.

   Der Verweis liegt – wie der Übergang – in der Dokumentation des Elements und
   damit in der Datei:  [[rms:modell=<Kennung der Datei>]]
   Dazu `calledElement` mit der Prozess-Kennung des Ziels, damit ein fremdes
   Werkzeug den Aufruf als das liest, was er ist. Die Datei-Kennung ist die
   Wahrheit: Sie überlebt Umbenennen und Umzug; die Prozess-Kennung wird beim
   Speichern nachgezogen.

   Und weil eine ⊞ auf genau ein Modell zeigen muss, braucht jedes Modell eine
   einmalige Prozess-Kennung. Bis hierher hieß jedes „Process_1" – beim
   Speichern bekommt es eine eigene, die es behält. */
const PROC_MODELL_MARKER = /\[\[rms:modell=([^\]]*)\]\]/;
const PROC_MODELL_MARKER_ALLE = /\[\[rms:modell=([^\]]*)\]\]/g;
const PROC_UNTER_TYP = 'rms-unter';          // Overlay-Kennung im Modeler
const PROC_UNTER_TEXTZEILE = 'Unterprozess: ';
const PROC_KENNUNG_RE = /<(?:\w+:)?process\b[^>]*\bid="([^"]+)"/;
let _procPfad = [];    // Datei-Kennungen der Modelle, aus denen man in einen Unterprozess gewechselt ist

function procNeueKennung() {
  return (typeof prozessKennungNeu === 'function') ? prozessKennungNeu()
    : 'Process_' + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36);
}
function procKennungGueltig(k) {
  return (typeof prozessKennungGueltig === 'function') ? prozessKennungGueltig(k)
    : (!!k && !/^Process_\d*$/.test(String(k)));
}
/** Ein leeres Diagramm mit eigener Kennung – „Process_1" trüge sonst jedes neue Modell. */
function procLeeresBpmn() {
  return DEFAULT_BPMN.split('Process_1').join(procNeueKennung());
}
/** Die Prozess-Kennung aus dem XML einer Datei ('' wenn keine). */
function procKennungAusXml(xml) {
  const m = String(xml || '').match(PROC_KENNUNG_RE);
  return m ? m[1] : '';
}
/** Die Datei-Kennungen aller eingebundenen Modelle (ohne Doppel). */
function procUnterAusXml(xml) {
  const out = [];
  String(xml || '').replace(PROC_MODELL_MARKER_ALLE, (_, id) => {
    id = String(id).trim();
    if (id && !out.includes(id)) out.push(id);
    return '';
  });
  return out;
}

/** Der Cache-Eintrag eines Modells der Liste (null, solange die Datei ungelesen ist). */
function procEintragVon(p) {
  return p ? procLinksVon(p.itemId + '|' + p.modified) : null;
}
/** Das Modell der Liste zu einer Datei-Kennung. */
function procModellVon(itemId) {
  return (_processes || []).find(p => String(p.itemId) === String(itemId)) || null;
}
/**
 * Alle Modelle, wie pzModellEintraege sie braucht: Angaben, Kacheln und die
 * Unter- und Nebenprozesse (für den Review über den Hauptprozess).
 * `pmVon` ersetzt die Angaben einzelner Modelle (das offene, ungespeicherte).
 */
function _procModellListe(pmVon) {
  return (_processes || []).map(p => {
    const e = procEintragVon(p);
    const eigen = pmVon && Object.prototype.hasOwnProperty.call(pmVon, String(p.itemId));
    return { itemId: p.itemId, title: p.title, ordner: p.ordner || '', pm: eigen ? pmVon[String(p.itemId)] : (e ? e.m : null),
      regelwerke: e && Array.isArray(e.p) ? e.p.length : 0,
      kacheln: procKachelnVon(p.itemId), kinder: procGliederungKinder(p.itemId).map(k => k.id) };
  });
}

/** Alle Modelle als Einträge des Prozessmanagements (Status, Nachfolger), wie im Backlog. */
function procModellEintraegeAlle() {
  if (typeof pzModellEintraege !== 'function') return [];
  const daten = (typeof _lkDaten !== 'undefined') ? _lkDaten : null;
  return pzModellEintraege(daten, _procModellListe());
}
function _procWerkLabel(p) {
  return (p && p.ordner) ? ((typeof lkWerkLabel === 'function') ? lkWerkLabel(p.ordner) : p.ordner) : '';
}
/** Die Prozess-Kennung eines Modells, sofern bekannt und nicht generisch. */
function procKennungVon(itemId) {
  const e = procEintragVon(procModellVon(itemId));
  return (e && procKennungGueltig(e.i)) ? e.i : '';
}
/** Welche Modelle ein Modell einbindet (Datei-Kennungen; leer, solange unbekannt). */
function procBindetEin(itemId) {
  const e = procEintragVon(procModellVon(itemId));
  return e ? e.u : [];
}
/** In welchen Modellen ein Modell eingebunden ist. */
function procEingebundenIn(itemId) {
  return (_processes || []).filter(p => String(p.itemId) !== String(itemId)
    && procBindetEin(p.itemId).includes(String(itemId)));
}
/** Steckt `ziel` – über beliebig viele Stufen – in `start`? Die Kreisprüfung. */
function procBindetTransitiv(start, ziel, gesehen) {
  const g = gesehen || new Set();
  for (const u of procBindetEin(start)) {
    if (String(u) === String(ziel)) return true;
    if (g.has(u)) continue;
    g.add(u);
    if (procBindetTransitiv(u, ziel, g)) return true;
  }
  return false;
}
/** Der Name in der Form, in der er als Datei liegt – so vergleicht man Namen. */
function _procNameNorm(name) {
  const s = String(name || '').replace(/\.bpmn$/i, '');
  return ((typeof spProzessDateiname === 'function') ? spProzessDateiname(s) : s).trim().toLowerCase();
}
/** Gibt es ein Modell dieses Namens schon – in irgendeinem Werk? */
function procNamensDoppel(name, ausserId) {
  if (!String(name || '').trim()) return [];
  const n = _procNameNorm(name);
  return (_processes || []).filter(p => String(p.itemId) !== String(ausserId || '')
    && _procNameNorm(p.title) === n);
}

/**
 * Den Eintrag eines Modells sicherstellen: aus dem Cache, sonst einmal aus der
 * Datei. Läuft das Lesen derselben Datei schon (Liste und Editor fragen
 * womöglich gleichzeitig), wird darauf gewartet statt doppelt angefragt.
 * @returns {Promise<object|null>} der Eintrag, null wenn die Datei nicht lesbar war
 */
const _procLesend = new Map();   // itemId → laufendes Lesen
async function procEintragLaden(p) {
  const e = procEintragVon(p);
  if (e && !e.alt) return e;
  if (_procLesend.has(p.itemId)) return _procLesend.get(p.itemId);
  const lauf = (async () => {
    try {
      // Die Datei wird ohnehin gelesen – dann sagt sie auch gleich, ob sie
      // überhaupt ein Diagramm enthält. Sonst merkt man es erst beim Öffnen.
      const xml = await spGetProcessXml(p.itemId);
      const eintrag = procEintragAusXml(xml);
      procLinksMerken(p.itemId + '|' + p.modified, eintrag);
      _procIndexVormerken(p, xml, eintrag);
      return procLinkEintrag(eintrag);
    } catch (err) { return e || null; }          // ein alter Eintrag ist besser als keiner
    finally { _procLesend.delete(p.itemId); }
  })();
  _procLesend.set(p.itemId, lauf);
  return lauf;
}

/* ── Der gemeinsame Index der Modelle (prozessindex.json, js/sharepoint.js) ──
   Der Speicher im Browser hilft erst ab dem zweiten Besuch. Der Index gilt für
   alle: Was dort zum Stand der Datei passt, braucht keinen Download. Was die
   Liste doch aus einer Datei lesen musste, trägt sie gesammelt nach. */
let _procIndexNeu = {};          // itemId → Index-Eintrag, noch nicht übergeben
let _procIndexUhr = null;

/** Ein aus der Datei gelesenes Modell für den Index vormerken (übergeben wird gesammelt). */
function _procIndexVormerken(p, xml, eintrag) {
  if (typeof pzIndexEintrag !== 'function' || typeof spProzessStand !== 'function' || typeof spProzessIndexEintragen !== 'function') return;
  const x = pzIndexEintrag(xml, spProzessStand(p));
  if (!x.s) return;
  x.e = eintrag;
  _procIndexNeu[String(p.itemId)] = x;
  if (!_procIndexUhr && typeof setTimeout === 'function') _procIndexUhr = setTimeout(_procIndexUebergeben, 1500);
}
function _procIndexUebergeben() {
  if (_procIndexUhr && typeof clearTimeout === 'function') clearTimeout(_procIndexUhr);
  _procIndexUhr = null;
  const neu = _procIndexNeu;
  _procIndexNeu = {};
  if (Object.keys(neu).length && typeof spProzessIndexEintragen === 'function') spProzessIndexEintragen(neu);
}

/** Einträge aus dem Index übernehmen, wo sein Stand zur Datei passt. @returns die Modelle, die damit da sind */
async function _procAusIndex(liste) {
  if (!liste.length || typeof spProzessIndexHolen !== 'function' || typeof spProzessStand !== 'function') return [];
  let ix;
  try { ix = await spProzessIndexHolen(); } catch (e) { return []; }
  const modelle = (ix && ix.modelle) || {};
  const treffer = liste.filter(p => {
    const x = modelle[String(p.itemId)], st = spProzessStand(p);
    if (!x || !st || x.s !== st || !x.e) return false;
    const e = procLinkEintrag(x.e);
    if (!e || e.alt) return false;           // ältere Form: Die Datei weiß mehr
    procLinksMerken(p.itemId + '|' + p.modified, x.e, true);
    return true;
  });
  if (treffer.length) procLinksMerken(null);   // einmal in den Speicher des Browsers, nicht je Modell
  return treffer;
}

/**
 * Die Einträge vieler Modelle sicherstellen – für Karten, Kreisprüfung und
 * „eingebunden in". Erst aus dem gemeinsamen Index, dann der Rest aus den
 * Dateien, fünf nebeneinander: keine Drosselung durch SharePoint, die alle
 * auf einmal auslösten. `fertig(p, eintrag)` wird je Modell gerufen, sobald
 * es da ist.
 * @returns {Promise<number>} wie viele Einträge neu dazukamen (aus Index oder Datei)
 */
async function procEintraegeLaden(liste, fertig) {
  const fehlt = (liste || _processes || []).filter(p => { const e = procEintragVon(p); return !e || e.alt; });
  const ausIndex = await _procAusIndex(fehlt);
  if (typeof fertig === 'function') ausIndex.forEach(p => fertig(p, procEintragVon(p)));
  const offen = fehlt.filter(p => !ausIndex.includes(p));
  for (let i = 0; i < offen.length; i += 5) {
    await Promise.all(offen.slice(i, i + 5).map(async p => {
      const e = await procEintragLaden(p);
      if (typeof fertig === 'function') fertig(p, e);
    }));
  }
  if (offen.length) _procIndexUebergeben();
  return fehlt.length;
}
let _procLadeLauf = null;   // das Hintergrund-Lesen des Editors – das Speichern wartet darauf

/** Die Datei-Kennung des eingebundenen Modells eines Elements ('' = keins). */
function procElementModell(el) {
  const m = String(_elemDokuText(el)).match(PROC_MODELL_MARKER);
  return m ? m[1].trim() : '';
}
/** Nur eine Aktivität kann ein Modell einbinden – kein Ereignis, kein Gateway, keine Bahn. */
function procKannEinbinden(el) {
  return /^bpmn:(Task|UserTask|ServiceTask|ManualTask|ScriptTask|SendTask|ReceiveTask|BusinessRuleTask|CallActivity)$/
    .test(String((el && el.type) || ''));
}
/** Die Bahn (Rolle), in der ein Element liegt – '' wenn keine. */
function _procBahnVon(el) {
  try {
    const bo = el && el.businessObject;
    const bahn = _bpmnModeler.get('elementRegistry').filter(e => e.type === 'bpmn:Lane'
      && Array.isArray(e.businessObject.flowNodeRef) && e.businessObject.flowNodeRef.includes(bo))[0];
    return bahn ? String(bahn.businessObject.name || '').trim() : '';
  } catch (e) { return ''; }
}

/** Alle Elemente des offenen Modells, die ein Modell einbinden. */
function procUnterElemente() {
  if (!_bpmnModeler) return [];
  try {
    return _bpmnModeler.get('elementRegistry')
      .filter(el => !el.labelTarget && el.type !== 'label' && !!procElementModell(el));
  } catch (e) { return []; }
}
/** Das eine ausgewählte Element (bei einer Beschriftung das Element dahinter). */
function _procAusgewaehlt() {
  let auswahl = [];
  try { auswahl = _bpmnModeler ? _bpmnModeler.get('selection').get() : []; } catch (e) { /* kein Modeler */ }
  return _procGemeint(auswahl.length === 1 ? auswahl[0] : null);
}

/**
 * Ein Modell an ein Element binden – oder lösen (itemId leer). Aus der
 * Aufgabe wird eine ⊞ Aufrufaktivität; Name, Bahn und Verbindungen bleiben,
 * ebenso der erklärende Text der Dokumentation. Über den commandStack, damit
 * Rückgängig funktioniert und das Modell als geändert gilt.
 * @returns das (womöglich ersetzte) Element oder null
 */
function procUnterprozessSetzen(el, itemId) {
  if (!_bpmnModeler || !el || !el.businessObject) return null;
  let ziel = el;
  if (itemId && el.type !== 'bpmn:CallActivity') {
    try { ziel = _bpmnModeler.get('bpmnReplace').replaceElement(el, { type: 'bpmn:CallActivity' }); }
    catch (e) { console.warn('Element nicht ersetzbar:', e.message); return null; }
  }
  const behalten = _elemDokuText(ziel).split('\n')
    .filter(z => !PROC_MODELL_MARKER.test(z) && z.indexOf(PROC_UNTER_TEXTZEILE) !== 0);
  const props = {};
  if (itemId) {
    const m = procModellVon(itemId);
    behalten.push(PROC_UNTER_TEXTZEILE + (m ? m.title : itemId));
    behalten.push('[[rms:modell=' + itemId + ']]');
    props.calledElement = procKennungVon(itemId) || undefined;
    if (m && !String(ziel.businessObject.name || '').trim()) props.name = m.title;
  } else {
    props.calledElement = undefined;
  }
  const text = behalten.join('\n').trim();
  const moddle = _bpmnModeler.get('moddle');
  props.documentation = text ? [moddle.create('bpmn:Documentation', { text })] : undefined;
  _bpmnModeler.get('modeling').updateProperties(ziel, props);
  return ziel;
}

/** Das sichtbare Zeichen: ⊞ mit dem Namen des Modells – anklicken öffnet es. */
function procUnterMarker() {
  if (!_bpmnModeler) return;
  let overlays;
  try { overlays = _bpmnModeler.get('overlays'); } catch (e) { return; }
  try { overlays.remove({ type: PROC_UNTER_TYP }); } catch (e) { /* noch keine */ }
  procUnterElemente().forEach(el => {
    const itemId = procElementModell(el);
    const m = procModellVon(itemId);
    const name = m ? m.title : 'Modell fehlt';
    const titel = m
      ? ('Unterprozess „' + m.title + '" öffnen' + (m.ordner ? ' (' + _procWerkLabel(m) + ')' : ''))
      : 'Das eingebundene Modell gibt es nicht mehr';
    try {
      // Oben links: Unten in der Mitte zeichnet bpmn-js selbst das ⊞ der
      // Aufrufaktivität, oben rechts sitzt der Übergang ↦.
      overlays.add(el.id, PROC_UNTER_TYP, {
        position: { top: -10, left: 10 },
        html: `<div onclick="procUnterprozessOeffnen(${jsArg(itemId)})" title="${esc(titel)}"
                 style="cursor:pointer;background:${m ? '#1A2644' : '#b45309'};color:#fff;border-radius:11px;
                        padding:1px 7px;font:600 12px/1.5 system-ui,sans-serif;box-shadow:0 1px 3px rgba(0,0,0,.3);
                        white-space:nowrap">⊞ ${esc(name)}</div>`,
      });
    } catch (e) { /* Element ohne Darstellung – dann eben ohne Zeichen */ }
  });
}

/**
 * Ungespeichert heißt: seit dem letzten Speichern (oder Öffnen) geändert.
 * „Gibt es einen Rückgängig-Schritt" wäre die falsche Frage – nach dem
 * Speichern lässt sich weiterhin rückgängig machen, verloren ginge aber nichts.
 */
function _procUngespeichert() { return !!(_bpmnModeler && _procDirty); }

/** In das eingebundene Modell wechseln – der Weg zurück steht dann oben in der Leiste. */
async function procUnterprozessOeffnen(itemId) {
  const m = procModellVon(itemId);
  if (!m) { toast('Dieses Modell gibt es nicht mehr. Vielleicht wurde es gelöscht.', 'error'); return; }
  if (_procUngespeichert() && typeof uiConfirm === 'function') {
    const weiter = await uiConfirm(
      'Im Diagramm gibt es ungespeicherte Änderungen. Der Wechsel in den Unterprozess verwirft sie. Vorher „💾 Speichern".',
      { title: 'Unterprozess öffnen?', okLabel: 'Trotzdem wechseln' });
    if (!weiter) return;
  }
  if (_procEditing && _procEditing.itemId) _procPfad.push(String(_procEditing.itemId));
  // Wer liest, liest im Unterprozess weiter; wer baut, baut weiter.
  await (_procAnsicht ? openProcessAnsicht(itemId) : openProcessEditor(itemId));
}

/** Zurück in das Modell, aus dem man in den Unterprozess kam. */
async function procZurueck() {
  const zu = _procPfad.pop();
  if (zu && procModellVon(zu)) await (_procAnsicht ? openProcessAnsicht(zu) : openProcessEditor(zu));
  else await initProzesse();
}

/** Modelle, die sich an dieses Element binden lassen: nicht das eigene, kein Kreis. */
function procEinbindbar(filter) {
  const eigen = String((_procEditing && _procEditing.itemId) || '');
  const f = String(filter || '').trim().toLowerCase();
  const werke = (typeof lkWerkeSichtbar === 'function') ? lkWerkeSichtbar() : [];
  const getrennt = typeof trennungGreift === 'function' && trennungGreift();
  const rang = (p) => { if (!p.ordner) return 9999; const i = werke.indexOf(p.ordner); return i < 0 ? 500 : i; };
  return (_processes || [])
    .filter(p => String(p.itemId) !== eigen)
    .filter(p => !getrennt || !p.ordner || werke.includes(p.ordner))
    .filter(p => !eigen || !procBindetTransitiv(p.itemId, eigen))
    // Gesucht wird nach Name, Werk („SHB", „Schmiedeberg") oder Prozess-Kennung.
    .filter(p => !f || String(p.title || '').toLowerCase().includes(f)
      || String(p.ordner || '').toLowerCase() === f || _procWerkLabel(p).toLowerCase().includes(f)
      || procKennungVon(p.itemId).toLowerCase().includes(f))
    .sort((a, b) => (rang(a) - rang(b)) || (a.title || '').localeCompare(b.title || '', 'de'));
}

/** Die Liste im Kasten: einbinden, was es gibt – anlegen nur, was es nirgends gibt. */
function _procUnterListeHtml(el, filter) {
  const kand = procEinbindbar(filter);
  const name = String((el && el.businessObject && el.businessObject.name) || '').trim();
  const zeilen = kand.slice(0, 12).map(p => `
    <div style="display:flex;align-items:center;gap:6px;padding:3px 0;border-bottom:1px solid var(--c-border)">
      <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis">⊞ ${esc(p.title)}${
        p.ordner ? ` <span class="field-hint">· ${esc(_procWerkLabel(p))}</span>` : ''}${
        procBindetEin(p.itemId).length ? ` <span class="field-hint" title="bindet selbst Unterprozesse ein">⊞ ${procBindetEin(p.itemId).length}</span>` : ''}</span>
      <button class="btn btn-outline btn-sm" onclick="procUnterprozessEinbinden(${jsArg(p.itemId)})">Einbinden</button>
    </div>`).join('');
  const mehr = kand.length > 12 ? `<div class="field-hint" style="margin-top:4px">… ${kand.length - 12} weitere, bitte die Suche eingrenzen.</div>` : '';
  const doppel = name ? procNamensDoppel(name, _procEditing && _procEditing.itemId) : [];
  let neu;
  if (name && !doppel.length) {
    neu = `<button class="btn btn-ghost btn-sm" style="margin-top:6px" onclick="procUnterprozessAnlegen()"
      title="Ein eigenes Modell dieses Namens anlegen und hier einbinden">+ „${esc(name)}" als neues Modell anlegen</button>`;
  } else if (name) {
    neu = `<div class="field-hint" style="margin-top:6px">„${esc(name)}" gibt es schon${
      doppel[0].ordner ? ' in ' + esc(_procWerkLabel(doppel[0])) : ''}. Oben einbinden statt ein zweites Mal anlegen.</div>`;
  } else {
    neu = '<div class="field-hint" style="margin-top:6px">Eine benannte Aufgabe lässt sich auch als neues Modell anlegen.</div>';
  }
  return (zeilen || `<div class="field-hint">${filter ? 'Kein Modell passt zur Suche.' : 'Noch kein anderes Modell vorhanden.'}</div>`) + mehr + neu;
}

/** Der Kasten in der Seitenspalte – er folgt der Auswahl im Diagramm. */
function _renderElementUnter(canWrite) {
  const host = document.getElementById('proc-unter');
  if (!host) return;
  let auswahl = [];
  try { auswahl = _bpmnModeler ? _bpmnModeler.get('selection').get() : []; } catch (e) { /* kein Modeler */ }
  const el = _procGemeint(auswahl.length === 1 ? auswahl[0] : null);
  const eigene = procUnterElemente();
  const eigen = String((_procEditing && _procEditing.itemId) || '');
  const oben = eigen ? procEingebundenIn(eigen) : [];
  const chip = (itemId) => {
    const m = procModellVon(itemId);
    return `<span class="ic-tag" style="cursor:pointer;background:#e6eef8;color:#1A2644"
      onclick="procUnterprozessOeffnen(${jsArg(itemId)})" title="öffnen">⊞ ${esc(m ? m.title : 'Modell fehlt')}</span>`;
  };
  const fuss = (eigene.length
      ? `<div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:4px">${eigene.map(x => chip(procElementModell(x))).join('')}</div>` : '')
    + (oben.length
      ? `<div class="field-hint" style="margin-top:6px">↰ Dieses Modell ist eingebunden in ${oben.map(p =>
          `<a href="#" onclick="procUnterprozessOeffnen(${jsArg(p.itemId)});return false">${esc(p.title)}</a>`).join(', ')}. Eine Änderung hier wirkt dort.</div>` : '');

  if (!el) {
    host.innerHTML = `<span class="field-hint">${auswahl.length > 1
      ? 'Mehrere Elemente ausgewählt. Bitte genau eine Aufgabe anklicken.'
      : 'Eine Aufgabe im Diagramm anklicken.'}${
      eigene.length ? ` Aktuell ${eigene.length} Unterprozess${eigene.length > 1 ? 'e' : ''} eingebunden.` : ''}</span>${fuss}`;
    return;
  }
  const name = (el.businessObject && el.businessObject.name) || el.id;
  const kopf = `<div style="font-weight:600;font-size:.82rem;margin-bottom:6px;overflow:hidden;text-overflow:ellipsis">${esc(name)}</div>`;
  if (!procKannEinbinden(el)) {
    host.innerHTML = kopf + `<span class="field-hint">${el.type === 'bpmn:SubProcess'
      ? 'Ein ausgeschriebener Unterprozess: besser als eigenes Modell anlegen und von einer Aufgabe aus einbinden: dann gibt es ihn einmal.'
      : 'Nur eine Aufgabe kann ein Modell einbinden.'}</span>${fuss}`;
    return;
  }
  const itemId = procElementModell(el);
  if (itemId) {
    const m = procModellVon(itemId);
    host.innerHTML = kopf + `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
        <span style="flex:1;min-width:0">⊞ <b>${esc(m ? m.title : 'Modell fehlt')}</b>${
          m && m.ordner ? ` <span class="field-hint">· ${esc(_procWerkLabel(m))}</span>` : ''}${
          m ? '' : ' <span style="color:#b45309">(gibt es nicht mehr)</span>'}</span>
        ${m ? `<button class="btn btn-outline btn-sm" onclick="procUnterprozessOeffnen(${jsArg(itemId)})">Öffnen</button>` : ''}
        ${canWrite ? '<button class="btn btn-ghost btn-sm" onclick="procUnterprozessLoesen()">Lösen</button>' : ''}
      </div>${fuss}`;
    return;
  }
  if (!canWrite) { host.innerHTML = kopf + `<span class="field-hint">Kein Modell eingebunden.</span>${fuss}`; return; }
  host.innerHTML = kopf + `<input type="text" id="proc-unter-suche" placeholder="Modell suchen: Name, Werk, Kennung …"
      oninput="procUnterprozessSuche()" onkeydown="procUnterprozessSucheTaste(event)" style="width:100%;margin-bottom:6px">
    <div id="proc-unter-liste">${_procUnterListeHtml(el, '')}</div>${fuss}`;
}

/** Nur die Liste neu zeichnen – das Suchfeld behält den Fokus. */
function procUnterprozessSuche() {
  const liste = document.getElementById('proc-unter-liste');
  const el = _procAusgewaehlt();
  if (!liste || !el) return;
  liste.innerHTML = _procUnterListeHtml(el, (document.getElementById('proc-unter-suche') || {}).value || '');
}

/** Eingabetaste im Suchfeld: bleibt genau ein Modell übrig, wird es eingebunden. */
function procUnterprozessSucheTaste(ev) {
  if (!ev || ev.key !== 'Enter') return;
  ev.preventDefault();
  const kand = procEinbindbar((document.getElementById('proc-unter-suche') || {}).value || '');
  if (kand.length === 1) procUnterprozessEinbinden(kand[0].itemId);
  else if (typeof toast === 'function') toast(kand.length ? `${kand.length} Modelle passen. Bitte die Suche eingrenzen.` : 'Kein Modell passt zur Suche.', 'error');
}

/** Auswahl im Kasten übernehmen: Element wird ⊞, Marker geschrieben, Zeichen gesetzt. */
async function procUnterprozessEinbinden(itemId) {
  if (typeof canWriteTab === 'function' && !canWriteTab('prozesse')) { toast('Nur Lesezugriff auf „Prozesse".', 'error'); return; }
  const el = _procAusgewaehlt();
  if (!el || !procKannEinbinden(el)) { toast('Bitte eine Aufgabe im Diagramm auswählen.', 'error'); return; }
  const m = procModellVon(itemId);
  if (!m) { toast('Dieses Modell gibt es nicht (mehr).', 'error'); return; }
  const eigen = String((_procEditing && _procEditing.itemId) || '');
  if (eigen && String(itemId) === eigen) { toast('Ein Modell kann sich nicht selbst einbinden.', 'error'); return; }
  if (eigen && procBindetTransitiv(itemId, eigen)) {
    toast(`„${m.title}" bindet dieses Modell schon ein, das wäre ein Kreis.`, 'error'); return;
  }
  // Die Prozess-Kennung des Ziels: aus dem Cache, sonst einmal aus der Datei.
  if (!procEintragVon(m)) {
    try { procLinksMerken(m.itemId + '|' + m.modified, procEintragAusXml(await spGetProcessXml(m.itemId))); }
    catch (e) { /* dann ohne calledElement – das Speichern zieht es nach */ }
  }
  const neu = procUnterprozessSetzen(el, String(itemId));
  if (!neu) { toast('Einbinden fehlgeschlagen.', 'error'); return; }
  try { _bpmnModeler.get('selection').select(neu); } catch (e) { /* egal */ }
  procUnterMarker();
  _renderElementUnter(true);
  toast(`„${m.title}" eingebunden ✓. Speichern nicht vergessen.`, 'success');
}

/** Das eingebundene Modell vom ausgewählten Element lösen. */
function procUnterprozessLoesen() {
  if (typeof canWriteTab === 'function' && !canWriteTab('prozesse')) { toast('Nur Lesezugriff auf „Prozesse".', 'error'); return; }
  const el = _procAusgewaehlt();
  if (!el) return;
  procUnterprozessSetzen(el, '');
  procUnterMarker();
  _renderElementUnter(true);
  toast('Gelöst. Das Modell selbst bleibt. Die ⊞ wird über das Schraubenschlüssel-Menü wieder zur Aufgabe.', 'success');
}

/**
 * Ein neues Modell mit dem Namen der Aufgabe anlegen und einbinden – nur,
 * wenn es den Namen nirgends gibt. Gibt es ihn, wird das vorhandene Modell
 * eingebunden: Ein Unterprozess wird einmal angelegt.
 */
async function procUnterprozessAnlegen() {
  if (typeof canWriteTab === 'function' && !canWriteTab('prozesse')) { toast('Nur Lesezugriff auf „Prozesse".', 'error'); return; }
  const el = _procAusgewaehlt();
  if (!el || !procKannEinbinden(el)) { toast('Bitte eine Aufgabe im Diagramm auswählen.', 'error'); return; }
  const name = String((el.businessObject && el.businessObject.name) || '').trim();
  if (!name) { toast('Die Aufgabe braucht erst einen Namen, er wird der Name des Modells.', 'error'); return; }
  const doppel = procNamensDoppel(name, _procEditing && _procEditing.itemId);
  if (doppel.length) {
    toast(`„${name}" gibt es schon, eingebunden statt doppelt angelegt.`, 'success');
    await procUnterprozessEinbinden(doppel[0].itemId);
    return;
  }
  const werk = (document.getElementById('proc-werk') || {}).value || '';
  try {
    // Ein Grundgerüst nach Hausschema mit eigener Kennung – im Ordner dieses
    // Werks, und in der Bahn, in der die Aufgabe hier liegt: Wer hier zuständig
    // ist, ist es meist auch im Unterprozess.
    const bahn = _procBahnVon(el);
    const erzeugt = _bpmnFromText(bahn ? bahn + ': Schritt beschreiben' : '', name, []);
    const item = await spSaveProcess(name, erzeugt.xml, werk);
    if (!item || !item.id) throw new Error('keine Kennung erhalten');
    // Die Liste kennt das neue Modell noch nicht – einmal neu lesen, damit
    // Kasten, Zeichen und Kreisprüfung es finden.
    try { _processes = await spListProcesses(); } catch (e) { /* dann steht es unten drin */ }
    if (!procModellVon(item.id)) {
      (_processes = _processes || []).push({ itemId: item.id, name: name + '.bpmn', title: name, ordner: werk,
        modified: item.lastModifiedDateTime || '', modifiedBy: '' });
    }
    procLinksMerken(item.id + '|' + (procModellVon(item.id).modified || ''), procEintragAusXml(erzeugt.xml));
    const neu = procUnterprozessSetzen(el, String(item.id));
    if (!neu) throw new Error('Element nicht ersetzbar');
    try { _bpmnModeler.get('selection').select(neu); } catch (e) { /* egal */ }
    procUnterMarker();
    _renderElementUnter(true);
    const st = document.getElementById('proc-status');
    if (st) st.innerHTML = `<span style="color:#15803d">Unterprozess „${esc(name)}" angelegt und eingebunden ✓. Dieses Modell speichern, damit der Verweis bleibt.</span>`;
    toast(`Unterprozess „${name}" angelegt und eingebunden ✓`, 'success');
  } catch (e) {
    toast('Anlegen fehlgeschlagen: ' + e.message, 'error');
  }
}

/** Das <bpmn:process> des offenen Modells – bei einem Pool über den Teilnehmer. */
function _procProzessBo() {
  if (!_bpmnModeler) return null;
  try {
    const root = _bpmnModeler.get('canvas').getRootElement();
    const bo = root && root.businessObject;
    if (!bo) return null;
    if (bo.$type === 'bpmn:Process') return { bo, shape: root };
    const teilnehmer = (bo.participants || []).find(t => t.processRef);
    if (teilnehmer) return { bo: teilnehmer.processRef, shape: null };
    const defs = bo.$parent;
    const proz = defs && (defs.rootElements || []).find(r => r.$type === 'bpmn:Process');
    return proz ? { bo: proz, shape: null } : null;
  } catch (e) { return null; }
}

/**
 * Die Kennung des Modells festmachen: einmalig im Haus. „Process_1" (die
 * Kennung jedes Modells bis hierher) und eine Kennung, die ein anderes Modell
 * schon trägt (eine importierte Kopie), werden beim Speichern ersetzt – das
 * ältere Modell behält seine. Ohne das könnte keine ⊞ eindeutig zeigen.
 * @returns {{alt:string, neu:string}|null} – neu === alt, wenn nichts zu tun war
 */
function procKennungSichern() {
  const p = _procProzessBo();
  if (!p) return null;
  const alt = String(p.bo.id || '');
  const eigen = String((_procEditing && _procEditing.itemId) || '');
  const fremde = new Set((_processes || []).filter(x => String(x.itemId) !== eigen)
    .map(x => { const e = procEintragVon(x); return e ? e.i : ''; }).filter(Boolean));
  if (procKennungGueltig(alt) && !fremde.has(alt)) return { alt, neu: alt };
  let neu = procNeueKennung();
  while (fremde.has(neu)) neu = procNeueKennung();
  try {
    if (p.shape) {
      _bpmnModeler.get('modeling').updateProperties(p.shape, { id: neu });
    } else {
      // Der Prozess hinter einem Pool ist kein Element der Zeichenfläche –
      // direkt setzen, wie die Prozess-Dokumentation beim Speichern auch.
      const ids = _bpmnModeler.get('moddle').ids;
      if (ids && typeof ids.unclaim === 'function') { try { ids.unclaim(alt); } catch (e) { /* egal */ } }
      p.bo.id = neu;
      if (ids && typeof ids.claim === 'function') { try { ids.claim(neu, p.bo); } catch (e) { /* egal */ } }
    }
  } catch (e) { console.warn('Kennung nicht gesetzt:', e.message); return { alt, neu: alt }; }
  return { alt, neu };
}

/**
 * Vor dem Speichern: jede ⊞ trägt die aktuelle Prozess-Kennung ihres Modells
 * (`calledElement`) und dessen aktuellen Namen im Klartext. Beides kann sich
 * geändert haben, seit der Verweis gesetzt wurde – die Datei-Kennung im
 * Marker ist die Wahrheit, der Rest wird nachgezogen.
 * @returns Zahl der nachgezogenen Angaben
 */
/**
 * Aufrufaktivitäten aus einer importierten Datei nennen ihr Ziel nur über
 * `calledElement`, die Prozess-Kennung, und kennen keine Datei des RMS. Gibt es
 * genau ein Modell mit dieser Kennung, wird es eingebunden, wie über
 * „Unterprozess: ein Modell einbinden". So bleiben Modellsätze verbunden, die
 * zusammen importiert werden (oder aus Camunda kommen): erst die Unterprozesse,
 * dann das Modell, das sie aufruft. Was einen Kreis ergäbe, bleibt offen.
 * @returns {number} wie viele neu eingebunden wurden
 */
function procAufrufeAufloesen() {
  if (!_bpmnModeler) return 0;
  let reg;
  try { reg = _bpmnModeler.get('elementRegistry'); } catch (e) { return 0; }
  const eigen = String((_procEditing && _procEditing.itemId) || '');
  let n = 0;
  reg.filter(el => el.type === 'bpmn:CallActivity' && !el.labelTarget && !procElementModell(el)
      && el.businessObject && el.businessObject.calledElement)
    .forEach(el => {
      const ziel = String(el.businessObject.calledElement);
      const treffer = (_processes || []).filter(p => String(p.itemId) !== eigen && procKennungVon(p.itemId) === ziel);
      if (treffer.length !== 1) return;
      if (eigen && procBindetTransitiv(treffer[0].itemId, eigen)) return;
      if (procUnterprozessSetzen(el, String(treffer[0].itemId))) n++;
    });
  return n;
}

function procUnterprozesseAbgleichen() {
  let n = 0;
  procUnterElemente().forEach(el => {
    const itemId = procElementModell(el);
    const m = procModellVon(itemId);
    const kennung = procKennungVon(itemId);
    const bo = el.businessObject;
    if (kennung && bo.calledElement !== kennung) { bo.calledElement = kennung; n++; }
    if (m && bo.documentation && bo.documentation[0]) {
      const zeilen = String(bo.documentation[0].text || '').split('\n');
      const i = zeilen.findIndex(z => z.indexOf(PROC_UNTER_TEXTZEILE) === 0);
      const soll = PROC_UNTER_TEXTZEILE + m.title;
      if (i >= 0 && zeilen[i] !== soll) { zeilen[i] = soll; bo.documentation[0].text = zeilen.join('\n'); n++; }
    }
  });
  return n;
}

/* ── Editor (bpmn-js Modeler) ── */

async function openProcessEditor(itemId, seed) {
  const mount = document.getElementById('prozesse-mount');
  if (!mount) return;
  _procAnsicht = false;
  const proc = itemId ? (_processes || []).find(p => String(p.itemId) === String(itemId)) : null;
  _procEditing = { itemId: itemId || null, origName: proc ? proc.name : '',
    origWerk: proc ? (proc.ordner || '') : '' };
  const startName = proc ? proc.title : (seed && seed.name ? seed.name : '');
  const canWrite = typeof canWriteTab !== 'function' || canWriteTab('prozesse');
  // Wer aus einem Hauptprozess in den Unterprozess gewechselt ist, will auch
  // zurück – nicht nur in die Liste.
  const herkunft = _procPfad.length ? procModellVon(_procPfad[_procPfad.length - 1]) : null;

  mount.innerHTML = `
    <div id="proc-editor">
    <div class="view-toolbar">
      <button class="btn btn-sm btn-ghost" onclick="initProzesse()">← Zurück zur Liste</button>
      ${herkunft ? `<button class="btn btn-sm btn-ghost" onclick="procZurueck()"
        title="Zurück in das Modell, das diesen Unterprozess einbindet">↰ Zurück zu „${esc(herkunft.title)}"</button>` : ''}
      <div style="font-weight:700">${proc ? 'Prozess bearbeiten' : 'Neuer Prozess'}</div>
      <div class="toolbar-spacer"></div>
      ${itemId ? `<button class="btn btn-outline btn-sm" onclick="procZurAnsicht()"
        title="Zurück zur Ansicht mit Schritten und Befunden">👁 Ansicht</button>` : ''}
      <button class="btn btn-outline btn-sm" id="proc-seite-btn" onclick="prozessSeiteUmschalten()"
        title="Angaben rechts ein-/ausblenden. Im Vollbild gehört die Breite dem Diagramm">▤ Angaben</button>
      <button class="btn btn-outline btn-sm" id="proc-voll-btn" onclick="prozessVollbildUmschalten()"
        title="Ganzer Bildschirm, Esc beendet">⛶ Vollbild</button>
      <button class="btn btn-outline btn-sm" onclick="prozessSchemaPruefung()" title="Gegen das Hausschema prüfen">🔍 Schema</button>
      <button class="btn btn-outline btn-sm" onclick="prozessHilfeOeffnen()" title="BPMN einfach erklärt: Zeichen, Schreibweise, Handgriffe und Kürzel">❓ Hilfe</button>
      <button class="btn btn-outline btn-sm" onclick="downloadProcessXml()" title="BPMN-Datei herunterladen">⬇ .bpmn</button>
      <button class="btn btn-outline btn-sm" onclick="downloadProcessPng()" title="Diagramm als PNG, doppelt aufgelöst: für E-Mail, Teams, Word und PowerPoint">⬇ PNG</button>
      <button class="btn btn-outline btn-sm" onclick="downloadProcessSvg()" title="Diagramm als SVG: bleibt in jeder Größe scharf, für Word, PowerPoint und Regelwerke">⬇ SVG</button>
      ${itemId && canWrite ? `<button class="btn btn-outline btn-sm" style="color:#b91c1c" onclick="deleteProcess()">Löschen</button>` : ''}
      ${canWrite ? `<button class="btn btn-primary btn-sm" id="proc-save-btn" onclick="saveProcess()">💾 Speichern</button>` : ''}
    </div>
    <div id="proc-arbeit">
      <div id="proc-buehne">
        <div id="bpmn-canvas"></div>
      </div>
      <div id="proc-seite">
        <div class="form-group full"><label>Prozessname <span class="req">*</span></label>
          <input type="text" id="proc-name" value="${esc(startName)}" placeholder="z. B. Freigabe von Lieferanten" ${canWrite ? '' : 'disabled'}></div>
        <div class="form-group full"><label>Ablage (Konzern / Gesellschaft)</label>
          <select id="proc-werk" ${canWrite ? '' : 'disabled'}>
            <option value=""${proc && proc.ordner ? '' : ' selected'}>— ohne Werk —</option>
            ${_procAblageWerke(proc).map(w =>
              `<option value="${esc(w)}"${proc && proc.ordner === w ? ' selected' : ''}>${
                esc((typeof lkWerkLabel === 'function') ? lkWerkLabel(w) : w)}</option>`).join('')}
          </select>
          <span class="field-hint">Konzern und Gesellschaften führen je eine eigene Landkarte. Die Modelle
            liegen im Ordner „Prozesse/&lt;Kürzel&gt;". Beim Wechsel wird die Datei verschoben, ihre Kennung bleibt.</span></div>
        <div class="form-group full"><label>Verknüpfte Richtlinien</label>
          <div id="proc-policy-list" style="max-height:230px;overflow:auto;border:1px solid var(--c-border);border-radius:8px;padding:8px"></div>
          <span class="field-hint">Welche Richtlinien dieser Prozess umsetzt. Wird in der BPMN-Datei gespeichert und im Prozess dokumentiert.</span></div>
        <div class="form-group full"><label>Hinterlegte Dokumente</label>
          <div id="proc-doc-list" style="border:1px solid var(--c-border);border-radius:8px;padding:8px"></div>
          ${canWrite ? `<div style="display:flex;gap:6px;margin-top:6px">
            <button class="btn btn-outline btn-sm" onclick="document.getElementById('proc-doc-input').click()"
              title="Datei hochladen und an diesem Prozess hinterlegen">📎 Datei</button>
            <button class="btn btn-outline btn-sm" onclick="prozessDokLink()"
              title="Dokument verlinken, das bereits abgelegt ist">🔗 Link</button>
            <input type="file" id="proc-doc-input" style="display:none" onchange="prozessDokHochladen(this)">
          </div>` : ''}
          <span class="field-hint">Merkblatt, Formular, Kundeninformation: was zum Ablauf gehört, aber nicht ins Diagramm passt.
            Hochgeladene Dateien liegen in „Prozesse/&lt;Kürzel&gt;/Anlagen"; verknüpft wird ihre Kennung, nicht der Pfad.</span></div>
        <div class="form-group full"><label>Prozessmanagement</label>
          <div id="proc-pm" style="border:1px solid var(--c-border);border-radius:8px;padding:8px"></div>
          <span class="field-hint">Ein Modell ist ein Prozess, auch ohne Landkarte. Was hier leer bleibt, gilt von
            der Kachel, an der das Modell hängt. Gespeichert wird in der BPMN-Datei, das Backlog zeigt es.</span></div>
        <div class="form-group full"><label>Dokumente an diesem Schritt</label>
          <div id="proc-elem-docs" style="border:1px solid var(--c-border);border-radius:8px;padding:8px;min-height:38px"></div>
          <span class="field-hint">Einen Schritt im Diagramm anklicken und das Formular, die Arbeitsanweisung oder
            das Merkblatt hinterlegen, das genau dort gebraucht wird. Am Element erscheint ein 📎, ein Klick öffnet es.</span></div>
        <div class="form-group full"><label>Übergang zu einem anderen Prozess</label>
          <div id="proc-elem-link" style="border:1px solid var(--c-border);border-radius:8px;padding:8px;min-height:38px"></div>
          <span class="field-hint">Ein Element im Diagramm anklicken und hier den Prozess wählen, in den der Ablauf
            an dieser Stelle übergeht. Am Element erscheint dann ein ↦ zum Weiterklicken. So steht der Übergang
            dort, wo er passiert, und nicht nur an der Kachel.</span></div>
        <div class="form-group full"><label>Unterprozess: ein Modell einbinden</label>
          <div id="proc-unter" style="border:1px solid var(--c-border);border-radius:8px;padding:8px;min-height:38px"></div>
          <span class="field-hint">Eine Aufgabe anklicken und das Modell wählen, das an dieser Stelle im Ganzen läuft.
            Die Aufgabe wird zur <b>⊞ Aufrufaktivität</b> (BPMN Call Activity); das Modell bleibt eines: einmal gepflegt,
            überall eingebunden, ein Klick auf ⊞ öffnet es. Gibt es den Prozess noch nirgends, legt
            „+ als neues Modell anlegen" ihn an.</span></div>
        <div class="form-group full"><label>Hausschema</label>
          <div id="proc-schema" style="border:1px solid var(--c-border);border-radius:8px;padding:8px;min-height:38px"></div>
          <span class="field-hint">Zehn Bausteine, zehn Regeln. Oben „🔍 Schema" prüft das Modell dagegen.
            Ein Modell, das die Prüfung besteht, beantwortet ohne Rückfrage: wer ist zuständig, was läuft
            automatisch, wie geht die Sache aus.</span></div>
        <div id="proc-status" class="field-hint" style="margin-top:8px">Modeler wird geladen …</div>
      </div>
    </div>
    </div>`;
  _procDocs = (seed && Array.isArray(seed.docs)) ? seed.docs.slice() : [];
  _procPm = (seed && seed.pm) ? Object.assign({}, seed.pm) : null;
  _renderPolicyPicker([], canWrite);
  _renderProcDocs(canWrite);

  try {
    await _ensureBpmnLib();
  } catch (e) {
    const st = document.getElementById('proc-status');
    if (st) st.innerHTML = `<span style="color:#b91c1c">${esc(e.message)}</span>`;
    return;
  }
  _destroyModeler();
  // Die Tastatur hängt am Dokument, denn die Zeichenfläche bekommt beim Klick
  // keinen Fokus: An ihr gebunden wirkte kein einziges Kürzel, auch nicht
  // Strg+Z. Der Modeler lebt beim Reiterwechsel weiter. Ohne die Sperre
  // darunter löschte Entf dann unsichtbar im Diagramm.
  _bpmnModeler = new BpmnJS({ container: '#bpmn-canvas', keyboard: { bindTo: document }, additionalModules: _procSprachmodule() });
  _bpmnModeler.get('eventBus').on('keyboard.keydown', 5000, () => (_procTastaturAktiv() ? undefined : false));
  // Die Liste liefert Namen und Kennungen der anderen Modelle – ohne sie
  // wüsste der Kasten „Unterprozess" nicht, was es einzubinden gibt.
  if (!_processes) { try { _processes = await spListProcesses(); } catch (e) { /* dann ohne */ } }

  let xml = procLeeresBpmn(), ids = [], unbrauchbar = false;
  if (itemId) {
    try { xml = await spGetProcessXml(itemId); ids = _parsePolicyIds(xml); _procDocs = _parseProcessDocs(xml); _procPm = procPmAusXml(xml); }
    catch (e) { toast('Prozess laden fehlgeschlagen: ' + e.message, 'error'); }
  } else if (seed && seed.xml) {
    xml = seed.xml;
    ids = (seed.policyIds && seed.policyIds.length) ? seed.policyIds : _parsePolicyIds(xml);
    if (!_procDocs.length) _procDocs = _parseProcessDocs(xml);
    if (!_procPm) _procPm = procPmAusXml(xml);
  }
  // Enthält die Datei kein BPMN, darf das keine Sackgasse sein: leeres Diagramm
  // laden, damit ein Speichern sie repariert. Die Kennung bleibt dabei – alle
  // Verweise aus Landkarte und Mindmap überstehen die Reparatur.
  if (!/<(bpmn:)?definitions[\s>]/i.test(String(xml || ''))) {
    unbrauchbar = true; xml = procLeeresBpmn(); ids = []; _procDocs = [];
  }
  // Ein Pfeil, der ins Leere oder durch den eigenen Kasten läuft (Generator vor
  // Oktober 2026), wird beim Öffnen neu gezogen; Speichern übernimmt das.
  const pfeile = itemId && !unbrauchbar ? _procPfeileRichten(xml) : { xml, repariert: [] };
  xml = pfeile.xml;
  try {
    await _bpmnModeler.importXML(xml);
    _bpmnModeler.get('canvas').zoom('fit-viewport');
    const st = document.getElementById('proc-status');
    if (st) st.innerHTML = unbrauchbar
      ? `<span style="color:#b45309">Die Datei enthielt kein BPMN, ein leeres Diagramm wurde geladen.
         <b>Speichern</b> repariert sie; Kennung und Verknüpfungen bleiben erhalten.</span>`
      : pfeile.repariert.length ? `<span style="color:#b45309">${esc(_procPfeileSatz(pfeile.repariert.length))}${
          canWrite ? ' <b>Speichern</b> übernimmt die Korrektur in die Datei.' : ' In der Datei steht noch der alte Verlauf.'}</span>`
      : ((proc || (seed && seed.xml)) ? '' : 'Neues Diagramm. Ziehen Sie Elemente aus der Palette links hinein.');
  } catch (e) {
    const st = document.getElementById('proc-status');
    if (st) st.innerHTML = `<span style="color:#b91c1c">Diagramm konnte nicht geladen werden: ${esc(e.message)}</span>`;
  }
  _renderPolicyPicker(ids, canWrite);
  _renderProcDocs(canWrite);

  // Die Landkarte liefert die Auswahlliste der Ziele. Sie ist gecacht; ohne sie
  // stünde im Kasten nur „keine Prozesse" – und niemand wüsste, warum.
  if (typeof lkDatenLaden === 'function') { try { await lkDatenLaden(); } catch (e) { /* dann eben ohne Ziele */ } }
  try {
    const bus = _bpmnModeler.get('eventBus');
    bus.on('selection.changed', (e) => { _renderElementSprung(canWrite); _renderElementUnter(canWrite); _renderElementDocs(canWrite); _procAuswahlSpiegeln(e && e.newSelection); });
    // Nach jeder Änderung neu zeichnen: ein verschobenes Element nimmt sein
    // Zeichen sonst nicht mit, ein gelöschtes ließe es zurück.
    bus.on('elements.changed', () => { procSprungMarker(); procUnterMarker(); procDokMarker(); _procFaerbenBald(); });
    // Nach jeder Änderung still nachprüfen: Die Befunde rechts und im Diagramm
    // folgen dem Modell, ohne dass jemand „🔍 Schema" drücken muss.
    bus.on('commandStack.changed', () => { _procDirty = true; _procNachpruefenBald(); });
  } catch (e) { console.warn('Sprung-Ereignisse nicht verbunden:', e.message); }
  // Neu gezogene Pfeile sind eine Änderung, die noch nicht in der Datei steht.
  _procDirty = !!(pfeile.repariert.length && canWrite);
  _procFarbStil();
  _procFaerben();
  procSprungMarker();
  procUnterMarker();
  procDokMarker();
  _renderElementSprung(canWrite);
  _renderElementUnter(canWrite);
  _renderElementDocs(canWrite);
  _renderProcPm(canWrite);
  // Kreisprüfung und „eingebunden in" brauchen die Einträge aller Modelle –
  // im Hintergrund, der Kasten zieht nach, sobald sie da sind.
  _procLadeLauf = procEintraegeLaden().then(n => {
    if (!_bpmnModeler) return;
    // Erst jetzt kennt der Editor die Kennungen aller Modelle: Aufrufe aus einer
    // importierten Datei finden hier ihr Modell.
    const aufgeloest = canWrite ? procAufrufeAufloesen() : 0;
    if (aufgeloest) {
      _procDirty = true;
      toast(`${aufgeloest} ⊞ über die Prozess-Kennung eingebunden. Zum Behalten speichern.`, 'success');
      prozessSchemaPruefung(true);
    }
    if (!n && !aufgeloest) return;
    procUnterMarker();
    if (!(document.activeElement && document.activeElement.id === 'proc-unter-suche')) _renderElementUnter(canWrite);
  }).catch(() => {}).finally(() => { _procLadeLauf = null; });
  // Wer zuletzt im Vollbild gearbeitet hat, fängt dort wieder an.
  prozessSeiteUmschalten(_procGemerkt(PROC_SEITE_SPEICHER, true));
  if (_procGemerkt(PROC_VOLL_SPEICHER, false)) prozessVollbildUmschalten(true);
  prozessSchemaLegende();
  if (itemId || (seed && seed.xml)) prozessSchemaPruefung(true);
}

/* ── Die Ansicht: lesen statt bauen ────────────────────────────────────────
   Wer ein Modell öffnet, will es meistens lesen, nicht ändern. Die Ansicht
   folgt der Prozessseite der E-Rechnung: oben Kopf und Aktionen, dann das
   farbige Diagramm, darunter links die Schritte und rechts, was auffällt.
   Jede Zeile rechts und jeder Schritt links zeigt beim Klick die Stelle im
   Diagramm; umgekehrt markiert ein Klick ins Diagramm die passende Zeile.

   Gezeichnet wird mit demselben Modeler wie im Editor, nur gesperrt. So
   funktionieren die Marker für Unterprozesse ⊞ und Übergänge ↦ unverändert,
   und „✎ Bearbeiten" ist nur ein Wechsel, kein zweites Werkzeug. */

let _procAnsicht = false;     // Ist das offene Modell die Ansicht (lesen) statt der Editor?
let _procAnsichtXml = '';     // die Datei, wie sie geladen wurde (Pfeile gerichtet): der Download gibt genau sie heraus
let _procAblauf = null;       // Schritte des offenen Modells in ihrer Reihenfolge (prozessAblauf)
let _procBefunde = null;      // letzte Hausschema-Prüfung des offenen Modells
let _procPruefTimer = null;   // Editor: nachprüfen, sobald eine Weile nichts geändert wurde
let _procFarbTimer = null;
const PROC_BEFUND_TYP = 'rms-befund';
const PROC_LEGENDE_SPEICHER = 'rms_proc_legende';

/** Das Modell zum Lesen öffnen. */
/** Dauerhafter Link auf ein Modell (?modell=<Kennung der Datei>), übersteht Umbenennen und Umzug. */
function procLinkSuche(itemId) { return `?ansicht=prozesse&modell=${encodeURIComponent(String(itemId))}`; }
function procLinkFuer(itemId) {
  const basis = (typeof location !== 'undefined') ? (location.origin + location.pathname) : '';
  return basis + procLinkSuche(itemId);
}
async function procLinkKopieren(itemId) {
  if (typeof linkKopieren === 'function') await linkKopieren(procLinkFuer(itemId), 'Link zum Modell');
}

async function openProcessAnsicht(itemId) {
  const mount = document.getElementById('prozesse-mount');
  if (!mount || !itemId) return;
  if (!_processes) { try { _processes = await spListProcesses(); } catch (e) { /* unten gemeldet */ } }
  const proc = (_processes || []).find(p => String(p.itemId) === String(itemId));
  if (!proc) { toast('Dieses Modell gibt es nicht mehr, vielleicht wurde es gelöscht.', 'error'); return; }
  if (typeof adresseZeigen === 'function') adresseZeigen(procLinkSuche(itemId));
  _destroyModeler();
  _procAnsicht = true;
  _procAnsichtXml = '';
  _procEditing = { itemId: String(itemId), origName: proc.name, origWerk: proc.ordner || '' };
  _procDirty = false;
  _procFarbStil();
  const canWrite = typeof canWriteTab !== 'function' || canWriteTab('prozesse');
  const herkunft = _procPfad.length ? procModellVon(_procPfad[_procPfad.length - 1]) : null;

  mount.innerHTML = `
    <div id="proc-ansicht">
      <div class="view-toolbar">
        ${typeof lkModellZurueckKnopf === 'function' ? lkModellZurueckKnopf() : ''}
        <button class="btn btn-sm btn-ghost" onclick="adresseZuruecksetzen();initProzesse()">← Zurück zur Liste</button>
        ${herkunft ? `<button class="btn btn-sm btn-ghost" onclick="procZurueck()"
          title="Zurück in das Modell, das diesen Unterprozess einbindet">↰ Zurück zu „${esc(herkunft.title)}"</button>` : ''}
        <div class="toolbar-spacer"></div>
        <button class="btn btn-sm btn-ghost" onclick="procLinkKopieren(${jsArg(itemId)})"
          title="Dauerhafter Link auf dieses Modell für Mails, Regelwerke, Schulungen">🔗 Link</button>
        ${canWrite ? `<button class="btn btn-primary btn-sm" onclick="openProcessEditor(${jsArg(itemId)})"
          title="Im Modeler ändern">✎ Bearbeiten</button>` : ''}
      </div>
      <div class="pa-karte">
        <div class="pa-kopf">
          <div class="pa-kopf-text">
            <h2>🔀 ${esc(proc.title)}</h2>
            <div class="pa-lead" id="pa-lead">Modell wird geladen …</div>
            <div class="pa-chips" id="pa-chips"></div>
          </div>
          <div class="pa-aktionen">
            <button type="button" class="pa-zoom" onclick="procAnsichtAktion('in')" title="Vergrößern">＋</button>
            <button type="button" class="pa-zoom" onclick="procAnsichtAktion('out')" title="Verkleinern">－</button>
            <button type="button" class="pa-zoom" onclick="procAnsichtAktion('fit')" title="Ganzes Diagramm zeigen">⤢ Einpassen</button>
            <button type="button" onclick="procAnsichtAktion('voll')" title="Vollbild, Esc beendet">⛶ Vollbild</button>
            <button type="button" onclick="procAnsichtAktion('png')" title="Farbiges Bild als PNG, doppelt aufgelöst: für E-Mail, Teams, Word und PowerPoint">🖼 PNG</button>
            <button type="button" onclick="procAnsichtAktion('svg')" title="Farbiges Bild als SVG: bleibt in jeder Größe scharf">SVG</button>
            <button type="button" class="dl" onclick="procAnsichtAktion('bpmn')" title="Die BPMN-Datei, unverändert">⬇ BPMN</button>
            <button type="button" class="dl" id="pa-paket" hidden onclick="procPaketHerunterladen(${jsArg(itemId)})"
              title="Mit allen Unterprozessen als ZIP: jede BPMN-Datei, je ein Bild und eine Übersicht der Gliederung">⬇ mit Unterprozessen</button>
          </div>
        </div>
        <div class="pa-kennzahlen" id="pa-kennzahlen"></div>
        <div class="pa-ansichten" id="pa-ansichten"></div>
        <div class="pa-ansichten" id="pa-form"></div>
        <div class="pa-box" id="pa-box">
          <div id="bpmn-canvas"></div>
          <div id="pa-einfach"></div>
          <div class="pa-hint">Ziehen verschiebt · Strg + Mausrad zoomt · ⊞ öffnet den Unterprozess · Klick auf einen Befund zeigt die Stelle</div>
        </div>
        ${_procLegendeHtml()}
        <div class="pa-unten">
          <div class="pa-seite">
            <h4 class="pa-titel">Was auffällt</h4>
            <div id="pa-befunde"><div class="field-hint">Wird geprüft …</div></div>
            <div id="pa-konzept"></div>
          </div>
          <div class="pa-seite">
            <div id="pa-stellschrauben"></div>
            <div id="pa-notfall"></div>
          </div>
        </div>
      </div>
    </div>`;

  const nochDa = () => _procAnsicht && !!document.getElementById('proc-ansicht')
    && _procEditing && String(_procEditing.itemId) === String(itemId);
  const lead = (html) => { const el = document.getElementById('pa-lead'); if (el) el.innerHTML = html; };
  try { await _ensureBpmnLib(); } catch (e) { lead(`<span style="color:#b91c1c">${esc(e.message)}</span>`); return; }
  let xml = '';
  try { xml = await spGetProcessXml(itemId); }
  catch (e) { lead(`<span style="color:#b91c1c">Modell nicht lesbar: ${esc(e.message)}</span>`); return; }
  // Wer inzwischen woanders hingeklickt hat, bekommt kein Diagramm untergeschoben.
  if (!nochDa()) return;
  if (!/<(bpmn:)?definitions[\s>]/i.test(String(xml || ''))) {
    lead('Die Datei enthält kein BPMN. „✎ Bearbeiten" lädt ein leeres Diagramm, Speichern repariert die Datei.');
    return;
  }
  // Pfeile, die der Generator vor Oktober 2026 falsch zog, zeigt die Ansicht
  // schon richtig. In der Datei korrigiert sie „↪ Pfeile prüfen" in der Liste.
  xml = _procPfeileRichten(xml).xml;
  _procAnsichtXml = xml;
  _bpmnModeler = new BpmnJS({ container: '#bpmn-canvas', additionalModules: _procSprachmodule() });
  _procLesemodus(_bpmnModeler);
  try { await _bpmnModeler.importXML(xml); }
  catch (e) { lead(`<span style="color:#b91c1c">Diagramm konnte nicht geladen werden: ${esc(e.message)}</span>`); return; }
  _procFaerben();
  _procBoxHoehe();
  _procBuehneNeu(true);

  const ids = _parsePolicyIds(xml);
  _procDocs = _parseProcessDocs(xml);
  _procPm = procPmAusXml(xml);
  _procAblauf = prozessAblauf(xml);
  _procBefunde = prozessSchemaPruefen(xml, { policyIds: ids });
  lead(_procLeadAbsaetze(xml, _procAblauf).map(t => `<p>${esc(t)}</p>`).join(''));
  const setze = (id, html) => { const el = document.getElementById(id); if (el) el.innerHTML = html; };
  setze('pa-chips', _procChipsHtml(proc, ids, _procDocs));
  setze('pa-kennzahlen', _procKennzahlenHtml(_procAblauf));
  setze('pa-befunde', _procBefundeHtml(_procBefunde, {}));
  setze('pa-stellschrauben', _procStellschraubenHtml(_procAblauf));
  if (typeof skPanelHtml === 'function') setze('pa-konzept', skPanelHtml(itemId, _procPm && _procPm.konzept, _procAblauf));
  procEinfachSetzen(procEinfachZuerst());
  _procBefundeMarkieren(_procBefunde);
  procSprungMarker();
  procUnterMarker();
  procDokMarker();
  _procAnsichtenLeiste(itemId, herkunft);
  // Den Download mit Unterprozessen gibt es nur, wo es Unterprozesse gibt.
  const paket = document.getElementById('pa-paket');
  if (paket) paket.hidden = !procGliederungAusEintrag(itemId, procEintragAusXml(xml)).some(k => k.art === 'unter');
  try { _bpmnModeler.get('eventBus').on('selection.changed', (e) => _procAuswahlSpiegeln(e && e.newSelection)); }
  catch (e) { /* dann ohne Rückmeldung in den Listen */ }

  // Die Landkarte weiß, an welcher Kachel das Modell hängt und wie es um BIA
  // und Notfallplan steht. Sie ist gecacht; beim ersten Mal kommt sie nach.
  const notfall = () => { if (nochDa()) { setze('pa-notfall', _procNotfallHtml(itemId)); setze('pa-chips', _procChipsHtml(proc, ids, _procDocs)); procSprungMarker(); if (_procEinfach) _procEinfachZeichnen(); } };
  if (typeof lkDatenLaden === 'function') lkDatenLaden().then(notfall).catch(notfall);
  else notfall();
  // Die Namen der eingebundenen Modelle stehen in deren Dateien.
  procEintraegeLaden().then(() => { if (nochDa()) { procUnterMarker(); _procAnsichtenLeiste(itemId, herkunft); if (_procEinfach) _procEinfachZeichnen(); } }).catch(() => {});
}

/* ── Einfache Darstellung ──
   Dasselbe Modell, nur der Regelweg (js/prozesseinfach.js). Damit beginnt die
   Ansicht. Umgeschaltet wird über dem Diagramm, der Browser merkt sich die Wahl. Das vollständige BPMN
   bleibt im Hintergrund geladen: Klicks, Befunde und Unterprozesse nutzen es weiter. */
const PROC_EINFACH_SPEICHER = 'rms_proc_einfach';
let _procEinfach = false;

function _procRegelweg() {
  if (typeof peRegelweg !== 'function' || !_procAblauf) return null;
  const r = peRegelweg(_procAblauf);
  return r.weg.length > 1 ? r : null;
}

/**
 * Womit die Ansicht beginnt: einfach, außer jemand hat das vollständige BPMN
 * gewählt. Zeigt der Regelweg nicht einmal ein Fünftel des Modells, ist es
 * unfertig (lose Elemente, mehrere Auslöser). Dann hilft nur das Ganze.
 */
function procEinfachZuerst() {
  const r = _procRegelweg();
  return !!r && r.weg.length * 5 >= r.gesamt && _procGemerkt(PROC_EINFACH_SPEICHER, true);
}

/** Umschalten ohne zu merken. Ohne lesbaren Regelweg bleibt es beim vollständigen BPMN. */
function procEinfachSetzen(an) {
  const box = document.getElementById('pa-box');
  if (!box) return;
  const r = _procRegelweg();
  _procEinfach = !!an && !!r;
  const form = document.getElementById('pa-form');
  if (form) {
    form.innerHTML = !r ? '' : `<span>Darstellung:</span>
      <button type="button" class="${_procEinfach ? '' : 'active'}" aria-pressed="${!_procEinfach}" onclick="procEinfachUmschalten(false)"
        title="Das ganze Modell mit Bahnen, Ausnahmen und Anmerkungen">BPMN vollständig</button>
      <button type="button" class="${_procEinfach ? 'active' : ''}" aria-pressed="${_procEinfach}" onclick="procEinfachUmschalten(true)"
        title="Nur der Regelweg, in Zeilen umgebrochen">Einfach</button>`;
  }
  box.classList.toggle('pa-ist-einfach', _procEinfach);
  document.querySelectorAll('.pa-aktionen .pa-zoom').forEach(b => { b.hidden = _procEinfach; });
  _procEinfachZeichnen(r);
  if (_procEinfach) { box.style.height = 'auto'; return; }
  _procBoxHoehe();
  try { _bpmnModeler.get('canvas').resized(); } catch (e) { /* Modeler gerade fort */ }
}

/** So viele Zeichen passen nebeneinander. */
function _procEinfachSpalten(box) { return Math.max(2, Math.min(8, Math.floor((box.clientWidth - 70) / PE_FELD))); }

/** Wird das Fenster breiter oder schmaler, bricht der Ablauf neu um. Beobachtet wird je Seite einmal. */
function _procEinfachBeobachten(box) {
  if (typeof ResizeObserver === 'undefined' || box.dataset.peBeobachtet) return;
  box.dataset.peBeobachtet = '1';
  new ResizeObserver(() => {
    if (_procEinfach && box.isConnected && box.clientWidth && String(_procEinfachSpalten(box)) !== box.dataset.peSpalten) _procEinfachZeichnen();
  }).observe(box);
}

function _procEinfachZeichnen(r) {
  const host = document.getElementById('pa-einfach'), box = document.getElementById('pa-box');
  if (!host || !box) return;
  const weg = _procEinfach ? (r || _procRegelweg()) : null;
  // Anklickbar ist, was etwas öffnet: ein Unterprozess, die Dokumente eines Schritts, der nächste Prozess.
  const oeffnet = new Set(), dokumente = {}, spruenge = {}, spalten = _procEinfachSpalten(box);
  box.dataset.peSpalten = String(spalten);
  _procEinfachBeobachten(box);
  (weg ? weg.weg : []).forEach(k => {
    const el = _procElementVon(k.id);
    if (!el) return;
    if (procModellVon(procElementModell(el))) oeffnet.add(k.id);
    const n = procElementDocs(el).length;
    if (n) { dokumente[k.id] = n; oeffnet.add(k.id); }
    const ziel = procElementZiel(el);
    if (ziel) {
      const treffer = (typeof lkKachelVonZiel === 'function') ? lkKachelVonZiel(ziel) : null;
      spruenge[k.id] = treffer ? treffer.kachel.name : ziel;
      oeffnet.add(k.id);
    }
  });
  host.innerHTML = !weg ? '' : `<div class="pe-bild">${peSvg(weg, {
    proZeile: spalten,
    klick: 'procEinfachKlick', klickbar: oeffnet, dokKlick: 'procElementDocsZeigen', dokumente, sprungKlick: 'procEinfachSprung', spruenge,
    marken: _procKonzeptMarken() })}</div>
    <p class="pa-note">${esc(peHinweis(weg))}</p>`;
}

/** Was das offene SOLL-Konzept an den Schritten ändert, für das Bild. Ein umgesetztes steht nicht mehr dran. */
function _procKonzeptMarken() {
  const k = _procPm && _procPm.konzept;
  return (k && typeof skMarken === 'function' && pzKonzeptOffen(k)) ? skMarken(k) : {};
}

function procEinfachUmschalten(an) {
  _procMerken(PROC_EINFACH_SPEICHER, an);
  procEinfachSetzen(an);
  if (!_procEinfach) _procBuehneNeu(true);
}

function _procElementVon(id) {
  try { return _bpmnModeler.get('elementRegistry').get(id) || null; } catch (e) { return null; }
}

function procEinfachSprung(id) {
  const el = _procElementVon(id), ziel = el ? procElementZiel(el) : '';
  if (ziel) procSprungOeffnen(ziel);
}

/** Klick in die einfache Darstellung: öffnet den Unterprozess, sonst die Dokumente am Schritt, sonst den nächsten Prozess. */
function procEinfachKlick(id) {
  const el = _procElementVon(id);
  const modell = el ? procElementModell(el) : '';
  if (modell && procModellVon(modell)) procUnterprozessOeffnen(modell);
  else if (el && procElementDocs(el).length) procElementDocsZeigen(id);
  else procEinfachSprung(id);
}

/** Aus dem Editor zurück in die Ansicht. */
async function procZurAnsicht() {
  const id = _procEditing && _procEditing.itemId;
  if (!id) return;
  if (_procUngespeichert() && typeof uiConfirm === 'function') {
    const weiter = await uiConfirm(
      'Im Diagramm gibt es ungespeicherte Änderungen. Die Ansicht zeigt den gespeicherten Stand, vorher „💾 Speichern".',
      { title: 'Zur Ansicht wechseln?', okLabel: 'Trotzdem wechseln' });
    if (!weiter) return;
  }
  // Das Vollbild des Editors liegt über allem und bliebe sonst über der Ansicht stehen.
  if (_procVoll) await prozessVollbildUmschalten(false);
  await openProcessAnsicht(id);
}

/**
 * In der Ansicht wird gelesen, nicht gebaut: Verschieben, Verbinden,
 * Umbenennen und Größe ändern sind aus. Verschieben der Fläche und Zoomen
 * bleiben. Eine Rückgabe `false` bricht die jeweilige Geste ab.
 */
function _procLesemodus(modeler) {
  let bus;
  try { bus = modeler.get('eventBus'); } catch (e) { return; }
  ['shape.move.start', 'connection.move.start', 'connectionSegment.move.start', 'bendpoint.move.start',
   'resize.start', 'create.start', 'connect.start', 'global-connect.start', 'spaceTool.selection.start',
   'element.dblclick']
    .forEach(ev => bus.on(ev, 10000, () => false));
}

/* ── Farben ──
   Aus PROZESS_ARTEN (js/prozessschema.js) als Stilregeln gebaut: eine Tabelle,
   aus der Diagramm, Chips, Legende und Bild-Export ihre Farben nehmen. */
function _procFarbStil() {
  if (typeof document === 'undefined' || !document.head || document.getElementById('pa-farben')) return;
  if (typeof PROZESS_ARTEN === 'undefined') return;
  const regeln = [];
  for (const [k, a] of Object.entries(PROZESS_ARTEN)) {
    const sel = (t) => `.djs-element.pa-art-${k} > .djs-visual > ${t}`;
    regeln.push(`${sel('rect')}, ${sel('circle')}, ${sel('polygon')} { fill: ${a.fill} !important; stroke: ${a.stroke} !important; }`);
    regeln.push((k === 'frage' || k === 'parallel')
      ? `${sel('path')} { fill: ${a.stroke} !important; stroke: ${a.stroke} !important; }`
      : `${sel('path')} { stroke: ${a.stroke} !important; }`);
  }
  const st = document.createElement('style');
  st.id = 'pa-farben';
  st.textContent = regeln.join('\n');
  document.head.appendChild(st);
}

const _PROC_FARB_MARKER = () => Object.keys(typeof PROZESS_ARTEN !== 'undefined' ? PROZESS_ARTEN : {}).map(k => 'pa-art-' + k);

/** Jedes Element bekommt die Farbe seiner Art, jede zweite Bahn einen Hauch Grau. */
function _procFaerben(modeler) {
  const m = modeler || _bpmnModeler;
  if (!m || typeof prozessArt !== 'function') return;
  let reg, canvas;
  try { reg = m.get('elementRegistry'); canvas = m.get('canvas'); } catch (e) { return; }
  const marker = _PROC_FARB_MARKER();
  let bahn = 0;
  reg.getAll().forEach(el => {
    if (!el.businessObject || el.type === 'label' || el.labelTarget) return;
    marker.concat(['pa-bahn-0', 'pa-bahn-1']).forEach(m => canvas.removeMarker(el.id, m));
    const t = String(el.type || '').replace(/^bpmn:/, '');
    if (t === 'Lane') { canvas.addMarker(el.id, 'pa-bahn-' + (bahn++ % 2)); return; }
    // Bringt ein Element seine eigene Farbe mit (etwa die Bewertung einer
    // IST-Aufnahme: rot, gelb, grau, grün), bleibt sie: Sie sagt mehr als die Art.
    if (procEigeneFarbe(el)) return;
    const art = prozessArt(t.charAt(0).toLowerCase() + t.slice(1), el.businessObject.name);
    if (art) canvas.addMarker(el.id, 'pa-art-' + art);
  });
}

/** Trägt ein Element eine eigene Füllfarbe im Diagramm (bpmn-js-Farben oder BPMN-Farbangabe)? */
function procEigeneFarbe(el) {
  try {
    const di = el.di || (el.businessObject && el.businessObject.di);
    if (!di) return false;
    const attrs = di.$attrs || {};
    const get = (k) => (typeof di.get === 'function' ? di.get(k) : undefined);
    return !!(get('color:background-color') || get('bioc:fill')
      || Object.keys(attrs).some(k => /(^|:)(fill|background-color)$/.test(k) && attrs[k]));
  } catch (e) { return false; }
}
function _procFaerbenBald() {
  clearTimeout(_procFarbTimer);
  _procFarbTimer = setTimeout(() => { if (_bpmnModeler) _procFaerben(); }, 250);
}
function _procNachpruefenBald() {
  if (_procAnsicht) return;
  clearTimeout(_procPruefTimer);
  _procPruefTimer = setTimeout(() => { if (_bpmnModeler && !_procAnsicht) prozessSchemaPruefung(true); }, 900);
}

/* ── Befunde: rechts als Tabelle, im Diagramm als Rahmen und Plakette ── */

/**
 * Die Befunde der Hausschema-Prüfung als Tabelle, gebaut wie „Worauf das Tool
 * achtet" auf der Prozessseite der E-Rechnung: links die Einstufung als
 * farbiger Chip, rechts der Satz. Eine Zeile mit Element springt beim Klick
 * dorthin. `kompakt` lässt die Begründungen weg (Editor, schmale Spalte).
 */
function _procBefundeHtml(r, opt) {
  const o = opt || {};
  const fehler = (r && r.fehler) || [], hinweise = (r && r.hinweise) || [];
  const zahl = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`;
  const kopf = `<div class="pa-befund-kopf">${fehler.length
      ? `<span class="pa-chip t-err">${zahl(fehler.length, 'Verstoß', 'Verstöße')}</span>`
      : '<span class="pa-chip t-ok">✓ Hausschema erfüllt</span>'}${
      hinweise.length ? `<span class="pa-chip t-warn">${zahl(hinweise.length, 'Hinweis', 'Hinweise')}</span>` : ''}</div>`;
  if (!fehler.length && !hinweise.length) {
    return kopf + (o.kompakt ? '' : '<p class="pa-note">Das Modell beantwortet ohne Rückfrage, wer zuständig ist, was automatisch läuft und wie die Sache ausgeht.</p>');
  }
  const regeln = (typeof PROZESS_REGELN !== 'undefined') ? PROZESS_REGELN : [];
  const chip = (art) => `<span class="pa-chip ${art === 'f' ? 't-err' : 't-warn'}">${art === 'f' ? 'Verstoß' : 'Hinweis'}</span>`;
  const zeile = (art, f) => {
    const regel = regeln.find(x => x.id === f.regel);
    const klick = f.id
      ? ` class="pa-klick" data-befund="${esc(f.id)}" onclick="procStelleZeigen(${jsArg(f.id)})" title="Stelle im Diagramm zeigen"` : '';
    return `<tr${klick}><td>${chip(art)}</td>
      <td><b>${esc(f.regel)}</b> ${esc(f.text)}${regel && !o.kompakt && !String(f.text).includes(regel.warum)
        ? `<div class="pa-warum">${esc(regel.warum)}</div>` : ''}</td></tr>`;
  };
  // Ab drei Befunden derselben Regel eine Zeile: die Regel einmal, die Stellen
  // als Chips. Sieben Mal derselbe Satz liest niemand bis zum Ende.
  const buendel = (art, gruppe) => {
    const regel = regeln.find(x => x.id === gruppe[0].regel);
    return `<tr><td>${chip(art)}</td>
      <td><b>${esc(gruppe[0].regel)}</b> ${esc(regel ? regel.text : gruppe[0].text)} <b>${gruppe.length} Stellen:</b>
        <div class="pa-chips" style="margin-top:6px">${gruppe.map(f => f.id
          ? `<span class="pa-chip pa-rolle" data-befund="${esc(f.id)}" style="cursor:pointer" onclick="procStelleZeigen(${jsArg(f.id)})" title="${esc(f.text)}">${esc(f.name || f.id)}</span>`
          : `<span class="pa-chip pa-rolle" title="${esc(f.text)}">${esc(f.name || '?')}</span>`).join('')}</div>
        ${regel && !o.kompakt ? `<div class="pa-warum">${esc(regel.warum)}</div>` : ''}</td></tr>`;
  };
  const zeilen = (art, liste) => {
    const nachRegel = new Map();
    liste.forEach(f => { if (!nachRegel.has(f.regel)) nachRegel.set(f.regel, []); nachRegel.get(f.regel).push(f); });
    return [...nachRegel.values()].map(g => g.length >= 3 ? buendel(art, g) : g.map(f => zeile(art, f)).join('')).join('');
  };
  return kopf + `<table class="pa-regeln">${zeilen('f', fehler)}${zeilen('h', hinweise)}</table>`
    + (hinweise.length && !o.kompakt ? '<p class="pa-note">Hinweise dürfen begründet übergangen werden, Verstöße nicht.</p>' : '');
}

/** Rahmen und Plakette an jedem Element mit Befund. */
function _procBefundeMarkieren(r) {
  if (!_bpmnModeler) return;
  let reg, canvas, overlays;
  try { reg = _bpmnModeler.get('elementRegistry'); canvas = _bpmnModeler.get('canvas'); overlays = _bpmnModeler.get('overlays'); }
  catch (e) { return; }
  try { overlays.remove({ type: PROC_BEFUND_TYP }); } catch (e) { /* noch keine */ }
  reg.getAll().forEach(el => { canvas.removeMarker(el.id, 'pa-fehler'); canvas.removeMarker(el.id, 'pa-hinweis'); });
  const je = {};
  const merke = (art) => (f) => { if (!f.id) return; (je[f.id] = je[f.id] || { f: [], h: [] })[art].push(f); };
  ((r && r.fehler) || []).forEach(merke('f'));
  ((r && r.hinweise) || []).forEach(merke('h'));
  Object.entries(je).forEach(([id, b]) => {
    if (!reg.get(id)) return;
    const alle = b.f.concat(b.h);
    canvas.addMarker(id, b.f.length ? 'pa-fehler' : 'pa-hinweis');
    try {
      overlays.add(id, PROC_BEFUND_TYP, {
        position: reg.get(id).waypoints ? { top: -10, left: -10 } : { bottom: 10, right: 12 },
        html: `<div class="pa-plakette ${b.f.length ? 'f' : 'h'}" onclick="procStelleZeigen(${jsArg(id)})"
                 title="${esc(alle.map(x => x.regel + ' ' + x.text).join('\n'))}">⚠ ${esc([...new Set(alle.map(x => x.regel))].join(' '))}</div>`,
      });
    } catch (e) { /* Element ohne Darstellung */ }
  });
}

/** Die Stelle eines Elements zeigen: in die Mitte holen, auswählen, kurz aufleuchten lassen. */
function procStelleZeigen(id) {
  if (!_bpmnModeler || !id) return;
  // Was nicht auf dem Regelweg liegt, zeigt nur das vollständige BPMN. Gemerkt wird dieser Wechsel nicht.
  if (_procAnsicht && _procEinfach && ![...document.querySelectorAll('#pa-einfach [data-schritt]')].some(n => n.getAttribute('data-schritt') === id)) procEinfachSetzen(false);
  let reg, canvas;
  try { reg = _bpmnModeler.get('elementRegistry'); canvas = _bpmnModeler.get('canvas'); } catch (e) { return; }
  const el = reg.get(id);
  if (!el) { toast('Diese Stelle gibt es im Diagramm nicht mehr. Bitte neu prüfen.', 'error'); return; }
  const box = document.getElementById(_procAnsicht ? 'pa-box' : 'bpmn-canvas');
  if (box && box.scrollIntoView && !document.fullscreenElement) box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  const xs = el.waypoints ? el.waypoints.map(p => p.x) : [el.x, el.x + (el.width || 0)];
  const ys = el.waypoints ? el.waypoints.map(p => p.y) : [el.y, el.y + (el.height || 0)];
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const vb = canvas.viewbox();
  const skala = Math.min(Math.max(vb.scale || 1, 0.85), 1.2);
  const w = vb.outer.width / skala, h = vb.outer.height / skala;
  canvas.viewbox({ x: cx - w / 2, y: cy - h / 2, width: w, height: h });
  try { _bpmnModeler.get('selection').select(el); } catch (e) { /* ohne Auswahl */ }
  canvas.addMarker(id, 'pa-blink');
  setTimeout(() => { try { canvas.removeMarker(id, 'pa-blink'); } catch (e) { /* Modeler fort */ } }, 2600);
}

/** Klick ins Diagramm: den passenden Schritt und Befund markieren. */
function _procAuswahlSpiegeln(auswahl) {
  const ids = new Set((auswahl || []).map(el => (el.labelTarget || el).id));
  document.querySelectorAll('[data-schritt],[data-befund]').forEach(n => {
    n.classList.toggle('pa-aktiv', ids.has(n.getAttribute('data-schritt') || n.getAttribute('data-befund')));
  });
}

/* ── Die Teile der Seite ── */

function _procArtChip(k) {
  const arten = (typeof PROZESS_ARTEN !== 'undefined') ? PROZESS_ARTEN : {};
  const a = arten[k] || arten.ohne || { fill: '#fff', stroke: '#8A8F98', symbol: '', titel: k };
  return `<span class="pa-chip" style="background:${a.fill};border-color:${a.stroke};color:${a.stroke}">${a.symbol} ${esc(a.titel)}</span>`;
}

/** Der Text unter dem Titel, Absatz für Absatz: die Beschreibung aus dem Modell, sonst ein erzeugter Satz. */
function _procLeadAbsaetze(xml, a) {
  const m = String(xml || '').match(/<bpmn:process\b[^>]*>\s*<bpmn:documentation>([\s\S]*?)<\/bpmn:documentation>/);
  const roh = (m ? m[1] : '').replace(/&#(\d+);/g, (x, n) => String.fromCharCode(Number(n)));
  const text = _xmlUnesc(roh).split('\n').map(z => z.trim())
    .filter(z => z && !/^\[\[rms:/.test(z) && !/^(Im Einklang mit den Richtlinien|Hinterlegte Dokumente|Unterprozesse|Nebenprozesse|Prozessmanagement|Kennzahlen|POC|POC-Kriterien|Vergleich mit dem IST|Anmerkungen zum Vergleich|SOLL-Konzept|SOLL-Zielwerte|Dokument):/.test(z));
  if (text.length) return text;
  const schritte = (a && a.schritte) || [];
  const start = schritte.find(s => s.art === 'start');
  const enden = schritte.filter(s => s.art === 'ende' || s.art === 'abbruch').map(s => s.name).filter(Boolean);
  const rollen = [...new Set(schritte.map(s => s.bahn).filter(Boolean))];
  if (!start) return ['Das Modell hat noch keinen Auslöser.'];
  const zitat = (s) => '„' + s + '"';
  return [`Beginnt mit ${zitat(start.name || 'Start')}${enden.length
      ? ` und endet ${enden.length === 1 ? 'mit ' + zitat(enden[0]) : 'in einem von ' + enden.length + ' Ergebnissen: ' + enden.map(zitat).join(', ')}` : ''}.${
    rollen.length ? ' Beteiligt: ' + rollen.join(', ') + '.' : ''}`];
}

/** Derselbe Text in einer Zeile. */
function _procLead(xml, a) { return _procLeadAbsaetze(xml, a).join(' '); }

function _procChipsHtml(proc, ids, docs) {
  const teile = [`<span class="pa-chip pa-rolle">${proc.ordner ? '🏭 ' + esc(_procWerkLabel(proc)) : '📄 ohne Werk'}</span>`];
  const pols = (typeof State !== 'undefined' && State.policies) || [];
  (ids || []).forEach(id => {
    const p = pols.find(x => String(x.id) === String(id));
    teile.push(`<span class="pa-chip pa-regelwerk"${typeof openDetail === 'function'
      ? ` onclick="openDetail(${jsArg(id)})" style="cursor:pointer" title="Regelwerk öffnen"` : ''}>📘 ${esc(p ? p.title : 'Richtlinie ' + id)}</span>`);
  });
  if (!(ids || []).length) teile.push('<span class="pa-chip t-warn">keine Richtlinie verknüpft</span>');
  teile.push(..._procPmChips(proc));
  (docs || []).forEach(d => teile.push(d.url
    ? `<a class="pa-chip pa-regelwerk" href="${esc(sichereUrl(d.url))}" target="_blank" rel="noopener">📎 ${esc(d.name)}</a>`
    : `<span class="pa-chip pa-regelwerk">📎 ${esc(d.name)}</span>`));
  return teile.join('');
}

function _procKennzahlenHtml(a) {
  const z = (a && a.zahlen) || {};
  const k = (wert, text, titel) => `<span class="pa-kz"${titel ? ` title="${esc(titel)}"` : ''}><b>${esc(String(wert))}</b> ${esc(text)}</span>`;
  const plural = (n, eins, viele) => (n === 1 ? eins : viele);
  return [
    k(z.schritte || 0, 'Schritte'),
    k(z.bahnen || 0, plural(z.bahnen, 'Rolle', 'Rollen')),
    k(z.mensch || 0, '👤 Mensch'),
    k(z.automatik || 0, '⚙ Automatik'),
    z.handgriff ? k(z.handgriff, '✋ Handgriff') : '',
    z.unter ? k(z.unter, '⊞ ' + plural(z.unter, 'Unterprozess', 'Unterprozesse')) : '',
    k(z.entscheidungen || 0, plural(z.entscheidungen, 'Entscheidung', 'Entscheidungen')),
    k(z.uebergaben || 0, plural(z.uebergaben, 'Übergabe', 'Übergaben'), 'Wechsel zwischen Rollen'),
    k((z.automatikQuote || 0) + ' %', 'automatisch', 'Anteil der Aufgaben, die ohne Zutun laufen'),
  ].join('');
}

/** Oben die Wege: zurück ins einbindende Modell, hinein in die eingebundenen. */
function _procAnsichtenLeiste(itemId, herkunft) {
  const host = document.getElementById('pa-ansichten');
  if (!host) return;
  let unter = [];
  try { unter = procUnterElemente().map(el => ({ el, id: String(procElementModell(el)) })); } catch (e) { /* ohne */ }
  const eindeutig = [...new Map(unter.map(x => [x.id, x])).values()];
  // Aus der Gliederung der Liste: worunter das Modell steht und was ihm
  // zugeordnet ist, ohne dass ein Schritt es aufruft.
  const eltern = procGliederungEltern(itemId)
    .filter(x => !herkunft || String(x.modell.itemId) !== String(herkunft.itemId));
  const zugeordnet = procGliederungKinder(itemId)
    .filter(k => k.quelle === 'zuordnung' && procModellVon(k.id) && !eindeutig.some(x => x.id === k.id));
  const canWrite = typeof canWriteTab !== 'function' || canWriteTab('prozesse');
  const ab = (typeof pzAbloesung === 'function') ? pzAbloesung(procModellEintraegeAlle(), itemId) : { eol: false, nachfolger: null, vorgaenger: [] };
  if (!herkunft && !eindeutig.length && !eltern.length && !zugeordnet.length && !ab.eol && !ab.vorgaenger.length && !canWrite
    && !(typeof pvMoeglich === 'function' && pvMoeglich(itemId))) { host.innerHTML = ''; return; }
  const eigen = procModellVon(itemId);
  // IST und SOLL: das abgelöste IST führt zu seinem SOLL (mit dessen Stand), das SOLL zurück.
  const stufe = (x) => pzStatusInfo(x.status);
  const abloesung = (ab.nachfolger
    ? `<button type="button" onclick="procUnterprozessOeffnen(${jsArg(ab.nachfolger.kachel.id)})" title="SOLL-Prozess, der dieses IST ablöst: ${esc(stufe(ab.nachfolger).label)}${
        typeof pzPocLeer === 'function' && !pzPocLeer(ab.nachfolger.poc) ? '. POC: ' + esc(pzPocKurz(ab.nachfolger.poc)) : ''}">↪ SOLL: ${
        esc(ab.nachfolger.kachel.name)} · <b style="color:${stufe(ab.nachfolger).farbe}">${esc(stufe(ab.nachfolger).kurz)}</b></button>`
    : ab.eol ? '<span class="pa-chip t-err" title="Ein IST in EOL braucht den SOLL-Prozess, der es ablöst (Backlog → ✎ Angaben oder rechts im Modeler)">↪ kein SOLL verknüpft</span>' : '')
    + ab.vorgaenger.map(x => `<button type="button" onclick="procUnterprozessOeffnen(${jsArg(x.kachel.id)})"
        title="IST-Erfassung, die dieser Prozess ablöst">↩ IST: ${esc(x.kachel.name)}</button>`).join('')
    // IST und SOLL nebeneinander: was aus jedem Schritt wird (js/prozessvergleich.js).
    + ((typeof pvMoeglich === 'function' && pvMoeglich(itemId)) ? `<button type="button" onclick="pvOeffnen(${jsArg(itemId)}, ${jsArg(itemId)})"
        title="IST und SOLL gegenüberstellen: was aus jedem Schritt wird, farbig zugeordnet">⇄ Vergleich IST/SOLL</button>` : '');
  host.innerHTML = `<span>Ansicht:</span>
    ${herkunft ? `<button type="button" onclick="procZurueck()" title="Zurück in das einbindende Modell">↰ ${esc(herkunft.title)}</button>` : ''}
    ${eltern.map(x => `<button type="button" onclick="procUnterprozessOeffnen(${jsArg(x.modell.itemId)})"
        title="${esc(PROC_GL_ARTEN[x.art].label)} von ${esc(x.modell.title)}">↰ ${esc(x.modell.title)}</button>`).join('')}
    <button type="button" class="active">${esc(eigen ? eigen.title : 'Dieses Modell')}</button>
    ${eindeutig.map(x => {
      const m = procModellVon(x.id);
      const name = m ? m.title : ((x.el.businessObject && x.el.businessObject.name) || 'Unterprozess');
      return `<button type="button" onclick="procUnterprozessOeffnen(${jsArg(x.id)})"
        title="${m ? 'Unterprozess öffnen' : 'Das eingebundene Modell gibt es nicht mehr'}">↳ ${esc(name)}</button>`;
    }).join('')}
    ${zugeordnet.map(k => `<button type="button" onclick="procUnterprozessOeffnen(${jsArg(k.id)})"
        title="${esc(PROC_GL_ARTEN[k.art].label)} öffnen">${PROC_GL_ARTEN[k.art].zeichen} ${esc(_procTitelVon(k.id))}</button>`).join('')}
    ${canWrite ? `<button type="button" onclick="procGliederungDialog(${jsArg(itemId)})"
        title="Ein vorhandenes Modell als Unter- oder Nebenprozess zuordnen oder ein neues anlegen">+ Unter-/Nebenprozess</button>` : ''}
    ${abloesung}
    ${typeof pfStatusHtml === 'function' ? (pfIstHauptprozess(itemId) ? pfStatusHtml(itemId) : pfUeberHtml(itemId)) : ''}`;
}

function _procLegendeHtml() {
  const offen = _procGemerkt(PROC_LEGENDE_SPEICHER, false);
  return `<details class="pa-legende"${offen ? ' open' : ''} ontoggle="_procMerken(${jsArg(PROC_LEGENDE_SPEICHER)}, this.open)">
    <summary>🎨 So lesen Sie das Diagramm</summary>
    <div class="pa-legende-inhalt">
      <div><h5>Wer oder was handelt</h5><div class="pa-chips">${
        ['mensch', 'automatik', 'handgriff', 'unter', 'frage', 'parallel', 'warten'].map(_procArtChip).join('')}</div></div>
      <div><h5>Wie es beginnt und ausgeht</h5><div class="pa-chips">${['start', 'ende', 'abbruch'].map(_procArtChip).join('')}</div></div>
      <div><h5>Befunde und Wege</h5><div class="pa-chips">
        <span class="pa-chip t-err">Rahmen rot: Verstoß</span><span class="pa-chip t-warn">Rahmen gestrichelt: Hinweis</span>
        <span class="pa-chip pa-rolle">Bahn: eine Rolle</span>
        <span class="pa-chip" style="background:#1A2644;border-color:#1A2644;color:#fff">⊞ Unterprozess öffnen</span>
        <span class="pa-chip" style="background:#17509E;border-color:#17509E;color:#fff">↦ weiter in anderen Prozess</span></div></div>
    </div></details>`;
}

/** Rechts unter den Befunden: wo ein Prozess sich verbessern lässt. */
function _procStellschraubenHtml(a) {
  if (!a || !a.schritte || !a.schritte.length) return '';
  const z = a.zahlen, zeilen = [];
  if (a.uebergaben.length) {
    const paare = [...new Map(a.uebergaben.map(u => [u.vonBahn + ' → ' + u.nachBahn, u])).entries()];
    zeilen.push(`<tr><td><span class="pa-chip t-plan">${a.uebergaben.length} ${a.uebergaben.length === 1 ? 'Übergabe' : 'Übergaben'}</span></td>
      <td>An jeder Übergabe wartet der Vorgang auf eine andere Rolle. Hier geht er am ehesten verloren oder bleibt liegen.
        <div class="pa-chips" style="margin-top:6px">${paare.map(([text, u]) =>
          `<span class="pa-chip pa-rolle" data-befund="${esc(u.id)}" style="cursor:pointer" onclick="procStelleZeigen(${jsArg(u.id)})" title="Im Diagramm zeigen">${esc(text)}</span>`).join('')}</div></td></tr>`);
  }
  const aufgaben = z.mensch + z.automatik + z.handgriff;
  if (aufgaben) {
    zeilen.push(`<tr><td><span class="pa-chip ${z.automatikQuote >= 50 ? 't-ok' : 't-plan'}">${z.automatikQuote} % automatisch</span></td>
      <td>${z.automatik} von ${aufgaben} Aufgaben laufen ohne Zutun.${z.handgriff
        ? ` ${z.handgriff} ${z.handgriff === 1 ? 'Handgriff läuft' : 'Handgriffe laufen'} ganz ohne System, dort entsteht kein Nachweis.` : ''}</td></tr>`);
  }
  if (z.entscheidungen) {
    zeilen.push(`<tr><td><span class="pa-chip t-gate">${z.entscheidungen} ${z.entscheidungen === 1 ? 'Entscheidung' : 'Entscheidungen'}</span></td>
      <td>${z.ergebnisse} ${z.ergebnisse === 1 ? 'mögliches Ergebnis' : 'mögliche Ergebnisse'}. Jede Entscheidung braucht eine Regel, wer sie trifft und wonach.</td></tr>`);
  }
  return zeilen.length ? `<h4 class="pa-titel" style="margin-top:16px">Stellschrauben</h4><table class="pa-regeln">${zeilen.join('')}</table>` : '';
}

/** Die Kacheln der Landkarte, an denen dieses Modell hängt. */
function _procKachelnMitModell(itemId) {
  const out = [];
  if (typeof _lkDaten === 'undefined' || !_lkDaten || !_lkDaten.karten || typeof lkProzesseVon !== 'function') return out;
  for (const [werk, karte] of Object.entries(_lkDaten.karten)) {
    for (const kachel of (karte.kacheln || [])) {
      let modelle = [];
      try { modelle = lkProzesseVon(kachel, werk); } catch (e) { continue; }
      if (modelle.some(m => String(m.itemId) === String(itemId))) out.push({ werk, kachel });
    }
  }
  return out;
}

/** Rechts ganz unten: Kachel, BIA und Notfallplan zu diesem Ablauf. */
function _procNotfallHtml(itemId) {
  const titel = '<h4 class="pa-titel" style="margin-top:16px">Landkarte und Notfall</h4>';
  const treffer = _procKachelnMitModell(itemId);
  if (!treffer.length) {
    return titel + '<p class="pa-note">Dieses Modell hängt an keiner Kachel der Landkarte. Ohne Kachel gibt es für den Ablauf keine Business-Impact-Analyse und keinen Notfallplan.</p>';
  }
  const zeilen = treffer.map(({ werk, kachel }) => {
    const b = (typeof nfBcmVon === 'function') ? nfBcmVon(kachel) : (kachel.bcm || {});
    const krit = b.kritikalitaet || '';
    const chip = krit === 'hoch' ? 't-err' : krit === 'mittel' ? 't-warn' : krit === 'niedrig' ? 't-ok' : 't-plan';
    let luecken = 0;
    try {
      if (krit && typeof nfPruefung === 'function' && typeof _nfKontext === 'function') luecken = (nfPruefung(kachel, _nfKontext(werk)).fehler || []).length;
    } catch (e) { /* dann ohne Zählung */ }
    const rto = (b.rto !== '' && b.rto != null && typeof nfDauerText === 'function') ? nfDauerText(b.rto) : '';
    const plan = b.plan && String(b.plan.sofort || '').trim();
    const teile = [];
    if (rto) teile.push('RTO ' + rto);
    if (krit) teile.push(plan ? 'Notfallplan vorhanden' : 'kein Notfallplan');
    if (luecken) teile.push(luecken + (luecken === 1 ? ' Lücke' : ' Lücken') + ' im Notfallplan');
    return `<tr class="pa-klick" onclick="switchView('notfall')" title="Im Reiter Notfall ansehen">
      <td><span class="pa-chip ${chip}">${krit ? 'Kritikalität ' + esc(krit) : 'ohne BIA'}</span></td>
      <td><b>${esc(typeof lkWerkLabel === 'function' ? lkWerkLabel(werk) : werk)}</b>: ${esc(kachel.name)}${
        teile.length ? `<div class="pa-warum">${esc(teile.join(' · '))}</div>` : ''}</td></tr>`;
  }).join('');
  return titel + `<table class="pa-regeln">${zeilen}</table>`;
}

/* ── Aktionen der Ansicht ── */

/**
 * Die Fläche so hoch wie das Modell: Ein flacher, breiter Ablauf bekommt
 * keine leere Wiese unter sich, ein hoher mit vielen Bahnen seinen Platz.
 * Grenzen: 320 px und 70 % des Fensters.
 */
function _procBoxHoehe() {
  const box = document.getElementById('pa-box');
  if (!box || !_bpmnModeler) return;
  let inner;
  try { inner = _bpmnModeler.get('canvas').viewbox().inner; } catch (e) { return; }
  if (!inner || !inner.width || !inner.height || !box.clientWidth) return;
  const hoch = typeof window !== 'undefined' && window.innerHeight ? window.innerHeight : 900;
  const soll = Math.round(box.clientWidth * inner.height / inner.width) + 70;
  box.style.height = Math.max(320, Math.min(soll, Math.round(hoch * 0.7))) + 'px';
}

function procAnsichtAktion(act) {
  if (!_bpmnModeler) return;
  let canvas;
  try { canvas = _bpmnModeler.get('canvas'); } catch (e) { return; }
  if (act === 'in') canvas.zoom(canvas.zoom() * 1.25);
  else if (act === 'out') canvas.zoom(canvas.zoom() / 1.25);
  else if (act === 'fit') _procBuehneNeu(true);
  else if (act === 'voll') _procAnsichtVollbild();
  else if (act === 'svg') _procAnsichtBild();
  else if (act === 'png') _procAnsichtBild('png');
  else if (act === 'bpmn') _procAnsichtDatei();
}

async function _procAnsichtVollbild(an) {
  const box = document.getElementById('pa-box');
  if (!box) return;
  const ziel = (an === undefined) ? !box.classList.contains('pa-voll') : !!an;
  box.classList.toggle('pa-voll', ziel);
  try {
    if (ziel && !document.fullscreenElement && box.requestFullscreen) await box.requestFullscreen();
    if (!ziel && document.fullscreenElement && document.exitFullscreen) await document.exitFullscreen();
  } catch (e) { /* dann bleibt es bei der Überlagerung */ }
  if (_procEinfach) { box.style.height = 'auto'; _procEinfachZeichnen(); return; }
  _procBuehneNeu(true);
}

/** Der Dateiname aus dem Titel des Modells. */
function _procDateiName() {
  const m = _procEditing && procModellVon(_procEditing.itemId);
  return String((m && m.title) || (_procEditing && _procEditing.origName) || 'prozess').replace(/\.bpmn$/i, '').trim() || 'prozess';
}

/**
 * Die Datei, wie sie geladen wurde. Bewusst nicht über downloadProcessXml():
 * Das schreibt vorher die Richtlinien aus dem Auswahlfeld des Editors ins
 * Modell, und in der Ansicht gibt es dieses Feld nicht. Die Verknüpfungen
 * wären im Download dann leer.
 */
function _procAnsichtDatei() {
  if (!_procAnsichtXml) return;
  const blob = new Blob([_procAnsichtXml], { type: 'application/xml' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = _procDateiName() + '.bpmn';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Die Farben ins Bild schreiben. Im Browser kommen sie aus Stilregeln, die
 * eine SVG-Datei nicht mitnimmt; Word und PowerPoint sähen sonst ein
 * schwarz-weißes Diagramm. Deshalb bekommt jede Form ihre Farbe direkt.
 */
function _procSvgFaerben(svg) {
  if (typeof DOMParser === 'undefined' || typeof XMLSerializer === 'undefined' || typeof PROZESS_ARTEN === 'undefined') return svg;
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  doc.querySelectorAll('g.djs-element').forEach(g => {
    const cls = g.getAttribute('class') || '';
    const visual = [...g.children].find(n => /\bdjs-visual\b/.test(n.getAttribute('class') || ''));
    if (!visual) return;
    if (/\bpa-bahn-1\b/.test(cls)) { const r = visual.querySelector('rect'); if (r) r.style.fill = '#F6F8FB'; }
    const m = cls.match(/\bpa-art-([a-z]+)\b/);
    const a = m && PROZESS_ARTEN[m[1]];
    if (!a) return;
    [...visual.children].forEach(n => {
      const tag = n.tagName.toLowerCase();
      if (tag === 'rect' || tag === 'circle' || tag === 'polygon') { n.style.fill = a.fill; n.style.stroke = a.stroke; }
      else if (tag === 'path') {
        n.style.stroke = a.stroke;
        if (m[1] === 'frage' || m[1] === 'parallel') n.style.fill = a.stroke;
      }
    });
  });
  return new XMLSerializer().serializeToString(doc);
}

/** Das Diagramm der Ansicht als Bild, in ihren Farben: SVG oder (`format` 'png') PNG. */
async function _procAnsichtBild(format) {
  if (!_bpmnModeler) return;
  try {
    const weg = _procEinfach ? _procRegelweg() : null;
    const farbig = weg ? peSvg(weg, { proZeile: 6 }) : _procSvgFaerben(_procSvgMitRahmen((await _bpmnModeler.saveSVG()).svg));
    const name = _procDateiName() + (weg ? ' (einfach)' : '');
    if (format === 'png') _procHerunterladen(await procSvgAlsPng(farbig), name + '.png');
    else _procHerunterladen(new Blob([farbig], { type: 'image/svg+xml' }), name + '.svg');
    toast('Bild gespeichert ✓', 'success');
  } catch (e) { toast('Bild-Export fehlgeschlagen: ' + e.message, 'error'); }
}

/**
 * Der Rahmen um alle Formen, Pfeile und Beschriftungen, mit Rand, in
 * Diagrammkoordinaten. → { x, y, b, h } | null
 */
function procDiagrammRahmen(elemente, rand) {
  const m = rand == null ? 20 : rand;
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  const punkt = (x, y) => { x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x); y2 = Math.max(y2, y); };
  (elemente || []).forEach(el => {
    if (Array.isArray(el.waypoints)) el.waypoints.forEach(p => punkt(p.x, p.y));
    else if (typeof el.x === 'number' && typeof el.width === 'number' && el.width > 0) { punkt(el.x, el.y); punkt(el.x + el.width, el.y + el.height); }
  });
  if (!isFinite(x1)) return null;
  return { x: Math.floor(x1 - m), y: Math.floor(y1 - m), b: Math.ceil(x2 - x1 + 2 * m), h: Math.ceil(y2 - y1 + 2 * m) };
}

/**
 * bpmn-js misst das Bild am gezeichneten Diagramm. Ist es gerade nicht zu
 * sehen (Fenster im Hintergrund, eingeklappter Bereich), ist es 0 × 0 groß
 * und das Bild leer. Dann kommt die Größe aus den Formen selbst.
 */
function _procSvgMitRahmen(svg, modeler) {
  const m = modeler || _bpmnModeler;
  if (!/<svg\b[^>]*\bwidth="0"/.test(svg) || !m) return svg;
  let elemente = [];
  try { elemente = m.get('elementRegistry').getAll(); } catch (e) { return svg; }
  const r = procDiagrammRahmen(elemente);
  if (!r) return svg;
  return svg.replace(/<svg\b[^>]*>/, (kopf) => kopf
    .replace(/\bwidth="[^"]*"/, `width="${r.b}"`)
    .replace(/\bheight="[^"]*"/, `height="${r.h}"`)
    .replace(/\bviewBox="[^"]*"/, `viewBox="${r.x} ${r.y} ${r.b} ${r.h}"`));
}

/** Eine Datei herunterladen. */
function _procHerunterladen(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Die Auflösung eines PNG: gewünscht, aber höchstens 12.000 Punkte je Seite
 * und 80 Millionen insgesamt. Darüber liefern Browser ein leeres Bild.
 */
function procPngSkala(breite, hoehe, wunsch) {
  return Math.max(0.1, Math.min(wunsch || 2, 12000 / breite, 12000 / hoehe, Math.sqrt(80e6 / (breite * hoehe))));
}

/**
 * Ein SVG als PNG (Blob), doppelt aufgelöst, damit es auf Folien und im Druck
 * scharf bleibt, auf weißem Grund. Die Größe kommt aus width/height, sonst
 * aus der viewBox.
 */
async function procSvgAlsPng(svg, skala) {
  const wurzel = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
  const vb = String(wurzel.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
  let breite = parseFloat(wurzel.getAttribute('width')), hoehe = parseFloat(wurzel.getAttribute('height'));
  if (!(breite > 0 && hoehe > 0)) { breite = vb[2]; hoehe = vb[3]; }
  if (!(breite > 0 && hoehe > 0)) throw new Error('Das Diagramm hat keine Größe.');
  const s = procPngSkala(breite, hoehe, skala);
  const bild = new Image();
  bild.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await bild.decode();
  const c = document.createElement('canvas');
  c.width = Math.ceil(breite * s); c.height = Math.ceil(hoehe * s);
  const g = c.getContext('2d');
  g.fillStyle = '#FFFFFF';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bild, 0, 0, c.width, c.height);
  return new Promise((ok, fehler) => c.toBlob(b => (b ? ok(b) : fehler(new Error('Das Bild ist leer.'))), 'image/png'));
}

/* Esc beendet das Vollbild des Browsers, ohne dass die Ansicht davon erfährt.
   Das Ereignis nimmt die Überlagerung dann mit zurück. */
if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('fullscreenchange', () => {
    const box = document.getElementById('pa-box');
    if (box && !document.fullscreenElement && box.classList.contains('pa-voll')) _procAnsichtVollbild(false);
  });
  document.addEventListener('keydown', (e) => {
    const box = document.getElementById('pa-box');
    if (e.key === 'Escape' && box && box.classList.contains('pa-voll') && !document.fullscreenElement) _procAnsichtVollbild(false);
  });
}

/* ── Hausschema im Editor ── */

/** Die Bausteine als Legende – die Vorlage dort, wo modelliert wird. */
function prozessSchemaLegende() {
  const host = document.getElementById('proc-schema');
  if (!host || typeof PROZESS_BAUSTEINE === 'undefined') return;
  host.innerHTML = `<div style="display:flex;flex-wrap:wrap;gap:6px 14px;font-size:.78rem">
      ${PROZESS_BAUSTEINE.map(b => `<span title="${esc(b.zweck)} · ${esc(b.benennung)}">
        <b style="font-size:.95rem">${b.symbol}</b> ${esc(b.titel)}</span>`).join('')}
    </div>
    <div class="field-hint" style="margin-top:6px">Noch nicht geprüft. Dafür oben „🔍 Schema".</div>`;
}

/**
 * Das offene Modell gegen das Hausschema prüfen.
 *
 * @param {boolean} still – beim Öffnen: keine Erfolgsmeldung, nur der Kasten.
 */
async function prozessSchemaPruefung(still) {
  const host = document.getElementById('proc-schema');
  if (!host) return;
  if (typeof prozessSchemaPruefen !== 'function' || !_bpmnModeler) return;
  let xml = '';
  try { xml = (await _bpmnModeler.saveXML({ format: false })).xml; }
  catch (e) { host.innerHTML = `<span style="color:#b91c1c">Modell nicht lesbar: ${esc(e.message)}</span>`; return; }

  const ids = (typeof _selectedPolicyIds === 'function') ? _selectedPolicyIds() : null;
  const r = prozessSchemaPruefen(xml, ids ? { policyIds: ids } : {});
  _procBefunde = r;
  const zahlen = r.zahlen;
  host.innerHTML = `
    <div style="font-size:.8rem;color:var(--c-muted);margin-bottom:8px">
      ${zahlen.bahnen} Bahn(en) · 👤 ${zahlen.mensch} · ⚙ ${zahlen.automatik} · ✋ ${zahlen.handgriff}${
        zahlen.unterprozesse ? ` · ⊞ ${zahlen.unterprozesse}` : ''} · ${zahlen.fluesse} Verbindungen</div>
    ${_procBefundeHtml(r, { kompakt: true })}
    <div class="pa-note">Ein Klick auf eine Zeile zeigt die Stelle im Diagramm.</div>`;
  _procBefundeMarkieren(r);

  if (!still && typeof toast === 'function') {
    toast(r.fehler.length ? `${r.fehler.length} ${r.fehler.length === 1 ? 'Verstoß' : 'Verstöße'}, siehe „Hausschema"`
                          : 'Modell entspricht dem Hausschema ✓',
      r.fehler.length ? 'error' : 'success');
  }
}


/* ── Vollbild ──────────────────────────────────────────────────────────────
   Der Editor sitzt in der Ansicht, also innerhalb von Seitenleiste und
   Kopfzeile. Ein Ablauf läuft waagerecht; die Breite ist das Knappe.

   Vollbild heißt hier zweierlei, und beides zusammen: Der Editor legt sich
   über die Anwendung (das wirkt immer), und zusätzlich wird die echte
   Vollbild-Schnittstelle des Browsers gefragt (die darf ablehnen – dann bleibt
   es beim ersten). Wer nur eines von beiden baut, hat entweder die Browser-
   Leisten noch im Bild oder gar nichts, wenn der Browser nein sagt. */

const PROC_VOLL_SPEICHER = 'rms_proc_vollbild';
const PROC_SEITE_SPEICHER = 'rms_proc_seite';
let _procVoll = false;
let _procSeiteAn = true;

function _procMerken(schluessel, wert) {
  try { localStorage.setItem(schluessel, wert ? '1' : '0'); } catch (e) { /* Privatmodus */ }
}
function _procGemerkt(schluessel, standard) {
  try {
    const v = localStorage.getItem(schluessel);
    return v === null ? standard : v === '1';
  } catch (e) { return standard; }
}

/**
 * Die Zeichenfläche an ihre neue Größe anpassen.
 *
 * bpmn-js merkt eine Größenänderung des Behälters nicht von selbst – ohne
 * `resized()` zeichnet es weiter in den alten Kasten, und das Diagramm sitzt
 * dann halb außerhalb. Der Bildaufbau kommt erst nach dem Umschalten, deshalb
 * im nächsten Rahmen.
 */
function _procBuehneNeu(einpassen) {
  if (!_bpmnModeler) return;
  const tun = () => {
    try {
      const canvas = _bpmnModeler.get('canvas');
      canvas.resized();
      if (einpassen) canvas.zoom('fit-viewport');
    } catch (e) { /* Modeler gerade fort */ }
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(tun));
  else setTimeout(tun, 60);
}

/** Angaben rechts ein- oder ausblenden. */
function prozessSeiteUmschalten(an) {
  const seite = document.getElementById('proc-seite');
  const btn = document.getElementById('proc-seite-btn');
  if (!seite) return;
  _procSeiteAn = (an === undefined) ? !_procSeiteAn : !!an;
  seite.style.display = _procSeiteAn ? '' : 'none';
  if (btn) {
    btn.textContent = _procSeiteAn ? '▤ Angaben' : '▤ Angaben zeigen';
    btn.classList.toggle('btn-primary', !_procSeiteAn);
    btn.classList.toggle('btn-outline', _procSeiteAn);
  }
  if (an === undefined) _procMerken(PROC_SEITE_SPEICHER, _procSeiteAn);
  _procBuehneNeu(true);
}

/** Vollbild an/aus. Ohne Angabe: umschalten. */
async function prozessVollbildUmschalten(an) {
  const box = document.getElementById('proc-editor');
  if (!box) return;
  const ziel = (an === undefined) ? !_procVoll : !!an;
  _procVoll = ziel;
  box.classList.toggle('proc-voll', ziel);

  const btn = document.getElementById('proc-voll-btn');
  if (btn) {
    btn.textContent = ziel ? '⤡ Vollbild beenden' : '⛶ Vollbild';
    btn.title = ziel ? 'Zurück in die Ansicht (oder Esc)' : 'Ganzer Bildschirm, Esc beendet';
  }

  // Die echte Vollbild-Schnittstelle obendrauf. Sie darf ablehnen (Richtlinie,
  // eingebettete Seite); dann trägt die Überlagerung allein.
  try {
    if (ziel && !document.fullscreenElement && box.requestFullscreen) await box.requestFullscreen();
    if (!ziel && document.fullscreenElement && document.exitFullscreen) await document.exitFullscreen();
  } catch (e) { /* dann eben nur die Überlagerung */ }

  // Im Vollbild gehört die Breite dem Diagramm; zurück in der Ansicht steht
  // wieder, was die Person zuletzt wollte.
  prozessSeiteUmschalten(ziel ? false : _procGemerkt(PROC_SEITE_SPEICHER, true));
  if (an === undefined) _procMerken(PROC_VOLL_SPEICHER, ziel);
  _procBuehneNeu(true);
}

/* Esc beendet das Vollbild des Browsers, ohne dass unser Knopf davon erfährt –
   danach stünde die Überlagerung ohne Vollbild da. Das Ereignis richtet beides
   wieder aneinander aus. */
if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && _procVoll) prozessVollbildUmschalten(false);
  });
  // Esc, wenn gar kein echtes Vollbild lief (der Browser hat abgelehnt).
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && _procVoll && !document.fullscreenElement) prozessVollbildUmschalten(false);
  });
}

/* ── Prozessmanagement am Modell ─────────────────────────────────────
   Ein Modell ist ein Prozess, auch ohne Kachel. Status, Prozesseigner,
   Standardisierungsgrad, Priorität und Überprüfung stehen deshalb in der
   Datei selbst (Marker [[rms:pm=…]], js/prozessmodell.js). Was am Modell leer
   bleibt, gilt von der Kachel, an der es hängt. */

/** Die Kacheln, die auf ein Modell zeigen: [{ werk, kachel }]. */
function procKachelnVon(itemId) {
  if (!itemId || typeof lkAlleKacheln !== 'function' || typeof lkModellVerweise !== 'function') return [];
  const p = procModellVon(itemId);
  return lkAlleKacheln().filter(x => lkModellVerweise(x.kachel).some(v => {
    if (v.id) return String(v.id) === String(itemId);
    const m = (typeof lkModellZu === 'function') ? lkModellZu(v, x.werk) : null;
    return !!(m && p && m.itemId === p.itemId);
  }));
}

/** Kurzer Text, woher ein leerer Wert kommt. */
function _procPmErbe(itemId) {
  const k = procKachelnVon(itemId);
  if (k.length !== 1) return null;
  return k[0];
}

function _renderProcPm(canWrite) {
  const host = document.getElementById('proc-pm');
  if (!host) return;
  if (typeof pzStatusInfo !== 'function') { host.innerHTML = '<span class="field-hint">Nicht verfügbar.</span>'; return; }
  const pm = (typeof pzPmNormal === 'function') ? pzPmNormal(_procPm) : (_procPm || {});
  const itemId = _procEditing && _procEditing.itemId;
  const erbe = _procPmErbe(itemId);
  const kacheln = procKachelnVon(itemId);
  const k = erbe ? erbe.kachel : null;
  const label = (x) => `${(typeof lkNrText === 'function' && lkNrText(x.kachel)) ? lkNrText(x.kachel) + ' ' : ''}${x.kachel.name} (${(typeof lkWerkLabel === 'function') ? lkWerkLabel(x.werk) : x.werk})`;
  const sel = (a, b) => (a === b ? ' selected' : '');
  const dis = canWrite ? '' : 'disabled';
  // Ein Modell ist mindestens aufgenommen: „identifiziert" von der Kachel heißt hier IST-Aufnahme.
  const erbeStatus = pzStatusInfo(k && pzStatus(k) !== 'identifiziert' ? pzStatus(k) : 'aufnahme').label;
  const erbeEigner = erbe && typeof pzEigner === 'function' ? pzEigner(typeof _lkDaten !== 'undefined' ? _lkDaten : null, erbe.werk, k).upn : '';
  const erbeStd = erbe && typeof pzStandard === 'function' ? pzStandardInfo(pzStandard(typeof _lkDaten !== 'undefined' ? _lkDaten : null, erbe.werk, k).key) : null;
  const erbePrio = k && pzPrioInfo(k.prioritaet) ? pzPrioInfo(k.prioritaet).label : '';
  const erbeRg = (k && typeof pzReifegrad === 'function') ? pzReifegradInfo(pzReifegrad(k).key) : null;
  // Ab hier bearbeitet die Kennzahl-Tabelle _procPm.kennzahlen direkt.
  if (typeof pzPmNormal === 'function') _procPm = pzPmNormal(_procPm);
  host.innerHTML = `
    <div class="field-hint" style="margin-bottom:6px">${kacheln.length
      ? `Hängt an ${kacheln.length === 1 ? 'der Kachel' : kacheln.length + ' Kacheln'}: <b>${esc(kacheln.map(label).join(', '))}</b>${kacheln.length > 1 ? '. Leere Felder erben nur bei genau einer Kachel.' : ''}`
      : 'Hängt an keiner Kachel der Landkarten.'}</div>
    <label class="field-hint" style="display:block;margin:4px 0 2px">Phase</label>
    <select id="proc-pm-status" ${dis} onchange="procPmStatusWahl(this.value)">
      <option value=""${sel('', pm.status)}>wie ${k ? 'Kachel' : 'Vorgabe'}: ${esc(erbeStatus)}</option>
      ${PZ_STATUS.map(s => `<option value="${s.key}"${sel(s.key, pm.status)}>${esc(s.label)}</option>`).join('')}
    </select>
    <label class="field-hint" style="display:block;margin:6px 0 2px">Prozesseigner (E-Mail)</label>
    <input type="text" id="proc-pm-eigner" ${dis} list="lk-people" value="${esc(pm.prozesseigner || '')}"
      placeholder="${esc(erbeEigner ? 'leer = ' + erbeEigner : 'name@dihag.com')}">
    <label class="field-hint" style="display:block;margin:6px 0 2px">Freigabe durch (E-Mail)</label>
    <input type="text" id="proc-pm-freigeber" ${dis} list="lk-people" value="${esc(pm.freigeber || '')}"
      placeholder="wer den Prozess freigibt" title="Bei „📋 Zur Freigabe" wird diese Person Freigeber des Regelwerks">
    <div id="proc-pm-nachfolger-zeile" style="${pm.status === 'eol' ? '' : 'display:none'}">
      <label class="field-hint" style="display:block;margin:6px 0 2px">Abgelöst durch (Prozess) *</label>
      <select id="proc-pm-nachfolger" ${dis}>
        <option value="">Prozess wählen …</option>
        ${_procNachfolgerOptionen(itemId, pm.nachfolger)}
      </select>
      <div class="field-hint" style="margin-top:2px">Pflicht bei EOL. Das IST hängt im Backlog an der Karte dieses Prozesses.</div>
      <label class="field-hint" style="display:block;margin:6px 0 2px">Außer Betrieb seit</label>
      <input type="date" id="proc-pm-abgeloest" ${dis} value="${esc(pm.abgeloestAm || '')}" title="Leer: noch in Benutzung">
    </div>
    ${(typeof pzPocLeer === 'function' && !pzPocLeer(pm.poc)) ? `
    <label class="field-hint" style="display:block;margin:6px 0 2px">🧪 POC</label>
    <div class="field-hint" title="${esc(pm.poc.kriterien.map(k => pzPocBewertungInfo(k.bewertung).zeichen + ' ' + k.text).join('\n'))}">${esc(pzPocKurz(pm.poc))}. Bearbeiten im Backlog unter ✎ Angaben.</div>` : ''}
    <label class="field-hint" style="display:block;margin:6px 0 2px">Standardisierungsgrad</label>
    ${pzStandardFeldHtml('proc-pm-std', pm.standardisierung, pm.standardBeurteilung, {
      disabled: !canWrite, erbe: erbeStd ? { label: 'wie Kachel: ' + erbeStd.label } : null,
      onchange: `pzStandardHinweis('proc-pm-std', ${esc(JSON.stringify(erbeStd ? { label: 'wie Kachel: ' + erbeStd.label } : null))})` })}
    <label class="field-hint" style="display:block;margin:6px 0 2px">Priorität</label>
    <select id="proc-pm-prio" ${dis}>
      <option value=""${sel('', pm.prioritaet)}>${erbePrio ? 'wie Kachel: ' + esc(erbePrio) : 'nicht priorisiert'}</option>
      ${PZ_PRIO.map(p => `<option value="${p.key}"${sel(p.key, pm.prioritaet)}>${esc(p.label)}</option>`).join('')}
    </select>
    <label class="field-hint" style="display:block;margin:6px 0 2px">Nächste Überprüfung</label>
    <div style="display:flex;gap:6px;align-items:center">
      <input type="date" id="proc-pm-termin" ${dis} value="${esc(pm.naechsteUeberpruefung || '')}" style="flex:1">
      ${canWrite ? `<button type="button" class="btn btn-ghost btn-sm" onclick="procPmTerminVorschlagen()" title="Auf heute + ${PZ_UEBERPRUEFUNG_MONATE} Monate setzen">+${PZ_UEBERPRUEFUNG_MONATE} Mon.</button>` : ''}
    </div>
    ${typeof PZ_REIFEGRAD !== 'undefined' ? `
    <label class="field-hint" style="display:block;margin:6px 0 2px">Reifegrad (ISO/IEC 33020)</label>
    <select id="proc-pm-rg" ${dis} onchange="procPmRgHinweis()">
      <option value=""${sel('', pm.reifegrad)}>${erbeRg ? 'wie Kachel: ' + esc(erbeRg.label) : 'nicht bewertet'}</option>
      ${PZ_REIFEGRAD.map(r => `<option value="${r.key}"${sel(r.key, pm.reifegrad)}>${esc(r.label)}</option>`).join('')}
    </select>
    <div class="field-hint" id="proc-pm-rg-hinweis" style="margin-top:2px">${esc((pzReifegradInfo(pm.reifegrad) || erbeRg || { text: '' }).text)}</div>
    <label class="field-hint" style="display:block;margin:8px 0 2px">Kennzahlen (ISO 9001, 4.4)</label>
    <div id="proc-pm-kpi">${(typeof lkKpiEditorHtml === 'function') ? lkKpiEditorHtml('proc', canWrite) : ''}</div>` : ''}
    <datalist id="lk-people">${(typeof _lkPeopleOptions === 'function') ? _lkPeopleOptions() : ''}</datalist>`;
  // Auch was hier geändert wird, ist ungespeichert – nicht nur das Diagramm.
  host.oninput = host.onchange = canWrite ? procPmGeaendert : null;
  if (typeof lkMitgliederLaden === 'function') lkMitgliederLaden();
}

function procPmGeaendert() { if (_bpmnModeler) _procDirty = true; }

/** Die Auswahl des SOLL-Prozesses: zuerst, was ab dem SOLL steht, dann der Rest. */
function _procNachfolgerOptionen(itemId, gewaehlt) {
  if (typeof pzNachfolgerKandidaten !== 'function') return '';
  const k = pzNachfolgerKandidaten(procModellEintraegeAlle(), itemId);
  const werk = (x) => (x.werk ? ' (' + ((typeof lkWerkLabel === 'function') ? lkWerkLabel(x.werk) : x.werk) + ')' : '');
  const opt = (x) => `<option value="${esc(x.kachel.id)}"${String(x.kachel.id) === String(gewaehlt) ? ' selected' : ''}>${
    esc(x.kachel.name + werk(x) + ' · ' + pzStatusInfo(x.status).kurz)}</option>`;
  return `${k.passend.length ? `<optgroup label="SOLL, POC und weiter">${k.passend.map(opt).join('')}</optgroup>` : ''}
    ${k.weitere.length ? `<optgroup label="Weitere Modelle (noch als IST geführt)">${k.weitere.map(opt).join('')}</optgroup>` : ''}`;
}

function procPmRgHinweis() {
  const sel = document.getElementById('proc-pm-rg');
  const el = document.getElementById('proc-pm-rg-hinweis');
  if (!sel || !el || typeof pzReifegradInfo !== 'function') return;
  const k = (_procPmErbe(_procEditing && _procEditing.itemId) || {}).kachel;
  const info = pzReifegradInfo(sel.value) || (k ? pzReifegradInfo(pzReifegrad(k).key) : null);
  el.textContent = info ? info.text : '';
}

/** Die Kennzahlen des offenen Modells – die Tabelle (landkarte.js) schreibt hier hinein. */
function procKpiListe() {
  if (typeof pzPmNormal !== 'function') return null;
  if (!_procPm) _procPm = pzPmNormal({});
  if (!Array.isArray(_procPm.kennzahlen)) _procPm.kennzahlen = [];
  return _procPm.kennzahlen;
}

/** Die Vorgabe, die gilt, solange das Modell keine eigenen Kennzahlen hat. */
function procKpiVorgabe() {
  if (typeof pzModellEintraege !== 'function' || !_procEditing || !_procEditing.itemId) return [];
  const p = procModellVon(_procEditing.itemId) || { itemId: _procEditing.itemId, title: String(_procEditing.origName || '').replace(/\.bpmn$/i, ''), ordner: _procEditing.origWerk || '' };
  const daten = (typeof _lkDaten !== 'undefined') ? _lkDaten : null;
  const pm = Object.assign({}, _procPm || {}, { kennzahlen: [] });
  const e = pzModellEintraege(daten, [{ itemId: p.itemId, title: p.title, ordner: p.ordner || '', pm, kacheln: procKachelnVon(p.itemId) }])[0];
  return (e && e.kennzahlen.geerbt) ? e.kennzahlen.liste : [];
}

/** Formular → _procPm (nur im Editor; die Ansicht hat kein Formular). */
function _procPmAusFormular() {
  const wert = (id) => { const el = document.getElementById(id); return el ? String(el.value || '').trim() : null; };
  const status = wert('proc-pm-status');
  if (status === null) return _procPm;
  _procPm = (typeof pzPmNormal === 'function') ? pzPmNormal({
    status, prozesseigner: wert('proc-pm-eigner'), standardisierung: pzStandardGewaehlt('proc-pm-std'),
    standardBeurteilung: pzStandardBeurteilungGewaehlt('proc-pm-std'),
    prioritaet: wert('proc-pm-prio'), naechsteUeberpruefung: wert('proc-pm-termin'),
    reifegrad: wert('proc-pm-rg') || '', kennzahlen: (_procPm && _procPm.kennzahlen) || [],
    freigeber: wert('proc-pm-freigeber') || '',
    nachfolger: status === 'eol' ? (wert('proc-pm-nachfolger') || '') : '',
    abgeloestAm: status === 'eol' ? (wert('proc-pm-abgeloest') || '') : '',
    // Analyse, POC, Vergleich und SOLL-Konzept werden anderswo gepflegt; hier bleiben sie, wie sie sind.
    analyseAm: (_procPm && _procPm.analyseAm) || '',
    poc: (_procPm && _procPm.poc) || null,
    vergleich: (_procPm && _procPm.vergleich) || [],
    vergleichNotizen: (_procPm && _procPm.vergleichNotizen) || [],
    konzept: (_procPm && _procPm.konzept) || null,
  }) : null;
  // Leere Zeilen sind beim Bereinigen weggefallen – die Tabelle muss wieder zur Liste passen.
  const kc = document.getElementById('proc-pm-kpi');
  if (kc && typeof lkKpiEditorHtml === 'function') kc.innerHTML = lkKpiEditorHtml('proc', !document.getElementById('proc-pm-status').disabled);
  return _procPm;
}

/** Wer freigibt oder ausrollt, bekommt einen Überprüfungstermin vorgeschlagen. */
function procPmStatusWahl(wert) {
  const nz = document.getElementById('proc-pm-nachfolger-zeile');
  if (nz) nz.style.display = wert === 'eol' ? '' : 'none';
  const termin = document.getElementById('proc-pm-termin');
  if (!termin || typeof pzStatusSetzen !== 'function' || !wert) return;
  const pm = { status: '', naechsteUeberpruefung: termin.value };
  pzStatusSetzen(pm, wert);
  termin.value = pm.naechsteUeberpruefung || '';
}

function procPmTerminVorschlagen() {
  const termin = document.getElementById('proc-pm-termin');
  if (termin && typeof pzTerminVorschlag === 'function') termin.value = pzTerminVorschlag();
}

/** Chips der Ansicht: Status, Eigner, Priorität – eigene Angaben, sonst geerbte. */
function _procPmChips(proc) {
  if (typeof pzModellEintraege !== 'function' || !proc) return [];
  const daten = (typeof _lkDaten !== 'undefined') ? _lkDaten : null;
  // Über alle Modelle gerechnet, damit ein Unterprozess den Review seines Hauptprozesses kennt.
  const id = String(proc.itemId);
  const e = (procModellVon(id) ? pzModellEintraege(daten, _procModellListe({ [id]: _procPm })).find(x => String(x.kachel.id) === id) : null)
    || pzModellEintraege(daten, [{ itemId: proc.itemId, title: proc.title, ordner: proc.ordner || '', pm: _procPm, kacheln: procKachelnVon(proc.itemId) }])[0];
  if (!e) return [];
  const st = pzStatusInfo(e.status);
  const teile = [`<span class="pa-chip" style="background:${st.farbe};border-color:${st.farbe};color:#fff" title="Status im Prozessmanagement">${esc(st.label)}</span>`];
  if (e.eigner.upn) teile.push(`<span class="pa-chip pa-rolle" title="Prozesseigner${e.eigner.geerbt ? ' (von der Kachel)' : ''}">👤 ${esc((typeof lkPersonName === 'function') ? lkPersonName(e.eigner.upn) : e.eigner.upn)}</span>`);
  else teile.push('<span class="pa-chip t-warn">kein Prozesseigner</span>');
  const prio = pzPrioInfo(e.prio);
  if (prio) teile.push(`<span class="pa-chip" style="color:${prio.farbe};border-color:${prio.farbe}">Priorität ${esc(prio.label)}</span>`);
  const ueber = e.pruefung.ueber ? ` über ${esc(e.pruefung.ueber.name)}` : '';
  if (e.pruefung.datum) teile.push(`<span class="pa-chip${e.pruefung.stufe === 'ueberfaellig' ? ' t-err' : ''}"${ueber ? ` title="Review-Termin des Hauptprozesses"` : ''}>🔎 ${esc(e.pruefung.datum.split('-').reverse().join('.'))}${ueber}</span>`);
  else if (e.pruefung.stufe === 'fehlt') teile.push(`<span class="pa-chip t-err">Überprüfung fehlt${ueber}</span>`);
  const rg = (typeof pzReifegradInfo === 'function' && e.reifegrad) ? pzReifegradInfo(e.reifegrad.key) : null;
  if (rg) teile.push(`<span class="pa-chip" title="Reifegrad nach ISO/IEC 33020${e.reifegrad.geerbt ? ' (von der Kachel)' : ''}: ${esc(rg.text)}">Reifegrad ${esc(rg.label)}</span>`);
  if (e.kennzahlen && e.kennzahlen.liste.length) {
    const s = pzKpiStand(e.kennzahlen.liste);
    const titel = e.kennzahlen.liste.map(pzKpiText).join('\n') + (e.kennzahlen.geerbt ? '\n(Vorgabe der Kachel bzw. Konzern-Landkarte)' : '');
    teile.push(`<span class="pa-chip${s.verfehlt ? ' t-err' : ''}" title="${esc(titel)}">📊 ${s.erfuellt} von ${s.gesamt} im Ziel${s.verfehlt ? ', ' + s.verfehlt + ' verfehlt' : ''}</span>`);
  }
  if (typeof pzLuecken === 'function') pzLuecken(e).forEach(l => teile.push(`<span class="pa-chip t-warn">${esc(l)}</span>`));
  // Der POC gehört zum SOLL: am Hauptprozess der eigene, sonst der des Hauptprozesses.
  if (typeof pzPocKurz === 'function' && typeof PZ_NACHFOLGER_STUFEN !== 'undefined' && PZ_NACHFOLGER_STUFEN.includes(e.status)) {
    const haupt = typeof pfIstHauptprozess !== 'function' || pfIstHauptprozess(proc.itemId);
    let poc = haupt && !pzPocLeer(e.poc) ? { poc: e.poc, ueber: null } : null;
    if (!haupt && typeof pfHauptprozesseVon === 'function') {
      const alle = procModellEintraegeAlle();
      pfHauptprozesseVon(proc.itemId).some(h => {
        const x = alle.find(y => String(y.kachel.id) === String(h));
        if (x && !pzPocLeer(x.poc)) { poc = { poc: x.poc, ueber: x.kachel.name }; return true; }
        return false;
      });
    }
    if (poc) {
      const erg = pzPocErgebnisInfo(poc.poc.ergebnis);
      teile.push(`<span class="pa-chip" style="color:${erg.farbe};border-color:${erg.farbe}" title="${esc(poc.poc.kriterien.map(k => pzPocBewertungInfo(k.bewertung).zeichen + ' ' + k.text).join('\n') || 'Noch keine Erfolgskriterien')}">🧪 POC${poc.ueber ? ' über ' + esc(poc.ueber) : ''}: ${esc(pzPocKurz(poc.poc))}</span>`);
    }
    if (haupt) pzPocLuecken(e.status, e.poc).forEach(l => teile.push(`<span class="pa-chip t-warn">🧪 ${esc(l)}</span>`));
  }
  return teile;
}

/* ── Dokumente an einem Schritt ──────────────────────────────────────
   Das Formular gehört an den Schritt, an dem es ausgefüllt wird, nicht an den
   ganzen Prozess. Der Marker steht – wie Übergang und Unterprozess – in der
   Dokumentation des Elements und wandert mit der Datei:
     [[rms:schrittdok=Name|Adresse|Bibliothek|Kennung]]
   Ein eigener Name, kein [[rms:doc=…]]: Die Anlagen des Prozesses werden aus
   dem ganzen XML gelesen und dürfen die Dokumente der Schritte nicht einsammeln. */
const PROC_SCHRITTDOK_MARKER = /\[\[rms:schrittdok=([^\]]*)\]\]/g;
const PROC_SCHRITTDOK_TYP = 'rms-schrittdok';
const PROC_SCHRITTDOK_TEXTZEILE = 'Dokument: ';

/** Die Dokumente aus dem Text einer Element-Dokumentation. */
function procSchrittDocsAusText(text) {
  const re = new RegExp(PROC_SCHRITTDOK_MARKER.source, 'g');
  const out = [];
  let m;
  while ((m = re.exec(String(text || '')))) {
    const t = _xmlUnesc(m[1]).split('|').map(x => (x || '').trim());
    if (t[0] || t[1]) out.push({ name: t[0] || 'Dokument', url: t[1] || '', driveId: t[2] || '', itemId: t[3] || '' });
  }
  return out;
}

/** Den Text neu bauen: Übriges bleibt, die Dokumente stehen am Ende. */
function procSchrittDokuText(alt, docs) {
  const behalten = String(alt || '').split('\n')
    .filter(z => z.trim() && !/\[\[rms:schrittdok=/.test(z) && z.indexOf(PROC_SCHRITTDOK_TEXTZEILE) !== 0);
  (docs || []).filter(d => d && (d.name || d.url)).forEach(d => {
    behalten.push(PROC_SCHRITTDOK_TEXTZEILE + _docFeld(d.name));
    behalten.push(`[[rms:schrittdok=${_docFeld(d.name)}|${_docFeld(d.url)}|${_docFeld(d.driveId)}|${_docFeld(d.itemId)}]]`);
  });
  return behalten.join('\n').trim();
}

function procElementDocs(el) { return procSchrittDocsAusText(_elemDokuText(el)); }

/** Über den commandStack setzen – widerrufbar, und das Modell gilt als geändert. */
function procElementDocsSetzen(el, docs) {
  if (!_bpmnModeler || !el || !el.businessObject) return false;
  const text = procSchrittDokuText(_elemDokuText(el), docs);
  const moddle = _bpmnModeler.get('moddle');
  _bpmnModeler.get('modeling').updateProperties(el, {
    documentation: text ? [moddle.create('bpmn:Documentation', { text })] : undefined,
  });
  return true;
}

function procDokElemente() {
  if (!_bpmnModeler) return [];
  try {
    return _bpmnModeler.get('elementRegistry')
      .filter(el => !el.labelTarget && el.type !== 'label' && procElementDocs(el).length > 0);
  } catch (e) { return []; }
}

/** Das 📎 am Element – im Editor wie in der Ansicht. */
function procDokMarker() {
  if (!_bpmnModeler) return;
  let overlays;
  try { overlays = _bpmnModeler.get('overlays'); } catch (e) { return; }
  try { overlays.remove({ type: PROC_SCHRITTDOK_TYP }); } catch (e) { /* noch keine */ }
  procDokElemente().forEach(el => {
    const docs = procElementDocs(el);
    try {
      overlays.add(el.id, PROC_SCHRITTDOK_TYP, {
        position: { bottom: 12, left: -8 },
        html: `<div onclick="procElementDocsZeigen(${jsArg(el.id)})" title="${esc(docs.map(d => d.name).join(', '))}"
                 style="cursor:pointer;background:#F08300;color:#fff;border-radius:11px;padding:1px 7px;
                        font:600 12px/1.5 system-ui,sans-serif;box-shadow:0 1px 3px rgba(0,0,0,.3);white-space:nowrap">📎 ${docs.length}</div>`,
      });
    } catch (e) { /* Element ohne Darstellung */ }
  });
}

/** Klick aufs 📎: ein Dokument öffnet sich direkt, mehrere stehen zur Wahl. */
function procElementDocsZeigen(elId) {
  let el = null;
  try { el = _bpmnModeler && _bpmnModeler.get('elementRegistry').get(elId); } catch (e) { /* weg */ }
  const docs = el ? procElementDocs(el) : [];
  if (!docs.length) return;
  if (docs.length === 1 && docs[0].url) { window.open(sichereUrl(docs[0].url), '_blank', 'noopener'); return; }
  const name = (el.businessObject && el.businessObject.name) || el.id;
  openModal(`
    <div class="modal-header"><h3>📎 ${esc(name)}</h3><button class="modal-close" onclick="closeModal()">×</button></div>
    <div class="modal-body">${docs.map(d => d.url
      ? `<div style="padding:4px 0"><a href="${esc(sichereUrl(d.url))}" target="_blank" rel="noopener">${esc(d.name)}</a></div>`
      : `<div style="padding:4px 0">${esc(d.name)}</div>`).join('')}</div>
    <div class="modal-footer"><div style="flex:1"></div><button class="btn btn-primary" onclick="closeModal()">Schließen</button></div>`);
}

function _procElementGewaehlt() {
  let auswahl = [];
  try { auswahl = _bpmnModeler ? _bpmnModeler.get('selection').get() : []; } catch (e) { /* kein Modeler */ }
  return { auswahl, el: _procGemeint(auswahl.length === 1 ? auswahl[0] : null) };
}

/** Der Kasten in der Seitenspalte – er folgt der Auswahl im Diagramm. */
function _renderElementDocs(canWrite) {
  const host = document.getElementById('proc-elem-docs');
  if (!host) return;
  const { auswahl, el } = _procElementGewaehlt();
  if (!el || el.type === 'bpmn:Process' || el.type === 'bpmn:Collaboration') {
    const n = procDokElemente().length;
    host.innerHTML = `<span class="field-hint">${auswahl.length > 1 ? 'Mehrere Elemente ausgewählt, bitte genau eines anklicken.'
      : 'Einen Schritt im Diagramm anklicken.'}${n ? ` Aktuell ${n} Schritt${n > 1 ? 'e' : ''} mit Dokumenten.` : ''}</span>`;
    return;
  }
  const docs = procElementDocs(el);
  const name = (el.businessObject && el.businessObject.name) || el.id;
  host.innerHTML = `
    <div style="font-weight:600;font-size:.82rem;margin-bottom:6px;overflow:hidden;text-overflow:ellipsis">${esc(name)}</div>
    ${docs.length ? docs.map((d, i) => `<div style="display:flex;align-items:center;gap:6px;padding:2px 0;font-size:.82rem">
        <span>📎</span>
        ${d.url ? `<a href="${esc(sichereUrl(d.url))}" target="_blank" rel="noopener" style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(d.name)}</a>`
          : `<span style="flex:1;min-width:0">${esc(d.name)}</span>`}
        ${canWrite ? `<button class="btn btn-ghost btn-sm" style="padding:0 6px" title="Vom Schritt lösen, die Datei bleibt liegen" onclick="procElementDokEntfernen(${i})">×</button>` : ''}
      </div>`).join('') : '<span class="field-hint">Noch kein Dokument an diesem Schritt.</span>'}
    ${canWrite ? `<div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap">
      <button class="btn btn-outline btn-sm" onclick="document.getElementById('proc-elem-doc-input').click()" title="Datei hochladen und an diesem Schritt hinterlegen">📎 Datei</button>
      <button class="btn btn-outline btn-sm" onclick="procElementDokLink()" title="Bereits abgelegtes Dokument verlinken">🔗 Link</button>
      ${_procDocs.length ? `<select onchange="procElementDokAusAnlage(this.value);this.value=''" style="max-width:170px" aria-label="Aus den Anlagen des Prozesses">
        <option value="">aus den Anlagen …</option>
        ${_procDocs.map((d, i) => `<option value="${i}">${esc(d.name)}</option>`).join('')}</select>` : ''}
      <input type="file" id="proc-elem-doc-input" style="display:none" onchange="procElementDokHochladen(this)">
    </div>` : ''}`;
}

function _procElementDokDazu(d) {
  const { el } = _procElementGewaehlt();
  if (!el) { toast('Bitte zuerst einen Schritt im Diagramm anklicken.', 'error'); return false; }
  const docs = procElementDocs(el).filter(x => !(d.itemId && x.itemId && String(x.itemId) === String(d.itemId)));
  docs.push(d);
  procElementDocsSetzen(el, docs);
  procDokMarker();
  _renderElementDocs(true);
  toast('Dokument am Schritt hinterlegt. Mit „💾 Speichern" sichern.', 'success');
  return true;
}

async function procElementDokLink() {
  if (typeof canWriteTab === 'function' && !canWriteTab('prozesse')) { toast('Nur Lesezugriff auf „Prozesse".', 'error'); return; }
  if (!_procElementGewaehlt().el) { toast('Bitte zuerst einen Schritt im Diagramm anklicken.', 'error'); return; }
  const url = await uiPrompt('Adresse (URL) des Dokuments:', { title: 'Dokument am Schritt', okLabel: 'Weiter', multiline: false, placeholder: 'https://dihag.sharepoint.com/…' });
  if (!url || !url.trim()) return;
  const vorschlag = decodeURIComponent(String(url).split(/[?#]/)[0].split('/').pop() || '').trim();
  const name = await uiPrompt('Anzeigename:', { title: 'Dokument am Schritt', okLabel: 'Hinterlegen', multiline: false, value: vorschlag });
  if (name === null) return;
  _procElementDokDazu({ name: (name || vorschlag || 'Dokument').trim(), url: url.trim(), driveId: '', itemId: '' });
}

async function procElementDokHochladen(input) {
  const file = input && input.files && input.files[0];
  if (input) input.value = '';
  if (!file) return;
  if (typeof canWriteTab === 'function' && !canWriteTab('prozesse')) { toast('Nur Lesezugriff auf „Prozesse".', 'error'); return; }
  if (!_procElementGewaehlt().el) { toast('Bitte zuerst einen Schritt im Diagramm anklicken.', 'error'); return; }
  if (file.size > 4 * 1024 * 1024) { toast('Die Datei ist größer als 4 MB. Bitte in der Bibliothek ablegen und als „🔗 Link" hinterlegen.', 'error'); return; }
  try {
    const werk = (document.getElementById('proc-werk') || {}).value || '';
    const d = await spUploadProcessDoc(werk, file.name, await file.arrayBuffer(), file.type || 'application/octet-stream');
    _procElementDokDazu({ name: d.name, url: d.url, driveId: d.driveId, itemId: d.itemId });
  } catch (e) { toast('Hochladen fehlgeschlagen: ' + e.message, 'error'); }
}

function procElementDokAusAnlage(i) {
  const d = _procDocs[Number(i)];
  if (d) _procElementDokDazu({ name: d.name, url: d.url, driveId: d.driveId, itemId: d.itemId });
}

function procElementDokEntfernen(i) {
  const { el } = _procElementGewaehlt();
  if (!el) return;
  const docs = procElementDocs(el);
  docs.splice(Number(i), 1);
  procElementDocsSetzen(el, docs);
  procDokMarker();
  _renderElementDocs(true);
}

/* ── Anlagen im Editor ── */

function _renderProcDocs(canWrite) {
  const host = document.getElementById('proc-doc-list');
  if (!host) return;
  if (!_procDocs.length) { host.innerHTML = '<span class="field-hint">Noch kein Dokument hinterlegt.</span>'; return; }
  host.innerHTML = _procDocs.map((d, i) => `
    <div style="display:flex;align-items:center;gap:6px;padding:2px 0;font-size:.82rem">
      <span>📎</span>
      ${d.url
        ? `<a href="${esc(sichereUrl(d.url))}" target="_blank" rel="noopener" style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(d.name)}</a>`
        : `<span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(d.name)}</span>`}
      ${canWrite ? `<button class="btn btn-ghost btn-sm" style="padding:0 6px"
        title="Verknüpfung entfernen, die Datei selbst bleibt in der Bibliothek"
        onclick="prozessDokEntfernen(${i})">×</button>` : ''}
    </div>`).join('');
}

/**
 * Eine Datei hochladen und am Prozess hinterlegen. Ist das Modell schon
 * gespeichert, wird die Verknüpfung gleich mitgeschrieben – sonst läge die
 * Datei zwar in der Bibliothek, aber niemand fände sie.
 */
async function prozessDokHochladen(input) {
  const file = input && input.files && input.files[0];
  if (input) input.value = '';
  if (!file) return;
  if (typeof canWriteTab === 'function' && !canWriteTab('prozesse')) { toast('Nur Lesezugriff auf „Prozesse".', 'error'); return; }
  if (file.size > 4 * 1024 * 1024) {
    toast('Die Datei ist größer als 4 MB. Bitte in der Bibliothek ablegen und hier als „🔗 Link" hinterlegen.', 'error');
    return;
  }
  const st = document.getElementById('proc-status');
  if (st) st.textContent = `„${file.name}" wird hochgeladen …`;
  try {
    const werk = (document.getElementById('proc-werk') || {}).value || '';
    const bytes = await file.arrayBuffer();
    const d = await spUploadProcessDoc(werk, file.name, bytes, file.type || 'application/octet-stream');
    // Dieselbe Datei ein zweites Mal hochgeladen: ersetzen statt verdoppeln.
    _procDocs = _procDocs.filter(x => !x.itemId || String(x.itemId) !== String(d.itemId));
    _procDocs.push({ name: d.name, url: d.url, driveId: d.driveId, itemId: d.itemId });
    _renderProcDocs(true);
    if (st) st.textContent = '';
    if (_procEditing && _procEditing.itemId) await saveProcess();
    else toast('Dokument hinterlegt. Es wird beim Speichern des Prozesses verknüpft.', 'success');
  } catch (e) {
    if (st) st.textContent = '';
    toast('Hochladen fehlgeschlagen: ' + e.message, 'error');
  }
}

/** Ein bereits abgelegtes Dokument nur verlinken (auch für Dateien über 4 MB). */
async function prozessDokLink() {
  if (typeof canWriteTab === 'function' && !canWriteTab('prozesse')) { toast('Nur Lesezugriff auf „Prozesse".', 'error'); return; }
  const url = await uiPrompt('Adresse (URL) des Dokuments:', {
    title: 'Dokument verlinken', okLabel: 'Weiter', multiline: false,
    placeholder: 'https://dihag.sharepoint.com/…' });
  if (!url || !url.trim()) return;
  const vorschlag = decodeURIComponent(String(url).split(/[?#]/)[0].split('/').pop() || '').trim();
  const name = await uiPrompt('Anzeigename:', {
    title: 'Dokument verlinken', okLabel: 'Hinterlegen', multiline: false, value: vorschlag });
  if (name === null) return;
  _procDocs.push({ name: (name || vorschlag || 'Dokument').trim(), url: url.trim(), driveId: '', itemId: '' });
  _renderProcDocs(true);
  if (_procEditing && _procEditing.itemId) await saveProcess();
  else toast('Link hinterlegt. Er wird beim Speichern des Prozesses verknüpft.', 'success');
}

/** Nur die Verknüpfung lösen. Die Datei zu löschen ist eine andere
 *  Entscheidung – sie kann anderswo gebraucht werden. */
async function prozessDokEntfernen(i) {
  const d = _procDocs[i];
  if (!d) return;
  if (!await uiConfirm(`„${d.name}" vom Prozess lösen? Die Datei selbst bleibt in der Bibliothek liegen.`,
    { title: 'Dokument lösen', okLabel: 'Lösen' })) return;
  _procDocs.splice(i, 1);
  _renderProcDocs(true);
  if (_procEditing && _procEditing.itemId) await saveProcess();
}

function _renderPolicyPicker(selectedIds, canWrite) {
  const host = document.getElementById('proc-policy-list');
  if (!host) return;
  const sel = new Set((selectedIds || []).map(String));
  const pols = (State.policies || []).filter(p => p.status !== 'Archiviert')
    .sort((a, b) => (a.title || '').localeCompare(b.title || '', 'de'));
  if (!pols.length) { host.innerHTML = '<span class="field-hint">Keine Richtlinien vorhanden.</span>'; return; }
  host.innerHTML = pols.map(p => `
    <label class="ack-check" style="font-weight:500;align-items:flex-start;margin-bottom:2px">
      <input type="checkbox" value="${esc(p.id)}" ${sel.has(String(p.id)) ? 'checked' : ''} ${canWrite ? '' : 'disabled'}>
      <span>${esc(p.title)}${p.version ? ` <span style="color:var(--c-faint)">v${esc(p.version)}</span>` : ''}</span>
    </label>`).join('');
}

function _selectedPolicyIds() {
  return [...document.querySelectorAll('#proc-policy-list input[type=checkbox]:checked')].map(c => c.value);
}

/** Richtlinien und Anlagen in die Prozess-Dokumentation schreiben (Klartext + Marker). */
/**
 * Die Angaben des Modells in die Dokumentation des Prozesses schreiben. Bei
 * einem Modell mit Pools ist das Wurzelelement die Kollaboration; geschrieben
 * wird trotzdem an den Prozess, dorthin, wo auch Backlog, Status und Freigabe
 * schreiben. Eine Kopie an der Kollaboration (ältere Fassungen) verschwindet.
 */
function _setProcessDoku(ids, docs, pm) {
  if (!_bpmnModeler) return;
  try {
    const root = _bpmnModeler.get('canvas').getRootElement();
    const kollab = (root && root.businessObject && root.businessObject.$type === 'bpmn:Collaboration') ? root.businessObject : null;
    // Ohne Pools ist die Wurzel der Prozess; findet sich keiner, bleibt es bei der Wurzel.
    const ziel = _procProzessBo();
    const bo = (ziel && ziel.bo) || (kollab ? null : root && root.businessObject);
    if (!bo) return;
    const moddle = _bpmnModeler.get('moddle');
    const textVon = (x) => (x && Array.isArray(x.documentation) && x.documentation[0] && x.documentation[0].text) || '';
    const vorher = textVon(bo), vorherK = kollab ? textVon(kollab) : '';
    // Freier Text (Beschreibung) bleibt stehen – neu geschrieben werden nur die Marker.
    const frei = String(vorher).split('\n').filter(z => z.trim() && !_procIstDokuZeile(z));
    String(vorherK).split('\n').filter(z => z.trim() && !_procIstDokuZeile(z) && !frei.includes(z)).forEach(z => frei.push(z));
    // Die Gliederung pflegt die Modell-Liste, nicht der Editor: Sie bleibt, wie sie in der Datei steht.
    const marker = _procDokuText(ids, docs, pm === undefined ? _procPm : pm, procGliederungAusText(vorher + '\n' + vorherK));
    const text = frei.concat(marker ? [marker] : []).join('\n');
    bo.documentation = text ? [moddle.create('bpmn:Documentation', { text })] : undefined;
    if (kollab && vorherK) kollab.documentation = undefined;
  } catch (e) { console.warn('Prozess-Dokumentation nicht gesetzt:', e.message); }
}

async function saveProcess() {
  if (typeof canWriteTab === 'function' && !canWriteTab('prozesse')) { toast('Nur Lesezugriff auf „Prozesse".', 'error'); return; }
  const name = (document.getElementById('proc-name')?.value || '').trim();
  if (!name) { toast('Bitte einen Prozessnamen angeben.', 'error'); document.getElementById('proc-name')?.focus(); return; }
  if (!_bpmnModeler) return;
  // Ein Name je Ordner: Dieselbe Datei ein zweites Mal anzulegen, überschriebe
  // die erste – und ein Unterprozess wird ohnehin einmal modelliert und dann
  // eingebunden. In einem anderen Werk darf der Name vorkommen (HOL/Vertrieb
  // und SHB/Vertrieb sind zwei Dateien).
  const werk = (document.getElementById('proc-werk') || {}).value || '';
  const alt = _procEditing || {};
  if (!_processes) { try { _processes = await spListProcesses(); } catch (e) { /* dann ohne Doppelprüfung */ } }
  const hier = procNamensDoppel(name, alt.itemId).find(p => (p.ordner || '') === werk);
  if (hier) {
    toast(`Ein Modell „${hier.title}" gibt es ${werk ? 'in ' + _procWerkLabel(hier) : 'hier'} schon. Dort weiterarbeiten oder es als Unterprozess einbinden, statt es ein zweites Mal anzulegen.`, 'error');
    document.getElementById('proc-name')?.focus();
    return;
  }
  const btn = document.getElementById('proc-save-btn');
  if (btn) { btn.disabled = true; btn.textContent = '💾 Speichern …'; }
  try {
    _procPmAusFormular();
    _setProcessDoku(_selectedPolicyIds(), _procDocs, _procPm);
    // Die Kennung darf kein anderes Modell tragen – also erst zu Ende lesen,
    // was die anderen heißen, falls das Hintergrund-Lesen noch läuft.
    if (_procLadeLauf) { try { await _procLadeLauf; } catch (e) { /* dann mit dem, was da ist */ } }
    const kennung = procKennungSichern();
    procAufrufeAufloesen();
    procUnterprozesseAbgleichen();
    const { xml } = await _bpmnModeler.saveXML({ format: true });
    const newFname = /\.bpmn$/i.test(name) ? name : name + '.bpmn';
    // Umbenennen oder in ein anderes Werk umziehen: erst die Datei selbst
    // verschieben – so behält sie ihre Kennung und alle Verknüpfungen aus
    // Landkarte und Mindmap überleben. (Ein Speichern unter neuem Namen würde
    // eine zweite Datei anlegen und die Verweise ins Leere laufen lassen.)
    if (alt.itemId && ((alt.origName && alt.origName !== newFname) || (alt.origWerk || '') !== werk)) {
      await spMoveProcess(alt.itemId, werk, newFname);
    }
    const saved = await spSaveProcess(name, xml, werk);
    _procEditing = { itemId: (saved && saved.id) || alt.itemId, origName: newFname, origWerk: werk };
    // Die Liste frisch halten – der Editor bleibt offen, und sein Kasten
    // „Unterprozess" liest daraus. Der Eintrag des eigenen Modells kommt aus
    // dem XML, das gerade geschrieben wurde.
    try { _processes = await spListProcesses(); } catch (e) { _processes = null; }
    const eigenes = procModellVon(_procEditing.itemId);
    if (eigenes) procLinksMerken(eigenes.itemId + '|' + eigenes.modified, procEintragAusXml(xml));
    _procDirty = false;
    const st = document.getElementById('proc-status');
    if (st) st.innerHTML = `<span style="color:#15803d">Gespeichert: ${esc(newFname)} ✓${
      kennung && kennung.neu !== kennung.alt ? ` · Kennung <code>${esc(kennung.neu)}</code> vergeben` : ''}</span>`;
    // Ein importiertes IST kennt sein SOLL noch nicht: speichern, aber sagen, was fehlt.
    if (_procPm && _procPm.status === 'eol' && !_procPm.nachfolger) {
      toast('Gespeichert. Es fehlt noch der SOLL-Prozess, der dieses IST ablöst: rechts unter „Abgelöst durch" wählen.', '', 7000);
    } else toast('Prozess gespeichert ✓', 'success');
  } catch (e) {
    toast('Speichern fehlgeschlagen: ' + e.message, 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '💾 Speichern'; }
  }
}

async function downloadProcessXml() {
  if (!_bpmnModeler) return;
  try {
    _procPmAusFormular();
    _setProcessDoku(_selectedPolicyIds(), _procDocs, _procPm);
    const { xml } = await _bpmnModeler.saveXML({ format: true });
    const name = (document.getElementById('proc-name')?.value || 'prozess').trim() || 'prozess';
    const fname = /\.bpmn$/i.test(name) ? name : name + '.bpmn';
    const blob = new Blob([xml], { type: 'application/xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = fname;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (e) { toast('Download fehlgeschlagen: ' + e.message, 'error'); }
}

/**
 * Das Diagramm als Bild (SVG) herunterladen. Wer den Ablauf in ein Regelwerk,
 * eine Schulung oder eine Folie packen will, braucht ein Bild – mit einer
 * .bpmn-Datei kann außerhalb des Modelers niemand etwas anfangen. SVG bleibt
 * dabei scharf und lässt sich in Word und PowerPoint direkt einfügen.
 */
async function downloadProcessSvg() {
  if (!_bpmnModeler) return;
  try {
    const { svg } = await _bpmnModeler.saveSVG();
    const name = (document.getElementById('proc-name')?.value || 'prozess').trim() || 'prozess';
    const blob = new Blob([_procSvgMitRahmen(svg)], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name.replace(/\.bpmn$/i, '') + '.svg';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Bild gespeichert ✓', 'success');
  } catch (e) { toast('Bild-Export fehlgeschlagen: ' + e.message, 'error'); }
}

/**
 * Ein Modell unsichtbar zeichnen und als farbiges SVG holen, wie in der
 * Ansicht: für die Modell-Liste, ohne das Modell zu öffnen. Der offene Modeler
 * bleibt unberührt.
 */
async function procSvgAusXml(xml) {
  await _ensureBpmnLib();
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:-20000px;top:0;width:1600px;height:1000px;visibility:hidden';
  document.body.appendChild(box);
  const zeichner = new BpmnJS({ container: box, additionalModules: _procSprachmodule() });
  try {
    await zeichner.importXML(xml);
    _procFaerben(zeichner);
    const { svg } = await zeichner.saveSVG();
    return _procSvgFaerben(_procSvgMitRahmen(svg, zeichner));
  } finally {
    try { zeichner.destroy(); } catch (e) { /* egal */ }
    box.remove();
  }
}

/** Aus der Modell-Liste: ein Modell als PNG herunterladen. */
async function procModellPng(itemId) {
  const p = procModellVon(itemId);
  if (!p) { toast('Modell nicht gefunden, bitte neu laden.', 'error'); return; }
  toast(`${p.title}: Bild wird erzeugt …`);
  try {
    const svg = await procSvgAusXml(await spGetProcessXml(itemId));
    _procHerunterladen(await procSvgAlsPng(svg), String(p.title).replace(/\.bpmn$/i, '') + '.png');
    toast('Bild gespeichert ✓', 'success');
  } catch (e) { toast('Bild-Export fehlgeschlagen: ' + e.message, 'error'); }
}

/* ── Ein Modell mit allen Unterprozessen herunterladen ──
   Ein Unterprozess ist ein eigenes Modell, im Ablauf eingebunden (⊞) oder
   zugeordnet (↳). Die Datei des Gesamtprozesses allein zeigt deshalb nicht den
   ganzen Ablauf. Das Paket ist ein ZIP: jedes Modell der Gliederung als
   BPMN-Datei, so wie die Ansicht sie herausgibt, dazu als Bild, und eine
   Übersicht mit der Gliederung und den Links ins RMS. Steht ein Unterprozess in
   mehreren Zweigen, liegt er einmal darin. Nebenprozesse gehören nicht zum
   Ablauf, die Übersicht nennt sie nur. Das ZIP schreibt _baZip
   (js/bpmnanleitung.js, mit den Prozessen geladen). */

/** Welcher Schritt welches Modell aufruft: [{id, schritt}] aus den ⊞ eines Modells. */
function procAufrufeAusXml(xml) {
  const s = String(xml || '');
  const out = [];
  // Attributwerte dürfen ein > enthalten, deshalb werden sie als Ganzes übersprungen.
  const re = /<(?:\w+:)?callActivity\b((?:[^>"]|"[^"]*")*)>/g;
  let m;
  while ((m = re.exec(s))) {
    if (/\/\s*$/.test(m[1])) continue;   // <callActivity … /> hat keine Dokumentation
    const rest = s.slice(re.lastIndex);
    const ende = rest.search(/<\/(?:\w+:)?callActivity>/);
    const ziel = String(((ende < 0 ? '' : rest.slice(0, ende)).match(PROC_MODELL_MARKER) || [])[1] || '').trim();
    if (!ziel) continue;
    const name = (m[1].match(/\sname="([^"]*)"/) || [])[1] || '';
    out.push({ id: ziel, schritt: _xmlUnesc(name).replace(/\s+/g, ' ').trim() });
  }
  return out;
}

/**
 * Das Modell und darunter alle Unterprozesse, in der Reihenfolge der
 * Gliederung (erst die eingebundenen, dann die zugeordneten). Jede Datei wird
 * einmal gelesen, die Kinder eines Modells gleichzeitig. Ein Modell, das schon
 * weiter oben steht (geteilt oder im Kreis), steht noch einmal in der Liste,
 * als `doppelt` und ohne Inhalt.
 * @param {string} startId
 * @param {(id: string) => Promise<string>} lesen liefert das XML einer Datei
 * @returns {Promise<{modelle: {id:string, tiefe:number, eltern:string, quelle:string, schritte:string[], xml:string, fehler:string, doppelt:boolean}[], neben: {id:string, eltern:string}[]}>}
 */
async function procPaketSammeln(startId, lesen) {
  const laeufe = new Map();
  const holen = (id) => {
    if (!laeufe.has(id)) {
      const lauf = Promise.resolve().then(() => lesen(id));
      lauf.catch(() => {});   // gemeldet wird beim Abholen
      laeufe.set(id, lauf);
    }
    return laeufe.get(id);
  };
  const modelle = [], neben = [], gesehen = new Set();
  const besuchen = async (id, tiefe, eltern, quelle, schritte) => {
    const m = { id, tiefe, eltern, quelle, schritte, xml: '', fehler: '', doppelt: gesehen.has(id) };
    modelle.push(m);
    if (m.doppelt) return;
    gesehen.add(id);
    try { m.xml = String((await holen(id)) || ''); }
    catch (e) { m.fehler = (e && e.message) || String(e); return; }
    const kinder = procGliederungAusEintrag(id, procEintragAusXml(m.xml));
    const aufrufe = procAufrufeAusXml(m.xml);
    kinder.forEach(k => { if (k.art === 'unter' && !gesehen.has(k.id)) holen(k.id); });
    for (const k of kinder) {
      if (k.art === 'neben') { if (!neben.some(n => n.id === k.id)) neben.push({ id: k.id, eltern: id }); continue; }
      const namen = k.quelle === 'ablauf' ? aufrufe.filter(a => a.id === k.id && a.schritt).map(a => a.schritt) : [];
      await besuchen(k.id, tiefe + 1, id, k.quelle, [...new Set(namen)]);
    }
  };
  await besuchen(String(startId), 0, '', '', []);
  return { modelle, neben: neben.filter(n => !gesehen.has(n.id)) };
}

/** Ein Titel als Dateiname: ohne die Zeichen, die Windows in Namen nicht erlaubt. */
function procDateiTitel(titel) {
  return String(titel || '').replace(/\.bpmn$/i, '').replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 80).trim() || 'Modell';
}

/**
 * Die Übersicht im Paket: die Gliederung mit den Nummern der Dateien, Werk,
 * aufrufendem Schritt und Link ins RMS. `info(id)` liefert {titel, werk, link}.
 */
function procPaketUebersicht(erg, nummern, info, stand) {
  const z = [];
  const kopf = info(erg.modelle[0].id);
  z.push(`${kopf.titel} mit Unterprozessen`, `Stand ${stand}, aus dem RMS (Reiter Prozesse)`, '', 'Gliederung');
  for (const m of erg.modelle) {
    const i = info(m.id);
    const einzug = '   '.repeat(m.tiefe);
    const zeichen = m.tiefe ? (m.quelle === 'ablauf' ? '⊞ ' : '↳ ') : '';
    let zeile = einzug + zeichen + (nummern.has(m.id) ? nummern.get(m.id) + ' ' : '') + i.titel + (i.werk ? ` (${i.werk})` : '');
    if (m.tiefe) zeile += m.quelle !== 'ablauf' ? ', zugeordnet'
      : (m.schritte.length ? `, eingebunden im Schritt ${m.schritte.map(s => `„${s}"`).join(', ')}` : ', im Ablauf eingebunden');
    if (m.doppelt) zeile += ', steht schon weiter oben';
    else if (m.fehler) zeile += `, nicht im Paket: ${m.fehler}`;
    z.push(zeile);
    if (!m.doppelt && !m.fehler && i.link) z.push(einzug + (zeichen ? '  ' : '') + i.link);
  }
  if (erg.neben.length) {
    z.push('', 'Nebenprozesse, nicht im Paket');
    erg.neben.forEach(n => {
      const i = info(n.id);
      z.push(`⇢ ${i.titel}${i.werk ? ` (${i.werk})` : ''}`);
      if (i.link) z.push('  ' + i.link);
    });
  }
  z.push('', 'Zu den Dateien',
    'Je Modell eine BPMN-Datei und ein Bild (PNG). Die Nummer vor dem Namen ist die Stelle in der Gliederung.',
    'Die BPMN-Dateien öffnen sich in jedem Werkzeug für BPMN 2.0. Ein Schritt mit ⊞ ruft einen Unterprozess auf, dessen Datei ebenfalls im Paket liegt.');
  return z.join('\r\n') + '\r\n';
}

let _procPaketLaeuft = false;
/** Ein Modell mit allen Unterprozessen als ZIP herunterladen: BPMN-Dateien, Bilder, Übersicht. */
async function procPaketHerunterladen(itemId) {
  if (_procPaketLaeuft) { toast('Das Paket wird gerade erstellt …'); return; }
  if (typeof _baZip !== 'function') { toast('Das Paket lässt sich gerade nicht erstellen. Bitte die Seite neu laden.', 'error'); return; }
  const start = procModellVon(itemId);
  if (!start) { toast('Modell nicht gefunden, bitte neu laden.', 'error'); return; }
  _procPaketLaeuft = true;
  toast(`${start.title}: Paket mit Unterprozessen wird erstellt …`);
  try {
    // Ohne Stand gelesen, also immer frisch, wie im Editor.
    const erg = await procPaketSammeln(itemId, (id) => spGetProcessXml(id));
    const lesbar = erg.modelle.filter(m => !m.doppelt && !m.fehler);
    if (!lesbar.length) throw new Error(erg.modelle[0].fehler || 'Das Modell ist nicht lesbar.');
    const enc = new TextEncoder();
    const stellen = Math.max(2, String(lesbar.length).length);
    const nummern = new Map(), teile = [];
    let ohneBild = 0;
    for (const m of lesbar) {
      const nr = String(nummern.size + 1).padStart(stellen, '0');
      nummern.set(m.id, nr);
      const p = procModellVon(m.id);
      const name = nr + ' ' + procDateiTitel(p ? p.title : m.id);
      const xml = _procPfeileRichten(m.xml).xml;
      teile.push({ name: name + '.bpmn', bytes: enc.encode(xml) });
      try {
        const png = await procSvgAlsPng(await procSvgAusXml(xml));
        teile.push({ name: name + '.png', bytes: new Uint8Array(await png.arrayBuffer()) });
      } catch (e) { ohneBild++; }
    }
    const info = (id) => {
      const p = procModellVon(id);
      return { titel: p ? String(p.title).replace(/\.bpmn$/i, '') : 'Modell fehlt', werk: _procWerkLabel(p), link: p ? procLinkFuer(id) : '' };
    };
    const text = procPaketUebersicht(erg, nummern, info, new Date().toLocaleDateString('de-DE'));
    // Mit Byte-Order-Mark, damit auch ältere Editoren die Umlaute richtig zeigen.
    teile.unshift({ name: '0'.repeat(stellen) + ' Übersicht.txt', bytes: enc.encode(String.fromCharCode(0xFEFF) + text) });
    _procHerunterladen(new Blob([_baZip(teile)], { type: 'application/zip' }), procDateiTitel(start.title) + ' mit Unterprozessen.zip');
    const fehlen = erg.modelle.filter(m => m.fehler).length;
    toast(`Paket gespeichert ✓ ${lesbar.length} ${lesbar.length === 1 ? 'Modell' : 'Modelle'}`
      + (fehlen ? `, ${fehlen} nicht lesbar, siehe Übersicht` : '') + (ohneBild ? `, ${ohneBild} ohne Bild` : ''),
      fehlen || ohneBild ? 'info' : 'success');
  } catch (e) { toast('Paket fehlgeschlagen: ' + e.message, 'error'); }
  finally { _procPaketLaeuft = false; }
}

/** Das Diagramm aus dem Modeler als PNG, in den Farben der Ansicht. */
async function downloadProcessPng() {
  if (!_bpmnModeler) return;
  try {
    const { svg } = await _bpmnModeler.saveSVG();
    const name = (document.getElementById('proc-name')?.value || 'prozess').trim() || 'prozess';
    _procHerunterladen(await procSvgAlsPng(_procSvgFaerben(_procSvgMitRahmen(svg))), name.replace(/\.bpmn$/i, '') + '.png');
    toast('Bild gespeichert ✓', 'success');
  } catch (e) { toast('Bild-Export fehlgeschlagen: ' + e.message, 'error'); }
}

async function deleteProcess() {
  if (!_procEditing || !_procEditing.itemId) return;
  if (typeof canWriteTab === 'function' && !canWriteTab('prozesse')) { toast('Nur Lesezugriff auf „Prozesse".', 'error'); return; }
  const nm = (document.getElementById('proc-name')?.value || 'diesen Prozess').trim();
  if (!await uiConfirm(`Prozess „${nm}" wirklich löschen?`, { title: 'Prozess löschen', okLabel: 'Löschen', danger: true })) return;
  try {
    await spDeleteProcess(_procEditing.itemId);
    _processes = null; _procLinkCache = {};
    toast('Prozess gelöscht.', 'success');
    initProzesse();
  } catch (e) { toast('Löschen fehlgeschlagen: ' + e.message, 'error'); }
}

/* ── BPMN importieren ── */

/** Eine .bpmn/.xml-Datei einlesen und als neuen (ungespeicherten) Prozess öffnen. */
async function importBpmnFile(input) {
  const file = input && input.files && input.files[0];
  if (input) input.value = '';
  if (!file) return;
  if (!/\.(bpmn|xml)$/i.test(file.name)) { toast('Bitte eine .bpmn- oder .xml-Datei wählen.', 'error'); return; }
  try {
    const xml = await file.text();
    if (!/<(bpmn:)?definitions[\s>]/i.test(xml)) { toast('Die Datei enthält kein BPMN 2.0 (kein <definitions>).', 'error'); return; }
    const name = file.name.replace(/\.(bpmn|xml)$/i, '');
    await openProcessEditor(null, { name, xml });
    toast('BPMN importiert. Prüfen, ggf. Richtlinien verknüpfen und speichern.', 'success');
  } catch (e) { toast('Import fehlgeschlagen: ' + e.message, 'error'); }
}

/* ── Prozess-Entwurf aus einer Richtlinie ── */

function openProcessDraftPicker() {
  const pols = (State.policies || []).filter(p => p.status !== 'Archiviert')
    .sort((a, b) => (a.title || '').localeCompare(b.title || '', 'de'));
  if (!pols.length) { toast('Keine Richtlinien vorhanden, aus denen ein Entwurf erzeugt werden kann.', 'error'); return; }
  openModal(`
    <div class="modal-header"><h3>✨ Prozess-Entwurf aus Richtlinie</h3>
      <button class="modal-close" onclick="closeModal()">×</button></div>
    <div class="modal-body">
      <div class="field-hint" style="margin-bottom:12px">Liest den <b>Text der Richtlinie</b> (verknüpftes Word-Dokument) aus und
        erzeugt daraus einen echten Prozessentwurf: nummerierte/aufgezählte Schritte werden zu Aufgaben,
        Entscheidungen (z. B. „…konform?", „…genehmigt?") zu Gateways. Danach im Modeler frei anpassbar.</div>
      <div class="form-group full"><label>Richtlinie</label>
        <select id="proc-draft-policy" class="form-control">
          ${pols.map(p => `<option value="${esc(p.id)}">${esc(p.title)}${p.version ? ' (v' + esc(p.version) + ')' : ''}</option>`).join('')}
        </select></div>
    </div>
    <div class="modal-footer">
      <button class="btn btn-outline" onclick="closeModal()">Abbrechen</button>
      <button class="btn btn-primary" onclick="createProcessDraft()">Text auslesen →</button>
    </div>`);
}

async function createProcessDraft() {
  const id = document.getElementById('proc-draft-policy')?.value;
  const p = policyZuId(id);
  if (!p) { toast('Richtlinie nicht gefunden.', 'error'); return; }
  const body = document.querySelector('.modal-body');
  if (body) body.innerHTML = '<div class="doc-loading">Richtlinien-Dokument wird ausgelesen …</div>';
  let text = '', err = '';
  if (p.dokumentDriveId && p.dokumentItemId && typeof spGetPolicyDocText === 'function') {
    try { text = await spGetPolicyDocText(p.dokumentDriveId, p.dokumentItemId); }
    catch (e) { err = e.message; }
  } else {
    err = 'Mit dieser Richtlinie ist kein Word-Dokument verknüpft. Prozesstext bitte manuell einfügen.';
  }
  _procDraftShowText(p, text, err);
}

/** Schritt 2: extrahierten Text zeigen/bearbeiten, dann BPMN erzeugen. */
function _procDraftShowText(p, text, err) {
  const body = document.querySelector('.modal-body');
  const footer = document.querySelector('.modal-footer');
  if (body) body.innerHTML = `
    <div class="field-hint" style="margin-bottom:8px">
      ${err ? `<span style="color:#b45309">${esc(err)}</span><br>` : 'Text aus dem Richtlinien-Dokument ausgelesen. '}
      Prüfen/kürzen: Am besten <b>nummerierte oder aufgezählte Schritte</b> (eine Aktion je Zeile); Entscheidungen mit „?" oder z. B. „konform?".</div>
    <textarea id="proc-draft-text" style="width:100%;height:300px;border:1px solid var(--c-border);border-radius:8px;padding:10px;font-family:inherit;font-size:.85rem;line-height:1.5"
      placeholder="1. Antrag prüfen&#10;2. Freigegeben?&#10;3. Umsetzen und dokumentieren">${esc(text || '')}</textarea>`;
  if (footer) footer.innerHTML = `
    <button class="btn btn-outline" onclick="openProcessDraftPicker()">← Zurück</button>
    <div style="flex:1"></div>
    <button class="btn btn-primary" onclick="procGenerateFromText(${jsArg(String(p.id))})">BPMN-Entwurf erzeugen →</button>`;
}

function procGenerateFromText(pid) {
  const p = policyZuId(pid);
  if (!p) { toast('Richtlinie nicht gefunden.', 'error'); return; }
  const text = document.getElementById('proc-draft-text')?.value || '';
  const title = String(p.title || 'Richtlinie').replace(/\.docx?$/i, '');
  const seed = _bpmnFromText(text, title + ' (Prozess)', [String(p.id)]);
  closeModal();
  openProcessEditor(null, seed);
  toast('Prozessentwurf aus dem Richtlinientext erzeugt. Anpassen und speichern.', 'success');
}

/** XML-Attribut-/Text-Escaping (für generiertes BPMN). */
function _xmlEsc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/* ── Prozess-Entwurf aus Freitext (Texterkennung) ── */

/** Label säubern/kürzen. */
function _clipLabel(s, fallback) {
  s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  if (!s) return fallback || '';
  return s.length > 58 ? s.slice(0, 56) + '…' : s;
}

/**
 * Freitext → Prozessschritte (Weiterleitung auf das Hausschema).
 *
 * Die Zerlegung wohnt in js/prozessschema.js, weil sie dort neben der
 * Beschreibung steht, die sie umsetzt. `role` heißt dort `bahn` – es ist
 * dasselbe, nur beim richtigen Namen genannt.
 */
function _parseSteps(text) {
  return prozessTextLesen(text).map(s => ({
    kind: s.kind === 'frage' ? 'decision' : s.kind === 'ende' || s.kind === 'start' ? 'event' : 'task',
    label: s.label, role: s.bahn || '', nein: s.nein || '',
  }));
}

/**
 * Freitext → BPMN nach Hausschema.
 *
 * Der eigene Generator, der früher hier stand, konnte weder Bahnen noch
 * Aufgabentypen: Jede Aufgabe wurde ein nacktes `bpmn:task`, und die Rolle
 * landete als Präfix im Etikett („IT: Antrag prüfen"). Beides sind Angaben,
 * die BPMN im Symbol führt – und im Text verschwinden sie beim ersten
 * Umbenennen. Gebaut wird deshalb in js/prozessschema.js, gegen dieselbe
 * Beschreibung, gegen die auch geprüft wird.
 *
 * @returns {{name: string, xml: string, policyIds: string[], docs: Array}}
 */
function _bpmnFromText(text, name, policyIds, docs) {
  const ids = (policyIds || []).map(String);
  const anlagen = docs || [];
  return prozessXmlBauen({
    name, schritte: prozessTextLesen(text), policyIds: ids, docs: anlagen,
    // Richtlinien und Anlagen reisen als Marker in der Prozess-Dokumentation
    // mit. Ohne sie verlöre ein erzeugtes Modell genau die Verknüpfungen, für
    // die es angelegt wurde.
    doku: _procDokuText(ids, anlagen),
  });
}

/* ── Die Prozesse des RMS ──
   Der Katalog steht in js/rmsprozesse.js: 13 Hauptprozesse mit ihren Unter-
   und Nebenprozessen, nach Hausschema, mit Bahnen, Beschreibung und
   Normbezug. Angelegt wird in der Ablage des Konzerns, von unten nach oben:
   Ein Modell kann nur einbinden und zuordnen, was schon eine Datei-Kennung
   hat. Die 13 flachen Schrittlisten, die hier bis Oktober 2026 standen, sind
   darin aufgegangen. */

/** Die Prozesse des RMS anlegen: was fehlt, und auf Wunsch die vorhandenen auf den Stand des Katalogs bringen. */
async function seedStandardProcesses() {
  if (typeof canWriteTab === 'function' && !canWriteTab('prozesse')) { toast('Nur Lesezugriff auf „Prozesse".', 'error'); return; }
  if (typeof RMS_PROZESSE === 'undefined' || typeof rmsReihenfolge !== 'function') {
    toast('Der Katalog der RMS-Prozesse ist nicht geladen. Bitte die Seite neu laden.', 'error'); return;
  }
  // Frisch lesen: Was es schon gibt, entscheidet über Anlegen oder Aktualisieren.
  try { _processes = await spListProcesses(); } catch (e) { toast('Modelle nicht lesbar: ' + e.message, 'error'); return; }
  const ablage = RMS_PROZESS_ABLAGE;
  const ablageName = typeof lkWerkLabel === 'function' ? lkWerkLabel(ablage) : ablage;
  // Verglichen wird, wie SharePoint die Datei benennt: Zwei Namen mit derselben
  // Datei wären dasselbe Modell.
  const norm = (s) => spProzessDateiname(String(s || '').replace(/\.bpmn$/i, '')).toLowerCase();
  const vorhanden = new Map();
  (_processes || []).filter(p => (p.ordner || '') === ablage).forEach(p => vorhanden.set(norm(p.title), String(p.itemId)));
  const reihe = rmsReihenfolge();
  const ids = {};
  reihe.forEach(p => { const id = vorhanden.get(norm(p.name)); if (id) ids[p.name] = id; });
  const neu = reihe.filter(p => !ids[p.name]);
  const da = reihe.length - neu.length;
  const ok = await uiConfirm(`<p style="margin:0 0 8px">Die Prozesse des RMS als BPMN-Modelle anlegen: <b>${reihe.length} Modelle</b>,
      darin der <b>Gesamtprozess</b> über <b>${rmsHauptprozesse().length} Hauptprozessen</b> mit ihren Unter- und Nebenprozessen. Jedes nach Hausschema, mit Bahnen,
      Beschreibung und Normbezug; eingebundene Unterprozesse (⊞) zeigen auf ihr Modell, die Gliederung steht beim übergeordneten.</p>
    <p style="margin:0">Ablage: <b>${esc(ablageName)}</b>. ${neu.length ? `Neu angelegt werden <b>${neu.length}</b>.` : 'Neu anzulegen ist nichts.'}
      ${da ? ` <b>${da}</b> gibt es dort schon; was mit ihnen geschieht, fragt der nächste Schritt.` : ''}</p>`,
    { title: 'Prozesse des RMS anlegen', okLabel: neu.length ? `${neu.length} anlegen` : 'Weiter', html: true });
  if (!ok) return;
  let aktualisieren = false;
  if (da) {
    aktualisieren = await uiConfirm(`${da} der Modelle gibt es schon. Sollen sie auf den Stand des Katalogs gebracht werden? `
      + 'SharePoint behält die bisherige Fassung im Versionsverlauf, eigene Änderungen an diesen Modellen würden aber überschrieben. '
      + 'Übersprungene bleiben, wie sie sind; dann fehlen ihnen womöglich neue Unter- und Nebenprozesse.',
      { title: 'Vorhandene Modelle', okLabel: 'Aktualisieren', cancelLabel: 'Überspringen' });
  }
  if (!neu.length && !aktualisieren) { toast('Nichts zu tun: Alle Prozesse des RMS sind angelegt.', 'success'); return; }
  toast(`Die Prozesse des RMS werden angelegt …`);
  let angelegt = 0, aktualisiert = 0;
  const fehler = [];
  for (const p of reihe) {
    const gab = !!ids[p.name];
    if (gab && !aktualisieren) continue;
    try {
      const datei = await spSaveProcess(p.name, rmsModellXml(p, ids), ablage);
      if (datei && datei.id) ids[p.name] = String(datei.id);
      if (gab) aktualisiert++; else angelegt++;
    } catch (e) { console.warn('RMS-Prozess nicht gespeichert:', p.name, e.message); fehler.push(p.name); }
  }
  _processes = null; _procLinkCache = {};
  await initProzesse();
  toast(`Prozesse des RMS: ${angelegt} angelegt${aktualisiert ? `, ${aktualisiert} aktualisiert` : ''}${
    fehler.length ? `. Nicht gespeichert: ${fehler.join(', ')}` : ''} ✓`, fehler.length ? 'error' : 'success');
}

/* Node-Export nur für Tests. */
if (typeof module !== 'undefined' && module.exports) {
  // Im Browser teilen sich alle Skripte einen globalen Bereich, und
  // js/prozessschema.js steht vor dieser Datei – die Schema-Funktionen sind
  // dort einfach da. Unter Node hat jede Datei ihren eigenen Bereich; deshalb
  // werden sie hier nachgereicht, damit ein `require('./prozesse.js')`
  // dieselbe Umgebung vorfindet wie der Browser.
  if (typeof prozessXmlAusText === 'undefined') Object.assign(globalThis, require('./prozessschema.js'));
  module.exports = { _parseSteps, _bpmnFromText, _clipLabel, procPngSkala, procSvgAlsPng, procDiagrammRahmen,
    _parseProcessDocs, _procDokuText, _procDocMarker, _docFeld, _xmlUnesc,
    procXmlDokuNeu, procPmAusXml, procSchrittDocsAusText, procSchrittDokuText,
    procEintragAusXml, procKennungAusXml, procUnterAusXml, procLeeresBpmn, procEintragLaden, procEintraegeLaden,
    procGliederungAusText, procGliederungAusEintrag, procGliederungWurzeln, _procGliederungZeilen, procInhaltHash };
}
