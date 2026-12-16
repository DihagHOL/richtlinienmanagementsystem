'use strict';

/**
 * C-Level-/Management-Bericht (im Reiter „Audit Report")
 * =====================================================
 * Fasst den ISMS-Status auf Führungsebene zusammen: die wesentlichen Kennzahlen
 * (Richtlinien, Kenntnisnahme-Quote, IMS-Abdeckung ISO/NIS2, SoA, Risiken,
 * Reifegrad IT/OT, Fälligkeiten) plus eine deterministische Normkonformitäts-
 * Prüfung (ISO/IEC 27001 & NIS2). Der Bericht lässt sich ansehen, drucken/als
 * PDF speichern und per Mausklick an die in den Einstellungen hinterlegte
 * Empfängeradresse (getClevelMail) senden. Rein deterministisch, ohne KI.
 */

let _clevelData = null;   // zuletzt berechnete Kennzahlen (für Senden/Drucken)

/* ── Datenerhebung ── */

/** Reifegrad-Ampeln zählen – funktioniert auch, wenn der Reifegrad-Reiter nie geöffnet wurde. */
function _clevelCountReifegrad(cfg) {
  if (!cfg || !cfg.ratings || typeof REIFEGRAD_KATALOG === 'undefined') return null;
  const werke = (typeof REIFEGRAD_WERKE !== 'undefined') ? REIFEGRAD_WERKE : ['DIHAG', 'EIS', 'DSO'];
  const ratings = cfg.ratings || {};
  const removed = new Set(cfg.removed || []);
  const cp = cfg.customPunkte || {};
  const mids = [];
  REIFEGRAD_KATALOG.forEach(t => {
    t.punkte.forEach(p => { if (!removed.has(p.id)) mids.push(p.id); });
    (cp[t.id] || []).forEach(p => { if (!removed.has(p.id)) mids.push(p.id); });
  });
  (cfg.customTopics || []).forEach(t => (t.punkte || []).forEach(p => { if (!removed.has(p.id)) mids.push(p.id); }));
  const d = { rot: 0, gelb: 0, gruen: 0, weiss: 0, bewertet: 0, total: 0 };
  mids.forEach(mid => werke.forEach(w => {
    const s = (ratings[mid] && ratings[mid][w]) || 'weiss';
    if (d[s] === undefined) d[s] = 0;
    d[s]++; d.total++; if (s !== 'weiss') d.bewertet++;
  }));
  return d;
}

/** Alle Kennzahlen zusammentragen (lädt fehlende Daten bei Bedarf nach). */
/*
 * Die Landkarte für Notfall und Verantwortung: die der Sitzung, wenn sie noch dem
 * gespeicherten Stand entspricht, sonst frisch. Bisher galt die der Sitzung ohne
 * Prüfung, auch wenn die Karte inzwischen in einem anderen Fenster geändert war.
 * Einmal je Bericht gelesen, beide Abschnitte rechnen auf demselben Stand.
 */
let _clevelLkLauf = null;
function _clevelLandkarte() {
  if (!_clevelLkLauf) {
    _clevelLkLauf = (async () => {
      if (typeof _lkDaten !== 'undefined' && _lkDaten) {
        if (typeof lkAktuellHalten === 'function') { try { await lkAktuellHalten(); } catch (e) { /* dann der Stand der Sitzung */ } }
        return { daten: _lkDaten };
      }
      return (typeof spLoadLandkarte === 'function') ? spLoadLandkarte() : null;
    })();
  }
  return _clevelLkLauf;
}

