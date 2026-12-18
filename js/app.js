/**
 * App-Controller + Mitarbeiter-Sicht
 * ==================================
 * Globaler State, Boot-Flow, View-Switching, gemeinsame UI-Helfer und die
 * Mitarbeiter-Views (Meine Richtlinien, Detail/Lesen, Kenntnisnahme).
 * Quiz-Logik in quiz.js, Admin-Logik in admin.js.
 */

const State = {
  user: null,        // { upn, name }
  myRoles: [],       // effektive Unternehmensrollen (AD-Abteilung + manuell)
  myGroups: [],      // Gruppen des Kontos [{id,name,art}] – für gruppenbasierte Reiter-Freigaben
  policies: [],      // Regelwerke, die diese Person sehen darf (Mitarbeiter-Filter clientseitig)
  konzepte: [],      // Regelwerk-Konzepte (Typ='Konzept'); getrennt von den Regelwerken gehalten
  // Ungefiltert, bevor die Trennung nach Gesellschaft greift. Nur für ehrliche
  // Meldungen: „gibt es nicht mehr" und „gehört einer anderen Gesellschaft"
  // sind zwei verschiedene Antworten, und die falsche schickt Leute auf die Suche.
  policiesAlle: [],
  acks: [],          // Bestätigungen des aktuellen Users
  loaded: false,
  loadedAt: 0,       // Zeitstempel des letzten reloadData() – für den Daten-Cache
};

// Reiterwechsel innerhalb dieser Zeit rendern aus dem Cache statt neu zu laden;
// der „Aktualisieren"-Button (refreshAll) erzwingt weiterhin frische Daten.
const DATA_TTL = 5 * 60 * 1000;

const PAGE_TITLES = {
  meine: 'Meine Regelwerke', detail: 'Regelwerk', quiz: 'Wissenstest', wissen: 'Wissen: Themen, Videos, Awareness',
  cockpit: 'ISMS-Cockpit', handbuch: 'Managementhandbuch', verwaltung: 'Regelwerk Dashboard', ismsdocs: 'IMS-Dokumente', governance: 'Governance-Board', govstruktur: 'Governance-Struktur', prozesse: 'Prozesse & Landkarte', abdeckung: 'IMS-Abdeckung', faelligkeit: 'Fälligkeiten / Wiedervorlage', risiken: 'Risiko-Register', wirksamkeit: 'Wirksamkeit & Verbesserung', vorschlaege: 'Vorschläge',
  ziele: 'Ziele', massnahmen: 'Maßnahmen', kennzahlen: 'Kennzahlen',
  freigaben: 'Freigaben', ausnahmen: 'Ausnahmeregister', compliance: 'Audit Report', einstellungen: 'Einstellungen', anleitung: 'Anleitung', dokumentation: 'Dokumentation',
};

/* ═══════════════════════════════════════════════════
   Boot
═══════════════════════════════════════════════════ */

const APP_VERSION = 'v-b15b72b8';
/* Tag dieses Builds. Der Lauf, der die Seite veröffentlicht (smoketest.yml), setzt ihn wie die Version. Die
   Fälligkeiten erinnern damit an eine Funktionsprüfung nach dem Update. */
const APP_STAND = '2026-11-16';

/* Temporärer sichtbarer Diagnose-Streifen (für Fehlersuche Dokumentwähler). */
let _dbgOn = false;
function dbg(msg) {
  try {
    console.log('[RMS]', msg);
    if (!_dbgOn) return;
    let p = document.getElementById('rms-debug');
    if (!p) {
      p = document.createElement('div');
      p.id = 'rms-debug';
      p.style.cssText = 'position:fixed;bottom:0;left:0;right:0;max-height:32vh;overflow:auto;background:#0f172a;color:#7dd3fc;font:11px/1.45 monospace;padding:8px 10px;z-index:99999;white-space:pre-wrap;border-top:2px solid #38bdf8';
      const btn = document.createElement('button');
      btn.textContent = '✕ Diagnose schließen';
      btn.style.cssText = 'position:sticky;top:0;float:right;background:#1e293b;color:#fff;border:none;border-radius:4px;padding:2px 8px;cursor:pointer;font:11px monospace';
      btn.onclick = () => p.remove();
      p.appendChild(btn);
    }
    p.appendChild(document.createTextNode(new Date().toLocaleTimeString('de-DE') + '  ' + msg + '\n'));
  } catch (e) {}
}

document.addEventListener('DOMContentLoaded', () => {
  console.log('%c[RMS] Build ' + APP_VERSION + ' geladen', 'color:#17509e;font-weight:700');
  _dbgOn = /[?&]debug/.test(location.search);  // Diagnose-Streifen nur mit ?debug
  // Deep-Link aus Mail (?richtlinie=… oder ?ansicht=…) vor dem evtl. Login-Redirect sichern (überlebt in sessionStorage).
  // Auch Prozess (Landkarte) und Modell, sonst landet der Link nach der Anmeldung auf der Startseite.
  if (/[?&](richtlinie|ansicht|konzept|prozess|modell)=/.test(location.search)) {
    try { sessionStorage.setItem('rms_deeplink', location.search); } catch (e) {}
  }
  document.querySelectorAll('.nav-item[data-view]').forEach(n =>
    n.addEventListener('click', e => { e.preventDefault(); switchView(n.dataset.view); })
  );
  onAuthReady(bootApp);
  authInit();
});

/**
 * Meldet sich das Konto über einen anderen Mandanten an (B2B-Gast)? Dann steht im ID-Token der
 * Claim „idp“ mit dem Heimatmandanten. Gäste starten ohne SharePoint (js/gast.js). Zum Prüfen
 * schaltet localStorage „rms_gast_test“ = „1“ den Gast-Start auch für ein eigenes Konto ein.
 */
function istGastKonto(account) {
  try { if (localStorage.getItem('rms_gast_test') === '1') return true; } catch (e) { /* ohne Speicher kein Test */ }
  const idp = String(((account && account.idTokenClaims) || {}).idp || '').toLowerCase();
  const eigener = String((typeof _AUTH !== 'undefined' && _AUTH.tenantId) || '').toLowerCase();
  return !!idp && !!eigener && !idp.includes(eigener);
}

async function bootApp(account) {
  State.user = { upn: account.username, name: account.name || account.username };
  // Gäste aus anderen Mandanten: ohne SharePoint, nur „Wissen“ über den Gast-Dienst (js/gast.js)
  if (istGastKonto(account)) {
    try {
      await modulLaden('gast');
      if (typeof gastStart === 'function') await gastStart();
    } catch (e) { console.error(e); toast('Fehler beim Laden: ' + e.message, 'error'); }
    return;
  }
  try {
    await spInit();
    zeitMarke('sharepoint-bereit');
    // Regelwerke, Bestätigungen und die eigene Abteilung hängen weder an der
    // Konfiguration noch an den Rollen. Sie laufen deshalb schon los, während
    // beides noch ermittelt wird – das spart beim Start eine ganze Runde.
    // Fehler werden hier bewusst verschluckt: Bleibt State.loaded aus, lädt die
    // Startansicht gleich noch einmal und zeigt die Meldung an gewohnter Stelle.
    const daten = reloadData({ rendern: false }).catch(() => {});
    if (typeof spGetMyDepartment === 'function') spGetMyDepartment().catch(() => '');
    // Gruppen-Mitgliedschaften: Reiter-Freigaben können an Gruppen
    // hängen, und gleich danach wird die Sichtbarkeit der Reiter berechnet.
    const gruppen = (typeof spGetMyGroups === 'function') ? spGetMyGroups().catch(() => []) : Promise.resolve([]);
    await loadRuntimeAccessConfig();
    State.myRoles  = await getCurrentUserRoles();   // vor initRoleNav: Reiter-Rechte können an Rollen hängen
    State.myGroups = await gruppen;
    initRoleNav();
    zeitMarke('rechte');
    await daten;
    zeitMarke('daten');
    // Probelauf (?probelauf=1): erst nach der Anmeldung, nur für Freigeschaltete.
    // Er ersetzt nichts – die Anwendung läuft danach ganz normal weiter.
    // Ein laufender Probelauf überlebt das Neuladen – dafür muss sein Modul da
    // sein, bevor gefragt wird. Es gehört nicht zum Kern; geladen wird es nur,
    // wenn die Kennung im Speicher steht.
    if (typeof modulLaden === 'function' && typeof probelaufGewuenscht !== 'function') {
      let will = /[?&]probelauf=1(&|$)/.test(location.search);
      try { will = will || localStorage.getItem('rms_probelauf_an') === '1'; } catch (e) {}
      if (will) await modulLaden('probelauf').catch(() => {});
    }
    if (typeof probelaufGewuenscht === 'function' && probelaufGewuenscht()
        && typeof probelaufAktivieren === 'function') await probelaufAktivieren();
    await applyDeepLinkOrDefault();   // lädt Daten + rendert (Mail-Deeplink oder Standard)
    zeitMarke('startansicht');
    if (_dbgOn) dbg('Start (ms seit Aufruf): ' + startZeiten().map(z => z.name + ' ' + z.ms).join(' · '));
  } catch (e) {
    console.error(e);
    toast('Fehler beim Laden: ' + e.message, 'error');
    renderMeineError(e.message);
  }
}

