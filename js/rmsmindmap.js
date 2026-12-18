'use strict';

/**
 * Mindmap „Gesamtbild“: erste Ansicht unter „🧠 Mindmap“ im Reiter Prozesse
 * ==========================================================================
 * Was das RMS ist, auf einer Seite. In der Mitte das RMS, links die
 * Regelwerke (was gilt), rechts die Prozesse (wie gearbeitet wird), unten der
 * Querschnitt, der für beide gilt. Ein Klick auf einen Kasten zeigt, wovon er
 * abhängt und was auf ihm aufbaut; „↔ Alle Abhängigkeiten“ zeigt das ganze Netz.
 *
 * Die Kästen sind die Themen des RMS (RMS_THEMEN). Die Prozessseite teilt das
 * Thema Prozessmanagement in die Ansichten dieses Reiters. Die Abhängigkeiten
 * kommen aus dem Katalog (RMS_BEZUEGE und die Aufrufe, Unter- und
 * Nebenprozesse der Modelle) und aus den festen Bezügen unten, die in den
 * Daten liegen statt im Katalog. Die Ampeln rechnet themenampel.js wie für
 * Cockpit und Gesamtkarte, die Zahlen kommen aus Landkarte, Modellen und
 * Regelwerken.
 *
 * Gespeichert wird hier nichts. Firmeninhalte stehen nicht im Code: Werke,
 * Prozesse und Zahlen kommen zur Laufzeit aus SharePoint.
 */

/* ── Aufbau ──────────────────────────────────────────────────────────── */

const MM_SEITEN = {
  regelwerk: { titel: 'Regelwerke',  unter: 'Was gilt' },
  prozess:   { titel: 'Prozesse',    unter: 'Wie wir arbeiten' },
  quer:      { titel: 'Querschnitt', unter: 'gilt für beide' },
};

const MM_EINLEITUNG = 'Das RMS (Richtlinienmanagementsystem) führt die Regeln und Abläufe der Gruppe an einer Stelle '
  + 'und belegt, wer sie kennt. Links stehen die <b>Regelwerke</b>: was gilt, wer es freigibt und wer es bestätigt hat. '
  + 'Rechts stehen die <b>Prozesse</b>: wie gearbeitet wird, als Landkarte und als Modell. Darunter steht der '
  + '<b>Querschnitt</b>, der für beide gilt: Normen, Risiken, Assets, Notfallvorsorge, Ziele, Wirksamkeit, Vorfälle und der '
  + 'Betrieb des RMS. Ein Klick auf einen Kasten zeigt, wovon er abhängt und was auf ihm aufbaut.';

/**
 * Die Kästen der Mindmap.
 *   seite   regelwerk (links), prozess (rechts) oder quer (unten)
 *   thema   Schlüssel aus RMS_THEMEN: Titel, Phase, Ampel und Reiter
 *   modus   nur Prozessseite: die Ansicht dieses Reiters, die „Öffnen“ zeigt
 * Der Querschnitt steht als eigene Reihe unter der Mitte, in dieser Reihenfolge.
 */
const MM_KAESTEN = [
  { id: 'governance',   seite: 'regelwerk', thema: 'governance',
    punkte: ['Regelwerkspyramide: Kategorie und Dokumentenart', 'Zuständigkeit und Stand je Regelung', 'Entwürfe des Governance-Boards übernehmen'] },
  { id: 'regelwerke',   seite: 'regelwerk', thema: 'regelwerke',
    punkte: ['Entwurf, Prüfung, Mitbestimmung, Freigabe durch die Geschäftsleitung', 'Veröffentlichen, Kenntnisnahme, Wissenstest', 'Wiedervorlage, Vorschläge und Ausnahmen'] },
  { id: 'unterweisung', seite: 'regelwerk', thema: 'unterweisung',
    punkte: ['Pflichtschulungen und Wissen-Bibliothek', 'Erinnerung an offene Kenntnisnahmen', 'Erfüllungsquote im Audit Report'] },
  { id: 'ki',           seite: 'regelwerk', thema: 'ki',
    punkte: ['KI-Systeme beantragen und genehmigen', 'Antrag nach der KI-Richtlinie', 'Überblick im KI-Dashboard'] },

  { id: 'landkarte',     seite: 'prozess', thema: 'prozesse', titel: 'Landkarte', icon: '🗺', modus: 'karte',
    punkte: ['Konzernkarte und eine Karte je Werk', 'Bereiche, Ketten und Prozesse', 'Geltungsbereich, Standardisierung und Notfallvorsorge je Prozess'] },
  { id: 'modelle',       seite: 'prozess', thema: 'prozesse', titel: 'Modelle', icon: '📋', modus: 'liste',
    punkte: ['Abläufe als BPMN nach dem Hausschema', 'Als Text geschrieben, das Diagramm entsteht daraus', 'Verknüpft mit den Regelwerken, die sie umsetzen'] },
  { id: 'verantwortung', seite: 'prozess', thema: 'prozesse', titel: 'Verantwortung', icon: '🏛', modus: 'kette',
    punkte: ['Holding, Werk und Rolle im Ablauf', 'Bestätigung je Rolle und Jahr', 'Matrix: wer zuständig ist und wo es fehlt'] },
  { id: 'lebenszyklus',  seite: 'prozess', thema: 'prozesse', titel: 'Lebenszyklus', icon: '📌', modus: 'backlog',
    punkte: ['IST aufnehmen, SOLL als Konzept schreiben, erproben, Modell nachziehen', 'Optimierungswächter zeigt, wo sich das Hinsehen lohnt', 'Freigabe über ein Regelwerk je Hauptprozess', 'Backlog mit Priorität und Überprüfung'] },

  { id: 'normen',      seite: 'quer', thema: 'normen',
    punkte: ['Normabdeckung aus dem Normbezug der Regelwerke', 'Erklärung zur Anwendbarkeit', 'Audit Report, Reifegrad IT und OT, C-Level-Bericht'] },
  { id: 'risiken',     seite: 'quer', thema: 'risiken',
    punkte: ['Risiken bewerten und behandeln', 'Je Risiko Assets, Controls und Regelwerke', 'Maßnahmen und Ausnahmen'] },
  { id: 'assets',      seite: 'quer', thema: 'assets',
    punkte: ['Anwendungen, Systeme, OT und Daten', 'Schutzbedarf erbt vom Prozess', 'Verantwortliche und Ende des Supports'] },
  { id: 'notfall',     seite: 'quer', thema: 'notfall',
    punkte: ['Business-Impact-Analyse je Prozess', 'Notfallplan, Krisenstab und Übung', 'Ausfall vom Asset aus bewältigen'] },
  { id: 'ziele',       seite: 'quer', thema: 'ziele',
    punkte: ['Ziele mit Maßnahmen', 'Kennzahlen messen Kenntnisnahme, Abdeckung, Risiken und Vorfälle'] },
  { id: 'wirksamkeit', seite: 'quer', thema: 'wirksamkeit',
    punkte: ['Internes Audit und Managementbewertung', 'Abweichungen korrigieren', 'Funktionsprüfungen und Übungen als Nachweis'] },
  { id: 'vorfaelle',   seite: 'quer', thema: 'vorfaelle',
    punkte: ['Melden, beurteilen, Meldepflichten erfüllen', 'Ab der Stufe Notfall übernimmt der Krisenstab', 'Lehre aus jedem Vorfall'] },
  { id: 'betrieb',     seite: 'quer', thema: 'betrieb',
    punkte: ['Zugriff auf Reiter, Rollen und Vertretungen', 'Sammelmeldungen an die Administration', 'Änderungen mit Funktionsprüfung'] },
];

