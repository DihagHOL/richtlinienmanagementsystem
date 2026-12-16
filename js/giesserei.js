/* ══════════════════════════════════════════════════════════════════════════
   Vorführung „Das RMS als Gießerei“: eine Halle in 3D als Bild für Prozesse
   und Regelwerke. Modellbau ist der Ablauf, die Gießvorschrift das Regelwerk,
   das Erstmuster der POC, der Serienguss Rollout und Betrieb, Prüfen die
   Kennzahlen, der Rücklauf die Verbesserung. Davor stehen zwei Fragen: Im
   Modelllager steht, welche Prozesse erkannt sind, das Gießprogramm zeigt,
   welche zuerst drankommen. Zwischen den Stationen zeigt das
   RMS dieselbe Stelle an zwei echten Schritten einer Kette.

   Nur für Admins, gestartet aus der Vorführung im Reiter Prozesse. three.js
   liegt unter vendor/three und wird erst beim Start geholt. Die Texte rechnen
   mit den Daten aus SharePoint; Namen und Zahlen stehen nie im Code.
   Bühne, Sprechblase und Tasten kommen aus js/vorfuehrung.js.
   ══════════════════════════════════════════════════════════════════════════ */

let _gz = null;        // die aufgebaute Halle
let _gzWahl = null;    // { kette, a, b, geaendert }
let _gzLib = null;     // three.js, einmal geholt
const GZ_THREE = 'vendor/three/0.160.0/';

/** Was die Halle zeigt: Station, Begriff im RMS, Phase (für die Farbe). */
const GZ_TEILE = {
  hallenplan: { titel: 'Hallenplan', rms: 'Prozesslandkarte', phase: 'rahmen' },
  lager:      { titel: 'Modelllager', rms: 'erkannte Prozesse', phase: 'planen' },
  programm:   { titel: 'Gießprogramm', rms: 'Priorität', phase: 'planen' },
  leitstand:  { titel: 'Leitstand', rms: 'das RMS', phase: 'rahmen' },
  s1: { nr: 1, titel: 'Modellbau', rms: 'Ablauf (BPMN)', phase: 'planen' },
  s2: { nr: 2, titel: 'Gießvorschrift', rms: 'Regelwerk', phase: 'planen' },
  s3: { nr: 3, titel: 'Erstmuster', rms: 'POC im Pilotwerk', phase: 'umsetzen' },
  s4: { nr: 4, titel: 'Serienguss', rms: 'Rollout und Betrieb', phase: 'umsetzen' },
  s5: { nr: 5, titel: 'Prüfen und Putzen', rms: 'Kennzahlen und Audit', phase: 'pruefen' },
  s6: { nr: 6, titel: 'Rücklauf', rms: 'Verbessern', phase: 'pruefen' },
  meister:    { titel: 'Meister', rms: 'Verantwortliche der Kette', phase: 'rahmen' },
  mischung:   { titel: 'Gussteil', rms: 'Standardisierung', phase: 'umsetzen' },
  anlagen:    { titel: 'Anlagen', rms: 'Werkzeug', phase: 'rahmen' },
  stoerfall:  { titel: 'Störfall', rms: 'Anlassbezogen', phase: 'anlass' },
};
const GZ_PHASE = {
  planen: { name: 'Planen', farbe: '#17509E' }, umsetzen: { name: 'Umsetzen', farbe: '#F08300' },
  pruefen: { name: 'Prüfen und verbessern', farbe: '#1A2644' }, anlass: { name: 'Anlassbezogen', farbe: '#8A8F98' },
  rahmen: { name: '', farbe: '#17509E' },
};

/* ── Die Beispiele: eine Kette, zwei Schritte darin ────────────────────── */

const _gzSchluessel = (o) => o.werk + ':' + o.kachel.id;

/**
 * Beispielkette und zwei Schritte. Ohne Wahl: die Beispielkette der Vorführung
 * und ihre ersten beiden beschriebenen Schritte. → { x: {k, s}, ia, ib } oder null
 */
function gzBeispiele(wahl) {
  const w = wahl || {};
  const x = vfWahl({ kette: w.kette }).beispiel;
  if (!x) return null;
  const idx = (key) => (key ? x.s.findIndex(o => _gzSchluessel(o) === key) : -1);
  const beschrieben = x.s.map((o, i) => i).filter(i => x.s[i].modelle > 0 && !x.s[i].neben);
  let ia = idx(w.a);
  if (ia < 0) ia = beschrieben.length ? beschrieben[0] : 0;
  let ib = idx(w.b);
  if (ib < 0 || ib === ia) {
    const zweiter = beschrieben.find(i => i !== ia);
    ib = zweiter !== undefined ? zweiter : x.s.findIndex((o, i) => i !== ia);
  }
  if (ib < 0) ib = ia;
  return { x, ia, ib };
}

const _gzName = (o) => o.kachel.name;
const _gzModelle = (o) => (o.modelle ? _vfMehrzahl(o.modelle, 'Modell', 'Modelle') : 'Ablauf offen');
const _gzWerkzeuge = (o) => _vfListe([...new Set((o.werkzeuge || []).map(w => w.title).filter(Boolean))]);

function _gzRegeln(o) {
  const ids = ((o.regeln && o.regeln.ids) || []).filter(_vfRegelDa);
  if (!ids.length) return `${_gzName(o)}: Regeln offen.`;
  const pol = (id) => (typeof policyZuId === 'function' ? policyZuId(id)
    : ((typeof State !== 'undefined' && Array.isArray(State.policies)) ? State.policies.find(p => String(p.id) === String(id)) : null));
  const zaehl = new Map();
  ids.forEach(id => { const p = pol(id); const st = (p && p.status) || ''; if (st) zaehl.set(st, (zaehl.get(st) || 0) + 1); });
  const stand = [...zaehl].map(([st, n]) => (zaehl.size > 1 ? `${n} ${st}` : st)).join(', ');
  return `${_gzName(o)}: ${_vfMehrzahl(ids.length, 'Regelwerk', 'Regelwerke')}${stand ? `, Stand ${stand}` : ''}.`;
}

function _gzPhase(o) {
  if (typeof pzStatus !== 'function') return 'offen';
  const info = pzStatusInfo(pzStatus(o.kachel));
  return info.kurz || info.label;
}

function _gzGeltung(o) {
  const codes = Array.isArray(o.kachel.geltung) ? o.kachel.geltung.filter(Boolean) : [];
  if (!codes.length) return 'offen';
  if (codes.includes('ALLE')) return 'alle Standorte';
  if (codes.length >= 5) return `${codes.length} Gesellschaften`;
  return (typeof geltungsbereichLabel === 'function' && geltungsbereichLabel(codes)) || codes.join(', ');
}

/** Kennzahlen, Reifegrad und Termin eines Schritts in einem Satz. */
/** Die drei Stufen der Standardisierung als Zonen eines Gussteils. */
const GZ_STUFEN = {
  einheitlich: { kurz: 'gleich', lang: 'in allen Werken gleich', farbe: '#1A2644' },
  rahmen:      { kurz: 'Rahmen', lang: 'Rahmen gleich, Ablauf je Werk', farbe: '#F08300' },
  lokal:       { kurz: 'je Werk', lang: 'regelt jedes Werk', farbe: '#A7AEB8' },
};

/** Die Bausteine eines Schritts, oder null ohne Antworten. */
function _gzBausteine(o) {
  if (!o || typeof pzStandard !== 'function' || typeof pzBausteineInfo !== 'function') return null;
  return pzBausteineInfo(pzStandard(_lkDaten, o.werk, o.kachel).key);
}

/**
 * Standardisierung eines Schritts als Zonen des Gussteils: [{ key, anteil, bausteine }].
 * Mit allen sieben Bausteinen: Höhe nach Anzahl, das Schild nennt die Bausteine.
 * Sonst ein älterer Eintrag (anteil null = nicht geschätzt); leer = offen.
 */
function _gzMischung(o) {
  if (!o || typeof pzStandard !== 'function') return [];
  const bi = _gzBausteine(o);
  if (bi && bi.vollstaendig) {
    return Object.keys(GZ_STUFEN).filter(k => bi.anzahl[k])
      .map(k => ({ key: k, anteil: bi.anzahl[k] / PZ_BAUSTEINE.length * 100, bausteine: bi.namen[k] }));
  }
  const key = pzStandard(_lkDaten, o.werk, o.kachel).key;
  const keys = pzStandardKeys(key).filter(k => GZ_STUFEN[k]), anteile = pzStandardAnteile(key);
  return keys.map(k => ({ key: k, anteil: anteile ? anteile[k] : (keys.length === 1 ? 100 : null), bausteine: null }));
}

function _gzMischText(o) {
  const bi = _gzBausteine(o);
  const info = typeof pzStandardInfo === 'function' ? pzStandardInfo(pzStandard(_lkDaten, o.werk, o.kachel).key) : null;
  if (bi && bi.vollstaendig && info) return `${_gzName(o)}: ${info.misch ? info.label : `${info.label}, ${bi.zaehl}`}.`;
  if (bi) return `${_gzName(o)}: ${bi.gesetzt} von ${PZ_BAUSTEINE.length} Bausteinen entschieden.`;
  const m = _gzMischung(o);
  if (!m.length) return `${_gzName(o)}: noch nicht entschieden.`;
  if (m.length === 1) return `${_gzName(o)}: ${pzStandardInfo(m[0].key).label}.`;
  if (m.every(x => x.anteil != null)) return `${_gzName(o)}: ${m.map(x => `${x.anteil} % ${GZ_STUFEN[x.key].kurz}`).join(', ')}.`;
  return `${_gzName(o)}: Mischform aus ${_vfListe(m.map(x => GZ_STUFEN[x.key].kurz))}, Anteile offen.`;
}

function _gzPruefung(o) {
  const teile = [];
  if (typeof pzKennzahlenVon === 'function') {
    const kz = pzKennzahlenVon(_lkDaten, o.werk, o.kachel).liste.slice(0, 1).map(pzKpiText);
    teile.push(kz.length ? `misst ${kz[0]}` : 'Kennzahlen offen');
  }
  if (typeof pzReifegrad === 'function') {
    const rg = pzReifegradInfo(pzReifegrad(o.kachel).key);
    teile.push(rg ? `Reifegrad ${rg.label}` : 'Reifegrad offen');
  }
  if (typeof pzUeberpruefung === 'function') {
    const p = pzUeberpruefung(o.kachel);
    teile.push(p.datum ? `Überprüfung am ${p.datum.split('-').reverse().join('.')}` : 'Termin offen');
  }
  return teile.length ? `${_gzName(o)}: ${teile.join(', ')}.` : '';
}

/* ── Welche Prozesse gibt es, welche kommen zuerst? ────────────────────── */

const _gzBandFarbe = (key) => (/^fuehrung/.test(key) ? '#1A2644' : /^kern/.test(key) ? '#F08300' : /^unterstuetzung/.test(key) ? '#17509E' : '#8A8F98');
/** Ein Name ohne Klammerzusatz, für Tafeln. */
const _gzKurz = (name) => String(name || '').replace(/\s*\([^)]*\)\s*$/, '');