/**
 * Die Zeitmarken des Starts in Millisekunden seit dem Aufruf der Seite.
 * Mit `?debug` stehen sie im Diagnose-Streifen, sonst hilft `startZeiten()` in der Konsole.
 * @returns {{name: string, ms: number}[]}
 */
function startZeiten() {
  try {
    return performance.getEntriesByType('mark')
      .filter(m => m.name.startsWith('rms:'))
      .map(m => ({ name: m.name.slice(4), ms: Math.round(m.startTime) }));
  } catch (e) { return []; }
}

/** Startansicht: Mail-Deeplink (?richtlinie=ID&ansicht=…) berücksichtigen, sonst „Meine Richtlinien". */
async function applyDeepLinkOrDefault() {
  let search = '';
  try { search = sessionStorage.getItem('rms_deeplink') || location.search; } catch (e) { search = location.search; }
  try { sessionStorage.removeItem('rms_deeplink'); } catch (e) {}
  const params = new URLSearchParams(search);

  // Konzept-Deeplink aus GF-Mail (?konzept=ID&aktion=annehmen|zurueckstellen|ablehnen)
  const konzeptId = params.get('konzept');
  if (konzeptId) {
    const aktion = (params.get('aktion') || '').toLowerCase();
    if (typeof canReadTab === 'function' && !canReadTab('verwaltung')) {
      await switchView('meine');
      toast('Für die Konzept-Prüfung fehlt Ihnen der Zugriff auf das Regelwerk Dashboard.');
      return;
    }
    // Erst wechseln – das lädt admin.js –, dann den Modus setzen. `_adminMode`
    // wird dort mit `let` deklariert; vorher zuzuweisen wäre ein
    // ReferenceError. Diese Zeile war die einzige harte Kante vom Kern in den
    // Verwaltungsblock.
    await switchView('verwaltung');
    if (typeof _adminMode !== 'undefined'
        && (typeof handleKonzeptMailAction === 'function' || typeof renderKonzeptCards === 'function')) {
      _adminMode = 'konzepte';
      if (typeof setAdminMode === 'function') setAdminMode('konzepte');
    }
    if (aktion && typeof handleKonzeptMailAction === 'function') handleKonzeptMailAction(konzeptId, aktion, params.get('t') || '');
    else if (typeof focusKonzeptCard === 'function') focusKonzeptCard(konzeptId);
    return;
  }

  // Deep-Link auf einen Prozess der Landkarte (?prozess=WERK:KACHEL) – aus
  // Mails, Regelwerken und Schulungen. Ohne Leserecht führt er ins Leere,
  // deshalb dieselbe Prüfung wie bei den anderen Ansichten.
  // Die Gesamtkarte der RMS-Prozesse nutzt prozess= für ihre eigenen Kennungen (unten).
  const prozessZiel = params.get('karte') === 'gesamt' ? '' : params.get('prozess');
  if (prozessZiel) {
    if (typeof canReadTab === 'function' && !canReadTab('prozesse')) {
      await switchView('meine');
      toast('Für die Prozesse fehlt Ihnen der Zugriff.');
      return;
    }
    await switchView('prozesse');
    const [werk, kachel] = String(prozessZiel).split(':');
    if (typeof lkDeepLink === 'function') await lkDeepLink(werk, kachel || '');
    return;
  }

  // Deep-Link auf eine Verantwortungskette (?kette=<Kachel der Konzern-Landkarte>):
  // die Bitte, die eigene Rolle zu bestätigen, und die Seite für die Geschäftsführung.
  const ketteZiel = params.get('kette');
  if (ketteZiel) {
    if (typeof canReadTab === 'function' && !canReadTab('prozesse')) {
      await switchView('meine');
      toast('Für die Prozesse fehlt Ihnen der Zugriff.');
      return;
    }
    await switchView('prozesse');
    if (typeof vwDeepLink === 'function') vwDeepLink(ketteZiel);
    return;
  }

  // Deep-Link auf ein Modell (?modell=<Datei-Kennung>) – z. B. von der
  // Prozessseite der E-Rechnung, die ihre Modelle von hier liest. Die Kennung
  // übersteht Umbenennen und Umzug in ein anderes Werk.
  const modellZiel = params.get('modell');
  if (modellZiel) {
    if (typeof canReadTab === 'function' && !canReadTab('prozesse')) {
      await switchView('meine');
      toast('Für die Prozesse fehlt Ihnen der Zugriff.');
      return;
    }
    await switchView('prozesse');
    if (typeof procDeepLink === 'function') await procDeepLink(modellZiel);
    return;
  }

  const deepId = params.get('richtlinie');
  const ansicht = (params.get('ansicht') || '').toLowerCase();
  if (!deepId) {
    // Die Bibliothek ist für alle da – ein Link darauf (aus einer Mail, einem
    // Aushang) öffnet sie und, wenn angegeben, gleich den Beitrag.
    if (ansicht === 'wissen') {
      if (typeof canReadTab !== 'function' || canReadTab('wissen')) {
        _wiDeepLinkSetzen(params.get('beitrag') || '');
        /** @type {any} */ (window)._wiThemaWunsch = String(params.get('thema') || '');
        await switchView('wissen'); return;
      }
    }
    // Ein Abschnitt der Dokumentation (?ansicht=dokumentation&abschnitt=bpmn),
    // etwa aus der Hilfe im Modeler, die ihn in einem neuen Tab öffnet.
    if (ansicht === 'dokumentation' && (typeof canReadTab !== 'function' || canReadTab('dokumentation'))) {
      await switchView('dokumentation');
      const abschnitt = String(params.get('abschnitt') || '').replace(/[^a-z]/g, '');
      if (abschnitt && typeof dokuGoto === 'function') dokuGoto(abschnitt);
      return;
    }
    // Die Gesamtkarte der RMS-Prozesse, auf ein Thema oder einen Prozess gerichtet:
    // ?ansicht=prozesse&karte=gesamt&thema=risiken oder &prozess=Process_RMS_vorfall
    if (ansicht === 'prozesse' && typeof canReadTab === 'function' && canReadTab('prozesse')) {
      if (params.get('karte') === 'gesamt') { await gesamtkarteOeffnen(params.get('thema') || '', params.get('prozess') || ''); return; }
      await switchView('prozesse');
      // Eine Ansicht im Reiter: ?ansicht=prozesse&modus=backlog (kette, matrix, karte …), etwa aus der Vorstellung.
      const pm = String(params.get('modus') || '');
      if (['karte', 'gesamt', 'netz', 'matrix', 'kette', 'backlog', 'waechter', 'liste'].includes(pm) && typeof setProzessModus === 'function') setProzessModus(pm);
      if (params.get('vorstellen')) await _ansichtZielOeffnen(ansicht, params);
      return;
    }
    // Bare Ansichts-Deeplink (z. B. Fälligkeits-/Risiko-Digest), nur bei Leserecht.
    if (['faelligkeit', 'abdeckung', 'risiken', 'cockpit', 'ausnahmen', 'ziele', 'massnahmen', 'kennzahlen', 'wirksamkeit', 'notfall', 'vorfaelle', 'assets'].includes(ansicht)
        && typeof canReadTab === 'function' && canReadTab(ansicht)) {
      await switchView(ansicht);
      await _ansichtZielOeffnen(ansicht, params);
      return;
    }
    // Startansicht: „Meine Regelwerke", wenn freigegeben – sonst „Wissen", das
    // jede:r hat. Auch Admins fangen so an; das Cockpit ist einen Klick entfernt.
    await switchView((typeof startAnsicht === 'function') ? startAnsicht() : 'meine'); return;
  }

  // Aus der Konzept-Entscheidung: direkt in den Entwurf – wahlweise gleich
  // weiter in die Konformitätsprüfung.
  if (ansicht === 'entwurf') {
    const aktion = (params.get('aktion') || '').toLowerCase();
    if (typeof canWriteTab === 'function' && !canWriteTab('verwaltung')) {
      await switchView('meine');
      toast('Für die Bearbeitung fehlt Ihnen der Zugriff auf das Regelwerk Dashboard.');
      return;
    }
    if (typeof setAdminMode === 'function') setAdminMode('regelwerke');
    await switchView('verwaltung');
    if (aktion === 'pruefung' && typeof konzeptDirektZurPruefung === 'function') konzeptDirektZurPruefung(deepId);
    else if (typeof openPolicyEditor === 'function') openPolicyEditor(deepId);
    return;
  }

  const canReview = (typeof isCurrentUserPruefer === 'function' && isCurrentUserPruefer())
                 || (typeof isCurrentUserGeschaeftsleitung === 'function' && isCurrentUserGeschaeftsleitung());

  // Nur der ausdrückliche Freigabe-Link führt in den Freigabe-Reiter. Bisher
  // landete dort jede:r Prüfer:in und die Geschäftsleitung auch bei einem
  // blanken „?richtlinie=…" – also bei Bekanntgabe und Kenntnisnahme-Erinnerung,
  // wo es ums Lesen und Bestätigen geht, nicht ums Freigeben. Alle Mails, die
  // wirklich in die Freigabe wollen, setzen „ansicht=freigaben" selbst.
  if (ansicht === 'freigaben') {
    const aktion = (params.get('aktion') || '').toLowerCase();
    const token = params.get('t') || '';
    // Die Mitbestimmung entscheidet der Betriebsrat – der ist weder Prüfer noch
    // Geschäftsleitung. Für diesen Klick zählt deshalb die eigene Berechtigung,
    // sonst käme er nie bis zur Entscheidung.
    const mbDarf = (aktion === 'mb_konform' || aktion === 'mb_nicht_konform') && !!token
      && typeof darfMitbestimmung === 'function'
      && darfMitbestimmung(policyZuId(deepId) || {});
    if (!canReview && !mbDarf) { await switchView(startAnsicht()); toast('Dieses Regelwerk liegt im Freigabe-Prozess. Dafür fehlt Ihnen die Berechtigung.'); return; }
    // Der Reiter „Freigaben" folgt nicht mehr der Rolle: Wer prüfen darf, aber
    // den Reiter nicht freigegeben hat, erfährt es hier. Die Mitbestimmung
    // braucht den Reiter nicht – ihr Fenster steht über jeder Ansicht.
    const reiterOffen = typeof canReadTab !== 'function' || canReadTab('freigaben');
    if (canReview && !reiterOffen && !mbDarf) {
      await switchView(startAnsicht());
      toast('Der Reiter „Freigaben" ist für Sie nicht freigegeben. Bitte an die Administration wenden.', 'error');
      return;
    }
    await switchView(canReview && reiterOffen ? 'freigaben' : startAnsicht());
    // Mit Token: Ein-Klick aus der Mail – anmelden, prüfen, ausführen, Ergebnis zeigen.
    // Der Adressat kommt aus demselben Parametersatz: Nach einem Login-Redirect steht
    // die Ursprungs-URL nur noch hier, nicht mehr zwingend in location.search.
    // Das Fenster lebt in freigaben.js – die Startansicht lädt das nicht mit,
    // also ausdrücklich holen: Sonst käme der Betriebsrat nie bis zur Entscheidung.
    if (aktion && token) {
      if (typeof einKlickAktion !== 'function' && typeof modulFuerAnsicht === 'function') {
        try { await modulFuerAnsicht('freigaben'); } catch (e) { /* dann ohne Ein-Klick */ }
      }
      if (typeof einKlickAktion === 'function') { await einKlickAktion(deepId, aktion, token, params.get('u') || ''); return; }
    }
    if (typeof focusPolicyCard === 'function') focusPolicyCard(deepId);
    if (aktion && typeof handleMailAction === 'function') handleMailAction(deepId, aktion);
  } else {
    // Ohne Freigabe für „Meine Regelwerke" führt der Link ins Leere – das
    // soll die Person erfahren, nicht raten.
    if (typeof canReadTab === 'function' && !canReadTab('meine')) {
      await switchView(startAnsicht());
      toast('Der Reiter „Meine Regelwerke" ist für Sie nicht freigegeben. Bitte an die Administration wenden.', 'error');
      return;
    }
    await switchView('meine');
    if (policyZuId(deepId)) openDetail(deepId);
    else toast('Das verlinkte Regelwerk ist für Sie aktuell nicht sichtbar.');
  }
}

