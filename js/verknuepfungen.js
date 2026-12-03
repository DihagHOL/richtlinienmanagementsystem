'use strict';

/**
 * Verknüpfungen – Ansichten unter „🧠 Mindmap" im Reiter Prozesse
 * ===============================================================
 * Wer hängt woran? Prozess ↔ Modell ↔ Regelwerk ↔ Standort als Mindmap.
 *
 * Die erste Ansicht, das Gesamtbild (was das RMS ist und was wovon abhängt),
 * zeichnet rmsmindmap.js. Sie braucht den Graphen unten nicht und erscheint
 * deshalb sofort. Übersicht, Abhängigkeiten und Nahsicht lesen ihn beim
 * ersten Aufruf.
 *
 * Der Aufbau ist der, den Prozessmanagement-Werkzeuge (Signavio, ADONIS, BIC)
 * „Beziehungsansicht" nennen: <b>ein Objekt im Mittelpunkt, seine Beziehungen
 * nach Art gruppiert ringsum</b>. Ein Klick auf einen Nachbarn rückt diesen in
 * die Mitte – so wandert man durch das Netz, statt einen Tellerteppich aus
 * hundert Knoten zu entwirren. Zurück führt der Weg über den Verlauf oben.
 *
 * Dazu die Frage, die eine Landkarte allein nie beantwortet: <b>Was hängt an
 * nichts?</b> Regelwerke ohne Prozess, Prozesse ohne Modell, Modelle ohne
 * Regelwerk – die Lücken stehen als eigene Liste daneben. In den genannten
 * Werkzeugen heißt das „Repository-Analyse"; hier ist es ein Kasten.
 *
 * Die Daten kommen aus drei Quellen, die es alle schon gibt:
 *   Landkarte (Kachel → Modell, Kachel → Standorte)
 *   BPMN-XML  (Modell → Regelwerke, Marker [[rms:policies=…]])
 *   State.policies (Regelwerk → Titel, Status, Geltungsbereich)
 * Nichts davon wird hier zusätzlich gespeichert.
 */

let _vkGraph = null;        // { knoten: Map, kanten: [] }
let _vkLaden = false;
let _vkAnsicht = 'gesamtbild'; // 'gesamtbild' (rmsmindmap.js) · 'baum' = Übersicht · 'abhaengig' · 'fokus' = radiale Nahsicht
let _vkFokus = '';          // Knoten-Kennung; '' = Gesamtsicht
let _vkPfad = [];           // Verlauf der besuchten Knoten

const VK_ARTEN = {
  wurzel:    { farbe: '#1A2644', text: '#fff', label: 'Landschaft' },
  band:      { farbe: '#17509E', text: '#fff', label: 'Band' },
  prozess:   { farbe: '#dbeada', text: '#2f5d38', label: 'Prozess' },
  modell:    { farbe: '#d2711f', text: '#fff', label: 'BPMN-Modell' },
  regelwerk: { farbe: '#fbf1c2', text: '#7a6417', label: 'Regelwerk' },
  // Werk und Standort sind dasselbe Ding: das Werk führt eine Landkarte UND ist
  // der Ort, für den Prozesse und Regelwerke gelten. Ein Knoten, zwei Rollen.
  werk:      { farbe: '#e6eef8', text: '#1A2644', label: 'Werk / Standort' },
};

/* ── Graph aufbauen ──────────────────────────────────────────────────── */

/**
 * Den Cache-Eintrag eines Modells holen – Richtlinien, Anlagen, Kennung und
 * eingebundene Unterprozesse (mit dem Cache aus prozesse.js).
 *
 * Über denselben Leser wie die Prozessliste: Der Cache liegt in localStorage
 * und enthält je nach Alter mehrere Formen. Wer ihn selbst auspackt, bekommt
 * irgendwann ein Objekt, wo er eine Liste erwartet. Ein alter Eintrag ohne
 * Unterprozesse wird einmal nachgelesen – sonst fehlten genau die Kanten, um
 * die es hier geht.
 */
async function _vkModellEintrag(p) {
  const key = p.itemId + '|' + p.modified;
  // Im Browser steht procLinkEintrag (util.js) immer; der Rückfall ist für
  // Tests, die diese Datei allein laden, und gilt bewusst als unvollständig.
  const lesen = (e) => (typeof procLinkEintrag === 'function') ? procLinkEintrag(e)
    : (e ? { p: Array.isArray(e) ? e : (e.p || []), d: 0, k: false, i: '', u: e.u || [], alt: true } : null);
  const gemerkt = (typeof _procLinkCache !== 'undefined') ? lesen(_procLinkCache[key]) : null;
  if (gemerkt && !gemerkt.alt) return gemerkt;
  // Der Leser aus prozesse.js wartet auf ein laufendes Lesen derselben Datei,
  // statt sie ein zweites Mal anzufordern – wenn er da ist, geht es über ihn.
  if (typeof procEintragLaden === 'function') { const e = await procEintragLaden(p); if (e) return e; }
  try {
    const xml = await spGetProcessXml(p.itemId);
    // Die Form des Eintrags bestimmt genau eine Stelle – procEintragAusXml in
    // prozesse.js. Sonst vergiftet diese Ansicht den Cache für die
    // Prozessliste und umgekehrt.
    const eintrag = (typeof procEintragAusXml === 'function') ? procEintragAusXml(xml)
      : { p: (typeof _parsePolicyIds === 'function') ? _parsePolicyIds(xml) : [], d: 0, k: false, i: '', u: [] };
    if (typeof procLinksMerken === 'function') procLinksMerken(key, eintrag);
    else if (typeof _procLinkCache !== 'undefined') _procLinkCache[key] = eintrag;
    return lesen(eintrag);
  } catch (e) { return gemerkt || lesen({ p: [], d: 0, k: false, i: '', u: [] }); }
}

/** Alle Regelwerks-Verknüpfungen eines Modells (Kurzweg über den Eintrag). */
async function _vkModellLinks(p) {
  const e = await _vkModellEintrag(p);
  return e ? e.p : [];
}

/**
 * Knoten und Kanten aus Landkarte, Modellen und Regelwerken.
 * Die Modelle müssen dafür einzeln gelesen werden – deshalb passiert das
 * einmal beim Öffnen dieser Ansicht und nicht beim Zeichnen der Landkarte.
 */