async function _clevelGather() {
  _clevelLkLauf = null;   // jeder Bericht prüft den Stand der Landkarte neu
  const m = { stamp: new Date(), fehler: [] };

  // Die Tickets sind der längste Abruf des Berichts. Sie laufen schon los, während
  // die Register der Reihe nach gelesen werden. Weiter unten wartet der Bericht
  // dann nur noch auf den Rest: spGetSicherheitsTickets teilt einen laufenden Abruf.
  if (typeof spGetSicherheitsTicketsLeise === 'function' && typeof vfKennzahlen === 'function') spGetSicherheitsTicketsLeise();

  // Richtlinien (aus dem State – immer vorhanden)
  const pols = (typeof berichtsPolicies === 'function' ? berichtsPolicies() : (State.policies || []));
  const by = s => pols.filter(p => p.status === s).length;
  const workflow = pols.filter(p => ['Konformitätsprüfung', 'InReview', 'Mitbestimmung', 'Freigabe'].includes(p.status)).length;
  m.policies = {
    aktiv: pols.filter(p => p.status !== 'Archiviert').length,
    veroeffentlicht: by('Veröffentlicht'),
    entwuerfe: by('Entwurf'),
    imWorkflow: workflow,
    pflicht: pols.filter(p => p.status === 'Veröffentlicht' && p.pflicht).length,
  };

  // Kenntnisnahme-Quote (Pflicht-Richtlinien)
  try {
    if (!AdminState.members) AdminState.members = await spGetMembers();
    if (!AdminState.allAcks) AdminState.allAcks = await spGetAcknowledgements();
    const pubs = pols.filter(p => p.status === 'Veröffentlicht' && p.pflicht);
    let soll = 0, done = 0;
    for (const p of pubs) {
      const rows = (typeof _complianceRowsFor === 'function') ? _complianceRowsFor(p) : [];
      soll += rows.length;
      done += rows.filter(r => r.st === 'abgeschlossen').length;
    }
    m.compliance = { soll, done, quote: soll ? Math.round(done / soll * 100) : 100 };
  } catch (e) { m.compliance = null; m.fehler.push('Kenntnisnahme-Quote: ' + e.message); }

  // IMS-Abdeckung – die Kennzahl bleibt bewusst ISO/NIS2 (Annex-A / NIS2)
  try {
    if (typeof _abdeckungData === 'function' && typeof NORMEN !== 'undefined') {
      const data = _abdeckungData();
      const ids = grp => NORMEN.filter(g => grp.test(g.group)).flatMap(g => g.items.map(i => i.id));
      const saved = list => list.filter(id => data[id] && data[id].saved.length).length;
      const annex = ids(/Annex/), nis2 = ids(/NIS2/);
      m.abdeckung = {
        annexSaved: saved(annex), annexTotal: annex.length, annexPct: annex.length ? Math.round(saved(annex) / annex.length * 100) : 0,
        nis2Saved: saved(nis2), nis2Total: nis2.length, nis2Pct: nis2.length ? Math.round(saved(nis2) / nis2.length * 100) : 0,
      };
    }
  } catch (e) { m.fehler.push('Abdeckung: ' + e.message); }

  // SoA
  try {
    if (!_soaData && typeof spLoadSoa === 'function') {
      const loaded = await spLoadSoa();
      _soaData = (loaded && typeof loaded === 'object') ? loaded : { controls: {}, meta: {} };
    }
    if (typeof _soaKpis === 'function') {
      const k = _soaKpis();
      m.soa = { gepflegt: k.gepflegt, total: k.total, umgesetzt: k.umgesetzt, anwendbar: k.anwendbar, ausgeschlossen: k.ausgeschlossen, begrFehlt: k.begrFehlt };
    }
  } catch (e) { m.fehler.push('SoA: ' + e.message); }

  // Risiken
  try {
    if (!_risks && typeof spGetRisks === 'function') _risks = await spGetRisks();
    const all = _risks || [];
    const open = all.filter(r => r.status !== 'geschlossen');
    m.risiken = {
      gesamt: all.length,
      offen: open.length,
      hoch: open.filter(r => riskStufe(riskScore(_riskEff(r).e, _riskEff(r).a)) === 'hoch').length,
      mUeber: all.reduce((s, r) => s + _riskOverdueMassnahmen(r).length, 0),
      revUeber: all.filter(_riskReviewOverdue).length,
    };
  } catch (e) { m.risiken = null; m.fehler.push('Risiken: ' + e.message + ' (Liste evtl. noch nicht angelegt)'); }

  // Ausnahmen (Abweichungen von Richtlinien)
  try {
    if (!_excs && typeof spGetExceptionsLeise === 'function') _excs = await spGetExceptionsLeise();
    if (!Array.isArray(_excs)) { m.ausnahmen = null; }
    else {
      const alle = (typeof excSichtbare === 'function') ? excSichtbare() : _excs;
      m.ausnahmen = {
        gesamt:     alle.length,
        aktiv:      alle.filter(excIstAktiv).length,
        abgelaufen: alle.filter(a => excEffektiverStatus(a) === 'abgelaufen').length,
        wartend:    alle.filter(a => a.status === 'beantragt').length,
        // Genehmigt, aber ohne das, was R130 verlangt. Beim Audit ist das die
        // teurere Feststellung: Es gibt eine Entscheidung, aber keinen Beleg.
        ohneNachweis: alle.filter(a => a.status === 'genehmigt'
          && (!excRisikoWert(a) || !String(a.isb || '').trim() || !a.befristetBis)).length,
      };
    }
  } catch (e) { m.ausnahmen = null; m.fehler.push('Ausnahmen: ' + e.message + ' (Liste evtl. noch nicht angelegt)'); }

  // Wirksamkeit & Verbesserung (9.2 / 9.3 / 10.2)
  try {
    if (!_wirk && typeof spGetWirkLeise === 'function') _wirk = await spGetWirkLeise();
    if (!Array.isArray(_wirk)) { m.wirksamkeit = null; }
    else {
      const alle = (typeof wirkSichtbare === 'function') ? wirkSichtbare() : _wirk;
      const abw = alle.filter(w => w.art === 'abweichung');
      const bew = alle.filter(w => w.art === 'bewertung').sort((a, b) => String(b.datum).localeCompare(String(a.datum)));
      m.wirksamkeit = {
        abwGesamt:  abw.length,
        abwOffen:   abw.filter(w => w.status !== 'abgeschlossen' && w.status !== 'verworfen').length,
        // Abgeschlossen, ohne dass jemand nachgesehen hat, ob es geholfen hat.
        ohneWirksamkeit: abw.filter(w => w.status === 'abgeschlossen' && !String(w.wirksamkeit || '').trim()).length,
        mUeber:     alle.reduce((s, w) => s + wirkUeberfaellig(w).length, 0),
        audits:     alle.filter(w => w.art === 'audit').length,
        letzteBewertung: bew[0] ? String(bew[0].datum).slice(0, 10) : '',
        bewertungLuecken: bew[0] ? wirkAbschlussfehler(bew[0]).length : 0,
      };
    }
  } catch (e) { m.wirksamkeit = null; m.fehler.push('Wirksamkeit: ' + e.message + ' (Liste evtl. noch nicht angelegt)'); }

  // Maßnahmen (alle Register), Ziele (6.2), Kennzahlen (9.1). Die Listen werden
  // nur gelesen, nicht angelegt; fehlt eine, ist ihr Teil null.
  let eigeneMassnahmen = [];
  try {
    if (typeof mnAlle !== 'function' || typeof spGetMassnahmenLeise !== 'function') m.massnahmen = null;
    else {
      const eigene = await spGetMassnahmenLeise();
      eigeneMassnahmen = Array.isArray(eigene) ? eigene : [];
      m.massnahmen = Object.assign(mnKennzahlen(mnAlle(eigeneMassnahmen, _risks || [], Array.isArray(_wirk) ? _wirk : [])),
        { listeDa: Array.isArray(eigene) });
    }
  } catch (e) { m.massnahmen = null; m.fehler.push('Maßnahmen: ' + e.message); }
  try {
    if (typeof zlKennzahlen !== 'function' || typeof spGetZieleLeise !== 'function') m.ziele = null;
    else {
      const ziele = await spGetZieleLeise();
      m.ziele = Array.isArray(ziele) ? zlKennzahlen(ziele, eigeneMassnahmen) : null;
    }
  } catch (e) { m.ziele = null; m.fehler.push('Ziele: ' + e.message); }
  try {
    if (typeof kzKennzahlen !== 'function' || typeof spGetKennzahlenLeise !== 'function') m.kennzahlen = null;
    else {
      const liste = await spGetKennzahlenLeise();
      m.kennzahlen = Array.isArray(liste) ? kzKennzahlen(liste) : null;
    }
  } catch (e) { m.kennzahlen = null; m.fehler.push('Kennzahlen: ' + e.message); }

  // Assetregister (A.5.9 Inventar, A.5.12 Klassifizierung)
  try {
    if (typeof amKennzahlen !== 'function' || typeof spGetAssetRegisterLeise !== 'function') { m.assets = null; }
    else {
      const liste = await spGetAssetRegisterLeise();
      m.assets = Array.isArray(liste) ? amKennzahlen(liste, { werke: (typeof nfSichtbareWerke === 'function') ? nfSichtbareWerke() : null }) : null;
    }
  } catch (e) { m.assets = null; m.fehler.push('Assets: ' + e.message); }

  // Notfallmanagement (A.5.29/A.5.30, NIS2 Art. 21 (2c)): BIA und Pläne hängen
  // an den Kacheln der Landkarte, die Übungen stehen im Wirksamkeits-Register.
  // Das Modell rechnet auf dem rohen Datenobjekt – die Landkarte-Ansicht wird
  // dafür nicht geladen.
  try {
    if (typeof nfKennzahlen !== 'function') { m.notfall = null; }
    else {
      const g = await _clevelLandkarte();
      if (!g || !g.daten) { m.notfall = null; }
      else {
        m.notfall = nfKennzahlen(g.daten, Array.isArray(_wirk) ? _wirk : [], nfSichtbareWerke(), nfPflichtWerke());
      }
    }
  } catch (e) { m.notfall = null; m.fehler.push('Notfall: ' + e.message); }

  // Verantwortung (ISO 27001 Kap. 5.3): Holding, Werk und Rollen je Prozess.
  // Gerechnet wird auf derselben Datei wie beim Notfall.
  try {
    if (typeof vwKennzahlen !== 'function') { m.verantwortung = null; }
    else {
      const g = await _clevelLandkarte();
      const z = (g && g.daten) ? vwKennzahlen(g.daten, { acks: AdminState.allAcks || [], members: AdminState.members || [] }) : null;
      m.verantwortung = (z && z.ketten) ? z : null;
    }
  } catch (e) { m.verantwortung = null; m.fehler.push('Verantwortung: ' + e.message); }

  // Vorfälle (A.5.24–A.5.28, A.8.32, NIS2 Art. 23): aus dem Ticketsystem, mit der Beurteilung aus vorfaelle.json.
  try {
    if (typeof vfKennzahlen !== 'function' || typeof spGetSicherheitsTicketsLeise !== 'function') { m.vorfaelle = null; }
    else {
      const [tk, bw] = await Promise.all([spGetSicherheitsTicketsLeise(), (typeof spLoadVorfaelle === 'function') ? spLoadVorfaelle() : { daten: { bewertungen: {} } }]);
      if (!tk) m.vorfaelle = null;
      else {
        const cfg = (typeof getAccessConfig === 'function') ? getAccessConfig() : {};
        m.vorfaelle = vfKennzahlen(tk.tickets.filter(t => vfIstSicherheit(t.kategorie, cfg)), bw.daten.bewertungen,
          { werke: (typeof nfSichtbareWerke === 'function') ? nfSichtbareWerke() : null, massnahmen: Array.isArray(_wirk) ? _wirk : [] });
      }
    }
  } catch (e) { m.vorfaelle = null; m.fehler.push('Vorfälle: ' + e.message); }

  // Wissen & Awareness: die freiwillige Bibliothek – Beiträge, Nachweise, bestandene Tests.
  try {
    if (typeof wiKennzahlen !== 'function' || typeof spLoadWissen !== 'function') m.wissen = null;
    else {
      const w = await spLoadWissen();
      const daten = wiNormalisieren(w.daten);
      m.wissen = wiKennzahlen(daten, AdminState.allAcks || []);
      m.pflichtKurse = (typeof wiPflichtQuote === 'function') ? wiPflichtQuote(daten, AdminState.allAcks || [], AdminState.members || []) : [];
    }
  } catch (e) { m.wissen = null; m.fehler.push('Wissen: ' + e.message); }

  // Reifegrad IT/OT
  try {
    let cfg = (_reifegrad && _reifegrad.ratings) ? _reifegrad : null;
    if (!cfg && typeof spLoadReifegrad === 'function') cfg = await spLoadReifegrad();
    const d = _clevelCountReifegrad(cfg);
    m.reifegrad = d ? Object.assign(d, { pct: d.total ? Math.round(d.bewertet / d.total * 100) : 0 }) : null;
  } catch (e) { m.reifegrad = null; m.fehler.push('Reifegrad: ' + e.message); }

  // Fälligkeiten
  try {
    if (typeof _faelligBuckets === 'function') {
      const b = _faelligBuckets();
      m.faellig = { overdue: b.overdue.length, soon: b.soon.length };
    }
  } catch (e) { m.fehler.push('Fälligkeiten: ' + e.message); }

  return m;
}

