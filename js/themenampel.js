'use strict';

/**
 * Ampel je Thema für die Gesamtkarte
 * ==================================
 * Die Gesamtkarte zeigt den Aufbau des RMS, diese Datei sagt ihr, wo etwas zu
 * tun ist: je Thema die Zahlen, die auch das Cockpit zeigt (cockpit.js), mit
 * denselben Funktionen der Modelle und denselben Schwellen. Rot ist, was das
 * Cockpit rot zeigt, gelb, was es gelb zeigt. Blaue Zahlen des Cockpits
 * (etwa „offene Risiken“) sind Bestand und keine Ampel.
 *
 * taLaden() liest still wie das Cockpit: Es legt keine Liste an und fragt nur
 * die Register, deren Reiter das Konto lesen darf. taAmpel() macht aus den
 * Zahlen die Ampel je Thema. Es rechnet nichts nach und ist für Tests rein.
 *
 * Themen ohne Register (Prozessmanagement, KI-Governance, Konzernregelwerk,
 * Betrieb des RMS) bekommen keine Ampel.
 */

/** So lange gilt die gelesene Lage, dann fragt die Karte beim nächsten Öffnen neu. */
const TA_GUELTIG_MS = 5 * 60 * 1000;

const TA_RANG = { gruen: 0, gelb: 1, rot: 2 };

/** „1 Ausnahme“, „2 Ausnahmen“. */
function _taZahl(n, eins, mehr) { return `${n} ${n === 1 ? eins : mehr}`; }

/** Tage bis zu einem Datum, negativ heißt vorbei; ohne Datum null. Wie _faelligDays. */
function _taTage(datum, heute) {
  if (!datum) return null;
  const d = new Date(datum);
  if (isNaN(d.getTime())) return null;
  const h = heute ? new Date(heute) : new Date();
  return Math.floor((d.setHours(0, 0, 0, 0) - h.setHours(0, 0, 0, 0)) / 86400000);
}

/**
 * Aus den Zahlen der Register die Ampel je Thema.
 * @param {object} z  je Thema ein Abschnitt mit Zahlen (siehe taLaden), fehlende Abschnitte bleiben ohne Ampel
 * @returns {Object<string, {stufe:string, punkte:Array<{text:string, stufe:string}>}>}
 */
