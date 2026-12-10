'use strict';

/**
 * Vorstellung der Prozesse: Folien aus den Daten des RMS (Reiter „Prozesse")
 * ===========================================================================
 * Für Gespräche mit Geschäftsführung und Führungskreis, im selben Rahmen wie
 * die Vorstellung im Notfall-Reiter (folien.js). Gerechnet wird aus Landkarte,
 * Backlog und Verantwortung, damit die Folien nicht veralten: Stand der
 * Prozesse, Standardisierung je Kette mit Beurteilung, was in Betrieb ist,
 * Beispiele mit den fünf Fragen und was noch fehlt.
 *
 * Was nicht im RMS steht (Mengen aus den Anwendungen, nächste Schritte, die
 * Auswahl der Beispiele), steht an der Konzern-Landkarte unter
 * `prozessVorstellung` und bekommt den Verlauf der Landkarte. Im Code steht
 * kein Name und kein Firmentext. Was nicht erfasst ist, erscheint als „offen".
 */

/** Angaben, die nicht aus den Registern kommen. */
const PVS_FELDER = [
  { key: 'titel',   label: 'Titel der ersten Folie', typ: 'zeile', platzhalter: 'Prozesse in der Gruppe' },
  { key: 'laeuft',  label: 'Was schon läuft: Mengen aus den Anwendungen, mit Stand (eine Zeile je Punkt)', typ: 'text' },
  { key: 'schritte', label: 'Nächste Schritte (eine Zeile je Schritt)', typ: 'text' },
];
const PVS_BEISPIELE_MAX = 3;

function _pvsEsc(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
const _pvsOffen = '<span class="vs-offen">offen</span>';
const _pvsWert = (s) => (String(s || '').trim() ? _pvsEsc(s) : _pvsOffen);
const _pvsListe = (l) => ((l || []).length ? l.map(_pvsEsc).join(', ') : _pvsOffen);

/** Die gespeicherten Angaben, vollständig. */
function pvsAngaben(roh) {
  const r = (roh && typeof roh === 'object') ? roh : {};
  const o = {};
  PVS_FELDER.forEach(f => { o[f.key] = String(r[f.key] || '').trim(); });
  o.beispiele = (Array.isArray(r.beispiele) ? r.beispiele : []).map(String).filter(Boolean).slice(0, PVS_BEISPIELE_MAX);
  return o;
}

/** Text mit einer Angabe je Zeile → Zeilen, ohne Aufzählungszeichen und Nummern. */
function pvsZeilen(text) {
  return String(text || '').split('\n').map(z => z.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, '').trim()).filter(Boolean);
}

/** Kennung eines Backlog-Eintrags für die Auswahl der Beispiele. */
function pvsSchluessel(e) {
  return e.art === 'modell' ? 'm:' + e.kachel.id : `k:${e.werk}:${e.kachel.id}`;
}

function _pvsFolie(key, inhalt, fuss) {
  return { key, html: `<section class="vs-folie vs-${key}" data-folie="${key}">${inhalt}${fuss ? `<p class="vs-fuss">${fuss}</p>` : ''}</section>` };
}

/**
 * Die Folien. `d` enthält nur Daten, keine Oberfläche:
 * { titel, datum, zahlen:{gesamt,ausgerollt,inArbeit,mitEigner,standardEntschieden,misch,stellen,besetzt},
 *   stufen:[{label,text}], ketten:[{name,eigner,standard,beurteilung}], laeuft:[{name,werke:[]}],
 *   laeuftText:[], beispiele:[{name,werke,phase,eigner,ablauf,regeln,systeme,wirksam,standard,beurteilung,modellId,modellName}],
 *   luecken:[], schritte:[] }
 */