/**
 * Das Modelllager: je Kette ein Fach, je Prozess ein Kasten, mit oder ohne
 * Ablauf. Ein Prozess zählt einmal; was direkt unter keiner Kette steht, liegt
 * im letzten Fach. Das Beispiel für das Suchen ist dasselbe wie in der
 * Beschreibung des Fokus (PZ_FOKUS_BEISPIEL).
 * → { faecher: [{ name, farbe, kaesten: [bool] }], prozesse, beschrieben,
 *     beispiel: { fach, kasten, bereich, kette, nr, name, beschrieben } | null }
 */
function gzErkannt() {
  const gesehen = new Set();
  const faecher = [];
  let beispiel = null;
  const ketten = lkKacheln().filter(k => lkIstKette(k) && !lkIstAbgeloest(k));
  lkBaender().forEach(b2 => ketten.filter(k => k.band === b2.key).forEach(k => {
    const kaesten = [];
    lkKettenSchritte(k).forEach(s => {
      const key = s.werk + ':' + s.kachel.id;
      if (gesehen.has(key)) return;
      if (!beispiel && typeof PZ_FOKUS_BEISPIEL !== 'undefined' && s.kachel.id === PZ_FOKUS_BEISPIEL.id) {
        beispiel = { fach: faecher.length, kasten: kaesten.length, bereich: b2.titel || '', kette: _gzKurz(k.name),
          nr: lkNrText(s.kachel), name: s.kachel.name, beschrieben: s.modelle > 0 };
      }
      gesehen.add(key); kaesten.push(s.modelle > 0);
    });
    faecher.push({ name: _gzKurz(k.name), farbe: _gzBandFarbe(String(b2.key || '')), kaesten });
  }));
  const rest = lkKacheln().filter(k => lkIstProzess(k) && !gesehen.has(_lkWerk + ':' + k.id)).map(k => lkProzesseVon(k, _lkWerk).length > 0);
  if (rest.length) faecher.push({ name: '', farbe: '#8A8F98', kaesten: rest });
  const alle = faecher.flatMap(f => f.kaesten);
  return { faecher, prozesse: alle.length, beschrieben: alle.filter(Boolean).length, beispiel };
}

/**
 * Das Gießprogramm: was im Fokus steht (Priorität hoch), was schon in Betrieb
 * ist, und die Beispielkette als Ganzes. Die empfohlene Zahl kommt aus der
 * Board-Mappe. Das Prozessmanagement selbst ist kein Hebel und fehlt hier. Ist
 * sonst keiner gewählt, steht das Beispiel aus der Beschreibung da, als Beispiel
 * gekennzeichnet. → { fokus, beispiel, betrieb, empfohlen: [von, bis] | null, kette: { name, schritte: [{ name, stand }] } | null }
 */
const GZ_KEIN_HEBEL = ['prozessmanagement', 'betrieb-des-rms'];
function gzProgramm(wahl) {
  const prozesse = lkKacheln().filter(lkIstProzess);
  const imFokus = (k) => typeof pzIstFokus === 'function' && pzIstFokus(k) && !GZ_KEIN_HEBEL.includes(k.id);
  const laeuft = (k) => typeof pzStatus === 'function' && pzStatus(k) === 'ausgerollt';
  const b = gzBeispiele(wahl), fokus = prozesse.filter(imFokus).map(k => _gzKurz(k.name));
  return {
    fokus, beispiel: !fokus.length && typeof PZ_FOKUS_BEISPIEL !== 'undefined' ? PZ_FOKUS_BEISPIEL.name : '',
    betrieb: prozesse.filter(k => laeuft(k) && !imFokus(k)).map(k => _gzKurz(k.name)),
    empfohlen: typeof PBM_FOKUS_EMPFOHLEN !== 'undefined' ? PBM_FOKUS_EMPFOHLEN : null,
    kette: b ? { name: _gzKurz(b.x.k.name), schritte: b.x.s.map(o => ({ name: _gzKurz(o.kachel.name),
      stand: imFokus(o.kachel) ? 'fokus' : laeuft(o.kachel) ? 'betrieb' : o.modelle ? 'beschrieben' : 'offen' })) } : null,
  };
}

/* ── Die Route ─────────────────────────────────────────────────────────── */

/** Ein Halt in der Halle: Bühne zeigen, Kamera zur Station. */
function _gz3d(gz, h) {
  return Object.assign({ gz }, h, { aufbau: async () => { await gzBuehneZeigen(); gzFliege(gz); }, ziel: () => null });
}

/** Ein Halt im RMS: Bühne weg, Modellansicht schließen, dann die Stelle öffnen. */
function _gzRms(h) {
  const weg = async () => { gzBuehneVerbergen(); if (_vfEl('#proc-ansicht') && typeof initProzesse === 'function') await initProzesse(); };
  return Object.assign({}, h, {
    vorKlick: async () => { await weg(); if (h.vorKlick) await h.vorKlick(); },
    aufbau: async () => { await weg(); if (h.aufbau) await h.aufbau(); },
  });
}

/** Der Block „Prozessmanagement“ im offenen Prozess. */
const _gzPmBlock = () => _vfEl('.modal .lk-pz-block') || _vfEl('.modal');
/** Die Zeile „Standardisierung“ darin. */
const _gzStdZeile = () => _vfEl('.modal .lk-pz-block [data-pz="lk-pz-std"]') || _gzPmBlock();

/**
 * Die Halte der Gießerei-Vorführung, mit fertigen Texten aus den Daten.
 * wahl: { kette, a, b } (Schlüssel „Werk:Kachel“ der Schritte)
 */
function gzRoute(wahl) {
  const ketten = lkKacheln().filter(k => lkIstKette(k) && !lkIstAbgeloest(k));
  const mitV = ketten.filter(k => lkVerantwortlich(k)).length;
  const baender = (typeof lkBaender === 'function' ? lkBaender() : []).map(b => b.titel).filter(Boolean);
  const b = gzBeispiele(wahl);
  const halte = [];
  const A = b ? b.x.s[b.ia] : null, B = b ? b.x.s[b.ib] : null;
  const zwei = A && B && A !== B;
  const beide = A ? [A].concat(zwei ? [B] : []) : [];
  const namen = (liste) => _vfListe((liste || []).map(x => x.kachel.name));

  halte.push(_gz3d('gesamt', { key: 'start', titel: 'Das RMS als Gießerei',
    text: 'Ein Modell, eine Vorschrift, in jedem Werk dasselbe Teil. So arbeitet das RMS mit Abläufen und Regeln.'
      + (beide.length ? ` Beispiele: ${_vfListe(beide.map(_gzName))}.` : '') }));

  halte.push(_gz3d('hallenplan', { key: 'hallenplan', titel: 'Hallenplan = Landkarte',
    text: `Der Hallenplan zeigt, was wo läuft. Im RMS: ${_vfMehrzahl(ketten.length, 'Kette', 'Ketten')}`
      + `${baender.length ? ` in ${_vfMehrzahl(baender.length, 'Bereich', 'Bereichen')}` : ''}.`
      + (b ? ` Weiß: ${b.x.k.name}.` : '') }));

  halte.push(_gzRms({ key: 'karte', titel: 'Im RMS: die Landkarte',
    text: 'Jede Kette läuft vom Auslöser bis zum Ergebnis, über Abteilungen und Standorte hinweg.',
    aufbau: () => _vfKarte(true), ziel: () => _vfEl('#prozesse-mount .lk-karte') }));

  const er = gzErkannt(), pr = gzProgramm(wahl), bsp = er.beispiel;
  halte.push(_gz3d('lager', { key: 'lager', titel: 'Modelllager = erkannte Prozesse',
    text: 'Gesucht wird von oben: Bereich, Kette vom Auslöser bis zum Ergebnis, Prozess. Jeder hat Nummer und Platz.'
      + ` Erkannt: ${_vfMehrzahl(er.prozesse, 'Prozess', 'Prozesse')}, ${er.beschrieben} davon mit Ablauf.`
      + (bsp ? ` Beispiel: ${[bsp.bereich, bsp.kette, `${bsp.nr} ${bsp.name}`.trim()].filter(Boolean).join(', ')}.` : '') }));

  halte.push(_gz3d('programm', { key: 'programm', titel: 'Gießprogramm = Priorität',
    text: `Nicht alles auf einmal. Kurzfristig die Hebel: was täglich mehrfach läuft oder große Wirkung hat${pr.beispiel ? `, zum Beispiel der ${pr.beispiel}` : ''}. Danach die ganze Kette.`
      + `${pr.fokus.length ? ` Im Fokus: ${pr.fokus.length}.` : ''}${pr.empfohlen ? ` Empfohlen: ${pr.empfohlen[0]} bis ${pr.empfohlen[1]}.` : ''} Im Betrieb: ${pr.betrieb.length}.` }));

  halte.push(_gz3d('meister', { key: 'meister', titel: 'Meister = Verantwortliche',
    text: 'Für jede Kette ist eine Person oder Funktion verantwortlich.' + (ketten.length ? ` Benannt: ${mitV} von ${ketten.length}.` : '') }));

  if (b) {
    const k = b.x.k, n = b.x.s.length, ja = _vfBeschrieben(b.x);
    const wer = _vfName(String(k.prozesseigner || '').trim() || lkVerantwortlich(k));
    halte.push(_gzRms({ key: 'kette', titel: `Die Kette ${k.name}`,
      text: `Verantwortlich: ${wer || 'offen'}. Voller Punkt heißt Ablauf beschrieben, hier ${ja} von ${n}.`,
      vorKlick: () => _vfKarte(false), klick: () => _vfKachel(k.id), aufbau: () => _vfKette(k.id), ziel: () => _vfEl('.modal .lk-linie') }));
  }

  halte.push(_gz3d('s1', { key: 'modell', titel: 'Modellbau = Ablauf',
    text: 'Einmal gebaut, jede Form gleich. Im RMS: der Ablauf in BPMN.'
      + beide.map(o => ` ${_gzName(o)}: ${_gzModelle(o)}.`).join('') }));

  if (b && typeof lkProzesseVon === 'function') {
    const modell = lkProzesseVon(A.kachel, A.werk)[0];
    if (modell) halte.push(_gzRms({ key: 'ablauf', titel: `Ablauf: ${_gzName(A)}`,
      text: 'Wer macht was, in welcher Reihenfolge, wo wird entschieden. Gilt in jedem Werk, das ihn übernimmt.',
      vorKlick: () => _vfSchritt(b.x.k.id, b.ia), klick: () => _vfEl('#lk-linie-det .lk-linie-tab button'),
      aufbau: async () => { await _vfSchritt(b.x.k.id, b.ia); lkModellAusDialog(modell.itemId); await _vfWarte(() => _vfEl('#pa-box')); },
      ziel: () => _vfEl('#pa-box') }));
  }

  halte.push(_gz3d('s2', { key: 'vorschrift', titel: 'Gießvorschrift = Regelwerk',
    text: 'Vor dem Guss steht fest, wie gegossen wird. Im RMS: die Regelwerke.' + beide.map(o => ' ' + _gzRegeln(o)).join('') }));

  if (b) halte.push(_gzRms({ key: 'schrittA', titel: `${_gzName(A)} in der Kette`,
    text: 'Am Schritt auf einen Blick: wer, Ablauf, Regeln, Werkzeug. Fehlendes steht als „offen“.',
    vorKlick: () => _vfKette(b.x.k.id), klick: () => _vfPunkt(b.ia), aufbau: () => _vfSchritt(b.x.k.id, b.ia), ziel: () => _vfEl('#lk-linie-det') }));

  halte.push(_gz3d('s3', { key: 'erstmuster', titel: 'Erstmuster = POC',
    text: 'Erst ein Teil, dann die Serie. Im RMS läuft ein neuer Ablauf zuerst in einem Pilotwerk.'
      + (A ? ` ${_gzName(A)}: Phase ${_gzPhase(A)}, gilt für ${_gzGeltung(A)}.` : '') }));

  halte.push(_gz3d('s4', { key: 'serie', titel: 'Serienguss = Rollout',
    text: 'Alle Linien gießen nach demselben Modell. Im RMS übernimmt Werk für Werk den Ablauf.'
      + (B ? ` ${_gzName(B)}: Phase ${_gzPhase(B)}, gilt für ${_gzGeltung(B)}.` : '') }));

  halte.push(_gz3d('mischung', { key: 'mischform', titel: 'Mischform = Standardisierung',
    text: 'Jeder Prozess hat sieben Bausteine, von Ergebnis bis Werkzeug. Navy: gleich. Orange: Rahmen. Grau: je Werk.' + (B ? ' ' + _gzMischText(B) : '') }));

  if (b && zwei) halte.push(_gzRms({ key: 'schrittB', titel: `${_gzName(B)} in der Kette`,
    text: [b.ib > 0 ? `Vorher: ${_gzName(b.x.s[b.ib - 1])}.` : 'Erster Schritt der Kette.',
      b.ib < b.x.s.length - 1 ? `Danach: ${_gzName(b.x.s[b.ib + 1])}.` : 'Letzter Schritt der Kette.',
      B.aus && B.aus.length ? `Auch weiter an: ${namen(B.aus)}.` : ''].filter(Boolean).join(' '),
    vorKlick: () => _vfKette(b.x.k.id), klick: () => _vfPunkt(b.ib), aufbau: () => _vfSchritt(b.x.k.id, b.ib), ziel: () => _vfEl('#lk-linie-det') }));

  halte.push(_gz3d('s5', { key: 'pruefen', titel: 'Prüfen = Kennzahlen',
    text: 'Jedes Teil wird geprüft. Im RMS: Kennzahlen, Reifegrad, nächste Überprüfung.' + (B ? ' ' + _gzPruefung(B) : '') }));

  if (b) halte.push(_gzRms({ key: 'prozessB', titel: `Im Prozess: ${_gzName(B)}`,
    text: `Hier stehen die sieben Bausteine der Standardisierung. ${_gzMischText(B)} Daneben Phase, Eigner, Reifegrad, Kennzahlen.`,
    vorKlick: () => _vfSchritt(b.x.k.id, b.ib), klick: () => _vfEl('#lk-linie-det .lk-linie-det-kopf button'),
    aufbau: () => _vfProzess(b.x.k.id, b.ib), ziel: _gzStdZeile }));

  halte.push(_gz3d('s6', { key: 'ruecklauf', titel: 'Rücklauf = Verbessern',
    text: 'Ausschuss geht zurück in den Ofen. Im RMS gehen Befunde zurück in die Analyse, der Kreis schließt sich.' }));

  halte.push(_gz3d('anlagen', { key: 'anlagen', titel: 'Anlagen = Werkzeug',
    text: 'Erst Ablauf und Regeln, dann das Werkzeug.' + beide.map(o => ` ${_gzName(o)}: ${_gzWerkzeuge(o) || 'offen'}.`).join('') }));

  halte.push(_gz3d('stoerfall', { key: 'stoerfall', titel: 'Störfall = Notfall',
    text: 'Fällt etwas aus, greift der Notfallplan. Im RMS: Notfallpläne, Krisenstab, Vorfälle, im Reiter Notfall.' }));

  halte.push(_gz3d('leitstand', { key: 'leitstand', titel: 'Leitstand = RMS',
    text: 'Von hier sieht man die ganze Halle. Das RMS zeigt alles an einer Stelle, für die Holding und jedes Werk.' }));

  return halte;
}