/** Regelwerke und eigene Bestätigungen holen.
 *  @param {{rendern?: boolean}} [opt] rendern:false lädt nur (Vorab-Laden beim Start). */
async function reloadData(opt) {
  const rendern = !opt || opt.rendern !== false;
  const [policies, acks] = await Promise.all([
    spGetPolicies(),
    spGetAcknowledgements(State.user.upn),
  ]);
  // Regelwerke und Konzepte trennen: bestehende Ansichten sehen nur echte Regelwerke.
  State.policiesAlle = policies;
  // Die Trennung nach Gesellschaft greift HIER – an der einen Stelle, an der die
  // Daten ankommen. Jede Ansicht danach ist automatisch gefiltert: Dashboard,
  // Freigaben, Fälligkeiten, Berichte, Mindmap, die Auswahl im Modeler. Filterte
  // jede Ansicht für sich, wäre die nächste neue die undichte Stelle.
  State.policies = filterNachGesellschaft(policies.filter(p => p.typ !== 'Konzept'));
  State.konzepte = filterNachGesellschaft(policies.filter(p => p.typ === 'Konzept'));
  State.acks = acks;
  State.loaded = true;
  State.loadedAt = Date.now();
  if (rendern) renderMeine();
}

/**
 * Regelwerk zu einer Kennung – auch wenn sie aus einem Link kommt.
 *
 * Bewusst über String(): Aus der URL kommt die Kennung immer als Text, in
 * `DatenJson` gespeicherte Verweise sind Zahlen. `7 === "7"` ist falsch, und
 * die Oberfläche behauptet dann, es gäbe das Regelwerk nicht mehr.
 */
function policyZuId(id) {
  const gesucht = String(id);
  return (State.policies || []).find(x => String(x.id) === gesucht) || null;
}

/**
 * Gibt es das Regelwerk zwar, ist es aber durch die Trennung nach Gesellschaft
 * ausgeblendet? Dann ist „wurde gelöscht" die falsche Auskunft – sie schickt
 * Leute auf eine Suche, die nichts findet.
 */
function regelwerkVerborgen(id) {
  const gesucht = String(id);
  if (policyZuId(gesucht) || konzeptZuId(gesucht)) return false;
  return (State.policiesAlle || []).some(x => String(x.id) === gesucht);
}

/** Dasselbe für Konzepte – sie liegen seit der Trennung in State.konzepte. */
function konzeptZuId(id) {
  const gesucht = String(id);
  return (State.konzepte || []).find(x => String(x.id) === gesucht) || null;
}

async function reloadAcks() {
  State.acks = await spGetAcknowledgements(State.user.upn);
}

/** Den Beitrag merken, den ein Link öffnen soll – das Modul liest ihn nach dem Laden. */
function _wiDeepLinkSetzen(id) { window._wiDeepLinkWunsch = String(id || ''); }

async function refreshAll() {
  const btn = document.getElementById('btn-reload');
  if (btn) btn.disabled = true;
  showSync(true);
  State.loadedAt = 0;   // Cache invalidieren → garantiert frische Daten
  if (typeof AdminState !== 'undefined') AdminState.members = null;   // Mitarbeiterliste neu holen
  if (typeof spInvalidateMembers === 'function') spInvalidateMembers();
  if (typeof spTicketsVergessen === 'function') spTicketsVergessen();   // Tickets beim nächsten Öffnen neu lesen
  try {
    await reloadData();
    if (typeof renderAdminList === 'function') renderAdminList();
    if (typeof renderFreigaben === 'function') renderFreigaben();
    if (typeof initCompliance === 'function') initCompliance();
    toast('Aktualisiert', 'success');
  } catch (e) {
    toast('Fehler: ' + e.message, 'error');
  } finally {
    showSync(false);
    if (btn) btn.disabled = false;
  }
}

/** Dezenter „Aktualisiere…"-Hinweis oben mittig (beim Laden). */
function showSync(on, text) {
  let el = document.getElementById('sync-hint');
  if (on) {
    if (!el) {
      el = document.createElement('div');
      el.id = 'sync-hint';
      el.className = 'sync-hint';
      document.body.appendChild(el);
    }
    el.innerHTML = '<span class="sync-spinner"></span>' + esc(text || 'Aktualisiere …');
    el.style.display = 'flex';
  } else if (el) {
    el.remove();
  }
}

/* ═══════════════════════════════════════════════════
   View-Switching
═══════════════════════════════════════════════════ */

/**
 * Direktlinks auf einen Eintrag – aus dem Compliance-Cockpit und aus Mails:
 *   ?ansicht=risiken&risiko=ID           öffnet das Risiko
 *   ?ansicht=wirksamkeit&eintrag=ID      öffnet Abweichung/Audit/Bewertung
 *   ?ansicht=abdeckung&modus=soa&control=A.8.12   SoA, auf das Control gefiltert
 *   ?ansicht=massnahmen&massnahme=ID     ?ansicht=ziele&ziel=ID     ?ansicht=kennzahlen&kennzahl=ID
 * Die Module laden erst mit dem Reiter und ihre Daten danach; deshalb wird kurz
 * gewartet, bis die Liste da ist. Alles ist abgesichert: Fehlt etwas, bleibt
 * es bei der Ansicht.
 */