function pvsFolien(d) {
  const z = d.zahlen || {};
  const folien = [];
  const karte = (zahl, text, warn) => `<div class="vs-karte${warn ? ' vs-warn' : ''}"><p class="vs-zahl">${zahl}</p><p>${text}</p></div>`;

  folien.push(_pvsFolie('titel',
    `<h1>${_pvsEsc(d.titel || 'Prozesse in der Gruppe')}</h1><div class="vs-linie"></div>
     <p class="vs-unter">Stand ${_pvsEsc(d.datum)}, aus den Daten des RMS</p>`));

  folien.push(_pvsFolie('fragen',
    `<h2>Was zu jedem Prozess gehört</h2>
     <table class="vs-tabelle">
       <tr><td class="vs-frage">Wer ist verantwortlich?</td><td>Prozesseigner im Konzern, Verantwortliche je Werk</td></tr>
       <tr><td class="vs-frage">Welcher Ablauf, wo beschrieben?</td><td>Kachel in der Landkarte mit BPMN-Modell</td></tr>
       <tr><td class="vs-frage">Welche Regeln gelten?</td><td>Verknüpfte, freigegebene Regelwerke</td></tr>
       <tr><td class="vs-frage">Welche Systeme und Aufzeichnungen?</td><td>Assets mit Eigentümer</td></tr>
       <tr><td class="vs-frage">Wie wirksam ist der Prozess?</td><td>Kennzahlen, Reifegrad und Überprüfung</td></tr>
     </table>`,
    'Diese Fragen stellt jedes Audit. Das RMS beantwortet sie je Prozess an einer Stelle.'));

  folien.push(_pvsFolie('stand',
    `<h2>Wo wir stehen</h2>
     <div class="vs-karten">
       ${karte(z.gesamt || 0, 'Prozesse im RMS')}
       ${karte(z.ausgerollt || 0, 'davon in Betrieb')}
       ${karte(`${z.mitEigner || 0}/${z.gesamt || 0}`, 'mit Prozesseigner', (z.mitEigner || 0) < (z.gesamt || 0))}
       ${karte(`${z.standardEntschieden || 0}/${z.gesamt || 0}`, `Standardisierung beurteilt${z.misch ? `, ${z.misch} davon Mischform` : ''}`, (z.standardEntschieden || 0) < (z.gesamt || 0))}
     </div>
     ${z.stellen ? `<p class="vs-satz">In der Verantwortung sind ${z.besetzt || 0} von ${z.stellen} Stellen besetzt.</p>` : ''}`,
    'Aus Backlog und Verantwortung'));

  folien.push(_pvsFolie('standard',
    `<h2>Standardisierung: meist eine Mischform</h2>
     <div class="vs-karten">${(d.stufen || []).map(s => `<div class="vs-karte"><h3>${_pvsEsc(s.label)}</h3><p>${_pvsEsc(s.text)}</p></div>`).join('')}</div>
     <p class="vs-satz">Übergreifende Prozesse haben fast immer Teile aus allen drei Stufen. Je Prozess entscheidet das Prozess-Board sieben Bausteine einzeln: gleich, Rahmen oder je Werk. Daraus ergibt sich die Stufe.</p>
     <p class="vs-klein">Bausteine: ${_pvsEsc((typeof PZ_BAUSTEINE !== 'undefined' ? PZ_BAUSTEINE : []).map(b => b.label).join(', ') || 'Ergebnis, Schnittstellen, Kennzahlen, Regeln, Rollen, Ablauf, Werkzeug')}</p>`,
    'Im RMS je Prozess: sieben Bausteine einstufen und kurz begründen'));

  // Eingeschätzte Prozesse als Balken, je Stufe ihr Anteil. Ohne Einschätzung keine Folie.
  const anteile = d.anteile || [];
  if (anteile.length) {
    const zeigen = anteile.slice(0, 5);
    // Mit Bausteinen: Breite nach Anzahl, Aufschrift „4 gleich“; ältere Schätzungen in Prozent
    const balken = (a) => PVS_STUFEN.filter(s => a.anteile[s.key]).map(s =>
      `<span class="vs-b-${s.key}" style="width:${Number(a.anteile[s.key])}%" title="${_pvsEsc(s.label)}">${a.zaehl ? `${Number(a.zaehl[s.key])} ${_pvsEsc(s.kurz)}` : `${Number(a.anteile[s.key])} %`}</span>`).join('');
    folien.push(_pvsFolie('anteile',
      `<h2>Standardisierung je Prozess</h2>
       <div class="vs-inhalt">
       <p class="vs-legende">${PVS_STUFEN.map(s => `<span class="vs-b-${s.key}">${_pvsEsc(s.label)}</span>`).join('')}</p>
       ${zeigen.map(a => `<div class="vs-anteil"><p class="vs-frage">${_pvsEsc(a.name)}${(a.werke || []).length ? ` <span class="vs-klein">${_pvsEsc(a.werke.join(', '))}</span>` : ''}</p>
         <div class="vs-balken">${balken(a)}</div>${a.beurteilung ? `<p class="vs-klein">${_pvsEsc(a.beurteilung)}</p>` : ''}</div>`).join('')}
       ${anteile.length > zeigen.length ? `<p class="vs-klein">und ${anteile.length - zeigen.length} weitere eingestufte Prozesse</p>` : ''}
       </div>`,
      `Aus den sieben Bausteinen je Prozess im RMS. ${d.zahlen && d.zahlen.gesamt ? `${anteile.length} von ${d.zahlen.gesamt} Prozessen sind eingestuft.` : ''}`));
  }

  // Verantwortung je Kette: wie viele eine verantwortliche Person haben, und welche noch nicht.
  const ketten = d.ketten || [];
  if (ketten.length) {
    const ohne = ketten.filter(k => !k.eigner);
    folien.push(_pvsFolie('ketten',
      `<h2>Verantwortung je Prozesskette</h2>
       <div class="vs-karten">
         ${karte(`${ketten.length - ohne.length}/${ketten.length}`, 'Ketten mit verantwortlicher Person in der Holding', ohne.length > 0)}
       </div>
       ${ohne.length
         ? `<div class="vs-inhalt"><p class="vs-satz">Noch ohne verantwortliche Person:</p><ul class="vs-spalten">${ohne.map(k => `<li>${_pvsEsc(k.name)}</li>`).join('')}</ul></div>`
         : '<p class="vs-satz">Jede Kette hat eine verantwortliche Person.</p>'}`,
      'Aus der Konzern-Landkarte'));
  }

  // Vier Ebenen je Kette: wo etwas steht und wo noch nicht. Ohne Ketten mit Schritten keine Folie.
  const ebenen = d.ebenen || [];
  if (ebenen.length) {
    const zelle = (n, m) => `<td><span class="vs-e ${!m || !n ? 'vs-e0' : n >= m ? 'vs-e2' : 'vs-e1'}">${n}/${m}</span></td>`;
    const bereiche = [];
    ebenen.forEach(e => { if (!bereiche.includes(e.bereich)) bereiche.push(e.bereich); });
    folien.push(_pvsFolie('ebenen',
      `<h2>Vier Ebenen je Kette: wo wir stehen</h2>
       <table class="vs-tabelle vs-ebenen">
         <tr><th>Kette</th><th>Verantwortlich</th><th>Ablauf</th><th>Regeln</th><th>Werkzeug</th><th>Werkzeug der IT</th></tr>
         ${bereiche.map(b => `<tr class="vs-bereich"><td colspan="6">${_pvsEsc(b)}</td></tr>` + ebenen.filter(e => e.bereich === b).map(e =>
           `<tr><td>${_pvsEsc(e.name)}</td><td>${e.person ? _pvsEsc(e.person) : '<span class="vs-offen">offen</span>'}</td>${
             zelle(e.ablauf, e.n)}${zelle(e.regeln, e.n)}${zelle(e.werkzeug, e.n)}<td>${(e.it || []).map(x => `<span class="vs-it">${_pvsEsc(x)}</span>`).join(' ')}</td></tr>`).join('')).join('')}
       </table>`,
      `Je Kette: Schritte mit beschriebenem Ablauf, mit Regelwerk, mit Werkzeug, von allen Schritten.${d.platzhalter ? ` ${d.platzhalter} Ketten sind noch Platzhalter ohne Schritte.` : ''} Aus der Konzern-Landkarte.`));
  }

  // Wo die IT beigetragen hat: ihre eigenen Werkzeuge und die Prozesse, an denen sie hängen.
  const beitrag = d.beitrag || [];
  if (beitrag.length) {
    const prozesse = (liste) => {
      const zeigen = liste.length > 4 ? liste.slice(0, 3) : liste;
      return zeigen.map(p => `${_pvsEsc(p.name)}${p.phase ? ` <span class="vs-klein">${_pvsEsc(p.phase)}</span>` : ''}`).join(', ')
        + (liste.length > zeigen.length ? ` <span class="vs-klein">und ${liste.length - zeigen.length} weitere</span>` : '');
    };
    folien.push(_pvsFolie('beitrag',
      `<h2>Wo die IT beigetragen hat</h2>
       <table class="vs-tabelle vs-eng">
         <tr><th>Werkzeug der IT</th><th>Prozesse, die damit arbeiten</th></tr>
         ${beitrag.map(b => `<tr><td><span class="vs-it">${_pvsEsc(b.werkzeug)}</span></td><td>${prozesse(b.prozesse || [])}</td></tr>`).join('')}
       </table>`,
      'Eigenentwicklungen der IT laut Assetregister, als Werkzeug an Prozessen der Konzern-Landkarte'));
  }

  const laeuft = d.laeuft || [], text = d.laeuftText || [];
  folien.push(_pvsFolie('laeuft', (laeuft.length || text.length)
    ? `<h2>Was schon läuft</h2>
       <div class="vs-inhalt">
       ${text.length ? `<ul>${text.slice(0, 6).map(t => `<li>${_pvsEsc(t)}</li>`).join('')}</ul>` : ''}
       ${laeuft.length ? `<table class="vs-tabelle vs-eng${text.length ? ' vs-unten' : ''}">
         <tr><th>In Betrieb</th><th>Werke</th></tr>
         ${laeuft.slice(0, 8).map(l => `<tr><td class="vs-frage">${_pvsEsc(l.name)}</td><td>${_pvsListe(l.werke)}</td></tr>`).join('')}
       </table>${laeuft.length > 8 ? `<p class="vs-klein">und ${laeuft.length - 8} weitere</p>` : ''}` : ''}
       </div>`
    : `<h2>Was schon läuft</h2><p class="vs-satz">Noch kein Prozess steht in Betrieb. ${_pvsOffen}</p>`,
    text.length ? 'Mengen laut Angaben zur Vorstellung, Prozesse in Betrieb aus dem Backlog' : 'Prozesse in Betrieb aus dem Backlog'));

  (d.beispiele || []).forEach((b, i) => {
    folien.push(_pvsFolie('beispiel-' + (i + 1),
      `<h2>Beispiel: ${_pvsEsc(b.name)}</h2>
       <div class="vs-inhalt"><table class="vs-tabelle vs-eng">
         <tr><td class="vs-frage">Wer ist verantwortlich?</td><td>${b.eigner ? `Prozesseigner: ${_pvsEsc(b.eigner)}` : `Prozesseigner ${_pvsOffen}`}</td></tr>
         <tr><td class="vs-frage">Welcher Ablauf?</td><td>${_pvsWert(b.ablauf)}</td></tr>
         <tr><td class="vs-frage">Welche Regeln gelten?</td><td>${_pvsListe(b.regeln)}</td></tr>
         <tr><td class="vs-frage">Welche Systeme?</td><td>${_pvsListe(b.systeme)}</td></tr>
         <tr><td class="vs-frage">Wie wirksam?</td><td>${_pvsListe(b.wirksam)}</td></tr>
         <tr><td class="vs-frage">Standardisierung</td><td>${_pvsWert(b.standard)}${b.beurteilung ? `<br><span class="vs-klein">${_pvsEsc(b.beurteilung)}</span>` : ''}</td></tr>
       </table></div>`,
      `Phase: ${_pvsEsc(b.phase)}${(b.werke || []).length ? ` · ${_pvsEsc(b.werke.join(', '))}` : ''}`));
    // Das Modell selbst, live aus dem RMS gezeichnet (pvsOeffnen füllt den Platzhalter).
    if (b.modellId) {
      folien.push(_pvsFolie('ablauf-' + (i + 1),
        `<h2>Ablauf: ${_pvsEsc(b.modellName || b.name)}</h2>
         <div class="vs-bpmn" data-modell="${_pvsEsc(b.modellId)}"><p class="vs-klein">Das Modell wird aus dem RMS geladen …</p></div>`,
        'BPMN-Modell aus dem RMS, aktueller Stand. Unterprozesse stehen als ⊞ darin.'));
    }
  });

  const schritte = d.schritte || [];
  folien.push(_pvsFolie('weiter',
    `<h2>Was noch fehlt und wie es weitergeht</h2>
     <div class="vs-karten">
       <div class="vs-karte vs-warn"><h3>Fehlt noch</h3>${(d.luecken || []).length
         ? `<ul>${d.luecken.slice(0, 7).map(l => `<li>${_pvsEsc(l)}</li>`).join('')}</ul>`
         : '<p>Keine offenen Punkte.</p>'}</div>
       <div class="vs-karte"><h3>Nächste Schritte</h3>${schritte.length
         ? `<ul>${schritte.slice(0, 6).map(t => `<li>${_pvsEsc(t)}</li>`).join('')}</ul>`
         : `<p>${_pvsOffen}</p>`}</div>
     </div>`));

  return folien;
}