async function vkGraphBauen() {
  const knoten = new Map();
  const kanten = [];
  const add = (id, art, label, extra) => {
    if (!knoten.has(id)) knoten.set(id, Object.assign({ id, art, label, grad: 0 }, extra || {}));
    return knoten.get(id);
  };
  const link = (von, nach, typ) => {
    if (!knoten.has(von) || !knoten.has(nach)) return;
    kanten.push({ von, nach, typ });
    knoten.get(von).grad++; knoten.get(nach).grad++;
  };

  const werkLabel = (w) => (typeof lkWerkLabel === 'function') ? lkWerkLabel(w) : w;
  const werkKnoten = (w) => {
    const id = 'werk:' + w;
    add(id, 'werk', w === 'ALLE' ? 'Alle Standorte' : werkLabel(w), { werk: w });
    return id;
  };

  add('wurzel', 'wurzel', 'Konzern');
  const alleKacheln = (typeof lkAlleKacheln === 'function') ? lkAlleKacheln() : [];
  const policies = (typeof State !== 'undefined' && Array.isArray(State.policies)) ? State.policies : [];

  // Alle Modelle, die gebraucht werden, vorab und PARALLEL lesen. Nacheinander
  // wären das bei vierzig Modellen vierzig Anfragen in Reihe – die Ansicht
  // ließe sich sichtbar Zeit. Danach beantwortet _vkModellLinks aus dem Cache.
  const gebraucht = new Map();
  alleKacheln.forEach(({ werk, kachel }) =>
    ((typeof lkProzesseVon === 'function') ? lkProzesseVon(kachel, werk) : [])
      .forEach(m => { if (m && !gebraucht.has(m.itemId)) gebraucht.set(m.itemId, m); }));
  // Fünf nebeneinander – alle auf einmal drosselt SharePoint bei vierzig Modellen.
  const vorab = [...gebraucht.values()];
  for (let i = 0; i < vorab.length; i += 5) await Promise.all(vorab.slice(i, i + 5).map(m => _vkModellLinks(m)));

  // Jedes Werk mit eigener Landkarte hängt unter dem Konzern.
  [...new Set(alleKacheln.map(x => x.werk))].forEach(w => link('wurzel', werkKnoten(w), 'Landkarte von'));

  const gesehen = new Set();   // Modelle, deren Kanten schon gezogen sind (siehe modellKanten)
  // Ein Teilprozess hängt unter seinem Hauptprozess, nicht noch einmal am Band:
  // So zeigt der Baum die Ebenen Bereich › Kette › Prozess › Modell. Hat er
  // mehrere Hauptprozesse, trägt ihn der erste; die anderen bleiben Verweise.
  const elternVon = new Map();
  if (typeof lkHauptprozesseVon === 'function') {
    alleKacheln.forEach(({ werk: w, kachel: k }) => {
      const e = lkHauptprozesseVon(w, k.id).find(v => v.werk === w && v.kachel.id !== k.id);
      if (e) elternVon.set(`prozess:${w}:${k.id}`, `prozess:${w}:${e.kachel.id}`);
    });
  }
  for (const eintrag of alleKacheln) {
    const w = eintrag.werk, k = eintrag.kachel;
    const pid = `prozess:${w}:${k.id}`;
    add(pid, 'prozess', k.name, { unter: k.unter || '', werk: w, kachelId: k.id, nr: (typeof lkNrText === 'function') ? lkNrText(k) : '',
      kette: k.art === 'kette', abgeloest: !!k.abgeloest });

    const bid = `band:${w}:${k.band}`;
    if (!knoten.has(bid)) {
      const baender = (typeof lkBaenderVon === 'function') ? lkBaenderVon(w) : [];
      const b = baender.find(x => x.key === k.band);
      add(bid, 'band', (b ? b.titel : k.band) + ' · ' + werkLabel(w), { werk: w });
      link('werk:' + w, bid, 'gliedert');
    }
    if (!elternVon.has(pid)) link(bid, pid, 'enthält');

    // Geltungsbereich der Kachel – dieselben Werk-Knoten
    const g = Array.isArray(k.geltung) ? k.geltung : [];
    ((!g.length || g.includes('ALLE')) ? ['ALLE'] : g).forEach(o => link(pid, werkKnoten(o), 'gilt für'));

    /** Regelwerk als Knoten anlegen (samt seinem Geltungsbereich). */
    const regelwerkKnoten = (rid) => {
      const treffer = policies.find(x => String(x.id) === String(rid));
      if (!treffer) return '';
      const rw = 'regelwerk:' + treffer.id;
      add(rw, 'regelwerk', treffer.title, { policyId: treffer.id, status: treffer.status, version: treffer.version });
      const gb = Array.isArray(treffer.geltungsbereich) ? treffer.geltungsbereich : [];
      ((!gb.length || gb.includes('ALLE')) ? ['ALLE'] : gb).forEach(o => link(rw, werkKnoten(o), 'gilt für'));
      return rw;
    };

    // Regelwerke, die direkt an der Kachel hängen – der Weg für Prozesse, die
    // (noch) kein Modell haben. Ohne ihn bliebe die Mindmap dort leer.
    (Array.isArray(k.regelwerke) ? k.regelwerke : []).forEach(rid => {
      const rw = regelwerkKnoten(rid);
      if (rw) link(pid, rw, 'geregelt durch');
    });

    // Ein Prozess besteht oft aus mehreren Abläufen – alle hängen an der Kachel.
    const modelle = (typeof lkProzesseVon === 'function') ? lkProzesseVon(k, w) : [];
    for (const modell of modelle) {
      const mid = 'modell:' + modell.itemId;
      add(mid, 'modell', modell.title, { itemId: modell.itemId, modellName: modell.title });
      link(pid, mid, 'modelliert in');
      await modellKanten(modell, mid, regelwerkKnoten);
    }
  }

  /* Ein Modell, das ein anderes als Unterprozess einbindet: Das eingebundene
     bekommt einen Knoten, auch wenn keine Kachel auf es zeigt – sonst hinge
     die ⊞ im Diagramm an nichts. Was es selbst einbindet, folgt darunter;
     `gesehen` verhindert, dass ein Kreis in den Daten hier endlos liefe. */
  async function modellKanten(modell, mid, regelwerkKnoten) {
    if (gesehen.has(mid)) return;
    gesehen.add(mid);
    const e = await _vkModellEintrag(modell);
    if (!e) return;
    e.p.forEach(rid => {
      const rw = regelwerkKnoten(rid);
      if (rw) link(mid, rw, 'setzt um');
    });
    const alleModelle = (typeof _processes !== 'undefined' && Array.isArray(_processes)) ? _processes : [];
    for (const uid of e.u) {
      const unter = alleModelle.find(p => p.itemId === uid);
      if (!unter) continue;
      const umid = 'modell:' + uid;
      add(umid, 'modell', unter.title, { itemId: uid, modellName: unter.title });
      link(mid, umid, 'bindet ein');
      await modellKanten(unter, umid, regelwerkKnoten);
    }
  }

  /* Verweise zwischen Prozessen – die ersten Kanten, die NICHT nach unten
     zeigen. Erst durch sie wird aus einer Sammlung von Kacheln eine
     Landschaft: Unterprozesse, Ketten (End-to-End) und Querbezüge, auch über
     Werksgrenzen. Sie kommen zum Schluss, weil dann jede Kachel schon ein
     Knoten ist – auch die in einer anderen Gesellschaft. */
  // Erst jetzt, da jede Kachel ein Knoten ist: Hauptprozess › Teilprozess.
  elternVon.forEach((eltern, kind) => link(eltern, kind, 'enthält'));
  if (typeof lkVerweiseVon === 'function') {
    alleKacheln.forEach(({ werk: w, kachel }) => {
      lkVerweiseVon(kachel, w).forEach(v => {
        const von = `prozess:${w}:${kachel.id}`, nach = `prozess:${v.werk}:${v.kachel.id}`;
        // Was schon als „enthält" im Baum steht, kommt nicht noch einmal als Verweis.
        if (v.art === 'unterprozess' && elternVon.get(nach) === von) return;
        const art = (typeof lkVerweisArt === 'function') ? lkVerweisArt(v.art) : null;
        link(von, nach, art ? art.label.toLowerCase() : 'verweist auf');
      });
    });
  }

  return { knoten, kanten };
}

/**
 * Abgleich: an der Kachel zugeordnet, aber nicht im Modell hinterlegt.
 *
 * Dieselbe Aussage – „dieser Ablauf setzt Regelwerk X um" – kann an zwei
 * Stellen stehen: an der Kachel und als Marker im BPMN-XML. Das ist Absicht
 * (ohne Modell gäbe es sonst gar keinen Ort dafür), aber es kann auseinander
 * laufen. Hier steht, wo.
 */
function vkAbgleich() {
  if (!_vkGraph) return [];
  const alle = (typeof lkAlleKacheln === 'function') ? lkAlleKacheln() : [];
  const treffer = [];
  alle.forEach(({ werk, kachel }) => {
    const anKachel = (Array.isArray(kachel.regelwerke) ? kachel.regelwerke : []).map(String);
    if (!anKachel.length) return;
    const modelle = (typeof lkProzesseVon === 'function') ? lkProzesseVon(kachel, werk) : [];
    if (!modelle.length) return;                 // ohne Modell gibt es nichts abzugleichen
    const imModell = new Set();
    modelle.forEach(m => _vkGraph.kanten
      .filter(k => k.von === 'modell:' + m.itemId && k.typ === 'setzt um')
      .forEach(k => imModell.add(k.nach.replace('regelwerk:', ''))));
    const fehlend = anKachel.filter(id => !imModell.has(id));
    if (fehlend.length) treffer.push({ werk, kachel, modelle, fehlend });
  });
  return treffer;
}