/**
 * Prozesse des Katalogs aus dem Thema Prozessmanagement und ihr Kasten auf
 * der Prozessseite. Jeder Prozess des Themas muss hier stehen, der Test
 * wacht darüber; sonst fielen seine Abhängigkeiten aus dem Bild.
 */
const MM_PROZESS_KASTEN = {
  'Prozesslandkarte pflegen (RMS)': 'landkarte',
  'IST-Prozess aufnehmen (RMS)':    'modelle',
  'SOLL-Konzept schreiben (RMS)':   'lebenszyklus',
  'IST-Modell nachziehen (RMS)':    'modelle',
  'POC durchführen (RMS)':          'lebenszyklus',
  'Prozesse managen (RMS)':         'lebenszyklus',
};

/**
 * Bezüge, die nicht im Katalog stehen, weil sie in den Daten liegen: an der
 * Kachel der Landkarte, als Marker im Modell, in der Verantwortungskette.
 * Gelesen wie RMS_BEZUEGE: „von“ braucht „nach“.
 */
const MM_FESTE_BEZUEGE = [
  { von: 'landkarte',     nach: 'modelle',    text: 'jede Kachel zeigt auf ihr Modell' },
  { von: 'modelle',       nach: 'regelwerke', text: 'das Modell nennt die Regelwerke, die es umsetzt' },
  { von: 'verantwortung', nach: 'landkarte',  text: 'die Kette steht an der Kachel der Konzernkarte' },
  { von: 'verantwortung', nach: 'modelle',    text: 'die Rollen kommen aus den Bahnen des Modells' },
  { von: 'lebenszyklus',  nach: 'landkarte',  text: 'das Backlog führt die Prozesse der Landkarte' },
];

/**
 * Vier Wege durch das RMS, in Worten. Zwischen zwei Schritten besteht immer
 * eine Abhängigkeit aus mmKanten(), in der einen oder anderen Richtung; der
 * Test prüft das, damit die Erklärung nicht vom Netz abweicht.
 */
const MM_KETTEN = [
  { titel: 'Vom Ablauf zur Regel, die alle kennen', schritte: ['verantwortung', 'landkarte', 'modelle', 'regelwerke', 'unterweisung'],
    text: 'Die Verantwortung hängt an der Kachel, die Kachel zeigt auf ihr Modell, das Modell nennt seine Regelwerke. Freigegeben wird ein Prozess wie ein Regelwerk. Danach bestätigen die Mitarbeitenden die Kenntnisnahme.' },
  { titel: 'Von der Regel zum Nachweis', schritte: ['governance', 'regelwerke', 'unterweisung', 'normen', 'wirksamkeit'],
    text: 'Die Governance-Struktur gibt Dokumentenart und Kategorie vor. Aus dem Normbezug der Regelwerke rechnet das RMS die Abdeckung, der Audit Report zeigt Soll und Ist der Unterweisung. Die Managementbewertung nimmt beides als Eingabe.' },
  { titel: 'Vom Prozess zum Risiko', schritte: ['landkarte', 'assets', 'risiken', 'ziele', 'wirksamkeit'],
    text: 'Assets erben den Schutzbedarf von den Prozessen. Risiken hängen an Assets, Controls und Regelwerken und werden über Maßnahmen behandelt. Die Managementbewertung bekommt Risiken, Ziele und Kennzahlen als Eingabe.' },
  { titel: 'Wenn etwas ausfällt', schritte: ['landkarte', 'notfall', 'vorfaelle', 'wirksamkeit'],
    text: 'Die Business-Impact-Analyse steht an der Kachel des Prozesses. Ab der Stufe Notfall übernimmt bei einem Vorfall der Krisenstab. Abweichungen werden über das Register Wirksamkeit korrigiert.' },
];