/** Was offen ist, in ganzen Sätzen. Nur, was sich aus den Daten zählen lässt. */
function pvsLuecken(z) {
  const out = [];
  const n = z.gesamt || 0;
  const satz = (zahl, eins, viele) => `${zahl} ${zahl === 1 ? eins : viele}`;
  if (n && z.mitEigner < n) out.push(`${satz(n - z.mitEigner, 'Prozess hat', 'Prozesse haben')} keinen Prozesseigner.`);
  if (z.kettenOhneEigner) out.push(`${satz(z.kettenOhneEigner, 'Prozesskette hat', 'Prozessketten haben')} keine verantwortliche Person in der Holding.`);
  if (z.mischOhneBeurteilung) out.push(`${satz(z.mischOhneBeurteilung, 'Mischform hat', 'Mischformen haben')} noch keine Beurteilung.`);
  if (z.stellen && z.besetzt < z.stellen) out.push(`In der Verantwortung sind ${z.stellen - z.besetzt} von ${z.stellen} Stellen offen.`);
  if (z.ueberfaellig) out.push(`${satz(z.ueberfaellig, 'Überprüfung ist', 'Überprüfungen sind')} überfällig.`);
  if (z.ohneTermin) out.push(`${satz(z.ohneTermin, 'freigegebener Prozess hat', 'freigegebene Prozesse haben')} keinen Überprüfungstermin.`);
  return out;
}