/* ── Start ─────────────────────────────────────────────────────────────── */

/** Die Zeile in der Startblase der Vorführung. */
function gzStartZeile() {
  return `<div class="vf-feld gz-start"><button class="btn btn-outline btn-sm" onclick="gzVorfuehren()">🏭 Als Gießerei in 3D</button>
    <span class="field-hint">dieselbe Kette, mit zwei Schritten darin</span></div>`;
}

function _gzBlase(html) {
  const b = document.getElementById('vf-blase');
  if (!b) return;
  b.innerHTML = html;
  if (typeof _vfPlatzieren === 'function') _vfPlatzieren();
}

function _gzStartHtml() {
  const ketten = vfKetten();
  const b = gzBeispiele(_gzWahl);
  const optK = ketten.map(x => `<option value="${esc(x.k.id)}"${b && b.x.k.id === x.k.id ? ' selected' : ''}>${esc(x.k.name)} (${_vfBeschrieben(x)}/${x.s.length})</option>`).join('');
  const optS = (sel) => (b ? b.x.s.map((o, i) => `<option value="${esc(_gzSchluessel(o))}"${i === sel ? ' selected' : ''}>${esc(o.kachel.name)}${o.modelle ? '' : ' (ohne Ablauf)'}</option>`).join('') : '');
  return `<div class="vf-kopf"><span class="vf-nr">Vorführung</span><span></span>
      <button class="vf-x" onclick="vfEnde()" aria-label="Vorführung beenden">×</button></div>
    <h4>Das RMS als Gießerei</h4>
    <p>Eine Halle in 3D: Modell, Vorschrift, Erstmuster, Serie, Prüfen und Rücklauf. Zwischendurch zeigt das RMS dieselbe Stelle an zwei Schritten einer Kette.</p>
    ${b ? `<label class="vf-feld">Beispielkette<select id="gz-kette" onchange="gzWahlAendern('kette', this.value)">${optK}</select></label>
    <label class="vf-feld">Erstes Beispiel<select id="gz-a" onchange="gzWahlAendern('a', this.value)">${optS(b.ia)}</select></label>
    <label class="vf-feld">Zweites Beispiel<select id="gz-b" onchange="gzWahlAendern('b', this.value)">${optS(b.ib)}</select></label>`
      : '<p class="field-hint">Ohne Kette mit Schritten zeigt die Halle nur das Bild.</p>'}
    <div class="vf-knoepfe">
      <button class="btn btn-ghost btn-sm" onclick="vfProzesseStarten()">← Zurück</button>
      <span class="vf-tasten">Pfeiltasten · Esc</span>
      <button class="btn btn-primary btn-sm" onclick="gzLos()">Start →</button>
    </div>`;
}

/** Eine Auswahl in der Startblase ändern; eine neue Kette setzt die Beispiele zurück. */
function gzWahlAendern(feld, wert) {
  _gzWahl = Object.assign({}, _gzWahl, { [feld]: wert, geaendert: true });
  if (feld === 'kette') { _gzWahl.a = ''; _gzWahl.b = ''; }
  _gzBlase(_gzStartHtml());
}

/** Der Knopf in der Startblase: Auswahl für die Halle zeigen. */
async function gzVorfuehren() {
  if (!vfDarf()) { if (typeof toast === 'function') toast('Die Vorführung ist nur für Admins.', 'error'); return; }
  const sel = (document.getElementById('vf-kette') || {}).value || '';
  if (!_vfLauf) { await _vfDatenLaden(); await _vfKarte(true); _vfBuehneAuf(''); }
  const gesp = ((_vfKonzern() || {}).vorfuehrung || {}).giesserei || {};   // erst nach dem Laden, sonst fehlt die gespeicherte Wahl
  _gzWahl = { kette: gesp.kette || sel, a: gesp.a || '', b: gesp.b || '', geaendert: false };
  _gzBlase(_gzStartHtml());
}

/** Los: Wahl merken (nur wenn geändert), Halle aufbauen, erster Halt. */
async function gzLos() {
  if (!_vfLauf) return;
  const b = gzBeispiele(_gzWahl);
  const kk = _vfKonzern();
  if (b && _gzWahl && _gzWahl.geaendert && kk && typeof lkDarfSchreiben === 'function' && lkDarfSchreiben()) {
    const neu = { kette: b.x.k.id, a: _gzSchluessel(b.x.s[b.ia]), b: _gzSchluessel(b.x.s[b.ib]) };
    const alt = (kk.vorfuehrung && kk.vorfuehrung.giesserei) || {};
    if (alt.kette !== neu.kette || alt.a !== neu.a || alt.b !== neu.b) {
      const vorher = kk.vorfuehrung;
      kk.vorfuehrung = Object.assign({}, vorher || {}, { giesserei: neu });
      const ok = await lkSpeichern('Vorführung vorbereitet.',
        `Vorführung Gießerei: Beispielkette ${b.x.k.name}, Beispiele ${_gzName(b.x.s[b.ia])} und ${_gzName(b.x.s[b.ib])}`);
      if (!ok) kk.vorfuehrung = vorher;
    }
  }
  if (!_vfLauf) return;
  _gzBlase(`<div class="vf-kopf"><span class="vf-nr">Vorführung</span><span></span>
      <button class="vf-x" onclick="vfEnde()" aria-label="Vorführung beenden">×</button></div>
    <h4>Die Halle wird aufgebaut …</h4><p>Beim ersten Mal holt das RMS die 3D-Bibliothek, das dauert einen Moment.</p>`);
  try { await gzBuehneZeigen(); } catch (e) {
    console.warn('Gießerei:', e);
    if (typeof toast === 'function') toast('Die 3D-Ansicht ließ sich nicht laden: ' + e.message, 'error');
    vfEnde();
    return;
  }
  if (!_vfLauf) return;
  _vfLauf.halte = gzRoute(_gzWahl);
  _vfLauf.i = -1;
  _vfGehe(0, true);
}

/** Ein Klick auf eine Station in der Halle springt zu ihrem Halt. */
function _gzSpringe(key) {
  if (!_vfLauf || !_vfLauf.halte) return;
  const i = _vfLauf.halte.findIndex(h => h.gz === key);
  if (i >= 0 && i !== _vfLauf.i) _vfGehe(i, true);
}

/* ── Die Halle ─────────────────────────────────────────────────────────── */

/**
 * Die Zeilen der Tafel „Hallenplan“: je Bereich der Landkarte seine Ketten, gefärbt nach Art.
 * hervor: Kennung der Beispielkette, sie steht weiß auf der Tafel.
 */