/* ── Normkonformitäts-Prüfung (deterministisch) ── */

/** @returns [{ id, titel, status:'ok'|'warn'|'gap', text }] */
function _clevelIsoRows(m) {
  const rows = [];
  const add = (id, titel, status, text) => rows.push({ id, titel, status, text });

  // Führung & Leitlinien (ISO 27001 Kap. 5)
  if (m.policies.veroeffentlicht > 0)
    add('ISO 5', 'Führung & Leitlinien', 'ok', `${m.policies.veroeffentlicht} veröffentlichte Richtlinie(n); ${m.policies.imWorkflow} im Genehmigungs-Workflow.`);
  else
    add('ISO 5', 'Führung & Leitlinien', 'gap', 'Keine veröffentlichte Richtlinie, Leitlinien/Grundsätze fehlen.');

  // Rollen und Verantwortlichkeiten (Kap. 5.3): erst bewertet, wenn es Ketten gibt.
  if (m.verantwortung) {
    const v = m.verantwortung;
    const text = `${v.vollBesetzt}/${v.ketten} Prozess(e) voll besetzt, ${v.besetzt}/${v.zellen} Stellen besetzt, `
      + `${v.ohneVertretung} ohne Vertretung, ${v.bestaetigt}/${v.benennungen} Benennungen bestätigt.`;
    add('ISO 5.3', 'Rollen und Verantwortlichkeiten', (v.leer || v.holdingOk < v.ketten) ? 'gap' : (v.ohneVertretung ? 'warn' : 'ok'), text);
  }

  // Risikomanagement (Kap. 6.1.2 / 8.2 / 8.3, NIS2 Art. 21(2a))
  if (m.risiken) {
    if (!m.risiken.gesamt) add('ISO 6.1.2', 'Risikomanagement', 'gap', 'Keine Risiken erfasst, Risikobeurteilung nicht nachweisbar.');
    else if (m.risiken.hoch > 0 || m.risiken.mUeber > 0)
      add('ISO 6.1.2', 'Risikomanagement', 'warn', `${m.risiken.offen} offen, davon ${m.risiken.hoch} hoch; ${m.risiken.mUeber} Maßnahme(n) überfällig.`);
    else add('ISO 6.1.2', 'Risikomanagement', 'ok', `${m.risiken.gesamt} Risiken erfasst, ${m.risiken.offen} offen, keine überfälligen Maßnahmen.`);
  } else add('ISO 6.1.2', 'Risikomanagement', 'warn', 'Risiko-Register nicht auswertbar.');

  // SoA (Kap. 6.1.3)
  if (m.soa) {
    if (m.soa.gepflegt < m.soa.total)
      add('ISO 6.1.3', 'Erklärung zur Anwendbarkeit (SoA)', 'warn', `${m.soa.gepflegt}/${m.soa.total} Controls entschieden; ${m.soa.begrFehlt || 0} Begründung(en) fehlen.`);
    else if (m.soa.begrFehlt)
      add('ISO 6.1.3', 'Erklärung zur Anwendbarkeit (SoA)', 'warn', `Vollständig entschieden, aber ${m.soa.begrFehlt} Begründung(en) fehlen.`);
    else add('ISO 6.1.3', 'Erklärung zur Anwendbarkeit (SoA)', 'ok', `SoA vollständig (${m.soa.gepflegt}/${m.soa.total}); ${m.soa.umgesetzt}/${m.soa.anwendbar} umgesetzt.`);
  }

  // Awareness / Kenntnisnahmen (Kap. 7.2 / 7.3, NIS2 Art. 21(2g))
  if (m.compliance) {
    const q = m.compliance.quote;
    add('ISO 7.3', 'Bewusstsein & Schulung', q >= 90 ? 'ok' : q >= 60 ? 'warn' : 'gap',
      `Kenntnisnahme-Quote ${q}% (${m.compliance.done}/${m.compliance.soll}) über Pflicht-Richtlinien.`);
  }
  // Die freiwillige Seite davon: Wer liest über die Pflicht hinaus? Eine leere
  // Bibliothek ist ein Hinweis, keine Lücke – Pflicht steht oben.
  if (m.wissen) {
    const w = m.wissen;
    if (!w.beitraege) add('ISO A.6.3', 'Sensibilisierung (Wissensbibliothek)', 'warn', 'Die Bibliothek „Wissen" ist noch leer. Videos, Artikel und Wissenstests bereitstellen.');
    else add('ISO A.6.3', 'Sensibilisierung (Wissensbibliothek)', w.personen ? 'ok' : 'warn',
      `${w.beitraege} Beiträge (${w.kurse} Schulungen, ${w.videos} Videos, ${w.artikel} Artikel, ${w.tests} Tests) in ${w.themen} Themen; ${w.personen} Person(en) mit Nachweis, ${w.testBestanden} Tests bestanden${w.zuletzt ? `, ${w.zuletzt} Nachweise in den letzten ${WI_TAGE} Tagen` : ''}.`);
    // Pflichtschulungen: hier zählt die Quote – wie bei den Pflicht-Regelwerken.
    (m.pflichtKurse || []).forEach(x => {
      const q = x.quote;
      add('ISO 7.2 / A.6.3', `Pflichtschulung „${x.kurs.titel}"`, q === null ? 'warn' : q >= 90 ? 'ok' : q >= 60 ? 'warn' : 'gap',
        q === null ? `${x.gueltig} gültige Abschlüsse, ohne Personenliste keine Quote.` : `${x.ist} von ${x.soll} Mitarbeitenden mit gültigem Abschluss (${q} %)${x.extern ? `, dazu ${x.extern} ${x.extern === 1 ? 'Gast' : 'Gäste'}` : ''}${x.kurs.wiederholung ? `, Wiederholung alle ${x.kurs.wiederholung} Monate` : ''}.`);
    });
  }

  // Betrieb / Reifegrad (Kap. 8)
  if (m.reifegrad) {
    const r = m.reifegrad;
    add('ISO 8', 'Betrieb (Reifegrad IT/OT)', r.rot === 0 ? 'ok' : r.rot <= 12 ? 'warn' : 'gap',
      `IT/OT-Betrieb: 🔴 ${r.rot} · 🟡 ${r.gelb} · 🟢 ${r.gruen} (bewertet ${r.pct}%).`);
  } else {
    add('ISO 8', 'Betrieb (Reifegrad IT/OT)', 'warn', 'Keine Reifegrad-Bewertung hinterlegt.');
  }

  // Ausnahmen von Richtlinien (A.5.36; Reifegrad R130)
  // Keine Ausnahme zu haben ist in Ordnung. Eine abgelaufene zu haben nicht:
  // Dann handeln Leute nach einer Erlaubnis, die es nicht mehr gibt.
  if (m.ausnahmen) {
    const a = m.ausnahmen;
    if (a.abgelaufen || a.ohneNachweis)
      add('ISO A.5.36', 'Ausnahmen von Richtlinien', 'gap',
        `${a.abgelaufen} abgelaufen${a.ohneNachweis ? `, ${a.ohneNachweis} genehmigt ohne Risikobewertung/ISB/Frist` : ''}.`);
    else if (a.wartend)
      add('ISO A.5.36', 'Ausnahmen von Richtlinien', 'warn',
        `${a.aktiv} befristete Ausnahme(n) gültig; ${a.wartend} Antrag/Anträge unentschieden.`);
    else
      add('ISO A.5.36', 'Ausnahmen von Richtlinien', 'ok',
        a.gesamt ? `${a.aktiv} befristete Ausnahme(n) gültig, alle mit Risikobewertung und ISB.`
                 : 'Keine Abweichungen von Richtlinien erfasst.');
  } else add('ISO A.5.36', 'Ausnahmen von Richtlinien', 'warn',
    'Ausnahmeregister nicht auswertbar, Abweichungen sind nicht nachweisbar dokumentiert.');

  // Ziele (6.2): festgelegt, geplant, bewertet
  if (m.ziele) {
    const z = m.ziele;
    if (!z.gesamt) add('ISO 6.2', 'Informationssicherheitsziele', 'gap', 'Kein Ziel im Register „Ziele". Die Planung nach 6.2 ist nicht nachweisbar.');
    else if (z.ueberschritten || z.mitLuecken)
      add('ISO 6.2', 'Informationssicherheitsziele', 'warn',
        `${z.laufend} laufend, ${z.ueberschritten} mit überschrittenem Termin; ${z.mitLuecken} mit offenen Angaben (Verantwortung, Termin, Messung, Maßnahmen mit Ressourcen oder Bewertung).`);
    else add('ISO 6.2', 'Informationssicherheitsziele', 'ok', `${z.gesamt} Ziel(e) vollständig geplant, ${z.erreicht} erreicht.`);
  } else add('ISO 6.2', 'Informationssicherheitsziele', 'warn', 'Register „Ziele" noch nicht angelegt oder nicht lesbar.');

  // Überwachung und Messung (9.1)
  if (m.kennzahlen) {
    const k = m.kennzahlen;
    if (!k.gesamt) add('ISO 9.1', 'Überwachung, Messung, Analyse und Bewertung', 'gap', 'Keine Kennzahl im Register. Was gemessen wird, ist nicht festgelegt.');
    else if (k.verfehlt || k.gelb || k.messungFaellig || k.ohneSoll)
      add('ISO 9.1', 'Überwachung, Messung, Analyse und Bewertung', 'warn',
        `${k.gesamt} Kennzahl(en): ${k.erfuellt} grün, ${k.gelb} gelb, ${k.verfehlt} rot; ${k.messungFaellig} Messung(en) fällig, ${k.ohneSoll} ohne auswertbaren Normalwert.`);
    else add('ISO 9.1', 'Überwachung, Messung, Analyse und Bewertung', 'ok', `${k.gesamt} Kennzahl(en), alle grün, keine Messung fällig.`);
  } else add('ISO 9.1', 'Überwachung, Messung, Analyse und Bewertung', 'warn', 'Register „Kennzahlen" noch nicht angelegt oder nicht lesbar.');

  // Maßnahmen über alle Register: umgesetzt wird, was jemandem gehört und einen Termin hat.
  if (m.massnahmen && m.massnahmen.gesamt) {
    const n = m.massnahmen;
    if (n.ueberfaellig || n.ohneVerantwortlich || n.ohneTermin)
      add('ISO 6.1 · 10.1', 'Maßnahmen (alle Register)', 'warn',
        `${n.offen + n.inUmsetzung} offen, davon ${n.ueberfaellig} überfällig; ${n.ohneVerantwortlich} ohne Verantwortliche, ${n.ohneTermin} ohne Termin.`);
    else add('ISO 6.1 · 10.1', 'Maßnahmen (alle Register)', 'ok', `${n.gesamt} Maßnahme(n), ${n.quote} % erledigt, keine überfällig.`);
  }

  // Internes Audit (9.2) und Managementbewertung (9.3)
  if (m.wirksamkeit) {
    const w = m.wirksamkeit;
    if (!w.audits) add('ISO 9.2', 'Internes Audit', 'gap', 'Kein internes Audit aufgezeichnet.');
    else add('ISO 9.2', 'Internes Audit', 'ok', `${w.audits} internes Audit/Audits dokumentiert.`);

    if (!w.letzteBewertung) add('ISO 9.3', 'Managementbewertung', 'gap', 'Keine Managementbewertung aufgezeichnet.');
    else if (w.bewertungLuecken)
      add('ISO 9.3', 'Managementbewertung', 'warn', `Zuletzt ${w.letzteBewertung}; ${w.bewertungLuecken} Pflichtangabe(n) fehlen.`);
    else add('ISO 9.3', 'Managementbewertung', 'ok', `Zuletzt ${w.letzteBewertung}, vollständig belegt.`);

    // 10.2 verlangt drei Schritte. Der dritte – nachsehen, ob es geholfen hat –
    // ist der, der übersprungen wird; deshalb steht er hier als eigener Befund.
    if (w.ohneWirksamkeit)
      add('ISO 10.2', 'Nichtkonformität und Korrekturmaßnahmen', 'gap',
        `${w.ohneWirksamkeit} abgeschlossene Abweichung(en) ohne Wirksamkeitsbewertung.`);
    else if (w.abwOffen || w.mUeber)
      add('ISO 10.2', 'Nichtkonformität und Korrekturmaßnahmen', 'warn',
        `${w.abwOffen} offen${w.mUeber ? `, ${w.mUeber} Maßnahme(n) überfällig` : ''}.`);
    else add('ISO 10.2', 'Nichtkonformität und Korrekturmaßnahmen', 'ok',
      w.abwGesamt ? `${w.abwGesamt} Abweichung(en) behandelt und auf Wirksamkeit bewertet.`
                  : 'Keine Nichtkonformitäten erfasst.');
  } else {
    add('ISO 9.2', 'Internes Audit', 'warn', 'Register „Wirksamkeit" nicht auswertbar.');
    add('ISO 9.3', 'Managementbewertung', 'warn', 'Register „Wirksamkeit" nicht auswertbar.');
    add('ISO 10.2', 'Nichtkonformität und Korrekturmaßnahmen', 'warn', 'Register „Wirksamkeit" nicht auswertbar.');
  }

  // Inventar (A.5.9): Ein Asset ohne Eigentümer pflegt niemand – das ist die
  // Feststellung, die jeder Auditor als Erstes trifft. A.5.12: Klassifizierung.
  if (m.assets) {
    const a = m.assets;
    if (!a.aktiv) add('ISO A.5.9', 'Inventar der Werte', 'gap', 'Kein Asset im Register.');
    else if (a.ohneVerantwortlichen || a.ohneSchutzbedarf || a.eolAbgelaufen)
      add('ISO A.5.9', 'Inventar der Werte', 'gap', `${a.aktiv} Assets; ${a.ohneVerantwortlichen} ohne Verantwortlichen, ${a.ohneSchutzbedarf} ohne Schutzbedarf${a.eolAbgelaufen ? `, ${a.eolAbgelaufen} mit abgelaufenem Support` : ''}.`);
    else if (a.sehrHochOhneRto || a.vererbung || a.faellig)
      add('ISO A.5.9', 'Inventar der Werte', 'warn', `${a.aktiv} Assets mit Verantwortlichen und Schutzbedarf; ${a.sehrHochOhneRto} „sehr hoch" ohne Wiederherstellzeit, ${a.vererbung} mit zu niedrigem Schutzbedarf, ${a.faellig} laufen in ${AM_VORLAUF_TAGE} Tagen aus.`);
    else add('ISO A.5.9', 'Inventar der Werte', 'ok', `${a.aktiv} Assets, alle mit Verantwortlichen und Schutzbedarf.`);
    if (a.aktiv && a.ohneKlassifizierung) add('ISO A.5.12', 'Klassifizierung von Informationen', 'warn', `${a.ohneKlassifizierung} von ${a.aktiv} Assets ohne Klassifizierung.`);
    else if (a.aktiv) add('ISO A.5.12', 'Klassifizierung von Informationen', 'ok', 'Alle Assets klassifiziert.');
  } else add('ISO A.5.9', 'Inventar der Werte', 'warn', 'Assetregister nicht auswertbar, Inventar nicht nachweisbar.');

  // Notfallmanagement: A.5.30 will die IKT-Bereitschaft geplant, umgesetzt,
  // aufrechterhalten UND geprüft. Ein Plan, den es nicht gibt, ist die Lücke;
  // ein Plan, den niemand geübt hat, der Hinweis. Und ohne BIA weiß niemand,
  // welche Prozesse überhaupt einen Plan bräuchten – auch das ist die Lücke.
  if (m.notfall) {
    const n = m.notfall;
    if (!n.prozesse) add('ISO A.5.30', 'IKT-Bereitschaft für Business Continuity', 'gap', 'Keine Prozesslandkarte, ohne Prozesse keine Business-Impact-Analyse.');
    else if (!n.bewertet) add('ISO A.5.30', 'IKT-Bereitschaft für Business Continuity', 'gap',
      `${n.prozesse} Prozesse, keiner mit Business-Impact-Analyse.`);
    else if (n.ohnePlan || n.rtoKonflikte) add('ISO A.5.30', 'IKT-Bereitschaft für Business Continuity', 'gap',
      `${n.kritisch} kritische Prozesse, ${n.ohnePlan} ohne Notfallplan${n.rtoKonflikte ? `, ${n.rtoKonflikte} mit nicht haltbarer RTO` : ''}.`);
    else if (n.ungeuebt || n.bewertet < n.prozesse) add('ISO A.5.30', 'IKT-Bereitschaft für Business Continuity', 'warn',
      `${n.kritisch} kritische Prozesse mit Plan; ${n.ungeuebt} seit ${NF_UEBUNG_MONATE} Monaten nicht geübt${n.bewertet < n.prozesse ? `, ${n.prozesse - n.bewertet} Prozesse ohne BIA` : ''}.`);
    else add('ISO A.5.30', 'IKT-Bereitschaft für Business Continuity', 'ok',
      n.kritisch ? `${n.kritisch} kritische Prozesse, alle mit Notfallplan und geübt.` : `${n.bewertet} Prozesse bewertet, keiner kritisch.`);

    // A.5.29 fragt nach der Organisation im Störfall – hier: der Krisenstab,
    // je Standort, ob er schon eine Landkarte hat oder nicht.
    if (!n.werke) add('ISO A.5.29', 'Informationssicherheit bei Störungen (Krisenstab)', 'warn', 'Keine Werke bekannt.');
    else if (n.stabFehlt) add('ISO A.5.29', 'Informationssicherheit bei Störungen (Krisenstab)', 'gap',
      `${n.stabFehlt} von ${n.werke} Werk(en) ohne Krisenstab: ${n.stabOffen.filter(o => o.fehlt).map(o => o.werk).join(', ')}.`);
    else if (n.stabLuecken) add('ISO A.5.29', 'Informationssicherheit bei Störungen (Krisenstab)', 'warn',
      `${n.stabLuecken} von ${n.werke} Krisenstäbe(n) unvollständig (Leitung, Vertretung, Nummern, Treffpunkt, Kanal).`);
    else add('ISO A.5.29', 'Informationssicherheit bei Störungen (Krisenstab)', 'ok', `Krisenstab in ${n.werke} Werk(en) vollständig.`);
  } else add('ISO A.5.30', 'IKT-Bereitschaft für Business Continuity', 'warn', 'Notfallmanagement nicht auswertbar.');

  // Vorfälle: A.5.25 will jedes Ereignis beurteilt, A.5.27 aus jedem Vorfall
  // gelernt; NIS2 Art. 23 setzt die Fristen. Kein Ticket ist keine Lücke – ein
  // unbeurteiltes ist eine.
  if (m.vorfaelle) {
    const v = m.vorfaelle;
    if (!v.incidents) add('ISO A.5.24 bis A.5.28', 'Handhabung von Informationssicherheitsvorfällen', 'warn', `Keine Vorfälle oder Ereignisse im Ticketsystem (${VF_MONATE} Monate). Kategorien in den Einstellungen prüfen.`);
    else if (v.unbeurteilt || v.ohneLessons) add('ISO A.5.24 bis A.5.28', 'Handhabung von Informationssicherheitsvorfällen', 'gap',
      `${v.incidents} Tickets; ${v.unbeurteilt} nicht beurteilt (A.5.25), ${v.ohneLessons} erledigte Vorfälle ohne Lehre (A.5.27).`);
    else add('ISO A.5.24 bis A.5.28', 'Handhabung von Informationssicherheitsvorfällen', v.offenAelter ? 'warn' : 'ok',
      `${v.incidents} Tickets beurteilt: ${v.ereignisse} Ereignisse, ${v.vorfaelle} Vorfälle${v.offenAelter ? `; ${v.offenAelter} länger als ${VF_OFFEN_TAGE} Tage offen` : ''}.`);
    if (v.erheblich || v.personendaten) add('NIS2 Art. 23', 'Meldung erheblicher Sicherheitsvorfälle', v.fristenUeberfaellig ? 'gap' : 'ok',
      `${v.erheblich} erhebliche Vorfälle, ${v.personendaten} mit Personendaten; ${v.fristenUeberfaellig} Meldefrist(en) überfällig, ${v.fristenOffen} laufend.`);
    else add('NIS2 Art. 23', 'Meldung erheblicher Sicherheitsvorfälle', v.vorfaelle && v.vorfaelle > 0 && v.fehler ? 'warn' : 'ok',
      v.vorfaelle ? `${v.vorfaelle} Vorfälle, keiner als erheblich eingestuft.` : 'Kein meldepflichtiger Vorfall im Zeitraum.');
    add('ISO A.8.32', 'Änderungsmanagement (sicherheitsrelevante Änderungen)', v.changes ? 'ok' : 'warn',
      v.changes ? `${v.changes} Änderungen mit Sicherheitsbezug im Ticketsystem nachvollziehbar.` : 'Keine sicherheitsrelevanten Änderungen als Ticket. Laufen Änderungen am Ticketsystem vorbei?');
  } else add('ISO A.5.24 bis A.5.28', 'Handhabung von Informationssicherheitsvorfällen', 'warn', 'Ticketsystem nicht auswertbar.');

  // Überwachung / Reviews (Kap. 9)
  const revOver = (m.faellig ? m.faellig.overdue : 0) + (m.risiken ? m.risiken.revUeber : 0);
  add('ISO 9', 'Überwachung & Bewertung', revOver === 0 ? 'ok' : revOver <= 5 ? 'warn' : 'gap',
    revOver === 0 ? 'Keine überfälligen Reviews.' : `${revOver} überfällige(r) Review(s) (Richtlinien/Risiken).`);

  // Annex-A-Abdeckung
  if (m.abdeckung) {
    const p = m.abdeckung.annexPct;
    add('ISO Annex A', 'Control-Abdeckung (A.5 bis A.8)', p >= 90 ? 'ok' : p >= 60 ? 'warn' : 'gap',
      `${p}% der Annex-A-Controls belegt (${m.abdeckung.annexSaved}/${m.abdeckung.annexTotal}).`);
    // NIS2
    const n = m.abdeckung.nis2Pct;
    add('NIS2 Art. 21', 'NIS2-Maßnahmen', n >= 90 ? 'ok' : n >= 60 ? 'warn' : 'gap',
      `${n}% der NIS2-Anforderungen belegt (${m.abdeckung.nis2Saved}/${m.abdeckung.nis2Total}).`);
  }

  return rows;
}