/** Die drei Stufen für die Balken, in fester Reihenfolge. */
const PVS_STUFEN = [
  { key: 'einheitlich', label: 'gruppeneinheitlich', kurz: 'gleich' },
  { key: 'rahmen', label: 'einheitlicher Rahmen', kurz: 'Rahmen' },
  { key: 'lokal', label: 'werksspezifisch', kurz: 'je Werk' },
];

/* ── Daten aus dem RMS einsammeln ──────────────────────────────────────── */

function _pvsKonzernKarte() { return ((_lkDaten && _lkDaten.karten) || {}).KONZERN || null; }

/** Alle Prozesse wie im Backlog (Karten: Modelle samt Teilen). */
function _pvsEintraege() {
  if (typeof pzKarten !== 'function' || typeof pbWerke !== 'function') return [];
  return pzKarten(pzEintraege(_lkDaten, pbWerke(), undefined, pbModelle()));
}

const _pvsName = (upn) => {
  const n = upn ? ((typeof lkPersonName === 'function') ? lkPersonName(upn) : upn) : '';
  return (typeof lkNameAusAdresse === 'function') ? lkNameAusAdresse(n) : n;
};
const _pvsWerk = (w) => (w ? ((typeof lkWerkLabel === 'function') ? lkWerkLabel(w) : w) : '');