/** Woran sich Regelwerk und Prozess unterscheiden: Merkmal, Regelwerk, Prozess. */
const MM_VERGLEICH = [
  ['Frage',        'Was gilt?', 'Wie arbeiten wir?'],
  ['Form',         'Richtlinie, Anweisung oder Leitfaden als Dokument', 'Landkarte und Ablauf als BPMN-Modell'],
  ['Freigabe',     'Konformitätsprüfung, bei Bedarf Mitbestimmung, Freigabe durch die Geschäftsleitung', 'derselbe Weg, über ein Regelwerk je Hauptprozess'],
  ['Wer es kennt', 'Kenntnisnahme, wo nötig mit Wissenstest', 'Rollen im Ablauf, Bestätigung je Rolle und Jahr'],
  ['Geltung',      'Geltungsbereich und Zielgruppen', 'Geltungsbereich der Kachel'],
  ['Überprüfung',  'Wiedervorlage mit Datum', 'Lebenszyklus im Backlog'],
  ['Ablage',       'Dokumentbibliothek in SharePoint', 'Modelle und Landkarte in SharePoint'],
];

/* Themen ohne Register bekommen von themenampel.js keine Ampel. */
const MM_OHNE_AMPEL = ['prozesse', 'ki', 'governance', 'betrieb'];

const MM_MODUS_NAMEN = { karte: 'Landkarte', liste: 'Modelle', kette: 'Verantwortung', backlog: 'Backlog' };

let _mmWahl = '';            // gewählter Kasten
let _mmHover = '';           // Kasten unter der Maus
let _mmAlle = false;         // alle Abhängigkeiten zeigen
let _mmAmpel = null;         // { zeit, themen: taAmpel(…) }
let _mmAmpelLaeuft = false;
let _mmKantenCache = null;
/** @type {ResizeObserver|null} */
let _mmBeobachter = null;

/* ── Daten ───────────────────────────────────────────────────────────── */

function mmKasten(id) { return MM_KAESTEN.find(k => k.id === id) || null; }

function _mmThema(key) {
  return ((typeof RMS_THEMEN !== 'undefined') ? RMS_THEMEN : []).find(t => t.key === key) || null;
}

function mmTitel(k) { return k.titel || (_mmThema(k.thema) || {}).titel || k.id; }

function mmIcon(k) { return k.icon || ((typeof GK_ICON !== 'undefined' && GK_ICON[k.thema]) || '•'); }

/** Die Phase im Jahreszyklus, in den Farben von Leiste, Cockpit und Gesamtkarte. */
function mmPhase(k) {
  const t = _mmThema(k.thema);
  if (!t) return null;
  const ph = ((typeof GK_PHASEN !== 'undefined') ? GK_PHASEN : []).find(p => p.key === t.phase);
  return ph ? { key: ph.key, titel: ph.titel, farbe: ph.farbe } : { key: t.phase, titel: t.phase, farbe: '#424241' };
}

function _mmKurz(name) {
  return (typeof rmsKurzname === 'function') ? rmsKurzname(name) : String(name || '').replace(/\s*\(RMS\)\s*$/, '').trim();
}

/** Der Kasten, in dem ein Prozess des Katalogs steht, oder ''. */
function mmKastenVonProzess(name) {
  if (MM_PROZESS_KASTEN[name]) return MM_PROZESS_KASTEN[name];
  const t = (typeof rmsThemaVon === 'function') ? rmsThemaVon(name) : null;
  if (!t || t.key === 'prozesse') return '';
  return mmKasten(t.key) ? t.key : '';
}

/**
 * Alle Abhängigkeiten zwischen den Kästen: „von“ braucht „nach“. Ein Paar
 * steht einmal, mit allen Gründen. Bezüge innerhalb eines Kastens fallen weg.
 * @returns {Array<{von:string, nach:string, texte:string[]}>}
 */
function mmKanten() {
  /** @type {Map<string, {von:string, nach:string, texte:string[]}>} */
  const m = new Map();
  const dazu = (von, nach, text) => {
    if (!von || !nach || von === nach) return;
    const key = von + '>' + nach;
    const e = m.get(key) || { von, nach, texte: [] };
    if (text && !e.texte.includes(text)) e.texte.push(text);
    m.set(key, e);
  };
  ((typeof RMS_BEZUEGE !== 'undefined') ? RMS_BEZUEGE : []).forEach(b =>
    dazu(mmKastenVonProzess(b.von), mmKastenVonProzess(b.nach), b.text));
  ((typeof RMS_PROZESSE !== 'undefined') ? RMS_PROZESSE : []).forEach(p => {
    if (p.gesamt || typeof rmsKinder !== 'function') return;
    const von = mmKastenVonProzess(p.name), k = rmsKinder(p);
    k.aufrufe.forEach(n => dazu(von, mmKastenVonProzess(n), `bindet „${_mmKurz(n)}“ ein`));
    k.unter.forEach(n => dazu(von, mmKastenVonProzess(n), `Unterprozess „${_mmKurz(n)}“`));
    k.neben.forEach(n => dazu(von, mmKastenVonProzess(n), `Nebenprozess „${_mmKurz(n)}“`));
  });
  MM_FESTE_BEZUEGE.forEach(b => dazu(b.von, b.nach, b.text));
  return [...m.values()];
}