function taAmpel(z) {
  const zahlen = z || {};
  /** @type {Object<string, {stufe:string, punkte:Array<{text:string, stufe:string}>}>} */
  const aus = {};
  const thema = (key) => aus[key] || (aus[key] = { stufe: 'gruen', punkte: [] });
  const zahl = (v) => (Number.isFinite(Number(v)) && Number(v) > 0) ? Number(v) : 0;
  const punkt = (key, an, text, stufe) => {
    const t = thema(key);
    if (!an) return;
    t.punkte.push({ text, stufe });
    if (TA_RANG[stufe] > TA_RANG[t.stufe]) t.stufe = stufe;
  };

  const r = zahlen.regelwerke;
  if (r) {
    thema('regelwerke');
    const n = zahl(r.ueberfaellig), ab = zahl(r.ausnahmenAbgelaufen), alt = zahl(r.aeltesterTage);
    punkt('regelwerke', n, `${_taZahl(n, 'Überprüfung', 'Überprüfungen')} überfällig`, 'rot');
    punkt('regelwerke', ab, `${_taZahl(ab, 'Ausnahme', 'Ausnahmen')} abgelaufen`, 'rot');
    punkt('regelwerke', alt >= 14, `Freigabe wartet seit ${alt} Tagen`, 'rot');
    const wf = zahl(r.imWorkflow), wa = zahl(r.ausnahmenWartend), vo = zahl(r.vorschlaegeOffen);
    punkt('regelwerke', wf, `${wf} in Prüfung oder Freigabe`, 'gelb');
    punkt('regelwerke', wa, `${_taZahl(wa, 'Ausnahme wartet', 'Ausnahmen warten')} auf Entscheidung`, 'gelb');
    punkt('regelwerke', vo, `${_taZahl(vo, 'Vorschlag', 'Vorschläge')} offen`, 'gelb');
  }
  const u = zahlen.unterweisung;
  if (u) {
    thema('unterweisung');
    const offen = zahl(u.offen), q = Number(u.quote);
    punkt('unterweisung', offen, `${_taZahl(offen, 'Kenntnisnahme', 'Kenntnisnahmen')} offen${Number.isFinite(q) ? ` (${q} % erfüllt)` : ''}`,
      Number.isFinite(q) && q < 60 ? 'rot' : 'gelb');
  }
  const s = zahlen.normen;
  if (s) {
    thema('normen');
    const begr = zahl(s.begrFehlt), offen = zahl(s.total) - zahl(s.gepflegt), nicht = zahl(s.anwendbar) - zahl(s.umgesetzt);
    punkt('normen', begr, `${_taZahl(begr, 'Ausschluss', 'Ausschlüsse')} ohne Begründung`, 'rot');
    punkt('normen', offen > 0, `${_taZahl(offen, 'Control', 'Controls')} nicht entschieden`, 'gelb');
    punkt('normen', nicht > 0, `${_taZahl(nicht, 'Control', 'Controls')} noch nicht umgesetzt`, 'gelb');
  }
  const k = zahlen.risiken;
  if (k) {
    thema('risiken');
    const hoch = zahl(k.hoch), ue = zahl(k.ueberfaellig);
    punkt('risiken', hoch, `${_taZahl(hoch, 'hohes Risiko', 'hohe Risiken')} offen`, 'rot');
    punkt('risiken', ue, `${_taZahl(ue, 'Risikomaßnahme', 'Risikomaßnahmen')} überfällig`, 'rot');
  }
  const g = zahlen.ziele;
  if (g) {
    thema('ziele');
    const mu = zahl(g.massnahmenUeberfaellig), zu = zahl(g.zieleUeberschritten), ka = zahl(g.kennzahlenAuffaellig);
    const mf = zahl(g.messungFaellig), mo = zahl(g.massnahmenOffen);
    punkt('ziele', mu, `${_taZahl(mu, 'Maßnahme', 'Maßnahmen')} überfällig`, 'rot');
    punkt('ziele', zu, `${_taZahl(zu, 'Ziel', 'Ziele')} über dem Termin`, 'rot');
    punkt('ziele', ka, `${_taZahl(ka, 'Kennzahl', 'Kennzahlen')} gelb oder rot`, 'rot');
    punkt('ziele', mf, `${_taZahl(mf, 'Messung', 'Messungen')} fällig`, 'gelb');
    punkt('ziele', mo, `${_taZahl(mo, 'Maßnahme', 'Maßnahmen')} offen`, 'gelb');
  }
  const w = zahlen.wirksamkeit;
  if (w) {
    thema('wirksamkeit');
    const ue = zahl(w.ueberfaellig), ab = zahl(w.abweichungenOffen);
    punkt('wirksamkeit', ue, `${_taZahl(ue, 'Maßnahme', 'Maßnahmen')} überfällig`, 'rot');
    punkt('wirksamkeit', !w.letzteBewertung, 'noch keine Managementbewertung erfasst', 'rot');
    punkt('wirksamkeit', ab, `${_taZahl(ab, 'Abweichung', 'Abweichungen')} offen`, 'gelb');
  }
  const v = zahlen.vorfaelle;
  if (v) {
    thema('vorfaelle');
    const nb = zahl(v.unbeurteilt), fr = zahl(v.fristenUeberfaellig), of = zahl(v.offen);
    punkt('vorfaelle', nb, `${nb} nicht beurteilt`, 'rot');
    punkt('vorfaelle', fr, `${_taZahl(fr, 'Meldefrist', 'Meldefristen')} überfällig`, 'rot');
    punkt('vorfaelle', of, `${of} offen`, 'gelb');
  }
  const n = zahlen.notfall;
  if (n) {
    thema('notfall');
    const ohnePlan = zahl(n.kritisch) - zahl(n.mitPlan), stab = zahl(n.werke) - zahl(n.stabOk);
    punkt('notfall', ohnePlan > 0, `${_taZahl(ohnePlan, 'kritischer Prozess', 'kritische Prozesse')} ohne Notfallplan`, 'rot');
    punkt('notfall', stab > 0, `Krisenstab in ${_taZahl(stab, 'Werk', 'Werken')} unvollständig`, 'rot');
  }
  const a = zahlen.assets;
  if (a) {
    thema('assets');
    const ov = zahl(a.ohneVerantwortlichen), rto = zahl(a.sehrHochOhneRto);
    punkt('assets', ov, `${ov} ohne Verantwortlichen`, 'rot');
    punkt('assets', rto, `${rto} „sehr hoch“ ohne Wiederherstellzeit`, 'rot');
    punkt('assets', a.aktiv === 0, 'noch kein Asset im Inventar', 'gelb');
  }
  // Das Dringende zuerst, sonst in der Reihenfolge oben.
  Object.values(aus).forEach(t => { t.punkte = t.punkte.map((p, i) => ({ p, i })).sort((x, y) => (TA_RANG[y.p.stufe] - TA_RANG[x.p.stufe]) || (x.i - y.i)).map(x => x.p); });
  return aus;
}

/* ── Lesen ───────────────────────────────────────────────────────────── */

/**
 * Die Zahlen für taAmpel, gelesen wie im Cockpit. Jeder Abschnitt für sich:
 * Fehlt ein Register oder das Recht darauf, fehlt nur sein Abschnitt.
 * @returns {Promise<object>}
 */