/** Die Werke, in denen ein Prozess gleichen Namens steht. */
function _pvsWerkeVon(alle, e) {
  const s = pzSchluessel(e.kachel.name);
  return [...new Set(alle.filter(x => pzSchluessel(x.kachel.name) === s).map(x => x.werk).filter(Boolean))].map(_pvsWerk);
}

/** Ein Beispiel: die fünf Fragen aus den Daten beantwortet. */
function _pvsBeispiel(alle, e) {
  const kachel = e.art === 'modell' ? ((e.modell.kacheln || [])[0] || {}).kachel : e.kachel;
  const werk = e.art === 'modell' ? (((e.modell.kacheln || [])[0] || {}).werk || e.werk) : e.werk;
  const policies = (typeof State !== 'undefined' && Array.isArray(State.policies)) ? State.policies : [];
  const titel = (id) => (policies.find(p => String(p.id) === String(id)) || {}).title;
  let regeln = [];
  if (e.art === 'modell' && typeof procModellVon === 'function') {
    const eintrag = procEintragVon(procModellVon(e.kachel.id));
    regeln = ((eintrag && eintrag.p) || []).map(titel);
  }
  if (kachel && typeof lkRegelwerkeVon === 'function') regeln = regeln.concat(lkRegelwerkeVon(kachel).map(p => p.title));
  let systeme = [];
  if (kachel && typeof nfBcmVon === 'function') {
    systeme = nfBcmVon(kachel).assets.map(a => {
      const x = (typeof _nfAssetVon === 'function') ? _nfAssetVon(a.id) : null;
      return (x && (x.titel || x.title)) || a.title || '';
    });
  }
  const anKachel = (e.art !== 'modell' && kachel && typeof lkProzesseVon === 'function') ? lkProzesseVon(kachel, werk) : [];
  const modelle = e.art === 'modell'
    ? [e.kachel.name].concat((e.teile || []).map(t => t.kachel.name))
    : anKachel.map(p => p.title);
  const modell = e.art === 'modell' ? { itemId: e.kachel.id, title: e.kachel.name } : (anKachel[0] || null);
  const kz = (e.kennzahlen && e.kennzahlen.liste) || [];
  const rg = e.reifegrad && e.reifegrad.key ? pzReifegradInfo(e.reifegrad.key) : null;
  const wirksam = kz.slice(0, 3).map(k => k.name + (k.ziel ? ` (Ziel ${k.ziel}${k.einheit ? ' ' + k.einheit : ''})` : ''))
    .concat(rg ? ['Reifegrad ' + rg.label] : [])
    .concat(e.pruefung && e.pruefung.datum ? ['Überprüfung bis ' + e.pruefung.datum.split('-').reverse().join('.')] : []);
  const si = pzStandardInfo(e.standard.key);
  const einmal = (l) => [...new Set(l.filter(Boolean))];
  return {
    name: e.kachel.name,
    werke: _pvsWerkeVon(alle, e),
    phase: pzStatusInfo(e.status).label,
    eigner: _pvsName(e.eigner.upn),
    ablauf: modelle.length ? `BPMN im RMS: ${einmal(modelle).slice(0, 5).join(', ')}` : '',
    regeln: einmal(regeln).slice(0, 5),
    systeme: einmal(systeme).slice(0, 6),
    wirksam,
    standard: si ? si.label : '',
    beurteilung: e.standard.beurteilung || '',
    modellId: modell ? String(modell.itemId) : '',
    modellName: modell ? modell.title : '',
  };
}

/** Vorschlag, wenn nichts gewählt ist: in Betrieb und mit Modell zuerst, dann mit Modell. */
function _pvsBeispielVorschlag(alle) {
  const rang = (e) => (e.art === 'modell' ? 0 : 2) + (e.status === 'ausgerollt' ? 0 : 1);
  return alle.filter(e => e.art === 'modell' && !(e.haupt || []).length)
    .sort((a, b) => rang(a) - rang(b) || String(a.kachel.name).localeCompare(String(b.kachel.name), 'de')).slice(0, 2);
}

/**
 * Die vier Ebenen je Kette und die Werkzeuge der IT, aus der Konzern-Landkarte.
 * Rechnet mit den Funktionen der Landkarte (Schritte, Regeln, Werkzeuge); fehlen
 * sie, bleiben beide Folien weg.
 */