function _mmK() { return _mmKantenCache || (_mmKantenCache = mmKanten()); }

/** Wovon ein Kasten abhängt und was auf ihm aufbaut. */
function mmNachbarn(id, kanten) {
  const k = kanten || _mmK();
  return {
    braucht: k.filter(e => e.von === id).map(e => ({ id: e.nach, texte: e.texte })),
    gebrauchtVon: k.filter(e => e.nach === id).map(e => ({ id: e.von, texte: e.texte })),
  };
}

/** Wohin „Öffnen“ führt, oder null, wenn kein Reiter des Themas lesbar ist. */
function mmZiel(k) {
  if (k.modus) return { art: 'modus', ziel: k.modus, name: MM_MODUS_NAMEN[k.modus] || k.modus };
  const t = _mmThema(k.thema);
  const darf = (v) => typeof canReadTab !== 'function' || canReadTab(v);
  const v = ((t && t.reiter) || []).find(darf);
  if (!v) return null;
  const name = (typeof _gkReiterName === 'function') ? _gkReiterName(v)
    : ((typeof PAGE_TITLES !== 'undefined' && PAGE_TITLES[v]) || v);
  return { art: 'reiter', ziel: v, name };
}

function _mmLkDa() {
  return typeof _lkDaten !== 'undefined' && !!_lkDaten && typeof lkWerkeMitKarte === 'function' && typeof lkAlleKacheln === 'function';
}

/** Eine Zahl aus den Daten für die Kästen, die eine haben. */
function _mmZahl(id) {
  const mz = (n, eins, mehr) => `${n} ${n === 1 ? eins : mehr}`;
  if (id === 'regelwerke') {
    const pols = (typeof berichtsPolicies === 'function') ? berichtsPolicies()
      : ((typeof State !== 'undefined' && State.policies) || []);
    const n = pols.filter(p => p.status === 'Veröffentlicht' && p.typ !== 'Konzept').length;
    return n ? `${n} veröffentlicht` : '';
  }
  if (id === 'landkarte' && _mmLkDa()) {
    return `${mz(lkWerkeMitKarte().length, 'Karte', 'Karten')}, ${mz(lkAlleKacheln().length, 'Prozess', 'Prozesse')}`;
  }
  if (id === 'modelle' && typeof _processes !== 'undefined' && Array.isArray(_processes)) {
    return mz(_processes.length, 'Modell', 'Modelle');
  }
  return '';
}

/** Die Lücken, die ohne die Modelle zu öffnen feststehen (aus vkLuecken). */
function _mmLuecken() {
  if (!_mmLkDa() || typeof vkLuecken !== 'function' || !lkAlleKacheln().length) return null;
  const l = vkLuecken();
  return { ohneModell: l.ohneModell.length, ohneGeltung: l.ohneGeltung.length, ohneVerantwortlich: l.ohneVerantwortlich.length };
}

/* ── Zeichnen ────────────────────────────────────────────────────────── */

function _mmAmpelHtml(key, max) {
  if (typeof taLaden !== 'function') return '';
  if (!_mmAmpel) return '<span class="gk-ampel gk-ampel-laedt">Lage wird gelesen …</span>';
  const a = _mmAmpel.themen[key];
  if (!a) return '';
  if (!a.punkte.length) return '<span class="gk-ampel gk-ampel-gruen">● nichts offen</span>';
  const m = Math.max(1, max || 2), rest = a.punkte.length - m;
  return a.punkte.slice(0, m).map(p => `<span class="gk-ampel gk-ampel-${esc(p.stufe)}">● ${esc(p.text)}</span>`).join('')
    + (rest > 0 ? `<span class="gk-ampel gk-ampel-mehr">und ${rest} weitere${rest === 1 ? 'r Punkt' : ' Punkte'}</span>` : '');
}

function _mmStandHtml(k) {
  const z = _mmZahl(k.id);
  return (z ? `<span class="mm-zahl">${esc(z)}</span>` : '')
    + (MM_OHNE_AMPEL.includes(k.thema) ? '' : _mmAmpelHtml(k.thema, 2));
}

function _mmKastenHtml(k, lage) {
  const ph = mmPhase(k), an = _mmWahl === k.id;
  return `<div class="mm-kasten mm-kasten-${k.seite}${an ? ' mm-gewaehlt' : ''}" data-mm-kasten="${esc(k.id)}" data-mm-lage="${lage}"
      role="button" tabindex="0" aria-pressed="${an}" onclick="mmWahl(${jsArg(k.id)})" onkeydown="mmTaste(event, ${jsArg(k.id)})"
      onmouseenter="mmHover(${jsArg(k.id)})" onmouseleave="mmHover('')">
    <div class="mm-kasten-kopf"><span class="mm-icon" aria-hidden="true">${mmIcon(k)}</span><b>${esc(mmTitel(k))}</b>${
      ph ? `<span class="mm-phase" style="--mm-phase:${esc(ph.farbe)}" title="Phase im Jahreszyklus">${esc(ph.titel)}</span>` : ''}</div>
    <ul>${k.punkte.map(p => `<li>${esc(p)}</li>`).join('')}</ul>
    <div class="mm-stand" data-mm-stand="${esc(k.id)}">${_mmStandHtml(k)}</div>
  </div>`;
}