function _clevelVerdict(rows) {
  const gaps = rows.filter(r => r.status === 'gap').length;
  const warns = rows.filter(r => r.status === 'warn').length;
  if (gaps) return { status: 'gap', label: `Handlungsbedarf: ${gaps} Lücke(n), ${warns} Hinweis(e)` };
  if (warns) return { status: 'warn', label: `Weitgehend konform: ${warns} Hinweis(e)` };
  return { status: 'ok', label: 'Konform, keine offenen Punkte' };
}

/* ── Rendering ── */

const _CL_COLORS = { ok: '#15803d', warn: '#b45309', gap: '#b91c1c' };
const _CL_ICON = { ok: '🟢', warn: '🟡', gap: '🔴' };

/** Kachel/Zahl. */
function _clTile(n, label, col) {
  return `<td style="padding:0 14px 0 0;vertical-align:top">
    <div style="font-size:22px;font-weight:800;color:${col || '#1a2644'}">${n}</div>
    <div style="font-size:11px;color:#6b7280">${label}</div></td>`;
}

/** Vollständiger Bericht als (E-Mail-taugliches) HTML. */
function _clevelReportHtml(m) {
  const rows = _clevelIsoRows(m);
  const verdict = _clevelVerdict(rows);
  const stamp = m.stamp.toLocaleString('de-DE');
  const kpiRow = `
    <table style="border-collapse:collapse;margin:6px 0 4px"><tr>
      ${_clTile(m.policies.aktiv, 'Richtlinien aktiv', '#17509e')}
      ${_clTile(m.policies.veroeffentlicht, 'veröffentlicht', '#15803d')}
      ${_clTile(m.policies.imWorkflow, 'im Workflow', m.policies.imWorkflow ? '#b45309' : '#15803d')}
      ${m.compliance ? _clTile(m.compliance.quote + '%', 'Kenntnisnahme', m.compliance.quote >= 90 ? '#15803d' : '#b45309') : ''}
      ${m.abdeckung ? _clTile(m.abdeckung.annexPct + '%', 'Annex-A', m.abdeckung.annexPct >= 90 ? '#15803d' : '#b45309') : ''}
      ${m.abdeckung ? _clTile(m.abdeckung.nis2Pct + '%', 'NIS2', m.abdeckung.nis2Pct >= 90 ? '#15803d' : '#b45309') : ''}
      ${m.risiken ? _clTile(m.risiken.hoch, 'hohe Risiken', m.risiken.hoch ? '#b91c1c' : '#15803d') : ''}
      ${m.ausnahmen ? _clTile(m.ausnahmen.abgelaufen, 'Ausnahmen abgelaufen', m.ausnahmen.abgelaufen ? '#b91c1c' : '#15803d') : ''}
      ${m.wirksamkeit ? _clTile(m.wirksamkeit.abwOffen, 'Abweichungen offen', m.wirksamkeit.abwOffen ? '#b45309' : '#15803d') : ''}
      ${m.massnahmen && m.massnahmen.gesamt ? _clTile(m.massnahmen.ueberfaellig, 'Maßnahmen überfällig', m.massnahmen.ueberfaellig ? '#b91c1c' : '#15803d') : ''}
      ${m.ziele && m.ziele.gesamt ? _clTile(`${m.ziele.erreicht}/${m.ziele.gesamt}`, 'Ziele erreicht', m.ziele.ueberschritten ? '#b45309' : '#17509e') : ''}
      ${m.kennzahlen && m.kennzahlen.gesamt ? _clTile(`${m.kennzahlen.erfuellt}/${m.kennzahlen.gesamt}`, 'Kennzahlen grün', (m.kennzahlen.verfehlt || m.kennzahlen.gelb) ? '#b45309' : '#15803d') : ''}
      ${m.notfall ? _clTile(`${m.notfall.mitPlan}/${m.notfall.kritisch}`, 'krit. Prozesse mit Plan', m.notfall.kritisch && m.notfall.mitPlan < m.notfall.kritisch ? '#b91c1c' : '#15803d') : ''}
      ${m.reifegrad ? _clTile(m.reifegrad.rot, 'IT/OT nicht gelebt', m.reifegrad.rot ? '#b91c1c' : '#15803d') : ''}
      ${m.verantwortung ? _clTile(`${m.verantwortung.vollBesetzt}/${m.verantwortung.ketten}`, 'Prozesse voll besetzt', m.verantwortung.vollBesetzt < m.verantwortung.ketten ? '#b45309' : '#15803d') : ''}
    </tr></table>`;

  const isoRows = rows.map(r => `
    <tr>
      <td style="border:1px solid #e5e7eb;padding:5px 8px;white-space:nowrap;font-weight:600">${esc(r.id)}</td>
      <td style="border:1px solid #e5e7eb;padding:5px 8px">${esc(r.titel)}</td>
      <td style="border:1px solid #e5e7eb;padding:5px 8px;white-space:nowrap;color:${_CL_COLORS[r.status]};font-weight:700">${_CL_ICON[r.status]} ${r.status === 'ok' ? 'konform' : r.status === 'warn' ? 'Hinweis' : 'Lücke'}</td>
      <td style="border:1px solid #e5e7eb;padding:5px 8px;color:#374151">${esc(r.text)}</td>
    </tr>`).join('');

  const details = [];
  if (m.soa) details.push(`<b>SoA:</b> ${m.soa.gepflegt}/${m.soa.total} entschieden, ${m.soa.umgesetzt}/${m.soa.anwendbar} umgesetzt, ${m.soa.ausgeschlossen} ausgeschlossen`);
  if (m.risiken) details.push(`<b>Risiken:</b> ${m.risiken.gesamt} gesamt, ${m.risiken.offen} offen, ${m.risiken.hoch} hoch, ${m.risiken.mUeber} Maßnahmen überfällig`);
  if (m.ausnahmen) details.push(`<b>Ausnahmen:</b> ${m.ausnahmen.gesamt} erfasst, ${m.ausnahmen.aktiv} gültig, ${m.ausnahmen.abgelaufen} abgelaufen, ${m.ausnahmen.wartend} unentschieden`);
  if (m.wirksamkeit) details.push(`<b>Wirksamkeit:</b> ${m.wirksamkeit.audits} Audit(s), letzte Bewertung ${m.wirksamkeit.letzteBewertung || '–'}, ${m.wirksamkeit.abwOffen} Abweichung(en) offen, ${m.wirksamkeit.ohneWirksamkeit} ohne Wirksamkeitsbeleg`);
  if (m.massnahmen && m.massnahmen.gesamt) details.push(`<b>Maßnahmen:</b> ${m.massnahmen.gesamt} in allen Registern, ${m.massnahmen.offen} offen, ${m.massnahmen.inUmsetzung} in Umsetzung, ${m.massnahmen.ueberfaellig} überfällig, ${m.massnahmen.quote} % erledigt`);
  if (m.ziele && m.ziele.gesamt) details.push(`<b>Ziele:</b> ${m.ziele.gesamt} gesamt, ${m.ziele.laufend} laufend, ${m.ziele.erreicht} erreicht, ${m.ziele.verfehlt} nicht erreicht, ${m.ziele.ueberschritten} mit überschrittenem Termin`);
  if (m.kennzahlen && m.kennzahlen.gesamt) details.push(`<b>Kennzahlen:</b> ${m.kennzahlen.gesamt} geführt, ${m.kennzahlen.erfuellt} grün, ${m.kennzahlen.gelb} gelb, ${m.kennzahlen.verfehlt} rot, ${m.kennzahlen.messungFaellig} Messung(en) fällig`);
  if (m.assets) details.push(`<b>Assets:</b> ${m.assets.aktiv} im Inventar, ${m.assets.ohneVerantwortlichen} ohne Verantwortlichen, ${m.assets.sehrHoch} mit Verfügbarkeit „sehr hoch", ${m.assets.personenbezogen} mit Personendaten`);
  if (m.notfall) details.push(`<b>Notfall:</b> ${m.notfall.bewertet}/${m.notfall.prozesse} Prozesse mit BIA, ${m.notfall.kritisch} kritisch, ${m.notfall.mitPlan} mit Plan, ${m.notfall.geuebt} geübt, ${m.notfall.rtoKonflikte} RTO-Konflikt(e), Krisenstab vollständig in ${m.notfall.stabOk}/${m.notfall.werke} Werk(en)`);
  if (m.reifegrad) details.push(`<b>Reifegrad IT/OT:</b> 🔴 ${m.reifegrad.rot} · 🟡 ${m.reifegrad.gelb} · 🟢 ${m.reifegrad.gruen} · ⚪ ${m.reifegrad.weiss} (bewertet ${m.reifegrad.pct}%)`);
  if (m.verantwortung) {
    const v = m.verantwortung;
    const luecken = Object.entries(v.lueckenJeWerk).sort((a, b) => b[1] - a[1]).map(([w, n]) => `${esc(w)} ${n}`).join(', ');
    details.push(`<b>Verantwortung:</b> ${v.ketten} Prozess(e) mit Kette, Ziel und Eigner in der Holding bei ${v.holdingOk}, `
      + `${v.besetzt}/${v.zellen} Stellen besetzt (${v.quote} %), ${v.ohneVertretung} ohne Vertretung, `
      + `${v.haeufung.length} Person(en) mit vielen Rollen, ${v.bestaetigtQuote} % bestätigt${luecken ? `, offen je Werk: ${luecken}` : ''}`);
  }
  if (m.faellig) details.push(`<b>Fälligkeiten:</b> ${m.faellig.overdue} überfällig, ${m.faellig.soon} in ≤ 30 Tagen`);

  return `
  <div style="font-family:Arial,Helvetica,sans-serif;color:#1a2644;font-size:13px;line-height:1.45;max-width:760px">
    <div style="border-bottom:3px solid #17509e;padding-bottom:8px;margin-bottom:10px">
      <div style="font-size:19px;font-weight:800">ISMS-Management-Bericht (C-Level)</div>
      <div style="color:#6b7280;font-size:12px">DIHAG Industry Group · ISO/IEC 27001:2022 &amp; NIS2 (EU) 2022/2555 · Stand ${esc(stamp)}</div>
    </div>
    <div style="background:${verdict.status === 'ok' ? '#f0fdf4' : verdict.status === 'warn' ? '#fffbeb' : '#fef2f2'};border:1px solid ${_CL_COLORS[verdict.status]}55;border-radius:8px;padding:9px 12px;margin-bottom:12px">
      <b style="color:${_CL_COLORS[verdict.status]}">${_CL_ICON[verdict.status]} Gesamteinschätzung: ${esc(verdict.label)}</b>
    </div>
    <div style="font-weight:700;font-size:14px;margin:4px 0">Wesentliche Kennzahlen</div>
    ${kpiRow}
    <div style="color:#374151;font-size:12px;margin:6px 0 14px">${details.join(' &nbsp;·&nbsp; ')}</div>
    <div style="font-weight:700;font-size:14px;margin:4px 0 6px">Normkonformitäts-Prüfung (ISO 27001 / NIS2)</div>
    <table style="border-collapse:collapse;width:100%;font-size:12px">
      <thead><tr style="background:#1a2644;color:#fff">
        <th style="padding:5px 8px;text-align:left">Bezug</th><th style="padding:5px 8px;text-align:left">Bereich</th>
        <th style="padding:5px 8px;text-align:left">Status</th><th style="padding:5px 8px;text-align:left">Befund</th>
      </tr></thead>
      <tbody>${isoRows}</tbody>
    </table>
    <p style="color:#6b7280;font-size:11px;margin-top:14px">
      Automatisch erzeugt aus dem DIHAG-Richtlinienmanagement (deterministisch, ohne KI). Bewertung anhand
      fester Schwellen: „konform" 🟢, „Hinweis" 🟡, „Lücke" 🔴.
      ${m.fehler.length ? '<br>Hinweis: ' + esc(m.fehler.join(' · ')) : ''}
    </p>
  </div>`;
}