/** Fehlende Zuordnungen einer Kachel in ein Modell schreiben. */
async function vkAbgleichUebernehmen(werk, kachelId, itemId) {
  const eintrag = vkAbgleich().find(a => a.werk === werk && a.kachel.id === kachelId);
  const modell = eintrag && eintrag.modelle.find(m => m.itemId === itemId);
  if (!eintrag || !modell) return;
  try {
    const xml = await spGetProcessXml(itemId);
    const vorhanden = (typeof _parsePolicyIds === 'function') ? _parsePolicyIds(xml) : [];
    const ids = vorhanden.concat(eintrag.fehlend.filter(id => !vorhanden.includes(String(id))));
    await spSaveProcess(modell.title, vkXmlMitRegelwerken(xml, ids), modell.ordner || '');
    if (typeof _procLinkCache !== 'undefined') _procLinkCache = {};
    if (typeof _processes !== 'undefined') _processes = null;
    toast(`${eintrag.fehlend.length} Zuordnung(en) in „${modell.title}" übernommen ✓`, 'success');
    await vkNeuLaden();
  } catch (e) {
    toast('Übernahme fehlgeschlagen: ' + e.message, 'error');
  }
}

/** Nachbarn eines Knotens, nach Beziehungsart gruppiert. */
function vkNachbarn(id) {
  if (!_vkGraph) return [];
  const gruppen = new Map();
  _vkGraph.kanten.forEach(k => {
    let nid = null, typ = k.typ;
    if (k.von === id) nid = k.nach;
    else if (k.nach === id) { nid = k.von; typ = _vkGegenrichtung(k.typ); }
    if (!nid) return;
    if (!gruppen.has(typ)) gruppen.set(typ, []);
    if (!gruppen.get(typ).some(n => n.id === nid)) gruppen.get(typ).push(_vkGraph.knoten.get(nid));
  });
  return [...gruppen.entries()].map(([typ, liste]) => ({ typ, liste: liste.filter(Boolean) }));
}

function _vkGegenrichtung(typ) {
  return { 'gliedert': 'gehört zu', 'enthält': 'gehört zu', 'modelliert in': 'modelliert',
    'setzt um': 'umgesetzt in', 'gilt für': 'gilt hier', 'Landkarte von': 'gehört zum',
    'geregelt durch': 'regelt', 'bindet ein': 'eingebunden in' }[typ] || typ;
}

/* ── Ansicht ─────────────────────────────────────────────────────────── */

async function initVerknuepfungen() {
  const mount = document.getElementById('prozesse-mount');
  if (!mount) return;
  if (_vkAnsicht === 'gesamtbild' && typeof mmZeichnen === 'function') { mmZeichnen(mount); return; }
  if (!_vkGraph && !_vkLaden) {
    _vkLaden = true;
    const anzahl = (typeof _processes !== 'undefined' && Array.isArray(_processes)) ? _processes.length : 0;
    mount.innerHTML = `${(typeof prozessModusLeiste === 'function') ? prozessModusLeiste('netz') : ''}
      <div class="doc-loading">Verknüpfungen werden gelesen${anzahl ? `: ${anzahl} Modell${anzahl > 1 ? 'e' : ''} werden dafür einzeln geöffnet` : ''} …</div>`;
    if (typeof lkDatenLaden === 'function') await lkDatenLaden();
    try { _vkGraph = await vkGraphBauen(); }
    catch (e) {
      _vkLaden = false;
      mount.innerHTML = `<div class="col-warning" style="display:block">Verknüpfungen konnten nicht gelesen werden: ${esc(e.message)}</div>`;
      return;
    }
    _vkLaden = false;
  }
  renderVerknuepfungen();
}

async function vkNeuLaden() { _vkGraph = null; _vkFokus = ''; _vkPfad = []; await initVerknuepfungen(); }

function vkFokus(id) {
  if (!_vkGraph || !_vkGraph.knoten.has(id)) return;
  if (_vkFokus && _vkFokus !== id) _vkPfad.push(_vkFokus);
  _vkFokus = id;
  renderVerknuepfungen();
}
function vkZurueck() {
  _vkFokus = _vkPfad.pop() || '';
  renderVerknuepfungen();
}
function vkGesamt() { _vkFokus = ''; _vkPfad = []; renderVerknuepfungen(); }

function vkSetAnsicht(a) {
  _vkAnsichtSetzen(a);
  // Das Gesamtbild braucht den Graphen nicht, die anderen lesen ihn beim ersten Mal.
  if (_vkAnsicht !== 'gesamtbild' && !_vkGraph) { initVerknuepfungen(); return; }
  renderVerknuepfungen();
}

function _vkAnsichtSetzen(a) {
  _vkAnsicht = ['gesamtbild', 'fokus', 'abhaengig'].includes(a) ? a : 'baum';
  if (_vkAnsicht === 'gesamtbild' && typeof mmZeichnen !== 'function') _vkAnsicht = 'baum';
  // Der Baum-Zeichner bedient beide Baumansichten – er muss wissen, welche.
  if (typeof vbModusSetzen === 'function') {
    if (_vkAnsicht === 'abhaengig') vbModusSetzen('abhaengig', vbWurzelId());
    else if (_vkAnsicht === 'baum') vbModusSetzen('baum', '');
  }
}

/**
 * Aus der Landkarte: diesen Knoten in der Nahsicht zeigen. Vorgemerkt wird
 * vor dem Umschalten des Reiters, gezeichnet, sobald der Graph steht. Wie bei
 * vkAbhaengigWunsch liefe sonst der Fokus ins Leere, solange der Graph lädt.
 */
function vkFokusWunsch(id) {
  _vkAnsicht = 'fokus';
  _vkFokus = id || '';
  _vkPfad = [];
}

/** Umschalter zwischen Übersicht (Baum) und Nahsicht (Fokus). */
function _vkAnsichtLeiste() {
  const knopf = (key, label, titel) => `<button class="btn btn-sm ${_vkAnsicht === key ? 'btn-primary' : 'btn-ghost'}"
      onclick="vkSetAnsicht(${jsArg(key)})" title="${titel}">${label}</button>`;
  return `${typeof mmZeichnen === 'function' ? knopf('gesamtbild', '🧠 Gesamtbild', 'Was das RMS ist: Regelwerke, Prozesse, der Querschnitt für beide und was wovon abhängt') : ''}
    ${knopf('baum', '🌳 Übersicht', 'Die ganze Landschaft als Baum, aufklappbar')}
    ${knopf('abhaengig', '🔎 Abhängigkeiten', 'Einen Prozess suchen und sehen, was daran hängt, über Werke hinweg')}
    ${knopf('fokus', '🎯 Nahsicht', 'Ein Objekt in der Mitte, ringsum seine Beziehungen')}`;
}

/** Nach einer Änderung an der Landkarte: Graph neu bauen, Ansicht behalten. */
async function vkNachLandkarte() {
  if (_vkAnsicht === 'gesamtbild') { renderVerknuepfungen(); return; }
  if (!_vkGraph) return;
  try { _vkGraph = await vkGraphBauen(); } catch (e) { /* alte Sicht bleibt stehen */ }
  renderVerknuepfungen();
}

function renderVerknuepfungen() {
  const mount = document.getElementById('prozesse-mount');
  if (!mount) return;
  if (_vkAnsicht === 'gesamtbild') {
    if (typeof mmZeichnen === 'function') return mmZeichnen(mount);
    _vkAnsicht = 'baum';   // ohne rmsmindmap.js bleibt die Übersicht der Einstieg
  }
  if (!_vkGraph) return;
  if (_vkAnsicht === 'abhaengig' && typeof vbRenderHtml === 'function') return _vkAbhaengigAnsicht(mount);
  if (_vkAnsicht === 'baum' && typeof vbRenderHtml === 'function') return _vkBaumAnsicht(mount);
  const mitte = _vkFokus || 'wurzel';
  const k = _vkGraph.knoten.get(mitte);
  if (!k) { _vkFokus = ''; return renderVerknuepfungen(); }

  mount.innerHTML = `
    ${(typeof prozessModusLeiste === 'function') ? prozessModusLeiste('netz') : ''}
    <div class="view-desc" style="margin:0 0 12px">
      Nahsicht: In der Mitte steht ein Objekt, ringsum <b>alle</b> seine Beziehungen, auch die
      querlaufenden wie „gilt für", die im Baum keinen Platz haben. Ein Klick auf einen Nachbarn
      rückt diesen in die Mitte.
    </div>
    <div class="view-toolbar">
      ${_vkAnsichtLeiste()}
      ${_vkPfad.length ? `<button class="btn btn-ghost btn-sm" onclick="vkZurueck()">← Zurück</button>` : ''}
      ${_vkFokus ? `<button class="btn btn-ghost btn-sm" onclick="vkGesamt()">⌂ Ganze Landschaft</button>` : ''}
      <label class="field-hint" style="margin:0 6px 0 10px">In die Mitte</label>
      <select id="vk-wahl" onchange="vkFokus(this.value)" style="max-width:280px">
        ${_vkAuswahlHtml(mitte)}
      </select>
      <div class="toolbar-spacer"></div>
      <button class="btn btn-ghost btn-sm" onclick="vkNeuLaden()" title="Verknüpfungen neu einlesen">↻ Aktualisieren</button>
    </div>
    <div class="vk-flaeche">${_vkSvg(mitte)}</div>
    ${_vkAktionenHtml(k)}
    ${_vkNachbarnListe(mitte)}
    ${_vkLueckenHtml()}`;
}