function _mmAstHtml(s) {
  const a = MM_SEITEN[s];
  return `<div class="mm-knoten mm-knoten-${s}" data-mm-knoten="${s}"><b>${esc(a.titel)}</b><span>${esc(a.unter)}</span></div>`;
}

function _mmVergleichHtml() {
  return `<div class="mm-info-titel">Woran sich Regelwerk und Prozess unterscheiden</div>
    <table class="mm-vergleich">
      <thead><tr><th>Merkmal</th><th class="mm-th-regelwerk">Regelwerk</th><th class="mm-th-prozess">Prozess</th></tr></thead>
      <tbody>${MM_VERGLEICH.map(([a, b, c]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td><td>${esc(c)}</td></tr>`).join('')}</tbody>
    </table>
    <p class="mm-hinweis">Ein Klick auf einen Kasten zeigt hier, wovon er abhängt und was auf ihm aufbaut.</p>`;
}

function _mmBezuegeHtml(eintraege) {
  if (!eintraege.length) return '<p class="mm-hinweis">keine</p>';
  return `<ul class="mm-bezuege">${eintraege.map(e => {
    const z = mmKasten(e.id);
    return z ? `<li><button class="mm-chip mm-chip-${z.seite}" onclick="mmWahl(${jsArg(e.id)})">${mmIcon(z)} ${esc(mmTitel(z))}</button>
      <span>${esc(e.texte.join('; '))}</span></li>` : '';
  }).join('')}</ul>`;
}

/** Der Platz über der Achse: der Vergleich oder, wenn ein Kasten gewählt ist, seine Abhängigkeiten. */
function _mmInfoHtml() {
  const k = _mmWahl ? mmKasten(_mmWahl) : null;
  if (!k) return _mmVergleichHtml();
  const n = mmNachbarn(k.id), z = mmZiel(k), ph = mmPhase(k);
  return `<div class="mm-info-kopf"><span class="mm-icon" aria-hidden="true">${mmIcon(k)}</span><b>${esc(mmTitel(k))}</b>
      <span class="mm-info-seite">${esc(MM_SEITEN[k.seite].titel)}${ph ? ' · ' + esc(ph.titel) : ''}</span>
      <button class="btn btn-ghost btn-sm mm-info-zu" onclick="mmWahl('')" title="Auswahl aufheben">✕</button></div>
    <div class="mm-info-raster">
      <div><h4>Hängt ab von</h4>${_mmBezuegeHtml(n.braucht)}</div>
      <div><h4>Darauf baut auf</h4>${_mmBezuegeHtml(n.gebrauchtVon)}</div>
    </div>
    ${MM_OHNE_AMPEL.includes(k.thema) ? '' : `<div class="mm-info-lage" data-mm-stand-info="${esc(k.id)}">${_mmAmpelHtml(k.thema, 6)}</div>`}
    <div class="mm-info-fuss">${z
      ? `<button class="btn btn-primary btn-sm" onclick="mmOeffnen(${jsArg(k.id)})">Öffnen: ${esc(z.name)} →</button>`
      : '<span class="mm-hinweis">Für diesen Teil fehlt Ihnen der Zugriff.</span>'}</div>`;
}

function _mmLageHtml() {
  let ampel = '';
  if (typeof taLaden === 'function') {
    if (!_mmAmpel) ampel = '<p class="mm-lage-zeile gk-ampel-laedt">Die Lage wird gelesen …</p>';
    else {
      const themen = ((typeof RMS_THEMEN !== 'undefined') ? RMS_THEMEN : []).filter(t => _mmAmpel.themen[t.key] && mmKasten(t.key));
      const je = (stufe) => themen.filter(t => _mmAmpel.themen[t.key].stufe === stufe);
      const zeile = (stufe, wort, l) => l.length ? `<p class="mm-lage-zeile"><span class="gk-ampel-${stufe}">●</span> ${wort}: ${
        l.map(t => `<button class="mm-lage-link" onclick="mmWahl(${jsArg(t.key)})">${esc(t.titel)}</button>`).join(', ')}</p>` : '';
      const gruen = je('gruen').length;
      ampel = themen.length
        ? zeile('rot', 'Rot', je('rot')) + zeile('gelb', 'Gelb', je('gelb'))
          + (gruen ? `<p class="mm-lage-zeile"><span class="gk-ampel-gruen">●</span> ${gruen} ${gruen === 1 ? 'Thema' : 'Themen'} ohne offene Punkte</p>` : '')
        : '<p class="mm-lage-zeile">Für Ihre Reiter liegt keine Ampel vor.</p>';
    }
  }
  const l = _mmLuecken();
  const luecken = l ? `<p class="mm-lage-zeile">Prozesse ohne Modell: <b>${l.ohneModell}</b>, ohne Geltungsbereich: <b>${
    l.ohneGeltung}</b>, ohne Verantwortliche: <b>${l.ohneVerantwortlich}</b></p>
    <button class="btn btn-ghost btn-sm" onclick="vkSetAnsicht('baum')">Alle Lücken in der Übersicht →</button>` : '';
  return `<div class="mm-lage-titel">Lage heute</div>${ampel}${luecken}`;
}

function _mmKetteHtml(c) {
  const schritte = c.schritte.map(id => {
    const k = mmKasten(id);
    return k ? `<button class="mm-chip mm-chip-${k.seite}" onclick="mmWahl(${jsArg(id)})">${mmIcon(k)} ${esc(mmTitel(k))}</button>` : '';
  }).join('<span class="mm-pfeil" aria-hidden="true">→</span>');
  return `<div class="mm-kette"><h4>${esc(c.titel)}</h4><div class="mm-kette-schritte">${schritte}</div><p>${esc(c.text)}</p></div>`;
}

/** Die ganze Mindmap als HTML. Rein bis auf den Zustand oben; die Linien zeichnet _mmLinien. */
function mmHtml() {
  const seite = (s) => MM_KAESTEN.filter(k => k.seite === s);
  return `<div class="mm" id="mm">
    <div class="mm-kopf">
      <div class="mm-kopf-text">
        <h2 class="mm-titel">Mindmap RMS: Regelwerke, Prozesse und was beide trägt</h2>
        <p class="mm-intro">${MM_EINLEITUNG}</p>
      </div>
      <aside class="mm-lage" id="mm-lage" aria-live="polite">${_mmLageHtml()}</aside>
    </div>
    <div class="mm-buehne${_mmAlle ? ' mm-alle' : ''}" id="mm-buehne">
      <svg class="mm-linien" id="mm-linien" aria-hidden="true"></svg>
      <div class="mm-spalte mm-spalte-links">${seite('regelwerk').map(k => _mmKastenHtml(k, 'links')).join('')}</div>
      <div class="mm-mitte">
        <div class="mm-info" id="mm-info">${_mmInfoHtml()}</div>
        <div class="mm-achse">
          ${_mmAstHtml('regelwerk')}
          <div class="mm-knoten mm-knoten-rms" data-mm-knoten="rms"><b>RMS</b><span>Richtlinienmanagementsystem</span></div>
          ${_mmAstHtml('prozess')}
        </div>
      </div>
      <div class="mm-spalte mm-spalte-rechts">${seite('prozess').map(k => _mmKastenHtml(k, 'rechts')).join('')}</div>
      <div class="mm-quer">
        ${_mmAstHtml('quer')}
        <div class="mm-quer-raster">${seite('quer').map(k => _mmKastenHtml(k, 'quer')).join('')}</div>
      </div>
    </div>
    <section class="mm-ketten">
      <h3>Abhängigkeiten im Gesamtbild: vier Wege durch das RMS</h3>
      <div class="mm-ketten-raster">${MM_KETTEN.map(_mmKetteHtml).join('')}</div>
    </section>
    <div class="mm-legende">
      <span><i class="mm-l mm-l-regelwerk"></i>Regelwerke</span><span><i class="mm-l mm-l-prozess"></i>Prozesse</span>
      <span><i class="mm-l mm-l-quer"></i>Querschnitt</span><span><i class="mm-l mm-l-abh"></i>Abhängigkeit, der Pfeil zeigt auf das, was gebraucht wird</span>
      <span>Die Phase im Kasten ist dieselbe wie in Leiste, Cockpit und Gesamtkarte.</span>
    </div>
  </div>`;
}

/** Die Ansicht in den Reiter zeichnen (aus initVerknuepfungen und renderVerknuepfungen). */
function mmZeichnen(mount) {
  const m = mount || document.getElementById('prozesse-mount');
  if (!m) return;
  const leiste = (typeof prozessModusLeiste === 'function') ? prozessModusLeiste('netz') : '';
  if (typeof RMS_THEMEN === 'undefined') {
    m.innerHTML = `${leiste}<div class="col-warning" style="display:block">Der Katalog der RMS-Prozesse ist nicht geladen.</div>`;
    return;
  }
  if (_mmWahl && !mmKasten(_mmWahl)) _mmWahl = '';
  m.innerHTML = `${leiste}
    <div class="view-toolbar">
      ${(typeof _vkAnsichtLeiste === 'function') ? _vkAnsichtLeiste() : ''}
      <div class="toolbar-spacer"></div>
      <button class="btn btn-sm ${_mmAlle ? 'btn-primary' : 'btn-ghost'}" id="mm-alle" onclick="mmAlleUmschalten()"
        title="Alle Abhängigkeiten zwischen den Kästen auf einmal zeigen">↔ Alle Abhängigkeiten</button>
    </div>
    ${mmHtml()}`;
  _mmBeobachten();
  _mmLinienBald();
  _mmDatenHolen();
}

function _mmImBild() { return !!(typeof document !== 'undefined' && document.getElementById('mm')); }

/** Landkarte und Ampel nachladen; was schon steht, bleibt stehen. */
function _mmDatenHolen() {
  if (typeof lkDatenLaden === 'function' && !_mmLkDa()) {
    Promise.resolve().then(() => lkDatenLaden()).then(() => { if (_mmImBild()) _mmStandZeigen(); }).catch(() => {});
  }
  if (typeof taLaden !== 'function' || typeof taAmpel !== 'function') return;
  const gueltig = (typeof TA_GUELTIG_MS === 'number') ? TA_GUELTIG_MS : 300000;
  // Hat die Gesamtkarte die Lage gerade gelesen, gilt sie auch hier.
  if (typeof _gkAmpel !== 'undefined' && _gkAmpel && Date.now() - _gkAmpel.zeit < gueltig
    && (!_mmAmpel || _gkAmpel.zeit > _mmAmpel.zeit)) { _mmAmpel = _gkAmpel; _mmStandZeigen(); return; }
  if (_mmAmpelLaeuft || (_mmAmpel && Date.now() - _mmAmpel.zeit < gueltig)) return;
  _mmAmpelLaeuft = true;
  Promise.resolve().then(() => taLaden())
    .then(z => { _mmAmpel = { zeit: Date.now(), themen: taAmpel(z) }; })
    .catch(() => { _mmAmpel = { zeit: Date.now(), themen: {} }; })
    .then(() => { _mmAmpelLaeuft = false; if (_mmImBild()) _mmStandZeigen(); });
}

/** Zahlen, Ampeln und Lage neu schreiben, ohne die Mindmap neu aufzubauen. */
function _mmStandZeigen() {
  if (!_mmImBild()) return;
  document.querySelectorAll('[data-mm-stand]').forEach(el => {
    const k = mmKasten(String(/** @type {HTMLElement} */ (el).dataset.mmStand || ''));
    if (k) el.innerHTML = _mmStandHtml(k);
  });
  const info = document.querySelector('[data-mm-stand-info]');
  if (info) info.innerHTML = _mmAmpelHtml((mmKasten(_mmWahl) || {}).thema, 6);
  const lage = document.getElementById('mm-lage');
  if (lage) lage.innerHTML = _mmLageHtml();
  _mmLinienBald();
}

/* ── Bedienen ────────────────────────────────────────────────────────── */

function mmWahl(id) {
  _mmWahl = (id && id !== _mmWahl && mmKasten(id)) ? id : '';
  const info = document.getElementById('mm-info');
  if (info) info.innerHTML = _mmInfoHtml();
  document.querySelectorAll('[data-mm-kasten]').forEach(el => {
    const an = /** @type {HTMLElement} */ (el).dataset.mmKasten === _mmWahl;
    el.classList.toggle('mm-gewaehlt', an);
    el.setAttribute('aria-pressed', String(an));
  });
  _mmLinienBald();
}

function mmHover(id) { _mmHover = id || ''; _mmLinienBald(); }

function mmTaste(ev, id) {
  if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); mmWahl(id); }
  if (ev.key === 'Escape') { ev.preventDefault(); mmWahl(''); }
}

function mmAlleUmschalten() {
  _mmAlle = !_mmAlle;
  const b = document.getElementById('mm-alle');
  if (b) { b.classList.toggle('btn-primary', _mmAlle); b.classList.toggle('btn-ghost', !_mmAlle); }
  const buehne = document.getElementById('mm-buehne');
  if (buehne) buehne.classList.toggle('mm-alle', _mmAlle);
  _mmLinienBald();
}

function mmOeffnen(id) {
  const k = mmKasten(id);
  if (!k) return;
  const z = mmZiel(k);
  if (!z) { if (typeof toast === 'function') toast('Für diesen Teil fehlt Ihnen der Zugriff.', 'error'); return; }
  if (z.art === 'modus') { if (typeof setProzessModus === 'function') setProzessModus(z.ziel); return; }
  if (typeof gkReiterOeffnen === 'function') gkReiterOeffnen(z.ziel);
  else if (typeof switchView === 'function') switchView(z.ziel);
}

/* ── Linien ──────────────────────────────────────────────────────────── */

let _mmLinienGeplant = false;
function _mmLinienBald() {
  if (_mmLinienGeplant || typeof requestAnimationFrame !== 'function') return;
  _mmLinienGeplant = true;
  requestAnimationFrame(() => { _mmLinienGeplant = false; _mmLinien(); });
}

function _mmBeobachten() {
  if (_mmBeobachter) { _mmBeobachter.disconnect(); _mmBeobachter = null; }
  const b = document.getElementById('mm-buehne');
  if (!b || typeof ResizeObserver !== 'function') return;
  _mmBeobachter = new ResizeObserver(() => _mmLinienBald());
  _mmBeobachter.observe(b);
}

/**
 * Eine Abhängigkeit als Kurve zwischen zwei Rechtecken. Liegen beide in
 * derselben Seitenspalte, läuft die Kurve in einem Bogen neben der Spalte,
 * sonst von Kante zu Kante. Rein, damit der Test sie rechnen kann.
 * @param {{l:number,r:number,t:number,b:number,lage:string}} a
 * @param {{l:number,r:number,t:number,b:number,lage:string}} z
 */
function mmKurve(a, z) {
  const my = (q) => (q.t + q.b) / 2, mx = (q) => (q.l + q.r) / 2;
  if ((a.lage === 'links' || a.lage === 'rechts') && a.lage === z.lage) {
    const rechts = a.lage === 'links';
    const x1 = rechts ? a.r : a.l, x2 = rechts ? z.r : z.l, bogen = (rechts ? 1 : -1) * Math.max(36, Math.abs(my(z) - my(a)) / 3);
    return `M${x1} ${my(a)} C${x1 + bogen} ${my(a)} ${x2 + bogen} ${my(z)} ${x2} ${my(z)}`;
  }
  if (z.l > a.r || z.r < a.l) {
    const vor = z.l > a.r, x1 = vor ? a.r : a.l, x2 = vor ? z.l : z.r;
    const d = Math.max(40, Math.abs(x2 - x1) / 2) * (vor ? 1 : -1);
    return `M${x1} ${my(a)} C${x1 + d} ${my(a)} ${x2 - d} ${my(z)} ${x2} ${my(z)}`;
  }
  const unten = my(z) > my(a), y1 = unten ? a.b : a.t, y2 = unten ? z.t : z.b;
  const d = Math.max(30, Math.abs(y2 - y1) / 2) * (unten ? 1 : -1);
  return `M${mx(a)} ${y1} C${mx(a)} ${y1 + d} ${mx(z)} ${y2 - d} ${mx(z)} ${y2}`;
}

/** Ein Ast vom Kasten zu seinem Knoten, waagerecht ein- und auslaufend. */
function _mmAst(x1, y1, x2, y2) {
  const m = (x1 + x2) / 2;
  return `M${x1} ${y1} C${m} ${y1} ${m} ${y2} ${x2} ${y2}`;
}

function _mmLinien() {
  const buehne = document.getElementById('mm-buehne');
  const svg = document.getElementById('mm-linien');
  if (!buehne || !svg) return;
  // Schmal stehen die Kästen untereinander, dann gibt es keine Linien.
  if (getComputedStyle(svg).display === 'none') { svg.innerHTML = ''; return; }
  const r0 = buehne.getBoundingClientRect();
  const lage = (el) => {
    const r = el.getBoundingClientRect();
    return { l: r.left - r0.left, r: r.right - r0.left, t: r.top - r0.top, b: r.bottom - r0.top,
      lage: String(/** @type {HTMLElement} */ (el).dataset.mmLage || '') };
  };
  const kaesten = new Map();
  buehne.querySelectorAll('[data-mm-kasten]').forEach(el => kaesten.set(/** @type {HTMLElement} */ (el).dataset.mmKasten, lage(el)));
  const knoten = {};
  buehne.querySelectorAll('[data-mm-knoten]').forEach(el => { knoten[/** @type {HTMLElement} */ (el).dataset.mmKnoten] = lage(el); });
  const my = (q) => (q.t + q.b) / 2, mx = (q) => (q.l + q.r) / 2;
  const w = buehne.scrollWidth, h = buehne.scrollHeight;
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.setAttribute('width', String(w));
  svg.setAttribute('height', String(h));

  const pfade = [];
  const rw = knoten.regelwerk, pz = knoten.prozess, qu = knoten.quer, rms = knoten.rms;
  // Der Querschnitt steht in Reihen; Äste gehen nur zur ersten, sonst sähe ein
  // Ast zwischen zwei Reihen aus wie eine Abhängigkeit.
  const querOben = Math.min(...[...kaesten.values()].filter(q => q.lage === 'quer').map(q => q.t));
  MM_KAESTEN.forEach(k => {
    const q = kaesten.get(k.id);
    if (!q) return;
    if (q.lage === 'links' && rw) pfade.push(`<path class="mm-ast mm-ast-regelwerk" d="${_mmAst(q.r, my(q), rw.l, my(rw))}"/>`);
    if (q.lage === 'rechts' && pz) pfade.push(`<path class="mm-ast mm-ast-prozess" d="${_mmAst(q.l, my(q), pz.r, my(pz))}"/>`);
    if (q.lage === 'quer' && qu && q.t - querOben < 8) {
      const y = (qu.b + q.t) / 2;
      pfade.push(`<path class="mm-ast mm-ast-quer" d="M${mx(qu)} ${qu.b} C${mx(qu)} ${y} ${mx(q)} ${y} ${mx(q)} ${q.t}"/>`);
    }
  });
  if (rms && rw) pfade.push(`<path class="mm-ast mm-ast-regelwerk" d="M${rw.r} ${my(rw)} L${rms.l} ${my(rms)}"/>`);
  if (rms && pz) pfade.push(`<path class="mm-ast mm-ast-prozess" d="M${rms.r} ${my(rms)} L${pz.l} ${my(pz)}"/>`);
  if (rms && qu) {
    const y = (rms.b + qu.t) / 2;
    pfade.push(`<path class="mm-ast mm-ast-quer" d="M${mx(rms)} ${rms.b} C${mx(rms)} ${y} ${mx(qu)} ${y} ${mx(qu)} ${qu.t}"/>`);
  }

  // Abhängigkeiten: die des gewählten oder überfahrenen Kastens kräftig, auf Wunsch alle zart.
  const aktiv = _mmHover || _mmWahl;
  const nah = new Set();
  _mmK().forEach(e => {
    const a = kaesten.get(e.von), z = kaesten.get(e.nach);
    if (!a || !z) return;
    const dabei = !!aktiv && (e.von === aktiv || e.nach === aktiv);
    if (dabei) { nah.add(e.von); nah.add(e.nach); }
    if (!dabei && !_mmAlle) return;
    const titel = `${mmTitel(mmKasten(e.von))} braucht ${mmTitel(mmKasten(e.nach))}: ${e.texte.join('; ')}`;
    pfade.push(`<path class="mm-abh${dabei ? ' mm-abh-aktiv' : ''}" d="${mmKurve(a, z)}" marker-end="url(#mm-spitze${dabei ? '-aktiv' : ''})"><title>${esc(titel)}</title></path>`);
  });
  svg.innerHTML = `<defs>
      <marker id="mm-spitze" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" class="mm-spitze"/></marker>
      <marker id="mm-spitze-aktiv" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" class="mm-spitze-aktiv"/></marker>
    </defs>${pfade.join('')}`;
  buehne.classList.toggle('mm-fokus', !!aktiv);
  buehne.querySelectorAll('[data-mm-kasten]').forEach(el => {
    const id = /** @type {HTMLElement} */ (el).dataset.mmKasten;
    el.classList.toggle('mm-nah', !!aktiv && nah.has(id));
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { MM_KAESTEN, MM_KETTEN, MM_PROZESS_KASTEN, MM_FESTE_BEZUEGE, MM_VERGLEICH,
    mmKanten, mmNachbarn, mmKastenVonProzess, mmKurve, mmHtml, mmZiel, mmTitel };
}