async function _ansichtZielOeffnen(ansicht, params) {
  const warteBis = async (bereit, ms = 10000) => {
    const ende = Date.now() + ms;
    while (!bereit() && Date.now() < ende) await new Promise(r => setTimeout(r, 150));
    return bereit();
  };
  const risiko = params.get('risiko');
  const eintrag = params.get('eintrag');
  const control = params.get('control');
  const modus = params.get('modus') || (control ? 'soa' : '');
  if (ansicht === 'risiken' && risiko) {
    const da = await warteBis(() => typeof _risks !== 'undefined' && Array.isArray(_risks));
    if (!da || typeof openRiskEditor !== 'function') return;
    if (!_risks.some(r => String(r.id) === String(risiko))) { toast('Das Risiko aus dem Link gibt es nicht mehr.'); return; }
    openRiskEditor(risiko);
  } else if (ansicht === 'wirksamkeit' && eintrag) {
    const da = await warteBis(() => typeof _wirk !== 'undefined' && Array.isArray(_wirk));
    if (!da || typeof openWirkEditor !== 'function') return;
    if (!_wirk.some(w => String(w.id) === String(eintrag))) { toast('Den Eintrag aus dem Link gibt es nicht mehr.'); return; }
    openWirkEditor(eintrag);
  } else if (ansicht === 'notfall' && params.get('vorstellen')) {
    // Aus Wissen: gleich die Vorführung starten, sobald Landkarte und Übungen da sind (nur Admins).
    const da = await warteBis(() => typeof vfNotfallStarten === 'function' && typeof _lkDaten !== 'undefined' && !!_lkDaten
      && typeof _nfUebungen !== 'undefined' && Array.isArray(_nfUebungen), 15000);
    if (da) vfNotfallStarten();
  } else if (ansicht === 'notfall' && (params.get('werk') || params.get('modus') || params.get('kachel'))) {
    // Aus der Vorstellung („Im RMS zeigen“): Werk, Sicht, Asset der Ausfall-Sicht oder Notfallplan.
    const da = await warteBis(() => typeof nfDeepLink === 'function' && typeof _lkDaten !== 'undefined' && !!_lkDaten, 15000);
    if (da && typeof nfDeepLink === 'function') nfDeepLink({ werk: params.get('werk'), modus, asset: params.get('asset'), kachel: params.get('kachel') });
  } else if (ansicht === 'prozesse' && params.get('vorstellen')) {
    // Aus Wissen: gleich die Vorführung der Prozesse starten, sobald die Landkarte da ist (nur Admins).
    const da = await warteBis(() => typeof vfProzesseStarten === 'function' && typeof _lkDaten !== 'undefined' && !!_lkDaten, 15000);
    if (da) vfProzesseStarten();
  } else if (ansicht === 'massnahmen' && params.get('massnahme')) {
    if (typeof mnDeepLink === 'function') await mnDeepLink(params.get('massnahme'));
  } else if (ansicht === 'ziele' && params.get('ziel')) {
    if (typeof zlDeepLink === 'function') await zlDeepLink(params.get('ziel'));
  } else if (ansicht === 'kennzahlen' && params.get('kennzahl')) {
    if (typeof kzDeepLink === 'function') await kzDeepLink(params.get('kennzahl'));
  } else if (ansicht === 'abdeckung' && modus) {
    if (control && typeof _soaFilter !== 'undefined') _soaFilter.q = control;
    if (typeof abdeckungSetMode === 'function') abdeckungSetMode(modus);
  }
}

/* Reiter, deren Thema die Gesamtkarte im Reiter „Prozesse" zeigt. Dieselbe
   Zuordnung steht in RMS_THEMEN (js/rmsprozesse.js); ein Test hält beide gleich.
   Der Katalog selbst lädt erst mit dem Reiter, die Kopfzeile braucht sie vorher. */
const GK_REITER_THEMA = {
  verwaltung: 'regelwerke', freigaben: 'regelwerke', faelligkeit: 'regelwerke', vorschlaege: 'regelwerke',
  ausnahmen: 'regelwerke', ismsdocs: 'regelwerke', wissen: 'unterweisung',
  abdeckung: 'normen', cockpit: 'normen', compliance: 'normen', risiken: 'risiken',
  ziele: 'ziele', massnahmen: 'ziele', kennzahlen: 'ziele', wirksamkeit: 'wirksamkeit', vorfaelle: 'vorfaelle',
  notfall: 'notfall', assets: 'assets', governance: 'governance', govstruktur: 'governance', einstellungen: 'betrieb',
};

/**
 * Die Gesamtkarte öffnen, auf ein Thema oder einen Prozess gerichtet. Erst die
 * Module des Reiters: Die Karte und ihr Wunsch leben in Dateien, die mit ihm kommen.
 */
async function gesamtkarteOeffnen(thema, prozess) {
  if (typeof modulFuerAnsicht === 'function') { try { await modulFuerAnsicht('prozesse'); } catch (e) { /* switchView meldet es */ } }
  if (typeof gkWunschSetzen === 'function') gkWunschSetzen({ thema: thema || '', prozess: prozess || '' });
  await switchView('prozesse');
}

/** In der Kopfzeile „🧭 Gesamtkarte": führt zum Thema des Reiters, wenn „Prozesse" lesbar ist. */
function _gkKopfLink(view) {
  const titel = document.getElementById('page-title');
  if (!titel) return;
  let knopf = document.getElementById('gk-kopf');
  const thema = GK_REITER_THEMA[view];
  if (!thema || (typeof canReadTab === 'function' && !canReadTab('prozesse'))) {
    if (knopf) knopf.style.display = 'none';
    return;
  }
  if (!knopf) {
    knopf = document.createElement('button');
    knopf.id = 'gk-kopf'; knopf.type = 'button'; knopf.className = 'btn btn-sm btn-ghost gk-kopf';
    knopf.textContent = '🧭 Gesamtkarte';
    knopf.title = 'Dieses Thema in der Gesamtkarte der RMS-Prozesse zeigen: Abläufe, Rollen und Abhängigkeiten';
    titel.insertAdjacentElement('afterend', knopf);
  }
  knopf.onclick = () => gesamtkarteOeffnen(thema, '');
  knopf.style.display = '';
}