function _gzPlanZeilen(hervor) {
  const ketten = lkKacheln().filter(k => lkIstKette(k) && !lkIstAbgeloest(k));
  return lkBaender().slice(0, 8).map(b => {
    const im = ketten.filter(k => k.band === b.key);
    return { titel: String(b.titel || ''), farbe: _gzBandFarbe(String(b.key || '')), n: im.length,
      ketten: im.map(k => ({ name: _gzKurz(k.name), hervor: !!hervor && k.id === hervor })) };
  });
}

async function _gzLibLaden() {
  if (_gzLib) return _gzLib;
  const basis = new URL(GZ_THREE, document.baseURI).href;
  const [THREE, oc, c2] = await Promise.all([
    import(basis + 'three.module.min.js'), import(basis + 'OrbitControls.js'), import(basis + 'CSS2DRenderer.js')]);
  _gzLib = { THREE, OrbitControls: oc.OrbitControls, CSS2DRenderer: c2.CSS2DRenderer, CSS2DObject: c2.CSS2DObject };
  return _gzLib;
}

/** Die Halle zeigen (beim ersten Mal aufbauen). */
async function gzBuehneZeigen() {
  if (!_gz) {
    const lib = await _gzLibLaden();
    if (!_vfLauf) return;
    try { await Promise.race([document.fonts.load('800 60px Exo'), _vfPause(1200)]); } catch (e) { /* ohne Schrift weiter */ }
    if (!_gz) _gz = _gzAufbauen(lib);
  }
  if (_gz.el.hidden) { _gz.el.hidden = false; _gz.uhr.getDelta(); _gzSchleife(); }
}

/** Die Halle ausblenden, sie bleibt für den nächsten Halt stehen. */
function gzBuehneVerbergen() {
  if (!_gz || _gz.el.hidden) return;
  _gz.el.hidden = true;
  cancelAnimationFrame(_gz.raf); _gz.raf = 0;
}

/** Die Halle abbauen (Ende der Vorführung). */
function gzBuehneWeg() {
  if (!_gz) return;
  cancelAnimationFrame(_gz.raf);
  window.removeEventListener('resize', _gz.groesse);
  try { _gz.renderer.dispose(); _gz.renderer.forceContextLoss(); } catch (e) { /* schon weg */ }   // sonst sammeln sich WebGL-Kontexte
  _gz.el.remove();
  _gz = null;
}

function gzFliege(key) {
  if (!_gz) return;
  const b = _gz.blick(key);
  _gz.flug = { p0: _gz.camera.position.clone(), t0: _gz.controls.target.clone(), p1: b.pos, t1: b.ziel, start: performance.now(), dauer: 1500 };
  _gz.aktiv = key;
  Object.entries(_gz.marken).forEach(([k, d]) => d.classList.toggle('gz-aktiv', k === key));
  _gz.el.classList.toggle('gz-zonen', key === 'mischung');
  _gz.el.classList.toggle('gz-fokus', key !== 'gesamt');   // in der Nähe treten die anderen Schilder zurück
  const st = _gz.stationen[key];
  _gz.ring.visible = !!st;
  if (st) { _gz.ring.position.x = st.g.position.x; _gz.ring.position.z = st.g.position.z; }
}

function _gzSchleife() {
  if (!_gz || _gz.el.hidden) return;
  _gz.schritt();
  _gz.raf = requestAnimationFrame(_gzSchleife);
}