/* ═══════════════════════════════════════════════════
   Abhängigkeiten: einen Prozess suchen, alles daran sehen
   ═══════════════════════════════════════════════════
   Die Übersicht zeigt die ganze Landschaft, die Nahsicht einen Knoten mit
   seinen direkten Nachbarn. Die Frage aus dem Alltag ist eine dritte: „Ich
   suche den Prozess X – was hängt daran?" Und die Antwort reicht über mehrere
   Ebenen und oft über Werksgrenzen. */

let _vkSuche = '';         // Suchtext in der Abhängigkeits-Ansicht

/** Kanten, die von oben kommen – daraus entsteht die Herkunft. */
const VK_HERKUNFT_TYPEN = ['Landkarte von', 'gliedert', 'enthält', 'unterprozesse'];

/**
 * Alle Wege von oben zu diesem Knoten.
 *
 * Mehrere Wege sind kein Sonderfall, sondern die interessante Auskunft: Ein
 * geteilter Unterprozess hängt an zwei Hauptprozessen, und wenn die in
 * verschiedenen Werken liegen, betrifft eine Änderung beide. Genau das soll
 * man sehen, ohne es zu suchen.
 */
function vkHerkunftWege(id) {
  if (!_vkGraph || !_vkGraph.knoten.has(id)) return [];
  const wege = [];
  let gekuerzt = false;
  const lauf = (aktuell, weg, gesehen) => {
    // Abbrechen, ohne den angefangenen Weg abzulegen: Er sähe aus wie ein
    // vollständiger, der bloß nicht beim Konzern beginnt. Stattdessen wird
    // vermerkt, dass es mehr gibt – das steht dann auch so da.
    if (wege.length >= 6 || weg.length > 9) { gekuerzt = true; return; }
    const alle = _vkGraph.kanten.filter(k =>
      k.nach === aktuell && VK_HERKUNFT_TYPEN.includes(k.typ) && !gesehen.has(k.von));
    // Hat ein Prozess einen Hauptprozess, führt der Weg DURCH ihn. Sein Band
    // stimmt zwar auch („Kernprozesse enthält Bedarfsanforderung"), ist aber
    // nicht die Auskunft, nach der gefragt wurde – und sie stünde als dritter,
    // fast gleicher Weg daneben.
    // „enthält" von Prozess zu Prozess ist dieselbe Auskunft (Kette › Prozess, Hauptprozess › Teilprozess).
    const alsUnter = (k) => k.typ === 'unterprozesse' || (k.typ === 'enthält' && String(k.von).startsWith('prozess:'));
    const ueberProzess = alle.filter(alsUnter);
    const eltern = ueberProzess.length ? ueberProzess : alle;
    if (!eltern.length) { wege.push(weg.slice()); return; }
    eltern.forEach(k => {
      const g = new Set(gesehen); g.add(k.von);
      lauf(k.von, [{ id: k.von, typ: alsUnter(k) ? 'unterprozesse' : k.typ }].concat(weg), g);
    });
  };
  lauf(id, [{ id, typ: '' }], new Set([id]));
  const fertig = wege
    .map(w => w.map(x => ({ ...x, knoten: _vkGraph.knoten.get(x.id) })).filter(x => x.knoten))
    .filter(w => w.length > 1);
  fertig.gekuerzt = gekuerzt;
  return fertig;
}

/** Wie viele Werke betrifft dieser Knoten – über seine Herkunft und seine Verweise? */
function vkBetroffeneWerke(id) {
  const werke = new Set();
  const nimm = (n) => { if (n && n.werk && n.werk !== 'ALLE') werke.add(n.werk); };
  vkHerkunftWege(id).forEach(w => w.forEach(x => nimm(x.knoten)));
  const knoten = _vkGraph && _vkGraph.knoten.get(id);
  nimm(knoten);
  (_vkGraph ? _vkGraph.kanten : []).forEach(k => {
    if (k.von === id) nimm(_vkGraph.knoten.get(k.nach));
  });
  return [...werke];
}

function vkSuchen(text) {
  _vkSuche = String(text || '');
  const host = document.getElementById('vk-treffer');
  if (host) host.outerHTML = _vkTrefferHtml();
  else renderVerknuepfungen();
}

/** Treffer der Suche – über alle Werke, alle Arten. */
function vkTreffer(q) {
  const s = String(q || '').toLowerCase().trim();
  if (!_vkGraph || s.length < 2) return [];
  const rang = { prozess: 0, regelwerk: 1, modell: 2, band: 3, werk: 4, wurzel: 5 };
  return [..._vkGraph.knoten.values()]
    .filter(n => String(n.label || '').toLowerCase().includes(s))
    .sort((a, b) => (rang[a.art] ?? 9) - (rang[b.art] ?? 9)
      || String(a.label).localeCompare(String(b.label), 'de'))
    .slice(0, 24);
}

function _vkTrefferHtml() {
  const treffer = vkTreffer(_vkSuche);
  if (_vkSuche.trim().length < 2) return '<div id="vk-treffer"></div>';
  if (!treffer.length) {
    return `<div id="vk-treffer" class="field-hint" style="margin:0 0 10px">Nichts gefunden zu
      „${esc(_vkSuche)}". Gesucht wird über alle Werke, Modelle und Regelwerke.</div>`;
  }
  return `<div id="vk-treffer" class="vk-treffer">
      ${treffer.map(n => {
        const art = VK_ARTEN[n.art] || {};
        const anzahl = n.werk ? 0 : vkBetroffeneWerke(n.id).length;
        const werke = anzahl > 1 ? ` · ${anzahl} Werke` : '';
        return `<button class="vk-treffer-knopf" onclick="vkAbhaengigZeigen(${jsArg(n.id)})"
            title="Abhängigkeiten von „${esc(n.label)}" zeigen">
            <b>${esc(n.label)}</b>
            <span>${esc(art.label || n.art)}${n.werk ? ' · ' + esc(lkWerkLabel(n.werk)) : ''}${werke}</span>
          </button>`;
      }).join('')}
    </div>`;
}

/**
 * Vormerken, welcher Knoten gezeigt werden soll – ohne zu zeichnen.
 *
 * Für den Weg aus der Landkarte: Dort wird gleich der Reiter gewechselt, und
 * der baut den Graphen ohnehin. Würde hier schon geladen, liefen zwei Läufe
 * an; dass das gutgeht, verdankte sich nur einem Wächter an anderer Stelle.
 */
function vkAbhaengigWunsch(id) {
  _vkAnsicht = 'abhaengig';
  if (typeof vbModusSetzen === 'function') vbModusSetzen('abhaengig', id);
}

/** Einen Knoten in die Abhängigkeits-Ansicht holen und zeigen. */
function vkAbhaengigZeigen(id) {
  vkAbhaengigWunsch(id);
  if (!_vkGraph) { initVerknuepfungen(); return; }
  renderVerknuepfungen();
}