async function switchView(view) {
  // Was früher jede:r sah, ist jetzt freizugeben (Einstellungen → Reiter-
  // Berechtigungen); von sich aus ist nur „Wissen" da. Über die Leiste kommt
  // niemand in einen gesperrten Reiter – über einen Link oder einen Rückfall
  // im Code schon. Dann lieber die eigene Startansicht als eine leere Seite.
  // Detail und Wissenstest gehören zu „Meine Regelwerke". Die Schranke gilt
  // für jeden Reiter der Matrix – auch für Freigaben und Vorschläge, die
  // früher der Rolle folgten.
  adresseZuruecksetzen();   // Prozess oder Modell in der Adresszeile gilt nur, solange es offen ist
  const rechtFuer = { detail: 'meine', quiz: 'meine' }[view] || view;
  if (typeof GOVERNABLE_TABS !== 'undefined' && GOVERNABLE_TABS.some(t => t.view === rechtFuer)
      && typeof canReadTab === 'function' && !canReadTab(rechtFuer)) {
    view = startAnsicht();
  }
  // Zuerst die Module dieser Ansicht. Die Inline-Handler in ihrem Abschnitt
  // suchen ihre Funktionen im globalen Scope; die Reihenfolge ist deshalb keine
  // Feinheit, sondern die Bedingung, unter der der Reiter überhaupt bedienbar
  // ist. Scheitert das Laden, bleibt die alte Ansicht stehen – besser als eine
  // leere Seite mit toten Knöpfen.
  if (typeof modulFuerAnsicht === 'function') {
    try {
      await modulFuerAnsicht(view);
    } catch (e) {
      if (typeof toast === 'function') toast('Teile der Anwendung konnten nicht geladen werden: ' + e.message, 'error');
      return;
    }
  }
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.getElementById('view-' + view)?.classList.add('active');
  document.querySelectorAll('.nav-item').forEach(n =>
    n.classList.toggle('active', n.dataset.view === view));
  document.getElementById('page-title').textContent = PAGE_TITLES[view] || '';
  _gkKopfLink(view);
  document.getElementById('sidebar')?.classList.remove('open');
  window.scrollTo(0, 0);

  // Daten-Reiter: nur neu laden wenn Cache abgelaufen (oder noch nie geladen) –
  // sonst direkt aus State rendern. refreshAll() setzt loadedAt=0 und erzwingt frisch.
  if (['meine', 'verwaltung', 'freigaben', 'compliance', 'abdeckung', 'faelligkeit', 'cockpit', 'risiken', 'prozesse', 'ausnahmen'].includes(view)) {
    const stale = !State.loaded || (Date.now() - State.loadedAt) > DATA_TTL;
    if (stale) {
      showSync(true);
      try {
        await reloadData();               // lädt Richtlinien + eigene Bestätigungen (+ renderMeine)
      } catch (e) {
        console.error(e);
        if (view === 'meine') renderMeineError(e.message);
        else toast('Aktualisierung fehlgeschlagen: ' + e.message, 'error');
        return;
      } finally {
        showSync(false);
      }
    } else if (view === 'meine') {
      renderMeine();                      // Cache-Treffer: nur rendern
    }
  }

  if (view === 'cockpit'      && typeof initCockpit === 'function')       initCockpit();
  if (view === 'handbuch'     && typeof initHandbuch === 'function')      initHandbuch();
  if (view === 'verwaltung'   && typeof renderAdminList === 'function')   renderAdminList();
  if (view === 'ismsdocs'     && typeof initIsmsDocs === 'function')      initIsmsDocs();
  if (view === 'governance'   && typeof initGovernance === 'function')    initGovernance();
  if (view === 'govstruktur'  && typeof initGovStruktur === 'function')   initGovStruktur();
  if (view === 'abdeckung'    && typeof renderAbdeckung === 'function')   renderAbdeckung();
  if (view === 'faelligkeit'  && typeof renderFaelligkeit === 'function') renderFaelligkeit();
  if (view === 'risiken'      && typeof initRisiken === 'function')       initRisiken();
  if (view === 'ausnahmen'    && typeof initAusnahmen === 'function')     initAusnahmen();
  if (view === 'wirksamkeit'  && typeof initWirksamkeit === 'function')   initWirksamkeit();
  if (view === 'notfall'      && typeof initNotfall === 'function')       initNotfall();
  if (view === 'vorfaelle'    && typeof initVorfaelle === 'function')     initVorfaelle();
  if (view === 'wissen'       && typeof initWissen === 'function')        initWissen();
  if (view === 'assets'       && typeof initAssets === 'function')        initAssets();
  if (view === 'ziele'        && typeof initZiele === 'function')         initZiele();
  if (view === 'massnahmen'   && typeof initMassnahmen === 'function')    initMassnahmen();
  if (view === 'kennzahlen'   && typeof initKennzahlen === 'function')    initKennzahlen();
  if (view === 'vorschlaege'  && typeof initProposals === 'function')     initProposals();
  if (view === 'prozesse'     && typeof initProzesse === 'function')      initProzesse();
  if (view === 'freigaben'    && typeof renderFreigaben === 'function')   renderFreigaben();
  if (view === 'compliance'   && typeof initCompliance === 'function')    initCompliance();
  if (view === 'einstellungen'&& typeof renderEinstellungen === 'function') renderEinstellungen();
  if (view === 'anleitung'    && typeof initAnleitung === 'function')     initAnleitung();
  if (view === 'dokumentation'&& typeof initDokumentation === 'function') initDokumentation();
}

/* ═══════════════════════════════════════════════════
   Mitarbeiter: Meine Richtlinien
═══════════════════════════════════════════════════ */

/** Für Mitarbeiter relevante Richtlinien: veröffentlicht UND zur eigenen Rolle passend. */
function publishedPolicies() {
  return State.policies.filter(p =>
    p.status === 'Veröffentlicht' && policyMatchesRoles(p.zielgruppen, State.myRoles)
    && (!istProbelaufEintrag(p) || (typeof darfProbelauf === 'function' && darfProbelauf())));
}

/**
 * Stammt der Eintrag aus einem Probelauf (js/probelauf.js)? Die Kennzeichnung
 * steht im Titel. Ein Probelauf arbeitet auf den echten Listen; die Belegschaft
 * soll davon trotzdem nichts sehen und nichts zugeschickt bekommen. Prüfer,
 * Betriebsrat und Geschäftsleitung dagegen schon: Sie entscheiden im Probelauf
 * über ihre Mails mit, ohne dass sie ihn selbst starten dürfen.
 */
function istProbelaufEintrag(p) {
  return String((p && p.title) || '').startsWith('[Probelauf]');
}

/**
 * Die Regelwerke, die in Berichte und Kennzahlen eingehen: alle außer denen
 * eines Probelaufs. Solange sie in den Listen stehen, verfälschten sie sonst
 * Audit Report, Cockpit und Fälligkeiten, etwa die Quote der Kenntnisnahmen.
 */
function berichtsPolicies() {
  return (State.policies || []).filter(p => !istProbelaufEintrag(p));
}

/** Lesbare Zielgruppe einer Richtlinie. */
function zielgruppenLabel(p) {
  if (!p.zielgruppen || !p.zielgruppen.length || p.zielgruppen.includes('ALLE')) return 'Alle Mitarbeiter';
  return p.zielgruppen.join(', ');
}

/** Ist eine abgeschlossene Bestätigung wegen Wiederholungspflicht abgelaufen? */
function isExpired(p, a) {
  if (!a || !p.wiederholungMonate || p.wiederholungMonate <= 0) return false;
  const base = a.abgeschlossenAm || a.gelesenAm;
  if (!base) return false;
  const d = new Date(base);
  if (isNaN(d)) return false;
  d.setMonth(d.getMonth() + p.wiederholungMonate);
  return d.getTime() < Date.now();
}

/** Abschluss-Status einer Richtlinie für den aktuellen User. */
function completionStatus(p) {
  const a = State.acks.find(x => x.richtlinieId === p.id && x.version === p.version);
  if (!a || !a.gelesenAm) return 'open';
  if (isExpired(p, a)) return 'open';            // Wiederholung fällig → erneut bestätigen
  if (p.quizErforderlich && !a.quizBestanden) return 'read';
  return 'done';
}

function renderMeine() {
  const list = document.getElementById('list-meine');
  if (!list) return;
  const pubs = publishedPolicies();

  // Stats
  const done = pubs.filter(p => completionStatus(p) === 'done').length;
  const open = pubs.length - done;
  const quote = pubs.length ? Math.round(done / pubs.length * 100) : 100;
  document.getElementById('meine-stats').innerHTML = `
    ${statCard('blue', '📋', pubs.length, 'Zugewiesen')}
    ${statCard('orange', '⏳', open, 'Offen')}
    ${statCard('green', '✓', done, 'Abgeschlossen')}
    ${statCard('purple', '📊', quote + '%', 'Erfüllungsquote')}`;

  // Filter + Suche
  const q = (document.getElementById('search-meine')?.value || '').toLowerCase().trim();
  const f = document.getElementById('filter-meine')?.value || 'all';
  let rows = pubs;
  if (f === 'open') rows = rows.filter(p => completionStatus(p) !== 'done');
  if (f === 'done') rows = rows.filter(p => completionStatus(p) === 'done');
  if (q) rows = rows.filter(p =>
    (p.title + ' ' + p.beschreibung + ' ' + p.kategorie).toLowerCase().includes(q));

  // Der Hinweis gehört über BEIDE Fälle: Gerade wenn die Liste leer ist, muss
  // dort stehen, dass gefiltert wird – sonst sieht es nach einem Fehler aus.
  const trHinweis = (typeof trennungHinweisHtml === 'function') ? trennungHinweisHtml() : '';

  if (!rows.length) {
    list.innerHTML = trHinweis + emptyState(State.loaded
      ? 'Keine Richtlinien gefunden.'
      : 'Lade Richtlinien …');
    return;
  }

  list.innerHTML = trHinweis + rows.map(p => {
    const st = completionStatus(p);
    return `<div class="item-card" role="button" tabindex="0" onclick="openDetail(${jsArg(p.id)})"
      onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();this.click()}">
      <div class="ic-top">
        <div class="ic-title">${esc(p.title)}</div>
        <div class="ic-topright">${memberBadge(st)}</div>
      </div>
      ${p.beschreibung ? `<div class="ic-desc">${esc(p.beschreibung)}</div>` : ''}
      <div class="ic-tags">
        ${p.kategorie ? `<span class="ic-tag cat">${esc(p.kategorie)}</span>` : ''}
        <span class="ic-tag">Version ${esc(p.version)}</span>
        ${p.quizErforderlich ? '<span class="ic-tag">📝 Wissenstest</span>' : ''}
        ${typeof excMarkerHtml === 'function' ? excMarkerHtml(p.id) : ''}
        ${(p.zielgruppen && p.zielgruppen.length && !p.zielgruppen.includes('ALLE')) ? `<span class="ic-tag">👥 ${esc(p.zielgruppen.join(', '))}</span>` : ''}
      </div>
    </div>`;
  }).join('');

  // Nachgelagert und ohne await: Der Hinweis auf Ausnahmen ist eine Zugabe und
  // darf das Zeichnen der Liste nicht aufhalten. Trifft er ein, füllt er nur
  // seine Platzhalter. Das Modul selbst gehört nicht zum Kern – es kommt hier
  // im Hintergrund nach, damit auch Lesende den Hinweis sehen.
  if (typeof modulLaden === 'function') {
    modulLaden('ausnahmen').then(() => excHintergrundLaden()).catch(() => {});
  } else if (typeof excHintergrundLaden === 'function') {
    excHintergrundLaden();
  }
}