/* ── Öffnen / Vorschau ── */

async function openClevelReport() {
  if (typeof openModal !== 'function') return;
  openModal(`
    <div class="modal-header"><h3>📧 C-Level-Bericht</h3>
      <button class="modal-close" onclick="closeModal()">×</button></div>
    <div class="modal-body"><div class="doc-loading">Kennzahlen &amp; Normprüfung werden zusammengetragen …</div></div>
    <div class="modal-footer"></div>`, true);
  let m;
  try { m = await _clevelGather(); }
  catch (e) { const b = document.querySelector('.modal-body'); if (b) b.innerHTML = `<div class="col-warning" style="display:block">Bericht konnte nicht erstellt werden: ${esc(e.message)}</div>`; return; }
  _clevelData = m;
  _clevelRenderPreview();
}

function _clevelRenderPreview() {
  const m = _clevelData;
  if (!m) return;
  const to = (typeof getClevelMail === 'function' ? getClevelMail() : '') || '';
  const canSend = typeof spSendMail === 'function';
  const body = document.querySelector('.modal-body');
  const footer = document.querySelector('.modal-footer');
  const header = document.querySelector('.modal-header h3');
  if (header) header.textContent = '📧 C-Level-Bericht';
  if (!body) return;
  body.innerHTML = `
    <div style="display:flex;gap:8px;align-items:flex-end;flex-wrap:wrap;margin-bottom:12px">
      <div class="form-group" style="flex:1;min-width:240px;margin:0">
        <label>Empfänger <span style="font-weight:400;color:var(--c-muted)">(Komma/Semikolon trennt mehrere)</span></label>
        <input type="text" id="clevel-to" value="${esc(to)}" placeholder="geschaeftsfuehrung@dihag.com">
      </div>
      ${to ? '' : '<div class="field-hint" style="padding-bottom:8px">Kein Standard-Empfänger hinterlegt. Unter <b>Einstellungen → C-Level-Bericht</b> setzbar.</div>'}
    </div>
    <div style="border:1px solid var(--c-border);border-radius:10px;padding:14px;background:#fff;max-height:52vh;overflow:auto">
      ${_clevelReportHtml(m)}
    </div>`;
  const footerHtml = `
    <button class="btn btn-outline" onclick="printClevelReport()">🖨 Drucken / PDF</button>
    <div style="flex:1"></div>
    <button class="btn btn-outline" onclick="closeModal()">Schließen</button>
    ${canSend ? `<button class="btn btn-primary" id="clevel-send-btn" onclick="sendClevelReport()">📧 Senden</button>` : ''}`;
  if (footer) footer.innerHTML = footerHtml;
  else body.insertAdjacentHTML('beforeend', `<div class="modal-footer" style="margin-top:12px">${footerHtml}</div>`);
}