/** Ein Weg als Zeile: Konzern › Werk › Bereich › Hauptprozess ↳ Unterprozess. */
function _vkWegHtml(weg) {
  return weg.map((x, i) => {
    const trenner = i === 0 ? '' :
      (x.typ === 'unterprozesse' ? '<span class="vk-weg-pfeil" title="Unterprozess von">↳</span>'
                                 : '<span class="vk-weg-pfeil">›</span>');
    const letzte = i === weg.length - 1;
    return trenner + (letzte
      ? `<b>${esc(x.knoten.label)}</b>`
      : `<a href="#" onclick="vkAbhaengigZeigen(${jsArg(x.id)});return false">${esc(x.knoten.label)}</a>`);
  }).join('');
}

function _vkAbhaengigAnsicht(mount) {
  const wurzel = vbWurzelId();
  const k = _vkGraph.knoten.get(wurzel);
  const wege = k ? vkHerkunftWege(wurzel) : [];
  const werke = k ? vkBetroffeneWerke(wurzel) : [];
  const art = k ? (VK_ARTEN[k.art] || {}) : {};

  mount.innerHTML = `
    ${(typeof prozessModusLeiste === 'function') ? prozessModusLeiste('netz') : ''}
    <div class="view-desc" style="margin:0 0 12px">
      Einen Prozess suchen und sofort sehen, was daran hängt: <b>oben</b>, woran er selbst hängt
      (vom Konzern über das Werk bis zum Hauptprozess), <b>unten</b> alles, was von ihm abhängt:
      Unterprozesse, die Kette, Querbezüge, Modelle und <b>Regelwerke</b>. Ein geteilter Prozess hat
      mehrere Herkünfte; liegen sie in verschiedenen Werken, betrifft eine Änderung beide.
    </div>
    <div class="view-toolbar">
      ${_vkAnsichtLeiste()}
      <div class="lk-suche" style="min-width:240px;flex:1">
        <svg viewBox="0 0 20 20" fill="currentColor"><path fill-rule="evenodd" d="M8 4a4 4 0 100 8 4 4 0 000-8zM2 8a6 6 0 1110.89 3.476l4.817 4.817a1 1 0 01-1.414 1.414l-4.816-4.816A6 6 0 012 8z" clip-rule="evenodd"/></svg>
        <input type="text" id="vk-suche" value="${esc(_vkSuche)}" oninput="vkSuchen(this.value)"
          aria-label="Prozess, Modell oder Regelwerk suchen"
          placeholder="Prozess, Modell oder Regelwerk suchen …">
      </div>
      <button class="btn btn-ghost btn-sm" onclick="vbAlleAuf()" title="Alle Zweige aufklappen">⤢ Alles</button>
      <button class="btn btn-ghost btn-sm" onclick="vbAlleZu()" title="Bis auf die Wurzel zuklappen">⤡ Zu</button>
      <div class="toolbar-spacer"></div>
      <div class="vb-zoom">
        ${[[1, '100 %'], [0.8, '80 %'], [0.65, '65 %']].map(([z, l]) =>
          `<button class="btn btn-sm ${_vbZoom === z ? 'btn-primary' : 'btn-ghost'}" onclick="vbZoom(${z})">${l}</button>`).join('')}
      </div>
      <button class="btn btn-ghost btn-sm" onclick="vkNeuLaden()" title="Verknüpfungen neu einlesen">↻ Aktualisieren</button>
    </div>
    ${_vkTrefferHtml()}
    ${!k ? '<div class="field-hint">Oben einen Prozess suchen oder in der Landkarte eine Kachel öffnen und dort „🔎 Abhängigkeiten" wählen.</div>' : `
      <div class="vk-herkunft">
        <div class="vk-herkunft-kopf">
          <span class="ic-tag" style="background:${esc(art.farbe || '#e5e7eb')};color:${esc(art.text || '#1A2644')}">${esc(art.label || k.art)}</span>
          <b>${esc(k.label)}</b>
          ${werke.length > 1 ? `<span class="ic-tag" title="Dieser Prozess berührt mehrere Gesellschaften">${werke.length} Werke: ${esc(werke.map(w => lkWerkLabel(w)).join(', '))}</span>` : ''}
        </div>
        ${wege.length
          ? `<div class="field-hint" style="margin-bottom:4px">Woran er hängt${
              wege.length > 1 ? `, ${wege.length} Wege` : ''}${
              wege.gekuerzt ? ', und es gibt noch weitere' : ''}:</div>
             ${wege.map(w => `<div class="vk-weg">${_vkWegHtml(w)}</div>`).join('')}`
          : '<div class="field-hint">Er hängt an nichts, er ist selbst der Anfang.</div>'}
      </div>
      ${vbRenderHtml()}
      ${(typeof vbWahlKnoten === 'function' && vbWahlKnoten()) ? _vkAktionenHtml(vbWahlKnoten()) : _vkAktionenHtml(k)}
    `}`;
}

/** Die Baum-Übersicht: Wurzel links, Äste nach rechts. */
function _vkBaumAnsicht(mount) {
  const wurzel = vbWurzelId();
  const werke = (typeof lkWerkeMitKarte === 'function') ? lkWerkeMitKarte() : [];
  const gewaehlt = vbWahlKnoten();
  mount.innerHTML = `
    ${(typeof prozessModusLeiste === 'function') ? prozessModusLeiste('netz') : ''}
    <div class="view-desc" style="margin:0 0 12px">
      Die Landschaft als Baum: Ebene → Bereich → Prozess → Modell → Regelwerk. Ein Klick klappt einen
      Zweig auf oder zu, das <b>+</b> am Knoten legt direkt hier etwas Neues an.
    </div>
    <div class="view-toolbar">
      ${_vkAnsichtLeiste()}
      <label class="field-hint" style="margin:0 6px 0 10px">Wurzel</label>
      <select onchange="vbSetWurzel(this.value)" style="max-width:220px" aria-label="Wurzel des Baums">
        <option value="wurzel"${wurzel === 'wurzel' ? ' selected' : ''}>Konzern (alle Ebenen)</option>
        ${werke.map(w => `<option value="werk:${esc(w)}"${wurzel === 'werk:' + w ? ' selected' : ''}>${
          esc(lkWerkLabel(w))}</option>`).join('')}
      </select>
      <button class="btn btn-ghost btn-sm" onclick="vbAlleAuf()" title="Alle Zweige aufklappen">⤢ Alles</button>
      <button class="btn btn-ghost btn-sm" onclick="vbAlleZu()" title="Bis auf die Wurzel zuklappen">⤡ Zu</button>
      <div class="toolbar-spacer"></div>
      <div class="vb-zoom">
        ${[[1, '100 %'], [0.8, '80 %'], [0.65, '65 %']].map(([z, l]) =>
          `<button class="btn btn-sm ${_vbZoom === z ? 'btn-primary' : 'btn-ghost'}" onclick="vbZoom(${z})">${l}</button>`).join('')}
      </div>
      <button class="btn btn-ghost btn-sm" onclick="vkNeuLaden()" title="Verknüpfungen neu einlesen">↻ Aktualisieren</button>
    </div>
    ${vbRenderHtml()}
    ${gewaehlt ? _vkAktionenHtml(gewaehlt) : '<div class="field-hint" style="margin-top:10px">Ein Klick auf einen Knoten zeigt hier, was sich damit tun lässt.</div>'}
    ${_vkLueckenHtml()}`;
}

/** Auswahlliste aller Knoten, nach Art gruppiert – damit niemand sich
 *  durch drei Ebenen klicken muss, um ein bestimmtes Objekt zu sehen. */
function _vkAuswahlHtml(mitte) {
  const nachArt = new Map();
  [..._vkGraph.knoten.values()].forEach(n => {
    if (!nachArt.has(n.art)) nachArt.set(n.art, []);
    nachArt.get(n.art).push(n);
  });
  const reihenfolge = ['wurzel', 'band', 'prozess', 'modell', 'regelwerk', 'standort'];
  return reihenfolge.filter(a => nachArt.has(a)).map(a => {
    const liste = nachArt.get(a).sort((x, y) => x.label.localeCompare(y.label, 'de'));
    const eintraege = liste.map(n =>
      `<option value="${esc(n.id)}"${n.id === mitte ? ' selected' : ''}>${esc(n.label)}</option>`).join('');
    return a === 'wurzel' ? eintraege
      : `<optgroup label="${esc((VK_ARTEN[a] || {}).label || a)}">${eintraege}</optgroup>`;
  }).join('');
}