function renderMeineError(msg) {
  const list = document.getElementById('list-meine');
  if (list) list.innerHTML = `<div class="col-warning" style="display:block">
    Daten konnten nicht geladen werden: ${esc(msg)}<br>
    Bitte prüfen, ob die SharePoint-Listen „Richtlinien" und „Bestaetigungen" existieren
    und die Graph-Berechtigungen (mit Admin-Consent) erteilt wurden.</div>`;
}

function memberBadge(st) {
  if (st === 'done') return '<span class="status-badge sb-done">✓ Abgeschlossen</span>';
  if (st === 'read') return '<span class="status-badge sb-read">Test offen</span>';
  return '<span class="status-badge sb-open">Offen</span>';
}

/* ═══════════════════════════════════════════════════
   Mitarbeiter: Detail (Lesen + Kenntnisnahme)
═══════════════════════════════════════════════════ */

async function openDetail(policyId) {
  const p = policyZuId(policyId);
  if (!p) return;
  // Mit await: switchView holt die Module der Ansicht, und das darunter
  // gebaute HTML fragt gleich `typeof proposePolicyChange` ab. Ohne Warten
   // fehlte der Knopf „Änderung vorschlagen" – lautlos.
  await switchView('detail');
  const v = document.getElementById('view-detail');
  const a = State.acks.find(x => x.richtlinieId === p.id && x.version === p.version);
  const st = completionStatus(p);

  v.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px" class="back-btn">
      <button class="btn btn-ghost btn-sm" onclick="switchView('meine')">← Zurück</button>
      ${typeof proposePolicyChange === 'function' ? `<button class="btn btn-outline btn-sm" onclick="proposePolicyChange(${jsArg(p.id)})">✏️ Änderung vorschlagen</button>` : ''}
    </div>
    <div class="detail-header">
      <h2>${esc(p.title)}</h2>
      <div class="detail-meta">
        ${memberBadge(st)}
        ${p.kategorie ? `<span class="ic-tag cat">${esc(p.kategorie)}</span>` : ''}
        <span class="ic-tag">Version ${esc(p.version)}</span>
      </div>
      ${p.beschreibung ? `<p class="ic-desc" style="margin-top:10px">${esc(p.beschreibung)}</p>` : ''}
    </div>
    ${typeof excHinweisHtml === 'function' ? excHinweisHtml(p.id) : ''}
    <div class="detail-grid">
      <div class="doc-frame-wrap">
        <div class="doc-frame-head">
          <span class="t">📄 ${esc(p.dokumentName || 'Regelwerkdokument')}</span>
          ${p.dokumentUrl ? `<a class="btn btn-outline btn-sm" href="${esc(sichereUrl(p.dokumentUrl))}" target="_blank" rel="noopener" onclick="unlockReadGate()">In SharePoint öffnen ↗</a>` : ''}
        </div>
        <div id="doc-frame-host"><div class="doc-loading">Vorschau wird geladen …</div></div>
      </div>
      ${renderLernvideos(p)}
      <div id="ack-host" class="detail-status">${renderAckCard(p, a, st)}</div>
    </div>`;

  loadPreview(p);
  if (typeof excHintergrundLaden === 'function') excHintergrundLaden();
  if (st === 'open') startReadGate(10);   // Lese-Gate: Kenntnisnahme erst nach Lesen/Öffnen
}

/** Lernvideos zum Regelwerk (falls hinterlegt): abspielen, wo es geht, sonst verlinken. */
function renderLernvideos(p) {
  const vids = (p.videos || []).filter(v => v && String(v.url || '').trim());
  if (!vids.length) return '';
  const karten = vids.map((v, i) => {
    const e = (typeof videoEinbettung === 'function') ? videoEinbettung(v.url) : null;
    if (!e) return '';
    const titel = esc(v.titel || `Video ${i + 1}`);
    // Wer spricht hier? Bei fremdem Material gehört die Antwort unter das Video.
    // Fehlt die Angabe an einem Altbestand, nennt die Zeile wenigstens den Dienst –
    // eine stumme Einbettung wäre die schlechtere Auskunft.
    const h = (typeof videoHerkunft === 'function') ? videoHerkunft(v.url) : { extern: false, dienst: '' };
    const quelle = String(v.quelle || '').trim();
    const quellzeile = quelle
      ? `<div class="lernvideo-quelle">Quelle: ${esc(quelle)}</div>`
      : (h.extern ? `<div class="lernvideo-quelle">Eingebettet über ${esc(h.dienst)}</div>` : '');
    return e.art === 'einbetten'
      ? `<div class="lernvideo">
           <div class="lernvideo-titel">▶ ${titel}</div>
           <div class="lernvideo-rahmen"><iframe src="${esc(e.src)}" title="${titel}"
             allow="autoplay; fullscreen; picture-in-picture" allowfullscreen loading="lazy"></iframe></div>
           ${quellzeile}
         </div>`
      : `<div class="lernvideo">
           <div class="lernvideo-titel">▶ ${titel}</div>
           <a class="btn btn-outline btn-sm" href="${esc(sichereUrl(e.src))}" target="_blank" rel="noopener">Video ansehen ↗</a>
           ${quellzeile}
         </div>`;
  }).join('');
  if (!karten) return '';
  return `<div class="lernvideo-wrap">
      <div class="lernvideo-kopf">🎬 Lernvideo${vids.length > 1 ? 's' : ''} zum Regelwerk</div>
      ${karten}
    </div>`;
}

/* ── Lese-Gate (#6): Kenntnisnahme erst nach Mindest-Lesezeit oder Dokument-Öffnen ── */
let _readGateTimer = null;
function startReadGate(seconds) {
  clearInterval(_readGateTimer);
  let left = seconds;
  const tick = () => {
    const hint = document.getElementById('read-gate-hint');
    if (left <= 0 || !hint) { unlockReadGate(); return; }
    hint.textContent = `Bitte zuerst das Dokument lesen … (${left}s) oder „In SharePoint öffnen" klicken`;
    left--;
  };
  tick();
  _readGateTimer = setInterval(tick, 1000);
}
function unlockReadGate() {
  clearInterval(_readGateTimer);
  _readGateTimer = null;
  const hint = document.getElementById('read-gate-hint');
  const cb = document.getElementById('ack-cb');
  if (hint) hint.remove();
  if (cb) cb.disabled = false;
}

async function loadPreview(p) {
  const host = document.getElementById('doc-frame-host');
  if (!host) return;
  if (!p.dokumentDriveId || !p.dokumentItemId) {
    host.innerHTML = `<div class="doc-loading">Kein Dokument hinterlegt.${
      p.dokumentUrl ? ` <a href="${esc(sichereUrl(p.dokumentUrl))}" target="_blank" rel="noopener">Dokument öffnen ↗</a>` : ''}</div>`;
    return;
  }
  try {
    const url = await spGetPreviewUrl(p.dokumentDriveId, p.dokumentItemId);
    if (!url) throw new Error('keine Vorschau-URL');
    host.innerHTML = `<iframe class="doc-frame" src="${esc(url)}" allowfullscreen></iframe>`;
  } catch (e) {
    host.innerHTML = `<div class="doc-loading">Vorschau nicht verfügbar.${
      p.dokumentUrl ? ` <a href="${esc(sichereUrl(p.dokumentUrl))}" target="_blank" rel="noopener">Dokument in SharePoint öffnen ↗</a>` : ''}</div>`;
  }
}