function _clevelRecipients() {
  return String(document.getElementById('clevel-to')?.value || '')
    .split(/[;,]/).map(s => s.trim()).filter(Boolean);
}

async function sendClevelReport() {
  if (!_clevelData) return;
  const to = _clevelRecipients();
  if (!to.length) { toast('Bitte mindestens einen Empfänger angeben.', 'error'); return; }
  const btn = document.getElementById('clevel-send-btn');
  if (btn) { btn.disabled = true; btn.textContent = '📧 Senden …'; }
  try {
    const subject = `ISMS-Management-Bericht (C-Level) DIHAG, ${_clevelData.stamp.toLocaleDateString('de-DE')}`;
    const ok = await spSendMail(to, subject, _clevelReportHtml(_clevelData));
    if (ok) { toast('C-Level-Bericht gesendet ✓', 'success'); closeModal(); }
    else { toast('Anmeldung für den Mailversand nötig. Bitte erneut versuchen.', 'error'); if (btn) { btn.disabled = false; btn.textContent = '📧 Senden'; } }
  } catch (e) {
    toast('Senden fehlgeschlagen: ' + e.message, 'error');
    if (btn) { btn.disabled = false; btn.textContent = '📧 Senden'; }
  }
}

function printClevelReport() {
  if (!_clevelData) return;
  const html = `<!doctype html><html lang="de"><head><meta charset="utf-8">
    <title>ISMS-Management-Bericht (C-Level) DIHAG</title>
    <style>@media print{.noprint{display:none}thead{display:table-header-group}tr,h1,h2,h3{break-inside:avoid;page-break-inside:avoid}h1,h2,h3{break-after:avoid;page-break-after:avoid}} body{margin:24px}</style></head><body>
    <div class="noprint" style="margin-bottom:14px"><button onclick="window.print()" style="padding:8px 16px;font-size:13px;cursor:pointer">🖨 Drucken / als PDF speichern</button></div>
    ${druckKopf()}
    ${_clevelReportHtml(_clevelData)}
    </body></html>`;
  const w = window.open('', '_blank');
  if (!w) { toast('Pop-up-Blocker? Bitte Pop-ups erlauben.', 'error'); return; }
  w.document.open(); w.document.write(html); w.document.close();
}

/* Node-Export nur für Tests. */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { _clevelIsoRows, _clevelVerdict, _clevelCountReifegrad, _clevelReportHtml };
}