/** Radiale Mindmap: Mitte + Nachbarn, nach Beziehungsart in Sektoren. */
function _vkSvg(mitteId) {
  const mitte = _vkGraph.knoten.get(mitteId);
  const gruppen = vkNachbarn(mitteId);
  const gesamt = gruppen.reduce((n, g) => n + g.liste.length, 0);
  if (!gesamt) {
    return `<svg viewBox="0 0 900 260" class="vk-svg" role="img" aria-label="Beziehungen">
      ${_vkKnotenSvg(mitte, 450, 130, true)}
      <text x="450" y="210" text-anchor="middle" class="vk-leer">Keine Verknüpfungen</text></svg>`;
  }
  // Mehr als ein Dutzend Kästen auf einem Kreis werden unlesbar – die breiten
  // stoßen links und rechts aneinander. Deshalb zeigt das Bild höchstens zwölf,
  // und zwar reihum aus jeder Beziehungsart, damit keine ganz fehlt. Vollständig
  // stehen alle darunter als Chips.
  const MAX = 12;
  const reihum = [];
  const kopien = gruppen.map(g => ({ typ: g.typ, rest: g.liste.slice() }));
  while (reihum.length < Math.min(gesamt, MAX)) {
    let genommen = false;
    for (const g of kopien) {
      if (!g.rest.length || reihum.length >= MAX) continue;
      reihum.push({ n: g.rest.shift(), typ: g.typ });
      genommen = true;
    }
    if (!genommen) break;
  }

  const anzahl = reihum.length;
  const B = 980, H = Math.max(400, 230 + anzahl * 22);
  const cx = B / 2, cy = H / 2;
  const rx = Math.min(390, B / 2 - 100), ry = Math.min(H / 2 - 55, 250);

  const punkte = reihum.map((e, i) => {
    const t = (i + 0.5) / anzahl;
    const w = -Math.PI / 2 + t * 2 * Math.PI;
    const text = _vkKurz(e.n.label, 18);
    const b = Math.max(96, text.length * 7.4 + 26);
    // In der Fläche halten: ein breiter Kasten am Rand ragte sonst heraus.
    const x = Math.min(Math.max(cx + Math.cos(w) * rx, b / 2 + 8), B - b / 2 - 8);
    return { n: e.n, typ: e.typ, text, breite: b, x, y: cy + Math.sin(w) * ry };
  });

  const kanten = punkte.map(p => {
    const mx = (cx + p.x) / 2, my = (cy + p.y) / 2;
    return `<path d="M ${cx} ${cy} Q ${mx} ${my} ${p.x.toFixed(1)} ${p.y.toFixed(1)}" class="vk-kante"/>
      <text class="vk-kanten-text" x="${((cx + p.x * 2) / 3).toFixed(1)}" y="${((cy + p.y * 2) / 3 - 6).toFixed(1)}"
        text-anchor="middle">${esc(p.typ)}</text>`;
  }).join('');

  return `<svg viewBox="0 0 ${B} ${H}" class="vk-svg" role="img" aria-label="Beziehungen von ${esc(mitte.label)}">
      ${kanten}
      ${punkte.map(p => _vkKnotenSvg(p.n, p.x, p.y, false, p.text, p.breite)).join('')}
      ${_vkKnotenSvg(mitte, cx, cy, true)}
    </svg>`;
}

/** Alle Beziehungen als Text – vollständig, auch was das Bild nicht mehr zeigt. */
function _vkNachbarnListe(mitteId) {
  const gruppen = vkNachbarn(mitteId);
  if (!gruppen.length) return '';
  return `<div class="vk-chips">${gruppen.map(g => `
      <div class="vk-chip-gruppe">
        <div class="vk-chip-kopf">${esc(g.typ)} <span class="vk-zahl">${g.liste.length}</span></div>
        <div>${g.liste.map(n => {
          const art = VK_ARTEN[n.art] || VK_ARTEN.prozess;
          return `<button class="vk-chip" style="background:${art.farbe};color:${art.text}"
            onclick="vkFokus(${jsArg(n.id)})" title="${esc(art.label)}: ${esc(n.label)}">${esc(n.label)}</button>`;
        }).join('')}</div>
      </div>`).join('')}</div>`;
}

function _vkKnotenSvg(n, x, y, istMitte, textVor, breiteVor) {
  const art = VK_ARTEN[n.art] || VK_ARTEN.prozess;
  const text = textVor || _vkKurz(n.label, istMitte ? 30 : 18);
  const b = breiteVor || Math.max(96, text.length * (istMitte ? 9.2 : 7.4) + 26);
  const h = istMitte ? 46 : 34;
  return `<g class="vk-knoten${istMitte ? ' vk-mitte' : ''}" ${istMitte ? '' : `onclick="vkFokus(${jsArg(n.id)})"`}>
      <rect x="${(x - b / 2).toFixed(1)}" y="${(y - h / 2).toFixed(1)}" width="${b.toFixed(1)}" height="${h}"
        rx="9" fill="${art.farbe}" stroke="rgba(0,0,0,.14)"/>
      <text x="${x.toFixed(1)}" y="${(y + (istMitte ? 5 : 4)).toFixed(1)}" text-anchor="middle"
        fill="${art.text}" font-size="${istMitte ? 15 : 12.5}" font-weight="${istMitte ? 700 : 600}">${esc(text)}</text>
      <title>${esc(art.label)}: ${esc(n.label)}</title>
    </g>`;
}

function _vkKurz(s, max) {
  const t = String(s || '');
  return t.length > max ? t.slice(0, max - 1) + '…' : t;
}

/* ── Lücken: was hängt an nichts? ────────────────────────────────────── */

function vkLuecken() {
  // Über ALLE Werke, nicht nur über die gerade geöffnete Karte – sonst zeigt die
  // Übersicht nur einen Ausschnitt und die Lücken der anderen Werke bleiben blind.
  const alle = (typeof lkAlleKacheln === 'function') ? lkAlleKacheln() : [];
  const kacheln = alle.map(x => Object.assign({ werk: x.werk }, x.kachel));
  const policies = (typeof State !== 'undefined' && Array.isArray(State.policies)) ? State.policies : [];
  const verknuepfteRw = new Set();
  const modelleMitRw = new Set();
  if (_vkGraph) {
    _vkGraph.kanten.filter(k => k.typ === 'setzt um').forEach(k => {
      verknuepfteRw.add(k.nach.replace('regelwerk:', ''));
      modelleMitRw.add(k.von);
    });
  }
  const ohneModell = kacheln.filter(k => !((typeof lkProzesseVon === 'function' ? lkProzesseVon(k, k.werk) : []).length));
  const modelle = (typeof _processes !== 'undefined' && Array.isArray(_processes)) ? _processes : [];
  const modelleOhneRw = modelle.filter(m => !modelleMitRw.has('modell:' + m.itemId));
  const rwOhneProzess = policies.filter(p =>
    p.typ !== 'Konzept' && p.status === 'Veröffentlicht' && !verknuepfteRw.has(String(p.id)));
  const ohneGeltung = kacheln.filter(k => !Array.isArray(k.geltung) || !k.geltung.length);
  // Ein Prozess ganz ohne Bezug – weder Modell noch Regelwerk – ist die eigentliche
  // Baustelle. „Nur kein Modell" ist oft in Ordnung, wenn Regelwerke daran hängen.
  const ohneAllesId = new Set();
  if (_vkGraph) {
    _vkGraph.kanten.forEach(x => {
      if (x.typ === 'modelliert in' || x.typ === 'geregelt durch') ohneAllesId.add(x.von);
    });
  }
  const ohneBezug = kacheln.filter(k => !ohneAllesId.has(`prozess:${k.werk}:${k.id}`));
  const ohneVerantwortlich = kacheln.filter(k => !String(k.verantwortlich || '').trim());
  // ⊞ ins Leere: Ein Modell bindet eines ein, das es nicht mehr gibt – gelöscht
  // oder aus der Bibliothek entfernt. Im Diagramm steht das Zeichen dann orange;
  // hier steht es gesammelt, damit es jemand sieht, ohne jedes Modell zu öffnen.
  const kennungen = new Set(modelle.map(m => String(m.itemId)));
  const eintragVon = (m) => (typeof procLinkEintrag === 'function' && typeof _procLinkCache !== 'undefined')
    ? procLinkEintrag(_procLinkCache[m.itemId + '|' + m.modified]) : null;
  const unterOhneZiel = [];
  modelle.forEach(m => {
    const e = eintragVon(m);
    (e ? e.u : []).forEach(ziel => { if (!kennungen.has(String(ziel))) unterOhneZiel.push({ modell: m, ziel }); });
  });
  return { ohneModell, modelleOhneRw, rwOhneProzess, ohneGeltung, ohneBezug, ohneVerantwortlich, unterOhneZiel,
    abweichungen: vkAbgleich() };
}