function renderAckCard(p, a, st) {
  const expired = isExpired(p, a);
  const read = !!(a && a.gelesenAm) && !expired;     // bei Ablauf zählt als „nicht gelesen"
  const quizDone = !!(a && a.quizBestanden) && !expired;

  // Schritt 1: Lesen + Kenntnisnahme
  let step1;
  if (read) {
    step1 = `<div class="ack-step">
      <div class="ack-dot ok">✓</div>
      <div class="ack-step-body">
        <div class="t">Kenntnisnahme bestätigt</div>
        <div class="s">am ${fmtDate(a.gelesenAm)}</div>
      </div></div>`;
  } else {
    step1 = `<div class="ack-step">
      <div class="ack-dot active">1</div>
      <div class="ack-step-body">
        <div class="t">Kenntnisnahme bestätigen</div>
        ${expired ? '<div class="s" style="color:#b45309">↻ Wiederholung fällig. Bitte erneut lesen und bestätigen.</div>' : ''}
        <label class="ack-check" style="margin-top:8px">
          <input type="checkbox" id="ack-cb" disabled onchange="document.getElementById('ack-btn').disabled=!this.checked">
          <span>Ich habe die Richtlinie „${esc(p.title)}" (Version ${esc(p.version)}) gelesen und verstanden.</span>
        </label>
        <div id="read-gate-hint" class="field-hint" style="margin-top:5px;color:#b45309">Bitte zuerst das Dokument lesen …</div>
        <div class="actions">
          <button class="btn btn-primary" id="ack-btn" disabled onclick="confirmRead(${jsArg(p.id)})">Kenntnisnahme bestätigen</button>
        </div>
      </div></div>`;
  }

  // Schritt 2: Quiz (nur falls erforderlich)
  let step2 = '';
  if (p.quizErforderlich) {
    if (quizDone) {
      step2 = `<div class="ack-step">
        <div class="ack-dot ok">✓</div>
        <div class="ack-step-body">
          <div class="t">Wissenstest bestanden</div>
          <div class="s">${a.quizScore}% &middot; ${a.quizVersuche} Versuch(e)</div>
        </div></div>`;
    } else {
      step2 = `<div class="ack-step">
        <div class="ack-dot ${read ? 'active' : ''}">2</div>
        <div class="ack-step-body">
          <div class="t">Wissenstest absolvieren</div>
          <div class="s">${p.quiz.length} Frage(n) &middot; bestanden ab ${p.quizBestehenProzent}%</div>
          <div class="actions">
            <button class="btn btn-primary" ${read ? '' : 'disabled'} onclick="startQuiz(${jsArg(p.id)})">
              ${read ? 'Wissenstest starten' : 'Erst Kenntnisnahme bestätigen'}
            </button>
          </div>
        </div></div>`;
    }
  }

  const finished = st === 'done';
  const banner = finished
    ? `<div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:9px;padding:12px 14px;margin-top:14px;color:#15803d;font-size:.85rem">
        <div style="font-weight:600;margin-bottom:8px">✓ Diese Richtlinie ist vollständig abgeschlossen.</div>
        <button class="btn btn-outline btn-sm" onclick="sendCertificate(${jsArg(p.id)})">📄 Nachweis per Mail an mich</button>
      </div>`
    : '';

  return `<div class="ack-card">
    <div class="card-header" style="padding:0 0 10px;border-bottom:1px solid var(--c-border-2);margin-bottom:6px">
      <h2>Status</h2>
    </div>
    ${step1}${step2}${banner}
  </div>`;
}

async function confirmRead(policyId) {
  const p = policyZuId(policyId);
  if (!p) return;
  const btn = document.getElementById('ack-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Speichern …'; }
  const now = new Date().toISOString();
  const existing = State.acks.find(x => x.richtlinieId === p.id && x.version === p.version);
  const fresh = !existing || isExpired(p, existing);   // abgelaufen ⇒ Zyklus neu starten
  try {
    await spSaveAcknowledgement({
      id:              existing?.id,
      richtlinieId:    p.id,
      version:         p.version,
      benutzerUpn:     State.user.upn,
      benutzerName:    State.user.name,
      gelesenAm:       fresh ? now : (existing.gelesenAm || now),
      quizBestanden:   fresh ? false : (existing.quizBestanden || false),
      quizScore:       fresh ? 0 : (existing.quizScore || 0),
      quizVersuche:    fresh ? 0 : (existing.quizVersuche || 0),
      abgeschlossenAm: p.quizErforderlich ? (fresh ? '' : (existing.abgeschlossenAm || '')) : now,
    });
    await reloadAcks();
    toast(p.quizErforderlich
      ? 'Kenntnisnahme gespeichert. Jetzt den Wissenstest absolvieren.'
      : 'Richtlinie abgeschlossen ✓', 'success');
    openDetail(policyId);
  } catch (e) {
    toast('Fehler beim Speichern: ' + e.message, 'error');
    if (btn) { btn.disabled = false; btn.textContent = 'Kenntnisnahme bestätigen'; }
  }
}

/* ── #8 Nachweis/Zertifikat per Mail an den Benutzer ── */
async function sendCertificate(policyId) {
  const p = policyZuId(policyId);
  if (!p) return;
  const a = State.acks.find(x => x.richtlinieId === p.id && x.version === p.version);
  const when = (a && (a.abgeschlossenAm || a.gelesenAm)) || new Date().toISOString();
  try {
    const ok = await spSendMail(State.user.upn, `Teilnahmenachweis: ${p.title}`, certificateHtml(p, a, when));
    if (ok) toast('Nachweis per Mail an Sie gesendet ✓', 'success');
  } catch (e) {
    toast('Mail-Versand fehlgeschlagen: ' + e.message, 'error');
  }
}

function certificateHtml(p, a, when) {
  return `<div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e5e9ef;border-radius:12px;overflow:hidden">
    <div style="background:#17509e;color:#fff;padding:24px 28px">
      <div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;opacity:.85">DIHAG Regelwerk-Management-System</div>
      <div style="font-size:22px;font-weight:700;margin-top:6px">Teilnahmenachweis</div>
    </div>
    <div style="padding:24px 28px;color:#1e2939;font-size:15px;line-height:1.6">
      <p>Hiermit wird bestätigt, dass</p>
      <p style="font-size:18px;font-weight:700;margin:8px 0">${esc(State.user.name)}</p>
      <p>die folgende Richtlinie zur Kenntnis genommen${p.quizErforderlich ? ' und den Wissenstest bestanden' : ''} hat:</p>
      <table style="width:100%;margin:14px 0;border-collapse:collapse;font-size:14px">
        <tr><td style="padding:6px 0;color:#6b7280;width:150px">Richtlinie</td><td style="padding:6px 0;font-weight:600">${esc(p.title)}</td></tr>
        <tr><td style="padding:6px 0;color:#6b7280">Version</td><td style="padding:6px 0">${esc(p.version)}</td></tr>
        ${p.quizErforderlich && a ? `<tr><td style="padding:6px 0;color:#6b7280">Testergebnis</td><td style="padding:6px 0">${a.quizScore}%</td></tr>` : ''}
        <tr><td style="padding:6px 0;color:#6b7280">Datum</td><td style="padding:6px 0">${fmtDate(when)}</td></tr>
      </table>
      ${mailFuss(`Automatisch erzeugt vom DIHAG Regelwerk-Management-System.`)}
    </div>
  </div>`;
}

/* ═══════════════════════════════════════════════════
   Gemeinsame UI-Helfer (auch von quiz.js / admin.js genutzt)
═══════════════════════════════════════════════════ */