function _pvsEbenen(kk) {
  const leer = { ebenen: [], platzhalter: 0, beitrag: [] };
  if (!kk || typeof lkKettenSchritte !== 'function' || typeof lkWerkzeugeVon !== 'function') return leer;
  const titel = (key) => ((kk.baender || []).find(b => b.key === key) || {}).titel || '';
  const nr = (k) => (typeof lkNrText === 'function' && lkNrText(k)) ? lkNrText(k) + ' ' : '';
  const phase = (k) => {
    if (typeof pzStatus !== 'function') return '';
    const s = pzStatus(k);
    return s === 'identifiziert' ? '' : pzStatusInfo(s).kurz;
  };
  const ebenen = [];
  let platzhalter = 0;
  const beitrag = new Map();
  (kk.kacheln || []).filter(k => k && k.art === 'kette' && !k.abgeloest).forEach(k => {
    const s = lkKettenSchritte(k, 'KONZERN');
    if (!s.length) { platzhalter++; return; }
    const it = [];
    s.forEach(x => x.werkzeuge.filter(w => w.eigen).forEach(w => { if (w.title && !it.includes(w.title)) it.push(w.title); }));
    ebenen.push({ bereich: titel(k.band), name: nr(k) + k.name, person: _pvsName(String(k.verantwortlich || '').trim()),
      n: s.length, ablauf: s.filter(x => x.modelle > 0).length, regeln: s.filter(x => x.regeln.ids.length).length,
      werkzeug: s.filter(x => x.werkzeuge.length).length, it });
  });
  (kk.kacheln || []).forEach(k => {
    if (!k || k.art === 'kette') return;
    lkWerkzeugeVon(k).filter(w => w.eigen && w.title).forEach(w => {
      if (!beitrag.has(w.title)) beitrag.set(w.title, []);
      beitrag.get(w.title).push({ name: nr(k) + k.name, phase: phase(k) });
    });
  });
  const reihe = [...beitrag.entries()].map(([werkzeug, prozesse]) => ({ werkzeug, prozesse }))
    .sort((a, b) => b.prozesse.length - a.prozesse.length || a.werkzeug.localeCompare(b.werkzeug, 'de'));
  return { ebenen, platzhalter, beitrag: reihe };
}

function pvsDaten() {
  const kk = _pvsKonzernKarte();
  const angaben = pvsAngaben(kk && kk.prozessVorstellung);
  const alle = _pvsEintraege();
  const kz = pzKennzahlen(alle);
  const misch = alle.filter(e => { const i = pzStandardInfo(e.standard.key); return i && i.misch; });

  // Ketten (Ebene 1) der Konzern-Landkarte mit ihrer Standardisierung.
  const ketten = ((kk && kk.kacheln) || []).filter(k => k && k.art === 'kette' && !k.abgeloest).map(k => {
      const si = pzStandardInfo(k.standardisierung);
      return { name: ((typeof lkNrText === 'function' && lkNrText(k)) ? lkNrText(k) + ' ' : '') + k.name,
        eigner: _pvsName(String(k.prozesseigner || k.verantwortlich || '').trim()),
        standard: si ? si.label : '', beurteilung: String(k.standardBeurteilung || '').trim() };
    });

  // In Betrieb: je Name einmal, mit den Werken.
  const betrieb = new Map();
  alle.filter(e => e.status === 'ausgerollt').forEach(e => {
    const s = pzSchluessel(e.kachel.name);
    if (!betrieb.has(s)) betrieb.set(s, { name: e.kachel.name, werke: [] });
    const w = _pvsWerk(e.werk);
    if (w && !betrieb.get(s).werke.includes(w)) betrieb.get(s).werke.push(w);
  });

  let vw = null;
  if (typeof vwKennzahlen === 'function') {
    try { vw = vwKennzahlen(_lkDaten, { acks: _vwAcks(), members: _vwMitglieder(), jahr: _vwJahr() }); } catch (e) { vw = null; }
  }

  const gewaehlt = angaben.beispiele.map(s => alle.find(e => pvsSchluessel(e) === s)).filter(Boolean);
  const beispiele = (gewaehlt.length ? gewaehlt : _pvsBeispielVorschlag(alle)).map(e => _pvsBeispiel(alle, e));

  // Eingestuft: alle sieben Bausteine (Breite nach Anzahl) oder ältere Schätzung in Prozent.
  // Je Name einmal, der eigene Eintrag zählt (nicht der geerbte).
  const geschaetzt = new Map();
  const bausteineVon = (e) => { const bi = typeof pzBausteineInfo === 'function' ? pzBausteineInfo(e.standard.key) : null; return bi && bi.vollstaendig ? bi : null; };
  alle.filter(e => e.standard && !e.standard.geerbt && (bausteineVon(e) || pzStandardAnteile(e.standard.key))).forEach(e => {
    const s = pzSchluessel(e.kachel.name);
    if (geschaetzt.has(s)) return;
    const bi = bausteineVon(e);
    const anteile = bi ? Object.fromEntries(PVS_STUFEN.map(st => [st.key, Number((bi.anzahl[st.key] / PZ_BAUSTEINE.length * 100).toFixed(1))])) : pzStandardAnteile(e.standard.key);
    geschaetzt.set(s, { name: e.kachel.name, werke: _pvsWerkeVon(alle, e), anteile, zaehl: bi ? bi.anzahl : null,
      beurteilung: [bi ? bi.liste : '', e.standard.beurteilung || ''].filter(Boolean).join('. ') });
  });

  const { ebenen, platzhalter, beitrag } = _pvsEbenen(kk);

  const zahlen = {
    gesamt: kz.gesamt, ausgerollt: kz.ausgerollt, inArbeit: kz.inArbeit, mitEigner: kz.mitEigner,
    standardEntschieden: kz.standardEntschieden, misch: misch.length,
    mischOhneBeurteilung: misch.filter(e => !e.standard.beurteilung).length,
    kettenOhneEigner: ketten.filter(k => !k.eigner).length,
    ueberfaellig: kz.ueberfaellig, ohneTermin: kz.ohneTermin,
    stellen: vw ? vw.zellen : 0, besetzt: vw ? vw.besetzt : 0,
  };
  return {
    titel: angaben.titel,
    datum: new Date().toLocaleDateString('de-DE'),
    zahlen,
    stufen: PZ_STANDARD.map(s => ({ label: s.label, text: s.text })),
    ketten,
    ebenen, platzhalter, beitrag,
    anteile: [...geschaetzt.values()].sort((a, b) => a.name.localeCompare(b.name, 'de')),
    laeuft: [...betrieb.values()].sort((a, b) => b.werke.length - a.werke.length || a.name.localeCompare(b.name, 'de')),
    laeuftText: pvsZeilen(angaben.laeuft),
    beispiele,
    luecken: pvsLuecken(zahlen),
    schritte: pvsZeilen(angaben.schritte),
  };
}