function _vkLueckenHtml() {
  const l = vkLuecken();
  const block = (titel, eintraege, hinweis, aktion) => `
    <div class="vk-luecke">
      <div class="vk-luecke-kopf">${esc(titel)} <span class="vk-zahl">${eintraege.length}</span></div>
      ${eintraege.length
        ? `<div class="vk-luecke-liste">${eintraege.slice(0, 8).map(aktion).join('')}
             ${eintraege.length > 8 ? `<div class="field-hint">… und ${eintraege.length - 8} weitere</div>` : ''}</div>
           <div class="field-hint" style="margin-top:6px">${esc(hinweis)}</div>`
        : '<div class="field-hint">Nichts offen ✓</div>'}
    </div>`;

  return `<div class="vk-luecken">
      ${block('Prozesse ohne Verantwortlichen', l.ohneVerantwortlich,
        'Der Ablauf steht auf der Karte, aber niemand verantwortet ihn. Danach fragt jedes Audit zuerst.',
        (k) => `<div><a href="#" onclick="vkZurKarte(${jsArg(k.werk)},${jsArg(k.id)});return false">${esc(k.name)}</a>
          <span class="field-hint"> · ${esc(k.werk)}</span></div>`)}
      ${(l.abweichungen && l.abweichungen.length) ? `<div class="vk-luecke">
        <div class="vk-luecke-kopf">An der Kachel, aber nicht im Modell <span>${l.abweichungen.length}</span></div>
        <div class="field-hint" style="margin-bottom:6px">Dieselbe Aussage kann an zwei Stellen stehen.
          Hier weichen Kachel und BPMN-Datei voneinander ab.</div>
        ${l.abweichungen.slice(0, 12).map(a => `<div style="padding:3px 0">
            <a href="#" onclick="vkZurKarte(${jsArg(a.werk)},${jsArg(a.kachel.id)});return false">${esc(a.kachel.name)}</a>
            <span class="field-hint"> · ${esc(a.werk)} · ${a.fehlend.length} Regelwerk(e)</span>
            ${a.modelle.map(m => `<button class="btn btn-ghost btn-sm"
              onclick="vkAbgleichUebernehmen(${jsArg(a.werk)},${jsArg(a.kachel.id)},${jsArg(m.itemId)})"
              title="Die fehlenden Zuordnungen in dieses Modell schreiben">→ ${esc(m.title)}</button>`).join('')}
          </div>`).join('')}
      </div>` : ''}
      ${block('Prozesse ohne jeden Bezug', l.ohneBezug,
        'Weder Modell noch Regelwerk, hier ist noch gar nichts hinterlegt.',
        (k) => `<div><a href="#" onclick="vkFokus(${jsArg('prozess:' + k.werk + ':' + k.id)});return false">${esc(k.name)}</a>
          <span class="field-hint"> · ${esc(k.werk)}</span></div>`)}
      ${block('Prozesse ohne Modell', l.ohneModell,
        'Ein Klick stellt den Prozess in die Mitte. Dort lässt sich ein Modell anlegen oder verknüpfen.',
        (k) => `<div><a href="#" onclick="vkFokus(${jsArg('prozess:' + k.werk + ':' + k.id)});return false">${esc(k.name)}</a>
          <span class="field-hint"> · ${esc(k.werk)}</span></div>`)}
      ${block('Modelle ohne Regelwerk', l.modelleOhneRw,
        'Im Prozess-Editor lässt sich zuordnen, welche Regelwerke der Ablauf umsetzt.',
        (m) => `<div><a href="#" onclick="openProcessAnsicht(${jsArg(m.itemId)});return false">${esc(m.title)}</a></div>`)}
      ${l.unterOhneZiel.length ? block('Eingebundene Unterprozesse, die es nicht mehr gibt', l.unterOhneZiel,
        'Das Modell öffnen und die ⊞ neu einbinden oder lösen. Bis dahin zeigt sie ins Leere.',
        (x) => `<div><a href="#" onclick="openProcessAnsicht(${jsArg(x.modell.itemId)});return false">${esc(x.modell.title)}</a>
          <span class="field-hint"> · ⊞ ${esc(x.ziel)}</span></div>`) : ''}
      ${block('Veröffentlichte Regelwerke ohne Prozess', l.rwOhneProzess,
        'Nicht jedes Regelwerk beschreibt einen Ablauf, aber wo es einen gibt, sollte er verknüpft sein.',
        (p) => `<div><a href="#" onclick="focusPolicyCard(${jsArg(p.id)});return false">${esc(p.title)}</a></div>`)}
      ${block('Prozesse ohne Geltungsbereich', l.ohneGeltung,
        'Ungepflegt zählt als konzernweit. Besser ausdrücklich festlegen.',
        (k) => `<div><a href="#" onclick="vkZurKarte(${jsArg(k.werk)},${jsArg(k.id)});return false">${esc(k.name)}</a>
          <span class="field-hint"> · ${esc(k.werk)}</span></div>`)}
    </div>`;
}


/* ── Verknüpfen direkt in der Mindmap ────────────────────────────────────
   „Wer hängt woran" ist erst dann nützlich, wenn man es hier auch ändern kann.
   Prozess → Modell läuft über die Landkarte (dort liegt die Kachel);
   Modell → Regelwerk schreibt den Marker in die BPMN-Datei – dieselbe Stelle,
   die der Prozess-Editor beschreibt, nur ohne den Modeler zu öffnen. */

function _vkDarfSchreiben() { return typeof canWriteTab !== 'function' || canWriteTab('prozesse'); }

/** Zur Landkarte des Werks springen (und die Kachel öffnen). */
function vkZurKarte(werk, kachelId) {
  if (typeof lkSetWerk === 'function') lkSetWerk(werk);
  if (typeof setProzessModus === 'function') setProzessModus('karte');
  if (kachelId && typeof lkKachelOeffnen === 'function') setTimeout(() => lkKachelOeffnen(kachelId), 0);
}

/** Aktionsleiste je nach Art des Knotens in der Mitte. */
function _vkAktionenHtml(k) {
  if (!k || !_vkDarfSchreiben()) return '';
  const knopf = (fn, label, art) => `<button class="btn btn-${art || 'outline'} btn-sm" onclick="${fn}">${label}</button>`;
  let inhalt = '';
  if (k.art === 'prozess') {
    const modelle = _vkGraph.kanten.filter(x => x.von === k.id && x.typ === 'modelliert in');
    inhalt = knopf(`vkZurKarte(${jsArg(k.werk)},${jsArg(k.kachelId)})`,
      modelle.length ? 'In der Landkarte öffnen' : 'Modell anlegen oder verknüpfen',
      modelle.length ? 'ghost' : 'primary');
    if (modelle.length === 1) {
      inhalt = knopf(`vkModellOeffnen(${jsArg(modelle[0].nach)})`, 'Modell öffnen', 'primary')
        + knopf(`vkRegelwerkeDialog(${jsArg(modelle[0].nach)})`, 'Regelwerke zuordnen') + inhalt;
    } else if (modelle.length > 1) {
      // Bei mehreren Abläufen wäre „das Modell" mehrdeutig – dann führt der Weg
      // über die Kachel, wo alle stehen.
      inhalt = `<span class="field-hint" style="align-self:center">${modelle.length} Modelle, über die Kachel zu öffnen</span>` + inhalt;
    }
  } else if (k.art === 'modell') {
    inhalt = knopf(`vkModellOeffnen(${jsArg(k.id)})`, 'Modell öffnen', 'primary')
      + knopf(`vkRegelwerkeDialog(${jsArg(k.id)})`, 'Regelwerke zuordnen');
  } else if (k.art === 'regelwerk') {
    inhalt = knopf(`closeModal();focusPolicyCard(${jsArg(k.policyId)})`, 'Regelwerk öffnen', 'primary')
      + knopf(`vkRegelwerkAnModell(${jsArg(k.id)})`, 'Mit einem Modell verknüpfen');
  }
  return inhalt ? `<div class="vk-aktionen">${inhalt}</div>` : '';
}