function statCard(color, icon, value, label) {
  return `<div class="stat-card">
    <div class="stat-icon ${color}">${esc(icon)}</div>
    <div><div class="stat-value">${esc(String(value))}</div><div class="stat-label">${esc(label)}</div></div>
  </div>`;
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function fmtDate(iso) {
  if (!iso) return '–';
  const d = new Date(iso);
  if (isNaN(d)) return esc(iso);
  return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function fmtDateTime(iso) {
  if (!iso) return '–';
  const d = new Date(iso);
  if (isNaN(d)) return esc(iso);
  return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) +
    ' ' + d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
}

function emptyState(text, icon = '📭') {
  return `<div class="empty-state"><div class="icon">${icon}</div><p>${esc(text)}</p></div>`;
}

/** Workflow-Status-Badge (Entwurf/InReview/Veröffentlicht/Archiviert). */
function workflowBadge(status) {
  const map = {
    'Entwurf':              ['sb-draft', 'Entwurf'],
    'Konformitätsprüfung':  ['sb-review', 'Konformitätsprüfung'],
    'InReview':             ['sb-review', 'In Prüfung'],
    'Mitbestimmung':        ['sb-review', 'Mitbestimmung (BR)'],
    'Freigabe':             ['sb-read', 'Freigabe ausstehend'],
    'Veröffentlicht':       ['sb-published', 'Veröffentlicht'],
    'Archiviert':           ['sb-archived', 'Archiviert'],
  };
  const [cls, label] = map[status] || ['sb-draft', status || '—'];
  return `<span class="status-badge ${cls}">${esc(label)}</span>`;
}

/* ── Toast ──
   Meldungen werden über eine Live-Region angekündigt, damit Screenreader sie
   mitbekommen (Fehler dringlicher als Erfolgsmeldungen). */
/**
 * Kurzmeldung einblenden.
 *
 * `dauer` gab es bisher nicht – ein Aufrufer in abdeckung.js übergab trotzdem
 * 6000, weil seine Meldung länger zu lesen ist. Das Argument fiel still weg.
 * Gefunden hat das die Typprüfung (TS2554), nicht das Auge.
 */
function toast(msg, type = '', dauer) {
  // Ohne Angabe bleibt eine lange Meldung länger stehen, damit man sie zu Ende lesen kann.
  if (!(dauer > 0)) dauer = Math.min(12000, Math.max(3200, String(msg || '').length * 60));
  const c = document.getElementById('toast-c');
  if (!c) return;
  c.setAttribute('role', 'status');
  c.setAttribute('aria-live', type === 'error' ? 'assertive' : 'polite');
  const t = document.createElement('div');
  t.className = 'toast ' + type;
  t.textContent = msg;
  c.appendChild(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, dauer);
}

/* ── Modal ──
   Barrierefrei: als Dialog ausgezeichnet, Escape schließt, Tab bleibt im Dialog
   gefangen, und beim Schließen kehrt der Fokus dorthin zurück, wo er herkam. */
let _modalOpener = null;      // Element, das den Dialog geöffnet hat
let _modalKeyHandler = null;  // aktiver Tastatur-Handler (Escape/Tab)

/** Alle fokussierbaren Elemente im Dialog (für die Fokus-Falle). */
function _modalFocusables() {
  const m = document.querySelector('#modal-mount .modal');
  if (!m) return [];
  return [...m.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
    .filter(el => el.offsetParent !== null || el === document.activeElement);
}

function openModal(html, wide = false, opts = {}) {
  const mount = document.getElementById('modal-mount');
  const bereitsOffen = !!mount.querySelector('.modal');
  if (!bereitsOffen) _modalOpener = document.activeElement;   // nur beim ersten Öffnen merken
  const titel = opts.label || 'Dialog';
  mount.innerHTML = `<div class="modal-overlay" onclick="if(event.target===this)closeModal()">
    <div class="modal${wide ? ' wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(titel)}">${html}</div></div>`;

  // Überschrift im Dialog als Beschriftung nutzen, falls vorhanden
  const h = mount.querySelector('.modal-header h3');
  const box = mount.querySelector('.modal');
  if (h && box) { h.id = h.id || 'modal-titel'; box.setAttribute('aria-labelledby', h.id); box.removeAttribute('aria-label'); }

  if (!_modalKeyHandler) {
    _modalKeyHandler = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); closeModal(); return; }
      if (e.key !== 'Tab') return;
      const f = _modalFocusables();
      if (!f.length) return;
      const erste = f[0], letzte = f[f.length - 1];
      if (e.shiftKey && document.activeElement === erste) { e.preventDefault(); letzte.focus(); }
      else if (!e.shiftKey && document.activeElement === letzte) { e.preventDefault(); erste.focus(); }
    };
    document.addEventListener('keydown', _modalKeyHandler, true);
  }
  // Fokus in den Dialog holen (erstes sinnvolles Element, nicht das ✕)
  if (!bereitsOffen) setTimeout(() => {
    const f = _modalFocusables().filter(el => !el.classList.contains('modal-close'));
    (f[0] || _modalFocusables()[0])?.focus();
  }, 30);
}

/**
 * Die Adresszeile zeigt, was gerade offen ist, damit man sie kopieren und
 * verschicken kann (Prozess der Landkarte, Modell). replaceState legt keinen
 * neuen Eintrag im Verlauf an, „Zurück" im Browser bleibt, wie es war.
 * @param {string} suche z. B. '?ansicht=prozesse&prozess=KONZERN:rechnungspruefung', '' für die blanke Adresse
 */
function adresseZeigen(suche) {
  try {
    const ziel = location.pathname + (suche || '');
    if (location.pathname + location.search !== ziel) history.replaceState(history.state, '', ziel);
  } catch (e) { /* ohne History-API bleibt die Adresse, wie sie ist */ }
}

/** Zeigt die Adresszeile einen Prozess oder ein Modell? Dann wieder die blanke Adresse. */
function adresseZuruecksetzen() {
  try { if (/[?&](prozess|modell)=/.test(location.search)) adresseZeigen(''); } catch (e) { /* wie oben */ }
}

/**
 * Einen Link in die Zwischenablage legen. Ohne Zwischenablage-Recht bleibt er
 * wenigstens sichtbar, zum Markieren und Kopieren von Hand.
 * @param {string} url
 * @param {string} titel Überschrift des Ersatzfensters
 */
async function linkKopieren(url, titel) {
  try {
    await navigator.clipboard.writeText(url);
    toast('Link kopiert ✓ Er öffnet nach der Anmeldung genau diese Stelle, wenn der Empfänger Leserecht auf Prozesse hat.', 'success');
  } catch (e) {
    if (typeof uiConfirm === 'function') uiConfirm(`<div style="word-break:break-all">${esc(url)}</div>`, { title: titel || 'Link', okLabel: 'Schließen', html: true });
  }
}

function closeModal() {
  adresseZuruecksetzen();
  document.getElementById('modal-mount').innerHTML = '';
  if (_modalKeyHandler) { document.removeEventListener('keydown', _modalKeyHandler, true); _modalKeyHandler = null; }
  if (_modalOpener && typeof _modalOpener.focus === 'function' && document.contains(_modalOpener)) _modalOpener.focus();
  _modalOpener = null;
}

/** Modal neu rendern (z. B. Editor bei Ein-/Ausklappen), ohne dass die
 *  Scroll-Position des Modal-Bodys nach oben springt und ohne Fokusverlust. */
function reopenModalKeepScroll(html, wide) {
  const prev = document.querySelector('#modal-mount .modal-body');
  const top = prev ? prev.scrollTop : 0;
  const aktivId = document.activeElement && document.activeElement.id;
  openModal(html, wide);
  if (top) { const nb = document.querySelector('#modal-mount .modal-body'); if (nb) nb.scrollTop = top; }
  if (aktivId) { const wieder = document.getElementById(aktivId); if (wieder) wieder.focus(); }
}

/* App-eigener Bestätigungsdialog (statt Browser-„Ja/Nein"). @returns Promise<boolean> */
let _uiConfirmResolve = null;
function uiConfirm(message, opts = {}) {
  return new Promise(resolve => {
    _uiConfirmResolve = resolve;
    const ok = opts.okLabel || 'Ja';
    const cancel = opts.cancelLabel || 'Abbrechen';
    openModal(`
      <div class="modal-header"><h3>${esc(opts.title || 'Bestätigen')}</h3>
        <button class="modal-close" onclick="uiConfirmResolve(false)">×</button></div>
      <div class="modal-body">${opts.html === true
        // Fertiges HTML (Listen, Hinweise); wer es übergibt, hat die Inhalte schon maskiert.
        ? `<div style="line-height:1.55;margin:0">${message}</div>`
        : `<p style="line-height:1.55;margin:0">${esc(message)}</p>`}</div>
      <div class="modal-footer">
        <button class="btn btn-outline" onclick="uiConfirmResolve(false)">${esc(cancel)}</button>
        <button class="btn ${opts.danger ? 'btn-danger' : 'btn-primary'}" onclick="uiConfirmResolve(true)">${esc(ok)}</button>
      </div>`);
  });
}
function uiConfirmResolve(v) {
  const r = _uiConfirmResolve; _uiConfirmResolve = null;
  closeModal();
  if (r) r(v);
}

/* App-eigener Eingabedialog (statt Browser-„prompt"). @returns Promise<string|null> (null = abgebrochen) */
let _uiPromptResolve = null;
function uiPrompt(message, opts = {}) {
  return new Promise(resolve => {
    _uiPromptResolve = resolve;
    const ok = opts.okLabel || 'OK';
    const cancel = opts.cancelLabel || 'Abbrechen';
    const multiline = opts.multiline !== false;
    const field = multiline
      ? `<textarea id="ui-prompt-input" style="width:100%;min-height:90px" placeholder="${esc(opts.placeholder || '')}">${esc(opts.value || '')}</textarea>`
      : `<input type="text" id="ui-prompt-input" style="width:100%" placeholder="${esc(opts.placeholder || '')}" value="${esc(opts.value || '')}">`;
    openModal(`
      <div class="modal-header"><h3>${esc(opts.title || 'Eingabe')}</h3>
        <button class="modal-close" onclick="uiPromptResolve(null)">×</button></div>
      <div class="modal-body">
        <p style="line-height:1.55;margin:0 0 10px">${esc(message)}</p>
        ${field}
      </div>
      <div class="modal-footer">
        <button class="btn btn-outline" onclick="uiPromptResolve(null)">${esc(cancel)}</button>
        <button class="btn ${opts.danger ? 'btn-danger' : 'btn-primary'}" onclick="uiPromptSubmit()">${esc(ok)}</button>
      </div>`);
    setTimeout(() => { const el = document.getElementById('ui-prompt-input'); if (el) el.focus(); }, 30);
  });
}
function uiPromptSubmit() {
  const el = document.getElementById('ui-prompt-input');
  const v = el ? el.value : '';
  const r = _uiPromptResolve; _uiPromptResolve = null;
  closeModal();
  if (r) r(v);
}
function uiPromptResolve(v) {
  const r = _uiPromptResolve; _uiPromptResolve = null;
  closeModal();
  if (r) r(v);
}