/* ── Die Vorstellung am Bildschirm ─────────────────────────────────────── */

async function pvsOeffnen(start) {
  if (typeof isCurrentUserAdmin !== 'function' || !isCurrentUserAdmin()) { if (typeof toast === 'function') toast('Die Vorstellung ist nur für Admins.', 'error'); return; }
  if (typeof _lkDaten === 'undefined' || !_lkDaten) { if (typeof lkDatenLaden === 'function') await lkDatenLaden(); }
  if (!_lkDaten) return;
  // Die Modelle braucht der Backlog; ohne sie fehlen die Prozesse, die nur als BPMN da sind.
  try { if (typeof _processes !== 'undefined' && !_processes && typeof spListProcesses === 'function') _processes = await spListProcesses(); } catch (e) { /* ohne Modelle weiter */ }
  // Werkzeuge der Ketten: das Assetregister (Namen, Eigenentwicklung).
  try { if (typeof _lkAssetsLaden === 'function') await _lkAssetsLaden(); } catch (e) { /* ohne Werkzeugnamen weiter */ }
  // Namen statt Adressen: die Mitarbeiterliste, wie im Bericht der Landkarte.
  try { if (typeof _lkMembers !== 'undefined' && !_lkMembers && typeof spGetMembers === 'function') _lkMembers = (await spGetMembers()) || []; } catch (e) { /* dann eben mit Adresse */ }
  const offen = document.querySelector('.vs-root[aria-label="Vorstellung Prozesse"]');
  const nr = Number.isInteger(start) ? start : (offen ? folienNr() : 0);
  const d = pvsDaten();
  const buehne = folienOeffnen(pvsFolien(d).map(f => f.html).join(''), {
    label: 'Vorstellung Prozesse', nr,
    knoepfe: (typeof lkDarfSchreiben === 'function' && lkDarfSchreiben()) ? '<button class="btn btn-sm btn-outline" onclick="pvsAngabenBearbeiten()">Angaben ergänzen</button>' : '',
    ziele: pvsZiele(d), zurueck: (n) => pvsOeffnen(n),
  });
  // Die Modelle nacheinander zeichnen: jedes bringt seinen eigenen Zeichner mit.
  for (const el of Array.from(buehne.querySelectorAll('.vs-bpmn[data-modell]'))) {
    try {
      const svg = await procSvgAusXml(await spGetProcessXml(el.getAttribute('data-modell') || ''));
      if (el.isConnected) el.innerHTML = `<img alt="BPMN-Modell" src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}">`;
    } catch (e) {
      if (el.isConnected) el.innerHTML = '<p class="vs-klein">Das Modell ließ sich nicht laden. „Im RMS zeigen“ öffnet es direkt.</p>';
    }
  }
}