function vkModellOeffnen(knotenId) {
  const n = _vkGraph && _vkGraph.knoten.get(knotenId);
  if (n && n.itemId && typeof openProcessAnsicht === 'function') openProcessAnsicht(n.itemId);
}

/* ── Regelwerke einem Modell zuordnen (ohne den Modeler zu öffnen) ── */

/** Marker im BPMN-XML setzen/ersetzen/entfernen. Die Dokumentation des Prozesses
 *  ist laut Schema sein erstes Kindelement – dort steht sie auch beim Modeler. */
function vkXmlMitRegelwerken(xml, ids) {
  // Wo es geht, schreibt prozesse.js die Dokumentation: Sie hält Anlagen,
  // Prozessmanagement und freien Text fest und ersetzt nur die Regelwerke.
  if (typeof procXmlDokuNeu === 'function') return procXmlDokuNeu(xml, { ids });
  // Die Anlagen des Modells stehen in derselben Dokumentation, die hier neu
  // geschrieben wird. Ohne sie vorher auszulesen, löschte ein Klick auf
  // „Regelwerk zuordnen" jedes hinterlegte Dokument mit.
  const anlagen = (typeof _parseProcessDocs === 'function') ? _parseProcessDocs(xml) : [];
  let text;
  if (typeof _procDokuText === 'function') {
    text = _procDokuText(ids, anlagen);
  } else {
    const namen = ids.map(id => {
      const p = (typeof State !== 'undefined' && (State.policies || [])).find(x => String(x.id) === String(id));
      return p ? p.title : ('Regelwerk ' + id);
    });
    text = ids.length
      ? `Im Einklang mit den Richtlinien: ${namen.join('; ')}\n[[rms:policies=${ids.join(',')}]]`
      : '';
  }
  const esc2 = (t) => (typeof _xmlEsc === 'function') ? _xmlEsc(t)
    : String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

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

function vkRegelwerkeDialog(modellKnoten) {
  const n = _vkGraph && _vkGraph.knoten.get(modellKnoten);
  if (!n) return;
  const schon = _vkGraph.kanten.filter(x => x.von === n.id && x.typ === 'setzt um')
    .map(x => x.nach.replace('regelwerk:', ''));
  const policies = ((typeof State !== 'undefined' && State.policies) || [])
    .filter(p => p.typ !== 'Konzept')
    .sort((a, b) => (a.title || '').localeCompare(b.title || '', 'de'));
  openModal(`
    <div class="modal-header"><h3>Regelwerke zuordnen</h3>
      <button class="modal-close" onclick="closeModal()">×</button></div>
    <div class="modal-body">
      <p class="field-hint" style="margin:0 0 10px">Welche Regelwerke setzt <b>${esc(n.label)}</b> um?
        Die Zuordnung wird in der BPMN-Datei gespeichert, dieselbe Stelle, die auch der
        Prozess-Editor beschreibt.</p>
      <div style="max-height:340px;overflow:auto;border:1px solid var(--c-border);border-radius:9px;padding:10px">
        ${policies.length ? policies.map(p => `<label class="ack-check" style="font-weight:500">
          <input type="checkbox" value="${esc(p.id)}" ${schon.includes(String(p.id)) ? 'checked' : ''}>
          <span>${esc(p.title)} <span class="field-hint">· ${esc(p.status || '')}</span></span></label>`).join('')
          : '<div class="field-hint">Es gibt noch keine Regelwerke.</div>'}
      </div>
    </div>
    <div class="modal-footer">
      <button class="btn btn-outline" onclick="closeModal()">Abbrechen</button>
      <button class="btn btn-primary" onclick="vkRegelwerkeSpeichern(${jsArg(n.id)})">Speichern</button>
    </div>`);
}

async function vkRegelwerkeSpeichern(modellKnoten) {
  const n = _vkGraph && _vkGraph.knoten.get(modellKnoten);
  if (!n || !n.itemId) return;
  const host = document.querySelector('.modal-body');
  const ids = host ? [...host.querySelectorAll('input[type=checkbox]:checked')].map(x => x.value) : [];
  closeModal();
  try {
    const xml = await spGetProcessXml(n.itemId);
    // In den Ordner schreiben, in dem die Datei liegt – sonst entstünde eine
    // zweite Datei direkt im Prozesse-Ordner.
    const datei = ((typeof _processes !== 'undefined' && Array.isArray(_processes)) ? _processes : [])
      .find(p => p.itemId === n.itemId);
    await spSaveProcess(n.modellName || n.label, vkXmlMitRegelwerken(xml, ids), datei ? datei.ordner : '');
    if (typeof _procLinkCache !== 'undefined') _procLinkCache = {};
    if (typeof _processes !== 'undefined') _processes = null;
    toast(ids.length ? `${ids.length} Regelwerk(e) zugeordnet ✓` : 'Zuordnung entfernt ✓', 'success');
    await vkNeuLaden();
    vkFokus(modellKnoten);
  } catch (e) {
    toast('Zuordnung fehlgeschlagen: ' + e.message, 'error');
  }
}

/** Vom Regelwerk aus: an welchem Modell soll es hängen? */
function vkRegelwerkAnModell(regelwerkKnoten) {
  const n = _vkGraph && _vkGraph.knoten.get(regelwerkKnoten);
  const modelle = (typeof _processes !== 'undefined' && Array.isArray(_processes)) ? _processes : [];
  if (!n) return;
  if (!modelle.length) { toast('Es gibt noch kein Modell zum Verknüpfen.', 'error'); return; }
  openModal(`
    <div class="modal-header"><h3>Regelwerk mit einem Modell verknüpfen</h3>
      <button class="modal-close" onclick="closeModal()">×</button></div>
    <div class="modal-body">
      <p class="field-hint" style="margin:0 0 10px">Welcher Ablauf setzt <b>${esc(n.label)}</b> um?</p>
      <div class="form-group full">
        <select id="vk-modell-wahl">${modelle.map(m =>
          `<option value="${esc(m.itemId)}">${esc(m.title)} · ${
            esc(m.ordner ? ((typeof lkWerkLabel === 'function') ? lkWerkLabel(m.ordner) : m.ordner) : 'ohne Werk')}</option>`).join('')}</select>
      </div>
    </div>
    <div class="modal-footer">
      <button class="btn btn-outline" onclick="closeModal()">Abbrechen</button>
      <button class="btn btn-primary" onclick="vkRegelwerkAnModellSpeichern(${jsArg(n.policyId)})">Verknüpfen</button>
    </div>`);
}

async function vkRegelwerkAnModellSpeichern(policyId) {
  const wahl = document.getElementById('vk-modell-wahl');
  const modelle = (typeof _processes !== 'undefined' && Array.isArray(_processes)) ? _processes : [];
  const m = wahl && modelle.find(x => x.itemId === wahl.value);
  if (!m) return;
  closeModal();
  try {
    const xml = await spGetProcessXml(m.itemId);
    const vorhanden = (typeof _parsePolicyIds === 'function') ? _parsePolicyIds(xml) : [];
    const ids = vorhanden.includes(String(policyId)) ? vorhanden : vorhanden.concat(String(policyId));
    await spSaveProcess(m.title, vkXmlMitRegelwerken(xml, ids), m.ordner || '');
    if (typeof _procLinkCache !== 'undefined') _procLinkCache = {};
    if (typeof _processes !== 'undefined') _processes = null;
    toast(`Mit „${m.title}" verknüpft ✓`, 'success');
    await vkNeuLaden();
    vkFokus('regelwerk:' + policyId);
  } catch (e) {
    toast('Verknüpfen fehlgeschlagen: ' + e.message, 'error');
  }
}