/** Baut die Szene. Rein darstellend: alle Texte darin sind Begriffe, keine Daten. */
function _gzAufbauen(lib) {
  const THREE = lib.THREE;
  const F = { azur: 0x17509E, navy: 0x1A2644, orange: 0xF08300 };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  const el = document.createElement('div');
  el.id = 'gz-buehne'; el.className = 'gz-buehne'; el.hidden = true;
  el.innerHTML = `<div class="gz-titel">Das RMS als Gießerei</div>
    <div class="gz-legende">${['planen', 'umsetzen', 'pruefen', 'anlass'].map(p => `<span><i style="background:${GZ_PHASE[p].farbe}"></i>${GZ_PHASE[p].name}</span>`).join('')}</div>`;
  document.body.appendChild(el);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  el.prepend(renderer.domElement);
  const css = new lib.CSS2DRenderer();
  css.setSize(window.innerWidth, window.innerHeight);
  css.domElement.className = 'gz-marken';
  renderer.domElement.after(css.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe9eef3);
  scene.fog = new THREE.Fog(0xe9eef3, 90, 170);
  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 400);
  const controls = new lib.OrbitControls(camera, renderer.domElement);
  Object.assign(controls, { enableDamping: true, dampingFactor: 0.08, maxPolarAngle: 1.38, minDistance: 5, maxDistance: 110 });

  scene.add(new THREE.HemisphereLight(0xf2f6fb, 0x7d8590, 1.15));
  const sonne = new THREE.DirectionalLight(0xffffff, 1.6);
  sonne.position.set(26, 44, 22); sonne.castShadow = true;
  sonne.shadow.mapSize.set(2048, 2048);
  Object.assign(sonne.shadow.camera, { left: -48, right: 48, top: 36, bottom: -36, near: 1, far: 120 });
  sonne.shadow.bias = -0.0005;
  scene.add(sonne);

  /* Helfer */
  const mat = (farbe, extra = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: farbe, roughness: 0.8, metalness: 0.05 }, extra));
  const metall = (farbe = 0x5b6470) => mat(farbe, { roughness: 0.35, metalness: 0.85 });
  const glut = (staerke = 2.2) => new THREE.MeshStandardMaterial({ color: 0xffb347, emissive: F.orange, emissiveIntensity: staerke, roughness: 0.4 });
  const schatten = (o) => { o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); return o; };
  const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); return o; };
  const zyl = (rO, rU, h, m, x = 0, y = 0, z = 0, seg = 24) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(rO, rU, h, seg), m); o.position.set(x, y, z); return o; };
  const leinwand = (b, h, malen) => {
    const c = document.createElement('canvas'); c.width = b; c.height = h;
    malen(c.getContext('2d'), b, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  };
  /* Text auf Tafeln: umbrechen, mittig setzen, klein genug für das längste Wort (nicht unter min) */
  const tafelText = (c) => {
    const umbruch = (text, breite, max) => {
      const zl = []; let z = '';
      String(text).split(/\s+/).filter(Boolean).forEach(wort => {
        const t = z ? z + ' ' + wort : wort;
        if (!z || c.measureText(t).width <= breite) z = t; else { zl.push(z); z = wort; }
      });
      if (z) zl.push(z);
      if (zl.length > max) { zl.length = max; zl[max - 1] += ' …'; }
      return zl;
    };
    const schreibe = (zl, x, mitte, abstand) => zl.forEach((t, m) => c.fillText(t, x, mitte - (zl.length - 1) * abstand / 2 + m * abstand));
    const passend = (text, breite, gewicht, groesse, min) => {
      c.font = `${gewicht} ${groesse}px Exo, sans-serif`;
      const laengstes = Math.max(1, ...String(text).split(/\s+/).map(x => c.measureText(x).width));
      const g = Math.max(min, Math.min(groesse, Math.floor(groesse * breite / laengstes)));
      c.font = `${gewicht} ${g}px Exo, sans-serif`;
      return g;
    };
    return { umbruch, schreibe, passend };
  };
  const klickbar = [], marken = {};
  const markiere = (obj, key) => { obj.traverse(o => { if (o.isMesh) { o.userData.key = key; klickbar.push(o); } }); return obj; };
  const marke = (key, obj, y, klein = false) => {
    const t = GZ_TEILE[key];
    const d = document.createElement('div');
    d.className = 'gz-marke' + (klein ? ' gz-klein' : '');
    d.style.setProperty('--c', GZ_PHASE[t.phase].farbe);
    d.innerHTML = `${t.nr ? `<span class="gz-n">${t.nr}</span>` : ''}<div><b>${esc(t.titel)}</b><span class="gz-r">= ${esc(t.rms)}</span></div>`;
    d.addEventListener('pointerdown', e => e.stopPropagation());
    d.addEventListener('click', e => { e.stopPropagation(); _gzSpringe(key); });
    const o = new lib.CSS2DObject(d); o.position.set(0, y, 0); obj.add(o);
    marken[key] = d;
  };
  const bodenText = (text, farbe, x, z) => {
    const d = document.createElement('div'); d.className = 'gz-boden'; d.style.setProperty('--c', farbe); d.textContent = text;
    const o = new lib.CSS2DObject(d); o.position.set(x, 0.1, z); scene.add(o);
  };

  /* Halle, vorn offen */
  const A = 22, B = 13;
  const aufRing = (grad, f = 1) => { const t = grad * Math.PI / 180; return V(A * f * Math.cos(t), 0, B * f * Math.sin(t)); };
  const boden = new THREE.Mesh(new THREE.PlaneGeometry(80, 56), mat(0xd3d9e0, { roughness: 0.95 }));
  boden.rotation.x = -Math.PI / 2; boden.receiveShadow = true; scene.add(boden);
  const gitter = new THREE.GridHelper(80, 40, 0xc3cbd5, 0xc8d0d9); gitter.position.y = 0.005; scene.add(gitter);
  const streifen = mat(F.orange, { roughness: 0.6 });
  [-21.5, 21.5].forEach(z => scene.add(box(66, 0.02, 0.25, streifen, 0, 0.012, z)));
  [-33, 33].forEach(x => scene.add(box(0.25, 0.02, 43.2, streifen, x, 0.012, 0)));
  const stahl = mat(F.navy, { roughness: 0.55, metalness: 0.4 });
  for (let x = -24; x <= 24; x += 12) scene.add(schatten(box(0.9, 14, 0.9, stahl, x, 7, -24)));
  for (const x of [-36, 36]) for (let z = -24; z <= 24; z += 12) scene.add(schatten(box(0.9, 14, 0.9, stahl, x, 7, z)));
  scene.add(box(72.9, 0.6, 0.5, stahl, 0, 14.2, -24));
  for (const x of [-36, 36]) scene.add(box(0.5, 0.6, 48.9, stahl, x, 14.2, 0));
  for (const x of [-34.6, 34.6]) {
    scene.add(schatten(box(0.6, 0.6, 47.4, stahl, x, 12, 0)));
    for (let z = -24; z <= 24; z += 12) scene.add(box(1.4, 0.35, 0.35, stahl, x + Math.sign(x) * 0.7, 11.6, z));
  }
  const wand = mat(0xdfe4ea, { roughness: 0.95 });
  scene.add(schatten(box(73, 4, 0.3, wand, 0, 2, -24.3)));
  for (const x of [-36.3, 36.3]) scene.add(schatten(box(0.3, 4, 48.6, wand, x, 2, 0)));

  /* Kreislauf auf dem Boden */
  const band = (a0, a1, breite, farbe, hoehe, deckkraft) => {
    const seg = 72, pos = [], idx = [];
    for (let i = 0; i <= seg; i++) {
      const t = (a0 + (a1 - a0) * i / seg) * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
      const nx = B * c, nz = A * s, nl = Math.hypot(nx, nz), x = A * c, z = B * s;
      pos.push(x - nx / nl * breite / 2, hoehe, z - nz / nl * breite / 2, x + nx / nl * breite / 2, hoehe, z + nz / nl * breite / 2);
      if (i < seg) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: farbe, transparent: deckkraft < 1, opacity: deckkraft, roughness: 0.9, side: THREE.DoubleSide, depthWrite: false }));
    m.receiveShadow = true; scene.add(m);
  };
  band(0, 360, 2.4, 0xbfc8d3, 0.02, 1);
  band(158, 262, 2.9, F.azur, 0.03, 0.55);
  band(278, 382, 2.9, F.orange, 0.03, 0.6);
  band(38, 142, 2.9, F.navy, 0.03, 0.5);
  [['planen', 211], ['umsetzen', 330], ['pruefen', 90]].forEach(([p, grad]) => { const q = aufRing(grad, 0.7); bodenText(GZ_PHASE[p].name, GZ_PHASE[p].farbe, q.x, q.z); });
  const pfeilForm = new THREE.Shape(); pfeilForm.moveTo(0.55, 0); pfeilForm.lineTo(-0.35, 0.5); pfeilForm.lineTo(-0.1, 0); pfeilForm.lineTo(-0.35, -0.5); pfeilForm.closePath();
  const pfeilGeo = new THREE.ShapeGeometry(pfeilForm); pfeilGeo.rotateX(-Math.PI / 2);
  const pfeilMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const pfeile = [];
  for (let i = 0; i < 28; i++) { const p = new THREE.Mesh(pfeilGeo, pfeilMat); p.position.y = 0.05; scene.add(p); pfeile.push({ m: p, t0: i / 28 }); }

  /* Figuren */
  const figur = () => {
    const g = new THREE.Group();
    const hose = mat(F.navy), jacke = mat(0x2b4a7a), weste = mat(F.orange, { roughness: 0.6 }), haut = mat(0xe2b98f);
    g.add(box(0.22, 0.8, 0.26, hose, -0.14, 0.4, 0), box(0.22, 0.8, 0.26, hose, 0.14, 0.4, 0));
    const koerper = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.55, 4, 12), jacke); koerper.position.y = 1.25; g.add(koerper);
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.345, 0.345, 0.12, 16), weste); w.position.y = 1.2; g.add(w);
    const kopf = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), haut); kopf.position.y = 1.86; g.add(kopf);
    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), weste); helm.position.y = 1.93; g.add(helm);
    g.add(zyl(0.32, 0.32, 0.04, weste, 0, 1.94, 0.04));
    return schatten(g);
  };

  /* Stationen */
  const stationen = {}, anim = {};
  const holz = mat(0xc49a5c, { roughness: 0.7 }), sand = mat(0xb8ab92, { roughness: 1 }), guss = metall(0x56606c);
  const nabe = (m) => {
    const g = new THREE.Group();
    const k = zyl(0.42, 0.42, 1.3, m); k.rotation.z = Math.PI / 2; g.add(k);
    for (const x of [-0.6, 0.6]) { const f = zyl(0.8, 0.8, 0.16, m, x); f.rotation.z = Math.PI / 2; g.add(f); }
    const bohr = zyl(0.2, 0.2, 1.34, mat(0x2a2f38)); bohr.rotation.z = Math.PI / 2; g.add(bohr);
    return schatten(g);
  };
  const station = (key, grad, bauen, markeY) => {
    const g = new THREE.Group(); g.position.copy(aufRing(grad)); scene.add(g);
    bauen(g); schatten(g); markiere(g, key); marke(key, g, markeY);
    const meister = figur(); meister.position.set(2.7, 0, 1.4); meister.rotation.y = -0.5; g.add(meister); markiere(meister, 'meister');
    stationen[key] = { g, meister };
  };

  station('s1', 180, g => {
    g.add(box(3.8, 0.15, 1.7, holz, 0, 1.0, 0));
    for (const [x, z] of [[-1.7, -0.7], [1.7, -0.7], [-1.7, 0.7], [1.7, 0.7]]) g.add(box(0.12, 1.0, 0.12, stahl, x, 0.5, z));
    const modell = nabe(holz); modell.position.set(-0.85, 1.9, 0); g.add(modell); anim.modell = modell;
    const kasten = box(1.5, 0.8, 1.3, sand, 1.0, 1.475, 0); g.add(kasten);
    const rahmen = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.52, 0.82, 1.32)), new THREE.LineBasicMaterial({ color: F.navy }));
    rahmen.position.copy(kasten.position); g.add(rahmen);
    const abdruck = new THREE.Mesh(new THREE.CircleGeometry(0.42, 28), mat(0x6b5f4b)); abdruck.rotation.x = -Math.PI / 2; abdruck.position.set(1.0, 1.877, 0); g.add(abdruck);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 0.16), mat(0x6b5f4b)); fl.rotation.x = -Math.PI / 2; fl.position.set(1.0, 1.878, 0); g.add(fl);
  }, 4.3);

  station('s2', 240, g => {
    g.add(zyl(0.09, 0.09, 1.8, stahl, 0, 0.9, -0.2), zyl(0.5, 0.6, 0.12, stahl, 0, 0.06, -0.2));
    const tex = leinwand(512, 640, (c, w, h) => {
      c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#1A2644'; c.fillRect(0, 0, w, 96);
      c.fillStyle = '#ffffff'; c.font = '700 48px Exo, sans-serif'; c.fillText('Gießvorschrift', 32, 64);
      ['Legierung', 'Temperatur', 'Toleranzen', 'Prüfung'].forEach((z, i) => {
        const y = 170 + i * 105;
        c.fillStyle = '#1A2644'; c.font = '600 34px Exo, sans-serif'; c.fillText(z, 32, y);
        c.fillStyle = '#dce6f2'; c.beginPath(); c.roundRect(32, y + 18, 300 + (i % 2) * 90, 22, 11); c.fill();
      });
      c.fillStyle = '#17509E'; c.font = '800 150px Exo, sans-serif'; c.fillText('§', w - 130, h - 40);
    });
    const tafel = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 2.5), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }));
    tafel.position.set(0, 2.85, -0.05); tafel.rotation.x = -0.22; g.add(tafel);
    const ruecken = box(2.08, 2.58, 0.06, stahl, 0, 2.85, -0.1); ruecken.rotation.x = -0.22; g.add(ruecken);
    g.add(zyl(0.32, 0.4, 0.15, stahl, 1.7, 0.075, 0));
    g.add(zyl(0.13, 0.13, 2.2, new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, roughness: 0.1 }), 1.7, 1.45, 0));
    g.add(zyl(0.07, 0.07, 1.5, glut(1.6), 1.7, 1.05, 0));
    const kugel = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), glut(1.6)); kugel.position.set(1.7, 0.42, 0); g.add(kugel);
  }, 4.9);

  station('s3', 300, g => {
    g.add(zyl(1.1, 1.2, 1.1, mat(0xc9d3e0), 0, 0.55, 0));
    const teil = nabe(guss); teil.position.set(0, 1.95, 0); g.add(teil); anim.muster = teil;
    const kegel = new THREE.Mesh(new THREE.ConeGeometry(1.5, 4.2, 32, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff6e0, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide }));
    kegel.position.set(0, 3.2, 0); g.add(kegel);
    g.add(zyl(0.25, 0.25, 0.2, stahl, 0, 5.4, 0));
    const haken = leinwand(128, 128, (c) => {
      c.fillStyle = '#17509E'; c.beginPath(); c.arc(64, 64, 60, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#fff'; c.lineWidth = 14; c.lineCap = 'round'; c.lineJoin = 'round';
      c.beginPath(); c.moveTo(34, 66); c.lineTo(56, 88); c.lineTo(96, 42); c.stroke();
    });
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: haken })); sp.scale.set(0.9, 0.9, 1); sp.position.set(1.35, 3.0, 0.3); g.add(sp); anim.haken = sp;
  }, 6.0);

  const kaltAnguss = mat(0x5a4f3d), glutAnguss = glut(2.4);
  station('s4', 360, g => {
    g.add(box(7.6, 0.5, 1.6, stahl, 0, 0.55, 0));
    for (let x = -3.6; x <= 3.6; x += 0.6) { const r = zyl(0.12, 0.12, 1.62, metall(0x8a8f98), x, 0.82, 0, 10); r.rotation.x = Math.PI / 2; g.add(r); }
    anim.formen = [];
    for (let i = 0; i < 6; i++) {
      const f = new THREE.Group();
      f.add(box(1.0, 0.75, 1.1, sand, 0, 0.375, 0));
      const anguss = new THREE.Mesh(new THREE.CircleGeometry(0.2, 18), kaltAnguss); anguss.rotation.x = -Math.PI / 2; anguss.position.y = 0.752; f.add(anguss);
      f.position.y = 0.95; g.add(f); anim.formen.push({ f, anguss, u: i / 6 });
    }
    for (const z of [-1.4, 1.4]) g.add(box(0.25, 5.6, 0.25, stahl, -0.4, 2.8, z));
    g.add(box(0.3, 0.3, 3.1, stahl, -0.4, 5.6, 0));
    g.add(zyl(0.04, 0.04, 1.1, stahl, -0.2, 5.0, 0, 8));
    const pfanne = new THREE.Group();
    pfanne.add(zyl(0.9, 0.65, 1.3, mat(0x2d3340, { roughness: 0.5, metalness: 0.5 })));
    const schmelze = new THREE.Mesh(new THREE.CircleGeometry(0.82, 28), glut(2.6)); schmelze.rotation.x = -Math.PI / 2; schmelze.position.y = 0.66; pfanne.add(schmelze);
    pfanne.position.set(0, 3.7, 0); pfanne.rotation.z = -0.55; g.add(pfanne);
    const strahl = zyl(0.09, 0.13, 2.6, glut(3), 1.1, 2.45, 0, 12); g.add(strahl); anim.strahl = strahl;
    const licht = new THREE.PointLight(F.orange, 40, 10, 2); licht.position.set(1.1, 2.2, 0.8); g.add(licht); anim.gusslicht = licht;
    const n = 90, pos = new Float32Array(n * 3);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.add(new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffc061, size: 0.09, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })));
    anim.funken = { geo, pos, teile: Array.from({ length: n }, () => ({ p: V(1.1, 1.75, 0), v: V(0, 0, 0), leben: Math.random() * 0.7 })) };
  }, 6.6);

  station('s5', 60, g => {
    g.add(box(3.6, 0.12, 1.8, mat(0x9aa5b1, { metalness: 0.5, roughness: 0.4 }), 0, 1.0, 0));
    for (const [x, z] of [[-1.6, -0.75], [1.6, -0.75], [-1.6, 0.75], [1.6, 0.75]]) g.add(box(0.12, 1.0, 0.12, stahl, x, 0.5, z));
    const t1 = nabe(guss); t1.scale.setScalar(0.7); t1.position.set(-0.9, 1.62, 0.15); g.add(t1);
    const t2 = nabe(guss); t2.scale.setScalar(0.7); t2.position.set(0.9, 1.62, 0.15); t2.rotation.y = 0.7; g.add(t2);
    const lupe = new THREE.Group();
    lupe.add(new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 10, 32), stahl));
    lupe.add(new THREE.Mesh(new THREE.CircleGeometry(0.4, 28), new THREE.MeshStandardMaterial({ color: 0xcfe3f5, transparent: true, opacity: 0.35, roughness: 0.05 })));
    lupe.add(zyl(0.06, 0.06, 0.8, stahl, 0, -0.8, 0, 10));
    lupe.position.set(-0.6, 2.6, 0.6); lupe.rotation.z = 0.5; g.add(lupe);
    const tex = leinwand(512, 320, (c, w, h) => {
      c.fillStyle = '#1A2644'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#ffffff'; c.font = '700 34px Exo, sans-serif'; c.fillText('Kennzahlen', 26, 50);
      [0.45, 0.62, 0.55, 0.74, 0.81, 0.88].forEach((v, i, a) => { c.fillStyle = i === a.length - 1 ? '#F08300' : '#99B7CD'; c.fillRect(34 + i * 74, h - 28 - v * 200, 46, v * 200); });
      c.strokeStyle = '#ffffff'; c.lineWidth = 2; c.beginPath(); c.moveTo(26, h - 26); c.lineTo(w - 20, h - 26); c.stroke();
    });
    g.add(box(0.12, 2.6, 0.12, stahl, 0, 1.3, -1.2));
    const schirm = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.5), new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.55 }));
    schirm.position.set(0, 3.2, -1.13); g.add(schirm);
    g.add(box(2.5, 1.6, 0.08, stahl, 0, 3.2, -1.2));
  }, 4.9);

  station('s6', 120, g => {
    g.add(zyl(1.5, 1.6, 2.0, mat(0x343c4a, { roughness: 0.5, metalness: 0.5 }), 0, 1.0, 0, 32));
    const rand = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.18, 12, 40), mat(0x8a8f98)); rand.rotation.x = Math.PI / 2; rand.position.y = 2.0; g.add(rand);
    const oben = new THREE.Mesh(new THREE.CircleGeometry(1.3, 36), glut(2.4)); oben.rotation.x = -Math.PI / 2; oben.position.y = 1.97; g.add(oben); anim.ofenGlut = oben;
    const licht = new THREE.PointLight(F.orange, 60, 12, 2); licht.position.set(0, 3.2, 0); g.add(licht); anim.ofenLicht = licht;
    const rutsche = box(2.8, 0.12, 0.8, metall(0x8a8f98), 2.55, 2.55, 0); rutsche.rotation.z = 0.33; g.add(rutsche);
    g.add(box(0.15, 3.0, 0.15, stahl, 3.75, 1.5, 0));
    anim.rueck = [0, 0.33, 0.66].map(u => { const s = zyl(0.18, 0.22, 0.34, guss, 0, 0, 0, 12); g.add(s); return { s, u }; });
  }, 4.4);

  /* Gussteil vor dem Serienguss: die Mischform des zweiten Beispiels, eine Zone je Stufe */
  const bspTeil = gzBeispiele(_gzWahl);
  const mischung = _gzMischung(bspTeil ? bspTeil.x.s[bspTeil.ib] : null);
  const teil = new THREE.Group(); teil.position.set(-5.0, 0, 1.2); stationen.s4.g.add(teil);
  teil.add(zyl(0.95, 1.05, 0.5, stahl, 0, 0.25, 0));
  // Ohne Eintrag: die drei Stufen blass, damit die Farben trotzdem erklärt sind
  const offen = !mischung.length;
  const zonen = offen ? Object.keys(GZ_STUFEN).map(key => ({ key, anteil: null })) : mischung;
  let yZone = 0.5;
  zonen.forEach(x => {
    const h = 3.0 * (x.anteil != null ? x.anteil : 100 / zonen.length) / 100;
    const farbe = GZ_STUFEN[x.key].farbe;
    teil.add(zyl(0.8, 0.8, Math.max(0.05, h - 0.06), mat(farbe, offen ? { roughness: 0.6, transparent: true, opacity: 0.45, depthWrite: false } : { roughness: 0.6, metalness: 0.1 }), 0, yZone + h / 2, 0, 40));
    const anker = document.createElement('div'); anker.className = 'gz-zone-anker';
    const schild = document.createElement('div'); schild.className = 'gz-zone' + (offen ? ' gz-zone-offen' : ''); schild.style.setProperty('--c', farbe);
    schild.textContent = x.bausteine ? `${GZ_STUFEN[x.key].kurz}: ${x.bausteine.join(', ')}`
      : offen ? `${GZ_STUFEN[x.key].lang}: ?` : `${x.anteil != null ? x.anteil + ' % ' : ''}${GZ_STUFEN[x.key].lang}`;
    anker.appendChild(schild);
    const o = new lib.CSS2DObject(anker); o.position.set(0.95, yZone + h / 2, 0); teil.add(o);
    yZone += h;
  });
  schatten(teil); markiere(teil, 'mischung'); marke('mischung', teil, 4.3, true);

  /* Störfall: Rundumleuchte und Notfallschrank vorn */
  const mast = new THREE.Group(); mast.position.set(0, 0, 18); scene.add(mast);
  mast.add(box(0.16, 3.8, 0.16, stahl, -0.9, 1.9, 0));
  mast.add(zyl(0.3, 0.3, 0.12, stahl, -0.9, 3.86, 0));
  mast.add(zyl(0.28, 0.28, 0.45, new THREE.MeshStandardMaterial({ color: 0xffd08a, transparent: true, opacity: 0.55, emissive: F.orange, emissiveIntensity: 0.6 }), -0.9, 4.15, 0));
  const fluegel = box(0.44, 0.3, 0.06, glut(3.2), -0.9, 4.15, 0); mast.add(fluegel);
  const notTex = leinwand(256, 320, (c, w) => {
    c.fillStyle = '#F08300'; c.fillRect(0, 0, w, 320);
    c.fillStyle = '#ffffff'; c.font = '800 40px Exo, sans-serif'; c.textAlign = 'center'; c.fillText('Notfall', w / 2, 70);
    c.fillRect(w / 2 - 18, 120, 36, 120); c.fillRect(w / 2 - 60, 162, 120, 36);
  });
  mast.add(box(1.3, 1.7, 0.5, mat(F.orange, { roughness: 0.5 }), 0.6, 0.95, 0));
  const notTuer = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.5), new THREE.MeshStandardMaterial({ map: notTex, roughness: 0.5 }));
  notTuer.position.set(0.6, 0.95, 0.26); mast.add(notTuer);
  schatten(mast); markiere(mast, 'stoerfall'); marke('stoerfall', mast, 5.0, true);
  const mastLicht = new THREE.SpotLight(F.orange, 0, 14, 0.5, 0.6, 1.5); mast.add(mastLicht); mastLicht.position.set(-0.9, 4.15, 0);
  const mastZiel = new THREE.Object3D(); mast.add(mastZiel); mastLicht.target = mastZiel;
  bodenText(GZ_PHASE.anlass.name, GZ_PHASE.anlass.farbe, 0, 20.4);
  marke('meister', stationen.s5.meister, 2.6, true);

  /* Leitstand in der Mitte */
  const leitstand = new THREE.Group(); scene.add(leitstand);
  leitstand.add(zyl(0.9, 1.0, 6.2, stahl, 0, 3.1, 0));
  leitstand.add(box(8.2, 0.3, 5.8, stahl, 0, 6.35, 0));
  const glas = box(7.8, 2.8, 5.4, new THREE.MeshStandardMaterial({ color: 0x99B7CD, transparent: true, opacity: 0.3, roughness: 0.1, metalness: 0.2, depthWrite: false }), 0, 7.9, 0);
  leitstand.add(glas);
  const kanten = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(7.8, 2.8, 5.4)), new THREE.LineBasicMaterial({ color: F.navy })); kanten.position.copy(glas.position); leitstand.add(kanten);
  for (const x of [-3.9, -1.3, 1.3, 3.9]) for (const z of [-2.7, 2.7]) leitstand.add(box(0.12, 2.8, 0.12, stahl, x, 7.9, z));
  leitstand.add(box(8.4, 0.35, 6.0, stahl, 0, 9.47, 0));
  leitstand.add(box(5.4, 0.8, 1.0, mat(0x2d3a55), 0, 6.9, -0.8));
  const schirmMat = new THREE.MeshStandardMaterial({ color: 0x0d1a33, emissive: F.azur, emissiveIntensity: 1.3 });
  for (let i = 0; i < 4; i++) { const s = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.62), schirmMat); s.position.set(-1.8 + i * 1.2, 7.75, -0.28); leitstand.add(s); }
  for (const x of [-2.9, -0.8]) { const p = figur(); p.scale.setScalar(0.9); p.position.set(x, 6.5, 0.6); p.rotation.y = Math.PI; leitstand.add(p); }
  const rmsTex = leinwand(512, 160, (c, w, h) => {
    c.fillStyle = '#17509E'; c.beginPath(); c.roundRect(0, 0, w, h, 24); c.fill();
    c.fillStyle = '#ffffff'; c.font = '800 96px Exo, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('RMS', w / 2, h / 2 + 4);
  });
  for (const r of [0, Math.PI]) {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.06), new THREE.MeshStandardMaterial({ map: rmsTex, emissive: 0xffffff, emissiveMap: rmsTex, emissiveIntensity: 0.35 }));
    s.position.set(0, 10.35, r ? -0.02 : 0.02); s.rotation.y = r; leitstand.add(s);
  }
  leitstand.add(box(3.5, 1.1, 0.03, stahl, 0, 10.35, 0));
  schatten(leitstand); markiere(leitstand, 'leitstand'); marke('leitstand', leitstand, 12.9);

  /* Hallenplan hinten links: die Landkarte als Tafel, Bereiche als Bänder, Ketten als Pfeile */
  const plan = new THREE.Group(); plan.position.set(-29, 0, -15); plan.rotation.y = 0.6; scene.add(plan);
  for (const x of [-4.9, 4.9]) plan.add(box(0.2, 6.9, 0.2, stahl, x, 3.45, 0));
  const bsp = gzBeispiele(_gzWahl);
  const zeilen = _gzPlanZeilen(bsp ? bsp.x.k.id : '');
  const planTex = leinwand(2048, 1024, (c, w, h) => {
    const { umbruch, schreibe, passend } = tafelText(c);
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h);
    c.textBaseline = 'middle';
    c.fillStyle = '#1A2644'; c.font = '800 64px Exo, sans-serif'; c.fillText('Hallenplan', 40, 62);
    const oben = 112, unten = h - 28, luecke = 12, n = Math.max(1, zeilen.length);
    const zh = (unten - oben - luecke * (n - 1)) / n;
    zeilen.forEach((z, i) => {
      const y = oben + i * (zh + luecke);
      c.fillStyle = z.farbe;
      c.globalAlpha = 0.12; c.beginPath(); c.roundRect(30, y, w - 60, zh, 14); c.fill(); c.globalAlpha = 1;
      c.beginPath(); c.roundRect(30, y, 330, zh, 14); c.fill();
      c.fillStyle = '#ffffff';
      const gt = passend(z.titel, 290, 700, 28, 18);
      schreibe(umbruch(z.titel, 290, 3), 50, y + zh / 2, gt * 1.15);
      const x0 = 382, x1 = w - 46, feld = Math.min(280, (x1 - x0) / Math.max(1, z.ketten.length));
      const spitze = Math.min(26, feld * 0.14), ph = zh - 26, py = y + 13;
      z.ketten.forEach((k, j) => {
        const x = x0 + j * feld, pw = feld - 6;
        c.beginPath();
        c.moveTo(x, py); c.lineTo(x + pw - spitze, py); c.lineTo(x + pw, py + ph / 2);
        c.lineTo(x + pw - spitze, py + ph); c.lineTo(x, py + ph); c.lineTo(x + spitze, py + ph / 2); c.closePath();
        c.fillStyle = k.hervor ? '#ffffff' : z.farbe; c.fill();
        if (k.hervor) { c.lineWidth = 7; c.strokeStyle = z.farbe; c.stroke(); }
        c.save(); c.clip();
        c.fillStyle = k.hervor ? z.farbe : '#ffffff';
        const tb = pw - spitze * 2 - 12, gk = passend(k.name, tb, k.hervor ? 800 : 600, 24, 15);
        schreibe(umbruch(k.name, tb, 3), x + spitze + 8, py + ph / 2, gk * 1.15);
        c.restore();
      });
    });
  });
  const planTafel = new THREE.Mesh(new THREE.PlaneGeometry(10, 5),
    new THREE.MeshStandardMaterial({ map: planTex, roughness: 0.6, emissive: 0xffffff, emissiveMap: planTex, emissiveIntensity: 0.25 }));
  planTafel.position.set(0, 4, 0.06); plan.add(planTafel);
  plan.add(box(10.18, 5.18, 0.08, stahl, 0, 4, 0));
  schatten(plan); planTafel.receiveShadow = false;   // lesbar ohne Schatten der Stützen
  markiere(plan, 'hallenplan'); marke('hallenplan', plan, 7.0);

  /* Modelllager an der Rückwand: je Kette ein Fach, je Prozess ein Kasten. Holz mit Ablauf, grau nur erkannt, blau das Beispiel */
  const lager = new THREE.Group(); lager.position.set(-17, 0, -21.4); scene.add(lager);
  const erkannt = gzErkannt(), suche = erkannt.beispiel;
  const fachN = Math.max(1, erkannt.faecher.length), fachB = Math.min(0.46, 12 / fachN), lagerB = Math.max(4, fachN * fachB);
  const reihen = Math.min(12, Math.max(4, ...erkannt.faecher.map(f => f.kaesten.length))), reiheH = 4.2 / reihen, lagerY = 0.75;
  for (const x of [-lagerB / 2 - 0.12, lagerB / 2 + 0.12]) for (const z of [-0.4, 0.4]) lager.add(box(0.14, 6.6, 0.14, stahl, x, 3.3, z));
  for (let r = 0; r <= reihen; r++) lager.add(box(lagerB + 0.24, 0.035, 0.85, stahl, 0, lagerY + r * reiheH, 0));
  const kasten = { ja: [], nein: [], beispiel: [] };
  erkannt.faecher.forEach((f, i) => {
    const x = (i - (fachN - 1) / 2) * fachB;
    lager.add(box(fachB * 0.86, 0.34, 0.08, mat(f.farbe, { roughness: 0.6 }), x, lagerY - 0.25, 0.42));
    f.kaesten.map((ja, n) => ({ ja, b: !!suche && suche.fach === i && suche.kasten === n })).slice(0, reihen).sort((p, q) => Number(q.ja) - Number(p.ja))
      .forEach((z, r) => (z.b ? kasten.beispiel : z.ja ? kasten.ja : kasten.nein).push([x, lagerY + r * reiheH + reiheH * 0.4]));
  });
  const kastenGeo = new THREE.BoxGeometry(fachB * 0.76, reiheH * 0.7, 0.72), platz = new THREE.Matrix4();
  [[kasten.ja, mat(0xd08a35, { roughness: 0.7 })], [kasten.nein, mat(0xb9c2cd, { roughness: 0.9 })], [kasten.beispiel, mat(0x17509e, { roughness: 0.5 })]].forEach(([liste, m]) => {
    if (!liste.length) return;
    const im = new THREE.InstancedMesh(kastenGeo, m, liste.length);
    liste.forEach(([x, y], i) => im.setMatrixAt(i, platz.makeTranslation(x, y, 0.02)));
    im.computeBoundingSphere(); lager.add(im);
  });
  const tafelH = suche ? 300 : 220;
  const lagerTex = leinwand(1536, tafelH, (c, w, h) => {
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h);
    c.textBaseline = 'middle';
    c.fillStyle = '#1A2644'; c.font = '800 62px Exo, sans-serif'; c.fillText('Modelllager', 36, 62);
    c.font = '600 40px Exo, sans-serif'; c.fillText('je Kette ein Fach, je Prozess ein Kasten', 470, 64);
    [{ farbe: '#d08a35', text: `mit Ablauf: ${erkannt.beschrieben}`, x: 36 },
      { farbe: '#b9c2cd', text: `nur erkannt: ${erkannt.prozesse - erkannt.beschrieben}`, x: 560 }].forEach(({ farbe, text, x }) => {
      c.fillStyle = farbe; c.beginPath(); c.roundRect(x, 130, 56, 56, 8); c.fill();
      c.fillStyle = '#1A2644'; c.font = '700 46px Exo, sans-serif'; c.fillText(text, x + 78, 160);
    });
    if (suche) {
      c.fillStyle = '#17509E'; c.beginPath(); c.roundRect(36, 212, 56, 56, 8); c.fill();
      c.fillStyle = '#1A2644'; c.font = '700 46px Exo, sans-serif';
      c.fillText(`${suche.nr} ${_gzKurz(suche.name)}, Kette ${suche.kette}`.trim(), 114, 242, w - 150);
    }
  });
  const lagerBr = Math.min(lagerB, 9), lagerTafel = new THREE.Mesh(new THREE.PlaneGeometry(lagerBr, lagerBr * tafelH / 1536),
    new THREE.MeshStandardMaterial({ map: lagerTex, roughness: 0.6, emissive: 0xffffff, emissiveMap: lagerTex, emissiveIntensity: 0.25 }));
  const tafelY = suche ? 5.98 : 5.85;
  lagerTafel.position.set(0, tafelY, 0.5); lager.add(lagerTafel);
  lager.add(box(lagerB + 0.24, lagerBr * tafelH / 1536 + 0.14, 0.06, stahl, 0, tafelY, 0.45));
  schatten(lager); lagerTafel.receiveShadow = false;
  markiere(lager, 'lager'); marke('lager', lager, 7.5);

  /* Gießprogramm hinten rechts: kurzfristig die Hebel, was schon läuft, danach die ganze Kette */
  const programm = new THREE.Group(); programm.position.set(29, 0, -15); programm.rotation.y = -0.6; scene.add(programm);
  for (const x of [-4.9, 4.9]) programm.add(box(0.2, 6.9, 0.2, stahl, x, 3.45, -0.14));
  const prog = gzProgramm(_gzWahl);
  const progTex = leinwand(2048, 1024, (c, w, h) => {
    const { umbruch, schreibe, passend } = tafelText(c);
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h);
    c.textBaseline = 'middle';
    c.fillStyle = '#1A2644'; c.font = '800 64px Exo, sans-serif'; c.fillText('Gießprogramm', 40, 62);
    const oben = 118, luecke = 18, zh = (h - 30 - oben - 2 * luecke) / 3, x0 = 452, x1 = w - 46;
    const zeile = (i, farbe, titel, unter) => {
      const y = oben + i * (zh + luecke);
      c.fillStyle = farbe;
      c.globalAlpha = 0.12; c.beginPath(); c.roundRect(30, y, w - 60, zh, 16); c.fill(); c.globalAlpha = 1;
      c.beginPath(); c.roundRect(30, y, 400, zh, 16); c.fill();
      c.fillStyle = '#ffffff';
      const g = passend(titel, 350, 800, 46, 26), zl = umbruch(titel, 350, 2);
      schreibe(zl, 54, y + zh / 2 - (unter ? 34 : 0), g * 1.15);
      if (unter) { const u = passend(unter, 350, 600, 32, 20); schreibe(umbruch(unter, 350, 2), 54, y + zh / 2 + 62, u * 1.15); }
      return y;
    };
    // Karten zu viert nebeneinander, bis zu zwei Reihen: so bleiben lange Namen lesbar. Leer = freier Platz im Fokus
    const karten = (y, liste, frei, farbe, beispiel) => {
      const gezeigt = liste.slice(0, 8), alle = Math.min(8, gezeigt.length + frei), rn = alle > 4 ? 2 : 1;
      const feld = (x1 - x0) / 4, b = feld - 16, ph = (zh - 40 - (rn - 1) * 14) / rn;
      const ort = (j) => ({ x: x0 + (j % 4) * feld, y: y + 20 + Math.floor(j / 4) * (ph + 14) });
      const karte = (j) => { const p = ort(j); c.beginPath(); c.roundRect(p.x, p.y, b, ph, 14); };
      gezeigt.forEach((name, j) => {
        c.fillStyle = farbe; karte(j); c.fill();
        const text = j === 7 && liste.length > 8 ? `und ${liste.length - 7} weitere` : name;
        c.fillStyle = '#ffffff';
        const p = ort(j), g = passend(text, b - 32, 700, 40, 17);
        schreibe(umbruch(text, b - 32, rn > 1 ? 2 : 4), p.x + 16, p.y + ph / 2, g * 1.12);
      });
      c.setLineDash([14, 10]); c.lineWidth = 4; c.strokeStyle = farbe;
      for (let j = gezeigt.length; j < alle; j++) {
        karte(j); c.stroke();
        const p = ort(j);
        c.fillStyle = farbe;
        if (beispiel && j === gezeigt.length) {
          c.globalAlpha = 0.18; karte(j); c.fill(); c.globalAlpha = 1; c.fillStyle = '#1A2644';
          c.font = '600 28px Exo, sans-serif'; c.fillText('zum Beispiel', p.x + 16, p.y + ph / 2 - 24);
          passend(beispiel, b - 32, 800, 38, 17); c.fillText(beispiel, p.x + 16, p.y + ph / 2 + 18);
          continue;
        }
        c.font = '700 38px Exo, sans-serif'; c.textAlign = 'center'; c.fillText('frei', p.x + b / 2, p.y + ph / 2); c.textAlign = 'left';
      }
      c.setLineDash([]);
      if (!gezeigt.length && !frei) { c.fillStyle = farbe; c.font = '700 40px Exo, sans-serif'; c.fillText('noch keiner', x0 + 14, y + zh / 2); }
    };
    const frei = prog.empfohlen ? Math.max(0, prog.empfohlen[0] - prog.fokus.length) : 0;
    karten(zeile(0, '#F08300', 'Kurzfristig: die Hebel', 'täglich mehrfach oder große Wirkung'), prog.fokus, frei, '#F08300', prog.beispiel);
    karten(zeile(1, '#17509E', 'Schon im Betrieb', ''), prog.betrieb, 0, '#17509E');
    const s = prog.kette ? prog.kette.schritte : [], y = zeile(2, '#1A2644', 'Danach: die ganze Kette', prog.kette ? prog.kette.name : '');
    // Die Namen stehen abwechselnd über und unter den Pfeilen, jeder hat so zwei Felder Breite
    const feld = Math.min(340, (x1 - x0) / Math.max(1, s.length)), spitze = Math.min(30, feld * 0.14), ph = 66, py = y + (zh - ph) / 2;
    const farben = { fokus: '#F08300', betrieb: '#17509E', beschrieben: '#1A2644' };
    s.forEach((o, j) => {
      const x = x0 + j * feld, pw = feld - 8, farbe = farben[o.stand];
      c.beginPath();
      c.moveTo(x, py); c.lineTo(x + pw - spitze, py); c.lineTo(x + pw, py + ph / 2);
      c.lineTo(x + pw - spitze, py + ph); c.lineTo(x, py + ph); c.lineTo(x + spitze, py + ph / 2); c.closePath();
      c.fillStyle = farbe || '#ffffff'; c.fill();
      if (!farbe) { c.lineWidth = 4; c.strokeStyle = '#8A8F98'; c.setLineDash([12, 9]); c.stroke(); c.setLineDash([]); }
      c.fillStyle = farbe || '#5b6470';
      // Der letzte Name endet rechts am Pfeil und teilt sich den Platz mit dem vorletzten seiner Seite
      const letzter = s.length > 1 && j === s.length - 1;
      const tb = (letzter || j === s.length - 3 ? 1.5 : 2) * feld - 20, g = passend(o.name, tb, farbe ? 800 : 600, 38, 17);
      c.textAlign = letzter ? 'right' : 'left';
      schreibe(umbruch(o.name, tb, 2), letzter ? x + pw : x + 4, j % 2 ? py + ph + (zh - ph) / 4 : py - (zh - ph) / 4, g * 1.08);
      c.textAlign = 'left';
    });
  });
  const progTafel = new THREE.Mesh(new THREE.PlaneGeometry(10, 5),
    new THREE.MeshStandardMaterial({ map: progTex, roughness: 0.6, emissive: 0xffffff, emissiveMap: progTex, emissiveIntensity: 0.5 }));
  progTafel.position.set(0, 4, 0.06); programm.add(progTafel);
  programm.add(box(10.18, 5.18, 0.08, stahl, 0, 4, 0));
  schatten(programm); progTafel.receiveShadow = false;
  markiere(programm, 'programm'); marke('programm', programm, 7.0);

  /* Brückenkran in der hinteren Hälfte */
  const kran = new THREE.Group(); scene.add(kran);
  const kranMat = mat(F.orange, { roughness: 0.5, metalness: 0.3 });
  for (const z of [-0.6, 0.6]) kran.add(box(68.4, 0.9, 0.5, kranMat, 0, 12.75, z));
  for (const x of [-34.6, 34.6]) kran.add(box(0.9, 0.8, 2.4, kranMat, x, 12.75, 0));
  const katze = new THREE.Group(); katze.add(box(1.6, 0.8, 1.9, mat(F.navy), 0, 13.6, 0));
  katze.add(zyl(0.04, 0.04, 5.2, stahl, 0, 10.6, 0, 8));
  katze.add(box(0.55, 0.6, 0.5, mat(F.navy), 0, 7.9, 0));
  const hk = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.07, 8, 16, Math.PI * 1.4), stahl); hk.position.set(0, 7.35, 0); katze.add(hk);
  kran.add(katze); kran.position.z = -12;
  schatten(kran); markiere(kran, 'anlagen'); marke('anlagen', katze, 14.6, true);

  /* Auswahlring */
  const ring = new THREE.Mesh(new THREE.RingGeometry(3.3, 3.75, 56), new THREE.MeshBasicMaterial({ color: F.azur, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06; ring.visible = false; scene.add(ring);

  /* Blicke: die Sprechblase liegt unten in der Mitte, Station und Schild darüber */
  const weltPos = (o) => { const p = new THREE.Vector3(); o.getWorldPosition(p); return p; };
  const gesamt = () => (window.innerWidth / window.innerHeight < 1.25 ? { pos: V(0, 44, 70), ziel: V(0, 1.5, 0) } : { pos: V(0, 31, 47), ziel: V(0, 1.5, 0) });
  const blick = (key) => {
    if (stationen[key]) { const p = stationen[key].g.position; return { ziel: p.clone().add(V(0, 1.7, 0)), pos: p.clone().add(V(p.x * 0.08, 5.5, 14)) }; }
    if (key === 'leitstand') return { ziel: V(0, 8, 0), pos: V(0, 12, 17.5) };
    if (key === 'lager') return { ziel: lager.position.clone().add(V(0, 2.2, 0)), pos: lager.position.clone().add(V(0, 4.6, 15)) };
    const tafel = { hallenplan: plan, programm }[key];
    if (tafel) { const n = V(Math.sin(tafel.rotation.y), 0, Math.cos(tafel.rotation.y)); return { ziel: tafel.position.clone().add(V(0, 3.1, 0)), pos: tafel.position.clone().addScaledVector(n, 11.5).add(V(0, 4.1, 0)) }; }
    if (key === 'meister') { const w = weltPos(stationen.s5.meister); return { ziel: w.clone().add(V(0, 1.0, 0)), pos: w.clone().add(V(2, 3.2, 8.8)) }; }
    if (key === 'anlagen') { const w = weltPos(katze); return { ziel: V(w.x, 10.5, w.z), pos: V(w.x + 7, 14.5, w.z + 19) }; }
    if (key === 'mischung') { const w = weltPos(teil); return { ziel: w.clone().add(V(1.6, 1.6, 0)), pos: w.clone().add(V(3.4, 4.6, 11.5)) }; }
    if (key === 'stoerfall') return { ziel: mast.position.clone().add(V(0, 1.6, 0)), pos: mast.position.clone().add(V(4, 4, 10.3)) };
    return gesamt();
  };
  const start = gesamt(); camera.position.copy(start.pos); controls.target.copy(start.ziel);
  controls.addEventListener('start', () => { if (_gz) _gz.flug = null; });

  /* Klicken */
  const ray = new THREE.Raycaster(), maus = new THREE.Vector2();
  let druck = null;
  const treffer = (e) => {
    maus.set(e.clientX / window.innerWidth * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    ray.setFromCamera(maus, camera);
    const h = ray.intersectObjects(klickbar, false)[0];
    return h ? h.object.userData.key : null;
  };
  renderer.domElement.addEventListener('pointerdown', e => { druck = { x: e.clientX, y: e.clientY }; });
  renderer.domElement.addEventListener('pointerup', e => {
    if (!druck || Math.hypot(e.clientX - druck.x, e.clientY - druck.y) > 6) return;
    const key = treffer(e); if (key) _gzSpringe(key);
  });
  let schwebe = 0;
  renderer.domElement.addEventListener('pointermove', e => {
    if (performance.now() - schwebe < 60) return; schwebe = performance.now();
    renderer.domElement.style.cursor = treffer(e) ? 'pointer' : '';
  });
  const groesse = () => {
    camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight); css.setSize(window.innerWidth, window.innerHeight);
  };
  window.addEventListener('resize', groesse);

  /* Ein Bild */
  const uhr = new THREE.Clock();
  const zustand = { el, renderer, scene, camera, controls, marken, stationen, ring, blick, uhr, groesse, flug: null, raf: 0, aktiv: '' };
  zustand.schritt = () => {
    const dt = Math.min(uhr.getDelta(), 0.05), t = uhr.elapsedTime;
    const fl = zustand.flug;
    if (fl) {
      const k = Math.min(1, (performance.now() - fl.start) / fl.dauer);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      camera.position.lerpVectors(fl.p0, fl.p1, e); controls.target.lerpVectors(fl.t0, fl.t1, e);
      if (k >= 1) zustand.flug = null;
    }
    controls.update();
    pfeile.forEach(p => {
      const tt = ((p.t0 + t * 0.018) % 1) * Math.PI * 2;
      p.m.position.x = A * Math.cos(tt); p.m.position.z = B * Math.sin(tt);
      p.m.rotation.y = Math.atan2(-B * Math.cos(tt), -A * Math.sin(tt));
    });
    anim.modell.rotation.y = t * 0.5;
    anim.muster.rotation.y = -t * 0.35;
    anim.haken.position.y = 3.0 + Math.sin(t * 2) * 0.12;
    anim.formen.forEach(o => {
      o.u = (o.u + dt * 0.055) % 1;
      const x = -3.4 + o.u * 6.8; o.f.position.x = x;
      o.anguss.material = x > 1.1 ? glutAnguss : kaltAnguss;
    });
    anim.strahl.scale.x = anim.strahl.scale.z = 1 + Math.sin(t * 23) * 0.12;
    anim.gusslicht.intensity = 36 + Math.sin(t * 17) * 8;
    const fk = anim.funken;
    fk.teile.forEach((p, i) => {
      p.leben -= dt;
      if (p.leben <= 0) { p.p.set(1.1, 1.75, 0); p.v.set((Math.random() - 0.5) * 2.4, 1.2 + Math.random() * 2.2, (Math.random() - 0.5) * 2.4); p.leben = 0.35 + Math.random() * 0.45; }
      p.v.y -= 9 * dt; p.p.addScaledVector(p.v, dt);
      fk.pos[i * 3] = p.p.x; fk.pos[i * 3 + 1] = Math.max(1.7, p.p.y); fk.pos[i * 3 + 2] = p.p.z;
    });
    fk.geo.attributes.position.needsUpdate = true;
    anim.ofenGlut.material.emissiveIntensity = 2.1 + Math.sin(t * 3) * 0.4;
    anim.ofenLicht.intensity = 52 + Math.sin(t * 3) * 10;
    anim.rueck.forEach(r => {
      r.u = (r.u + dt * 0.22) % 1;
      const x = 3.6 - r.u * 2.6, y = 2.72 + (x - 2.55) * Math.tan(0.33) + 0.17;
      r.s.position.set(x, r.u > 0.9 ? y - (r.u - 0.9) * 8 : y, 0); r.s.visible = r.u < 0.97;
    });
    fluegel.rotation.y = t * 4;
    mastZiel.position.set(-0.9 + Math.cos(t * 4) * 4, 0, -Math.sin(t * 4) * 4);
    mastLicht.intensity = zustand.aktiv === 'stoerfall' ? 60 : 12;
    if (zustand.aktiv !== 'anlagen') {
      kran.position.z = -12 + Math.sin(t * 0.07) * 7;
      katze.position.x = Math.sin(t * 0.11) * 20;
    }
    renderer.render(scene, camera); css.render(scene, camera);
  };
  return zustand;
}