/** Zu welchen Folien es die Stelle im RMS gibt, und wie man hinkommt. */
function pvsZiele(d) {
  const modus = (m) => async () => {
    if (typeof switchView === 'function') await switchView('prozesse');
    if (typeof setProzessModus === 'function') setProzessModus(m);
  };
  // Die Adresse öffnet die Stelle in einem neuen Tab (app.js liest modus und modell).
  const basis = (typeof location !== 'undefined') ? location.origin + location.pathname : '';
  const url = (q) => basis + '?' + q;
  const ansicht = (m, text) => ({ text, url: url('ansicht=prozesse&modus=' + m), oeffnen: modus(m) });
  const z = {
    fragen: ansicht('karte', 'Landkarte'),
    stand: ansicht('backlog', 'Backlog'),
    standard: ansicht('kette', 'Verantwortung'),
    anteile: ansicht('backlog', 'Backlog'),
    ketten: ansicht('kette', 'Verantwortung'),
    ebenen: ansicht('karte', 'Landkarte'),
    beitrag: ansicht('karte', 'Landkarte'),
    laeuft: ansicht('backlog', 'Backlog'),
    weiter: ansicht('matrix', 'Matrix'),
  };
  (d.beispiele || []).forEach((b, i) => {
    if (!b.modellId) return;
    const modell = { text: 'Modell im RMS', url: url('modell=' + encodeURIComponent(b.modellId)), oeffnen: async () => {
      if (typeof switchView === 'function') await switchView('prozesse');
      if (typeof procDeepLink === 'function') await procDeepLink(b.modellId);
    } };
    z['beispiel-' + (i + 1)] = modell;
    z['ablauf-' + (i + 1)] = modell;
  });
  return z;
}

/** Der Dialog für alles, was nicht in den Registern steht. */
function pvsAngabenBearbeiten() {
  if (typeof lkDarfSchreiben !== 'function' || !lkDarfSchreiben()) return;
  const kk = _pvsKonzernKarte();
  const a = pvsAngaben(kk && kk.prozessVorstellung);
  const feld = (f) => `<label class="field-label" style="display:block;margin-top:10px">${_pvsEsc(f.label)}</label>${
    f.typ === 'text'
      ? `<textarea id="pvs-f-${f.key}" rows="4" style="width:100%">${_pvsEsc(a[f.key])}</textarea>`
      : `<input id="pvs-f-${f.key}" style="width:100%" value="${_pvsEsc(a[f.key])}" placeholder="${_pvsEsc(f.platzhalter || '')}">`}`;
  const alle = _pvsEintraege().filter(e => !(e.haupt || []).length)
    .sort((x, y) => String(x.kachel.name).localeCompare(String(y.kachel.name), 'de'));
  const option = (e) => { const s = pvsSchluessel(e); return `<option value="${_pvsEsc(s)}"${a.beispiele.includes(s) ? ' selected' : ''}>${_pvsEsc(e.kachel.name)} (${_pvsEsc(e.art === 'modell' ? 'Modell' : _pvsWerk(e.werk))})</option>`; };
  openModal(`
    <div class="modal-header"><h3>Angaben für die Vorstellung der Prozesse</h3><button class="modal-close" onclick="closeModal()">×</button></div>
    <div class="modal-body">
      <p class="field-hint">Gespeichert wird an der Konzern-Landkarte auf SharePoint. Leere Felder erscheinen auf den Folien als „offen".</p>
      ${PVS_FELDER.map(feld).join('')}
      <label class="field-label" style="display:block;margin-top:10px">Beispiele (bis zu ${PVS_BEISPIELE_MAX}, mit Strg mehrere wählen; ohne Wahl schlägt das RMS Modelle in Betrieb vor)</label>
      <select id="pvs-f-beispiele" multiple size="8" style="width:100%">${alle.map(option).join('')}</select>
    </div>
    <div class="modal-footer"><button class="btn btn-outline" onclick="closeModal()">Abbrechen</button><button class="btn btn-primary" onclick="pvsAngabenSpeichern()">Speichern</button></div>`, true);
}

async function pvsAngabenSpeichern() {
  if (typeof lkDarfSchreiben !== 'function' || !lkDarfSchreiben()) return;
  const kk = _pvsKonzernKarte();
  if (!kk) { toast('Es gibt keine Konzern-Landkarte.', 'error'); return; }
  const wert = (k) => { const el = /** @type {HTMLInputElement|null} */ (document.getElementById('pvs-f-' + k)); return el ? el.value : ''; };
  const neu = {};
  PVS_FELDER.forEach(f => { neu[f.key] = wert(f.key).trim(); });
  const wahl = /** @type {HTMLSelectElement|null} */ (document.getElementById('pvs-f-beispiele'));
  neu.beispiele = wahl ? [...wahl.selectedOptions].map(o => o.value).slice(0, PVS_BEISPIELE_MAX) : [];
  kk.prozessVorstellung = neu;
  closeModal();
  if (await lkSpeichern('Angaben zur Vorstellung gespeichert ✓', 'Prozesse: Angaben zur Vorstellung geändert')) pvsOeffnen();
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { PVS_FELDER, pvsAngaben, pvsZeilen, pvsSchluessel, pvsFolien, pvsLuecken, pvsZiele };
}