async function taLaden() {
  const darf = (v) => typeof canReadTab !== 'function' || canReadTab(v);
  const werke = (typeof nfSichtbareWerke === 'function') ? nfSichtbareWerke() : null;
  const policies = () => (typeof berichtsPolicies === 'function') ? berichtsPolicies() : ((typeof State !== 'undefined' && State.policies) || []);
  // Risiken und Wirksamkeit brauchen mehrere Abschnitte: einmal gelesen, geteilt.
  let risikenP = null, wirkP = null;
  const risiken = () => risikenP || (risikenP = (async () => {
    if (typeof _risks !== 'undefined' && Array.isArray(_risks)) return _risks;
    // Still: Die Karte legt keine Liste an, auch nicht die der Risiken.
    const lesen = (typeof spGetRisksLeise === 'function') ? spGetRisksLeise : null;
    if (!lesen) return [];
    const liste = await lesen();
    if (typeof _risks !== 'undefined' && Array.isArray(liste)) _risks = liste;
    return Array.isArray(liste) ? liste : [];
  })());
  const wirk = () => wirkP || (wirkP = (async () => {
    if (typeof _wirk !== 'undefined' && Array.isArray(_wirk)) return _wirk;
    if (typeof spGetWirkLeise !== 'function') return null;
    const liste = await spGetWirkLeise();
    if (typeof _wirk !== 'undefined' && Array.isArray(liste)) _wirk = liste;
    return Array.isArray(liste) ? liste : null;
  })());

  const teile = {
    async regelwerke() {
      const pols = policies(), z = {};
      if (darf('faelligkeit')) {
        z.ueberfaellig = (typeof _faelligBuckets === 'function') ? _faelligBuckets().overdue.length
          : pols.filter(p => p.status !== 'Archiviert' && (_taTage(p.naechsteReview) ?? 0) < 0).length;
      }
      if (darf('freigaben')) {
        const wf = pols.filter(p => ['Konformitätsprüfung', 'InReview', 'Mitbestimmung', 'Freigabe'].includes(p.status));
        z.imWorkflow = wf.length;
        z.aeltesterTage = wf.map(p => p.pruefungSeit ? Math.floor((Date.now() - Date.parse(p.pruefungSeit)) / 86400000) : 0).reduce((m, d) => Math.max(m, d), 0);
      }
      if (darf('ausnahmen') && typeof excEffektiverStatus === 'function' && typeof spGetExceptionsLeise === 'function') {
        if (typeof _excs !== 'undefined' && !_excs) { const a = await spGetExceptionsLeise(); if (Array.isArray(a)) _excs = a; }
        const roh = (typeof _excs !== 'undefined' && Array.isArray(_excs)) ? _excs : [];
        const alle = (typeof excSichtbare === 'function') ? excSichtbare(roh) : roh;
        z.ausnahmenAbgelaufen = alle.filter(a => excEffektiverStatus(a) === 'abgelaufen').length;
        z.ausnahmenWartend = alle.filter(a => a.status === 'beantragt').length;
      }
      if (darf('vorschlaege') && typeof spGetProposals === 'function') {
        const props = await spGetProposals();
        z.vorschlaegeOffen = (props || []).filter(p => p.status === 'Offen').length;
      }
      return Object.keys(z).length ? z : null;
    },
    async unterweisung() {
      if (!darf('compliance') || typeof AdminState === 'undefined' || typeof _complianceRowsFor !== 'function') return null;
      if (!AdminState.members) AdminState.members = await spGetMembers();
      if (!AdminState.allAcks) AdminState.allAcks = await spGetAcknowledgements();
      const pubs = policies().filter(p => p.status === 'Veröffentlicht' && p.pflicht);
      let soll = 0, done = 0;
      for (const p of pubs) { const rows = _complianceRowsFor(p); soll += rows.length; done += rows.filter(x => x.st === 'abgeschlossen').length; }
      return { quote: soll ? Math.round(done / soll * 100) : 100, offen: soll - done, pflicht: pubs.length };
    },
    async normen() {
      if (!darf('abdeckung') || typeof _soaKpis !== 'function' || typeof _soaData === 'undefined') return null;
      if (!_soaData && typeof spLoadSoa === 'function') {
        const geladen = await spLoadSoa();
        _soaData = (geladen && typeof geladen === 'object') ? geladen : { controls: {}, meta: {} };
      }
      return _soaKpis();
    },
    async risiken() {
      if (!darf('risiken') || typeof riskStufe !== 'function') return null;
      const alle = await risiken();
      const offen = alle.filter(r => r.status !== 'geschlossen');
      return {
        offen: offen.length,
        hoch: offen.filter(r => riskStufe(riskScore(_riskEff(r).e, _riskEff(r).a)) === 'hoch').length,
        ueberfaellig: alle.reduce((s, r) => s + _riskOverdueMassnahmen(r).length, 0),
      };
    },
    async ziele() {
      const z = {};
      if (darf('massnahmen') && typeof mnAlle === 'function' && typeof spGetMassnahmenLeise === 'function') {
        const [eigene, rs, wk] = await Promise.all([spGetMassnahmenLeise().catch(() => null), risiken().catch(() => []), wirk().catch(() => null)]);
        const m = mnKennzahlen(mnAlle(eigene || [], rs || [], wk || []));
        z.massnahmenOffen = m.offen + m.inUmsetzung; z.massnahmenUeberfaellig = m.ueberfaellig;
      }
      if (darf('ziele') && typeof zlKennzahlen === 'function' && typeof spGetZieleLeise === 'function') {
        const [ziele, eigene] = await Promise.all([spGetZieleLeise().catch(() => null), (typeof spGetMassnahmenLeise === 'function') ? spGetMassnahmenLeise().catch(() => null) : null]);
        if (Array.isArray(ziele)) z.zieleUeberschritten = zlKennzahlen(ziele, eigene || []).ueberschritten;
      }
      if (darf('kennzahlen') && typeof kzKennzahlen === 'function' && typeof spGetKennzahlenLeise === 'function') {
        const kpi = await spGetKennzahlenLeise().catch(() => null);
        if (Array.isArray(kpi)) { const k = kzKennzahlen(kpi); z.kennzahlenAuffaellig = k.gelb + k.verfehlt; z.messungFaellig = k.messungFaellig; }
      }
      return Object.keys(z).length ? z : null;
    },
    async wirksamkeit() {
      if (!darf('wirksamkeit') || typeof wirkUeberfaellig !== 'function') return null;
      const liste = await wirk();
      if (!Array.isArray(liste)) return null;
      const alle = (typeof wirkSichtbare === 'function') ? wirkSichtbare(liste) : liste;
      const bew = alle.filter(x => x.art === 'bewertung').sort((a, b) => String(b.datum).localeCompare(String(a.datum)))[0];
      return {
        abweichungenOffen: alle.filter(x => x.art === 'abweichung' && x.status !== 'abgeschlossen' && x.status !== 'verworfen').length,
        ueberfaellig: alle.reduce((s, x) => s + wirkUeberfaellig(x).length, 0),
        letzteBewertung: bew ? bew.datum : '',
      };
    },
    async vorfaelle() {
      if (!darf('vorfaelle') || typeof vfKennzahlen !== 'function' || typeof spGetSicherheitsTicketsLeise !== 'function') return null;
      const [tk, bw] = await Promise.all([spGetSicherheitsTicketsLeise(),
        (typeof spLoadVorfaelle === 'function') ? spLoadVorfaelle() : { daten: { bewertungen: {} } }]);
      if (!tk) return null;
      const cfg = (typeof getAccessConfig === 'function') ? getAccessConfig() : {};
      const sicher = tk.tickets.filter(t => vfIstSicherheit(t.kategorie, cfg));
      const z = vfKennzahlen(sicher, (bw && bw.daten && bw.daten.bewertungen) || {}, { werke });
      return { offen: z.offeneIncidents, unbeurteilt: z.unbeurteilt, fristenUeberfaellig: z.fristenUeberfaellig };
    },
    async notfall() {
      if (!darf('notfall') || typeof nfKennzahlen !== 'function') return null;
      const lk = (typeof _lkDaten !== 'undefined' && _lkDaten) ? _lkDaten
        : (typeof spLoadLandkarte === 'function') ? ((await spLoadLandkarte()) || {}).daten : null;
      if (!lk) return null;
      const uebungen = await wirk().catch(() => null);
      const n = nfKennzahlen(lk, uebungen || [], nfSichtbareWerke(), nfPflichtWerke());
      return { kritisch: n.kritisch, mitPlan: n.mitPlan, werke: n.werke, stabOk: n.stabOk };
    },
    async assets() {
      if (!darf('assets') || typeof amKennzahlen !== 'function' || typeof spGetAssetRegisterLeise !== 'function') return null;
      const liste = await spGetAssetRegisterLeise();
      if (!Array.isArray(liste)) return null;
      const z = amKennzahlen(liste, { werke });
      return { aktiv: z.aktiv, ohneVerantwortlichen: z.ohneVerantwortlichen, sehrHochOhneRto: z.sehrHochOhneRto };
    },
  };

  const z = {};
  await Promise.all(Object.entries(teile).map(async ([key, lesen]) => {
    try { const wert = await lesen(); if (wert) z[key] = wert; } catch (e) { /* Dieses Thema bleibt ohne Ampel */ }
  }));
  return z;
}

/* Node-Export nur für Tests. */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { taAmpel, taLaden, TA_GUELTIG_MS, _taTage };
}
