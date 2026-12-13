/**
 * Rollen, Zielgruppen & Zugriffskonfiguration
 * ===========================================
 * Berechtigungs-Rollen (App-intern):
 *   - admin       → Richtlinien verwalten, Compliance, Einstellungen
 *   - genehmiger  → Richtlinien freigeben (InReview → Veröffentlicht)
 *   - mitarbeiter → lesen, bestätigen, Quiz (jede:r angemeldete Nutzer:in)
 *
 * Unternehmens-Rollen (Zielgruppen für Richtlinien):
 *   Frei definierbare Rollen/Abteilungen. Die effektive Rolle eines Mitarbeiters
 *   ergibt sich aus seiner Azure-AD-Abteilung (`department`) PLUS manuell in den
 *   Einstellungen zugeordneten Rollen ("beides kombiniert").
 *
 * Laufende Konfiguration: access-config.json in SharePoint, gepflegt über Einstellungen.
 */

const ACCESS_CONFIG_DEFAULT = {
  admins:     [],   // stehen in access-config.json; ist die nicht lesbar, hat niemand Rechte
  genehmiger: [],
  roles:      null,   // null → COMPANY_ROLES_DEFAULT
  userRoles:  {},     // { "user@dihag.com": ["IT", "Qualitätsmanagement"] }
  // Reiter-Berechtigungen (zusätzlich zu den Standard-Rollenrechten, rein additiv):
  //   { "<view>": { lesen: ["upn"|"Rolle", …], schreiben: […] } }
  reiterRechte: {},
  gruppenNamen: {},   // Objekt-ID → Anzeigename der Gruppe (nur zur Anzeige)
  // Gesellschaften der Gruppe: E-Mail-Domäne → { name, werke }. Der Name ist
  // Anzeige; die Werke sind die Brücke zum Geltungsbereich der Regelwerke.
  // Berechtigt wird über die Domäne selbst – die steht im Konto und kann nicht
  // vergessen werden. { "dihag.com": { name: "DIHAG Holding", werke: ["HOL"] } }
  gesellschaften: {},
  // Trennung der Inhalte: Sieht jemand nur die Regelwerke seiner Gesellschaft?
  // Aus = alles bleibt, wie es war.
  trennungInhalte: false,
  // Wer trotz Trennung alles sieht – die Konzern-Governance.
  konzernSicht: [],
  gruppenTypen: {},   // Objekt-ID → 'sicherheit' | 'verteiler' | 'm365' (nur zur Anzeige)
  govStrukturKoepfe: [],   // dürfen Zeilen/Spalten der Governance-Struktur ändern (Aufbau der Systematik)
  // Vertretungen: { "chef@dihag.com": { vertreter, von, bis } } – von/bis optional (leer = unbefristet)
  vertretungen: {},
  // Verteiler je Zielgruppe: { "ALLE": "alle@dihag.com", "Produktion": "produktion@dihag.com" }
  // Adressen von Verteiler- oder Sicherheitsgruppen – Exchange verteilt, die App
  // schickt eine Mail statt hunderter Einzelnachrichten.
  zielgruppenMails: {},
  // ── Mitbestimmung (Betriebsverfassung) ──
  kbrMail:          '',        // Konzernbetriebsrat – Empfänger für die Mitbestimmungsprüfung
  brMails:          {},        // { Werk-Code → BR-Mail }, z. B. { SHB: 'br@…' }
  // ── C-Level-Audit-Bericht ──
  clevelMail:       '',        // Empfänger des C-Level-/Management-Berichts (Komma-/Semikolon-Liste möglich)
  // ── Genehmigungsverfahren ──
  pruefer:          [],        // Konformitätsprüfer (UPNs)
  geschaeftsleitung: [],       // Freigeber / Geschäftsleitung (UPNs)
  konformSchwelle:  'alle',    // 'alle' | 'einer'  – wann gilt eine Richtlinie als konform
  freigabeSchwelle: 'einer',   // 'alle' | 'einer'  – wie viele GL müssen freigeben
  eskalationMail:   '',        // Ersatz-Empfänger bei keiner Antwort
  // Power-Automate-Genehmigung: welche Etappen laufen über PA (App schickt dort KEINE Mail)
  //   'aus'  → alles aus der App · 'gl' → nur Freigabe (GL) über PA · 'alle' → Prüfung + Freigabe über PA
  genehmigungPAScope: 'aus',
  genehmigungPA:    false,     // Legacy-Spiegel (true == PA aktiv); aus genehmigungPAScope abgeleitet
  // ── Erinnerungen (vom GitHub-Actions-Cron gelesen) ──
  erinnerungenAktiv:        true,
  // Erinnerungen an die Mitarbeitenden (offene Kenntnisnahme). Bewusst träger
  // getaktet als der Fach-Workflow: wöchentlich mahnen reicht, täglich nervt.
  kenntnisErinnerungAktiv:  true,
  kenntnisErsteNachTagen:   7,
  kenntnisDannAlleTage:     7,
  kenntnisEskalationAbTagen: 21,
  kenntnisEskalationMail:   '',   // leer = Eskalations-Mail des Workflows  // Erinnerungen senden ja/nein
  // Pflichtschulungen (Reiter „Wissen"): offen → erste Mail nach X Tagen, dann alle Y;
  // Auffrischung → Z Tage vor Ablauf und ab Ablauf alle Y Tage.
  schulungErinnerungAktiv:  true,
  schulungErsteNachTagen:   7,
  schulungDannAlleTage:     14,
  schulungVorlaufTage:      14,
  mailSender:               '',    // Absender-Postfach (sonst GitHub-Secret MAIL_SENDER)
  erinnerungErsteNachTagen: 7,     // erste Erinnerung nach X Tagen
  erinnerungDannAlleTage:   3,     // danach alle Y Tage
  eskalationAbTagen:        14,    // ab Z Tagen zusätzlich an eskalationMail
};

/* Gängige Unternehmensrollen/Abteilungen (Default, in Einstellungen anpassbar). */
const COMPANY_ROLES_DEFAULT = [
  'Geschäftsführung', 'IT', 'Personal', 'Finanzen & Buchhaltung',
  'Einkauf', 'Vertrieb', 'Produktion', 'Qualitätsmanagement',
  'Logistik & Lager', 'Instandhaltung', 'Arbeitssicherheit', 'Verwaltung',
];

const ZIELGRUPPE_ALLE = 'ALLE';

/* Werke der DIHAG-Gruppe – je Werk kann in den Einstellungen eine
   Betriebsrats-Mailadresse hinterlegt werden (Mitbestimmung je Richtlinie). */
const MITBESTIMMUNG_WERKE = ['SHB', 'WGC', 'SCH', 'EIS', 'DSO', 'ZAI', 'LEG', 'MEG', 'EWA'];

let _runtimeConfig = null;
let _myRolesCache = null;

function _cfg() { return _runtimeConfig || ACCESS_CONFIG_DEFAULT; }

/** Laufzeit-Config aus SharePoint laden (einmalig nach Login; Fehler → Default). */
async function loadRuntimeAccessConfig() {
  if (_runtimeConfig) return;
  try {
    const cfg = await spLoadAccessConfig();
    if (cfg && typeof cfg === 'object') _runtimeConfig = accessConfigNormal(cfg);
  } catch (e) {
    console.info('[access] Keine SP-Config gefunden, nutze Default.');
  }
}

/** Die gespeicherte Config in die Form bringen, mit der die App rechnet. */
function accessConfigNormal(cfg) {
  return {
    ...cfg,   // unbekannte Felder (z.B. ki* vom KI-Dashboard) durchschleifen – Speichern darf sie nicht löschen
    admins:     Array.isArray(cfg.admins) ? cfg.admins : [],
    genehmiger: Array.isArray(cfg.genehmiger) ? cfg.genehmiger : [],
    roles:      Array.isArray(cfg.roles) && cfg.roles.length ? cfg.roles : null,
    userRoles:  (cfg.userRoles && typeof cfg.userRoles === 'object') ? cfg.userRoles : {},
    reiterRechte: (cfg.reiterRechte && typeof cfg.reiterRechte === 'object') ? cfg.reiterRechte : {},
    gruppenNamen: (cfg.gruppenNamen && typeof cfg.gruppenNamen === 'object' && !Array.isArray(cfg.gruppenNamen)) ? cfg.gruppenNamen : {},
    gruppenTypen: (cfg.gruppenTypen && typeof cfg.gruppenTypen === 'object' && !Array.isArray(cfg.gruppenTypen)) ? cfg.gruppenTypen : {},
    gesellschaften: (cfg.gesellschaften && typeof cfg.gesellschaften === 'object' && !Array.isArray(cfg.gesellschaften)) ? cfg.gesellschaften : {},
    trennungInhalte: cfg.trennungInhalte === true,
    konzernSicht: Array.isArray(cfg.konzernSicht) ? cfg.konzernSicht : [],
    probelaufUser: Array.isArray(cfg.probelaufUser) ? cfg.probelaufUser : [],
    govStrukturKoepfe: Array.isArray(cfg.govStrukturKoepfe) ? cfg.govStrukturKoepfe : [],
    vertretungen: (cfg.vertretungen && typeof cfg.vertretungen === 'object' && !Array.isArray(cfg.vertretungen)) ? cfg.vertretungen : {},
    zielgruppenMails: (cfg.zielgruppenMails && typeof cfg.zielgruppenMails === 'object' && !Array.isArray(cfg.zielgruppenMails)) ? cfg.zielgruppenMails : {},
    kbrMail:           typeof cfg.kbrMail === 'string' ? cfg.kbrMail : '',
    brMails:           (cfg.brMails && typeof cfg.brMails === 'object' && !Array.isArray(cfg.brMails)) ? cfg.brMails : {},
    clevelMail:        typeof cfg.clevelMail === 'string' ? cfg.clevelMail : '',
    pruefer:           Array.isArray(cfg.pruefer) ? cfg.pruefer : [],
    geschaeftsleitung: Array.isArray(cfg.geschaeftsleitung) ? cfg.geschaeftsleitung : [],
    konformSchwelle:   cfg.konformSchwelle === 'einer' ? 'einer' : 'alle',
    freigabeSchwelle:  cfg.freigabeSchwelle === 'alle' ? 'alle' : 'einer',
    eskalationMail:    typeof cfg.eskalationMail === 'string' ? cfg.eskalationMail : '',
    // Neuer 3-stufiger Schalter; Migration vom alten Boolean (true == beide Etappen)
    genehmigungPAScope: (cfg.genehmigungPAScope === 'gl' || cfg.genehmigungPAScope === 'alle')
      ? cfg.genehmigungPAScope : (cfg.genehmigungPA === true ? 'alle' : 'aus'),
    genehmigungPA:     cfg.genehmigungPA === true || cfg.genehmigungPAScope === 'gl' || cfg.genehmigungPAScope === 'alle',
    erinnerungenAktiv:        cfg.erinnerungenAktiv !== false,
    mailSender:               typeof cfg.mailSender === 'string' ? cfg.mailSender : '',
    kenntnisErinnerungAktiv:   cfg.kenntnisErinnerungAktiv !== false,
    kenntnisErsteNachTagen:    _posInt(cfg.kenntnisErsteNachTagen, 7),
    kenntnisDannAlleTage:      _posInt(cfg.kenntnisDannAlleTage, 7),
    kenntnisEskalationAbTagen: _posInt(cfg.kenntnisEskalationAbTagen, 21),
    kenntnisEskalationMail:    typeof cfg.kenntnisEskalationMail === 'string' ? cfg.kenntnisEskalationMail : '',
    schulungErinnerungAktiv:   cfg.schulungErinnerungAktiv !== false,
    schulungErsteNachTagen:    _posInt(cfg.schulungErsteNachTagen, 7),
    schulungDannAlleTage:      _posInt(cfg.schulungDannAlleTage, 14),
    schulungVorlaufTage:       _posInt(cfg.schulungVorlaufTage, 14),
    erinnerungErsteNachTagen: _posInt(cfg.erinnerungErsteNachTagen, 7),
    erinnerungDannAlleTage:   _posInt(cfg.erinnerungDannAlleTage, 3),
    eskalationAbTagen:        _posInt(cfg.eskalationAbTagen, 14),
  };
}

function getAccessConfig() {
  const c = _cfg();
  return {
    ...JSON.parse(JSON.stringify(c)),   // alle Felder mitnehmen (inkl. ki* vom KI-Dashboard)
    probelaufUser: [...(c.probelaufUser || [])],
    govStrukturKoepfe: [...(c.govStrukturKoepfe || [])],
    vertretungen: JSON.parse(JSON.stringify(c.vertretungen || {})),
    zielgruppenMails: JSON.parse(JSON.stringify(c.zielgruppenMails || {})),
    admins:     [...(c.admins || [])],
    genehmiger: [...(c.genehmiger || [])],
    roles:      [...getCompanyRoles()],
    userRoles:  JSON.parse(JSON.stringify(c.userRoles || {})),
    reiterRechte: JSON.parse(JSON.stringify(c.reiterRechte || {})),
    gruppenNamen: JSON.parse(JSON.stringify(c.gruppenNamen || {})),
    gruppenTypen: JSON.parse(JSON.stringify(c.gruppenTypen || {})),
    gesellschaften: JSON.parse(JSON.stringify(c.gesellschaften || {})),
    trennungInhalte: c.trennungInhalte === true,
    konzernSicht: [...(c.konzernSicht || [])],
    kbrMail:           c.kbrMail || '',
    brMails:           (c.brMails && typeof c.brMails === 'object') ? JSON.parse(JSON.stringify(c.brMails)) : {},
    clevelMail:        c.clevelMail || '',
    pruefer:           [...(c.pruefer || [])],
    geschaeftsleitung: [...(c.geschaeftsleitung || [])],
    konformSchwelle:   c.konformSchwelle || 'alle',
    freigabeSchwelle:  c.freigabeSchwelle || 'einer',
    eskalationMail:    c.eskalationMail || '',
    genehmigungPAScope: c.genehmigungPAScope || (c.genehmigungPA ? 'alle' : 'aus'),
    genehmigungPA:     c.genehmigungPA === true || c.genehmigungPAScope === 'gl' || c.genehmigungPAScope === 'alle',
    erinnerungenAktiv:        c.erinnerungenAktiv !== false,
    mailSender:               c.mailSender || '',
    kenntnisErinnerungAktiv:   c.kenntnisErinnerungAktiv !== false,
    kenntnisErsteNachTagen:    _posInt(c.kenntnisErsteNachTagen, 7),
    kenntnisDannAlleTage:      _posInt(c.kenntnisDannAlleTage, 7),
    kenntnisEskalationAbTagen: _posInt(c.kenntnisEskalationAbTagen, 21),
    kenntnisEskalationMail:    c.kenntnisEskalationMail || '',
    schulungErinnerungAktiv:   c.schulungErinnerungAktiv !== false,
    schulungErsteNachTagen:    _posInt(c.schulungErsteNachTagen, 7),
    schulungDannAlleTage:      _posInt(c.schulungDannAlleTage, 14),
    schulungVorlaufTage:       _posInt(c.schulungVorlaufTage, 14),
    erinnerungErsteNachTagen: _posInt(c.erinnerungErsteNachTagen, 7),
    erinnerungDannAlleTage:   _posInt(c.erinnerungDannAlleTage, 3),
    eskalationAbTagen:        _posInt(c.eskalationAbTagen, 14),
  };
}

/** Positive Ganzzahl mit Fallback. */
function _posInt(v, def) { const n = parseInt(v, 10); return Number.isFinite(n) && n > 0 ? n : def; }

/* ── Verteiler je Zielgruppe ──
   Ein veröffentlichtes Regelwerk soll die Betroffenen erreichen. Statt die
   Zielgruppe in hunderte Einzeladressen aufzulösen, geht eine Mail an den
   Verteiler der Gruppe – Exchange kennt die Mitglieder ohnehin, hält sie aktuell
   und verteilt zuverlässiger als jede Empfängerschleife. */

function getZielgruppenMails() {
  const m = _cfg().zielgruppenMails;
  return (m && typeof m === 'object' && !Array.isArray(m)) ? m : {};
}

/** Adresse des Verteilers einer Zielgruppe ('' = nicht hinterlegt). */
function zielgruppenMail(rolle) {
  const m = getZielgruppenMails();
  const key = String(rolle || '').trim();
  const treffer = m[key] || m[key.toLowerCase()]
    || Object.entries(m).find(([k]) => k.toLowerCase() === key.toLowerCase())?.[1];
  return String(treffer || '').trim().toLowerCase();
}

/**
 * Verteiler für die Zielgruppen eines Regelwerks.
 * @returns {{adressen: string[], fehlend: string[]}} fehlend = Zielgruppen ohne Verteiler
 */
function mailsFuerZielgruppen(zielgruppen) {
  const zg = (Array.isArray(zielgruppen) && zielgruppen.length) ? zielgruppen.filter(Boolean) : [ZIELGRUPPE_ALLE];
  // „Alle" schlägt alles andere: Wer alle meint, braucht keine Einzelverteiler.
  const gemeint = zg.some(z => String(z).toUpperCase() === ZIELGRUPPE_ALLE) ? [ZIELGRUPPE_ALLE] : zg;
  const adressen = [], fehlend = [];
  for (const rolle of gemeint) {
    const a = zielgruppenMail(rolle);
    if (a) { if (!adressen.includes(a)) adressen.push(a); }
    else fehlend.push(rolle);
  }
  return { adressen, fehlend };
}

/** Domains der hinterlegten Verteiler – admin-gepflegt, deshalb auch außerhalb der eigenen erlaubt. */
function zielgruppenDomains() {
  return [...new Set(Object.values(getZielgruppenMails())
    .map(a => String(a || '').split('@').pop().trim().toLowerCase()).filter(Boolean))];
}

/* ═══════════════════════════════════════════════════
   Vertretung (Urlaub, Krankheit)
   ═══════════════════════════════════════════════════
   Ein Regelwerk soll nicht liegen bleiben, nur weil eine Person zwei Wochen weg
   ist. Je Person lässt sich eine Vertretung mit Zeitraum hinterlegen: Solange er
   läuft, bekommt die Vertretung die Mails mit, darf entscheiden – und im
   Protokoll steht ausdrücklich „in Vertretung für", damit später niemand rätselt,
   warum jemand freigegeben hat, der sonst nicht freigeben darf.

   Ohne Zeitraum gilt die Vertretung dauerhaft; ein Datum allein grenzt nur nach
   einer Seite ab (nur „von" = ab dann, nur „bis" = bis dahin). */

function getVertretungen() {
  const v = _cfg().vertretungen;
  return (v && typeof v === 'object' && !Array.isArray(v)) ? v : {};
}

/** Läuft dieser Vertretungseintrag gerade? (Zeitraum inklusive beider Tage) */
function vertretungAktiv(eintrag, jetzt) {
  if (!eintrag || !eintrag.vertreter) return false;
  const t = jetzt ? new Date(jetzt) : new Date();
  if (isNaN(t)) return false;
  const tag = t.toISOString().slice(0, 10);
  const von = (eintrag.von || '').slice(0, 10);
  const bis = (eintrag.bis || '').slice(0, 10);
  if (von && tag < von) return false;
  if (bis && tag > bis) return false;
  return true;
}

/** Wer vertritt diese Person gerade? ('' = niemand) */
function vertreterVon(upn, jetzt) {
  const e = getVertretungen()[String(upn || '').toLowerCase()];
  return vertretungAktiv(e, jetzt) ? String(e.vertreter || '').toLowerCase() : '';
}

/** Vertritt `vertreter` gerade die Person `fuer`? */
function vertrittGerade(vertreter, fuer, jetzt) {
  const v = vertreterVon(fuer, jetzt);
  return !!v && v === String(vertreter || '').toLowerCase().trim();
}

/** Empfängerliste um die gerade aktiven Vertretungen erweitern (ohne Dubletten). */
function mitVertretern(liste, jetzt) {
  const out = [];
  for (const u of (liste || []).filter(Boolean)) {
    const lc = String(u).toLowerCase();
    if (!out.includes(lc)) out.push(lc);
    const v = vertreterVon(lc, jetzt);
    if (v && !out.includes(v)) out.push(v);
  }
  return out;
}

/** Steht die Person in der Liste – selbst oder als aktive Vertretung? */
function _hasOderVertritt(liste, upn) {
  if (_has(liste, upn)) return true;
  return (liste || []).some(x => vertrittGerade(upn, x));
}

/** Für wen aus dieser Liste handelt die Person gerade als Vertretung? ('' = für sich selbst) */
function vertretungFuerAus(liste, upn) {
  if (_has(liste, upn)) return '';
  const treffer = (liste || []).find(x => vertrittGerade(upn, x));
  return treffer ? String(treffer).toLowerCase() : '';
}

/* ── Genehmigungsverfahren: Rollen & Schwellen ── */
function isPruefer(upn)           { return _hasOderVertritt(_cfg().pruefer, upn); }
function isGeschaeftsleitung(upn) { return _hasOderVertritt(_cfg().geschaeftsleitung, upn); }
function isCurrentUserPruefer()           { return isPruefer(_currentUpn()); }
function isCurrentUserGeschaeftsleitung() { return isGeschaeftsleitung(_currentUpn()); }
function getPruefer()           { return [...(_cfg().pruefer || [])]; }
function getGeschaeftsleitung() { return [...(_cfg().geschaeftsleitung || [])]; }
function getIsmsVerantwortlich(){ return [...(_cfg().ismsVerantwortlich || [])]; }   // Empfänger für Änderungsvorschläge
function getVorschlagEmpfaenger(){ return [...(_cfg().vorschlagEmpfaenger || [])]; }  // zusätzliche, eigene Empfänger für Vorschläge
function getKonformSchwelle()   { return _cfg().konformSchwelle || 'alle'; }
function getFreigabeSchwelle()  { return _cfg().freigabeSchwelle || 'einer'; }
/* ── Mitbestimmung: KBR- und je-Werk-BR-Mailadressen ── */
function getKbrMail()           { return _cfg().kbrMail || ''; }
function getBrMails()           { const m = _cfg().brMails; return (m && typeof m === 'object') ? { ...m } : {}; }
function getBrMail(werk)        { return getBrMails()[werk] || ''; }
/** Adressen, an die die Mitbestimmungs-Mail für dieses Regelwerk geht:
 *  Konzernbetriebsrat und die Betriebsräte der betroffenen Werke. */
function mitbestimmungMails(p) {
  const werke = (p && Array.isArray(p.mitbestimmungWerke)) ? p.mitbestimmungWerke : [];
  return [p && p.kbrBetroffen ? getKbrMail() : '', ...werke.map(w => getBrMail(w))]
    .map(m => String(m || '').trim().toLowerCase()).filter(Boolean);
}

/**
 * Darf die angemeldete Person die Mitbestimmung für dieses Regelwerk entscheiden?
 *
 * Ja, wenn sie den Ablauf führt (Prüfer oder Geschäftsleitung – sie dokumentieren
 * das Votum bisher im Portal). Und ja, wenn sie zu dem Betriebsrat gehört, an den
 * die Mail ging: entweder ist es ihre eigene Adresse oder sie ist Mitglied der
 * hinterlegten Verteiler-/Sicherheitsgruppe. Dafür muss niemand eine zusätzliche
 * Liste pflegen – die BR-Adressen stehen ohnehin in den Einstellungen.
 */
function darfMitbestimmung(p) {
  const u = String(_currentUpn() || '').toLowerCase();   // dieselbe Quelle wie überall hier
  if (typeof isCurrentUserPrueferForPolicy === 'function' && isCurrentUserPrueferForPolicy(p)) return true;
  if (typeof isCurrentUserGeschaeftsleitungForPolicy === 'function' && isCurrentUserGeschaeftsleitungForPolicy(p)) return true;
  if (typeof isCurrentUserAdmin === 'function' && isCurrentUserAdmin()) return true;
  const ziele = mitbestimmungMails(p);
  if (!ziele.length || !u) return false;
  if (ziele.includes(u)) return true;
  const meine = (typeof State !== 'undefined' && Array.isArray(State.myGroups)) ? State.myGroups : [];
  return meine.some(g => g && g.mail && ziele.includes(String(g.mail).toLowerCase()));
}

/* ── C-Level-Audit-Bericht: Empfänger ── */
function getClevelMail()        { return _cfg().clevelMail || ''; }
/* ── Power-Automate-Genehmigung: Umfang je Etappe ── */
function getGenehmigungPAScope() {
  const s = _cfg().genehmigungPAScope;
  if (s === 'gl' || s === 'alle') return s;
  return _cfg().genehmigungPA === true ? 'alle' : 'aus';
}
/** Freigabe (Geschäftsleitung) läuft über Power Automate? (gl oder alle) */
function isPAFreigabe()  { const s = getGenehmigungPAScope(); return s === 'gl' || s === 'alle'; }
/** Konformitätsprüfung läuft über Power Automate? (nur bei „alle") */
function isPAPruefung()  { return getGenehmigungPAScope() === 'alle'; }
/* Hinweis: Die Einstellungen zu Erinnerungen/Eskalation (erinnerungenAktiv,
   mailSender, erinnerungErsteNachTagen, erinnerungDannAlleTage, eskalationAbTagen,
   eskalationMail) werden hier gepflegt, aber ausschließlich vom nächtlichen
   GitHub-Actions-Job gelesen (scripts/erinnerungen.mjs liest die Config direkt).
   Deshalb gibt es dafür bewusst keine Getter in der App. */

/* ── Pro-Richtlinie-Überschreibung: Prüfer/Schwelle je Richtlinie, sonst global ──
   Eine Richtlinie kann eigene Konformitätsprüfer haben (p.pruefKonfig.pruefer).
   Ist dort nichts hinterlegt, gilt die globale Prüfer-/Schwellen-Konfiguration. */
function getPolicyPruefer(p) {
  const o = (p && p.pruefKonfig && Array.isArray(p.pruefKonfig.pruefer)) ? p.pruefKonfig.pruefer.filter(Boolean) : [];
  return o.length ? [...o] : getPruefer();
}
function getPolicyKonformSchwelle(p) {
  const s = p && p.pruefKonfig && p.pruefKonfig.schwelle;
  return (s === 'alle' || s === 'einer') ? s : getKonformSchwelle();
}
function policyHasPrueferOverride(p) {
  return !!(p && p.pruefKonfig && Array.isArray(p.pruefKonfig.pruefer) && p.pruefKonfig.pruefer.filter(Boolean).length);
}
function isPrueferForPolicy(p, upn)      { return _hasOderVertritt(getPolicyPruefer(p), upn); }
function isCurrentUserPrueferForPolicy(p) { return isPrueferForPolicy(p, _currentUpn()); }

/* Analog für die Freigabe (Geschäftsleitung): eigene Freigeber je Richtlinie
   (p.freigabeKonfig.freigeber) haben Vorrang, sonst die globale GL-Konfiguration. */
function getPolicyGeschaeftsleitung(p) {
  const o = (p && p.freigabeKonfig && Array.isArray(p.freigabeKonfig.freigeber)) ? p.freigabeKonfig.freigeber.filter(Boolean) : [];
  return o.length ? [...o] : getGeschaeftsleitung();
}
function getPolicyFreigabeSchwelle(p) {
  const s = p && p.freigabeKonfig && p.freigabeKonfig.schwelle;
  return (s === 'alle' || s === 'einer') ? s : getFreigabeSchwelle();
}
function policyHasFreigabeOverride(p) {
  return !!(p && p.freigabeKonfig && Array.isArray(p.freigabeKonfig.freigeber) && p.freigabeKonfig.freigeber.filter(Boolean).length);
}
function isGeschaeftsleitungForPolicy(p, upn)      { return _hasOderVertritt(getPolicyGeschaeftsleitung(p), upn); }
function isCurrentUserGeschaeftsleitungForPolicy(p) { return isGeschaeftsleitungForPolicy(p, _currentUpn()); }

/** Config im Speicher aktualisieren (nach dem Speichern in SP). */
function setRuntimeConfig(cfg) { _runtimeConfig = cfg; _myRolesCache = null; }

/** Verfügbare Unternehmensrollen (aus Config oder Default). */
function getCompanyRoles() {
  const r = _cfg().roles;
  return (Array.isArray(r) && r.length) ? r : [...COMPANY_ROLES_DEFAULT];
}

/* ── Berechtigungs-Checks ── */

function _has(list, upn) {
  const u = (upn || '').toLowerCase().trim();
  return (list || []).some(x => String(x).toLowerCase().trim() === u);
}

function isAdmin(upn)      { return _has(_cfg().admins, upn); }
/** Die hinterlegten Administratoren, für Hinweise, wen man fragen kann. */
function adminListe() { return (_cfg().admins || []).map(x => String(x).trim()).filter(Boolean); }
function isGenehmiger(upn) { return _has(_cfg().genehmiger, upn) || isAdmin(upn); }

function darfProbelauf(upn)  { const u = upn || _currentUpn(); return isAdmin(u) || _has(_cfg().probelaufUser, u); }

function _currentUpn() {
  const acc = typeof getAuthUser === 'function' ? getAuthUser() : null;
  return acc ? acc.username : '';
}
function isCurrentUserAdmin()      { return isAdmin(_currentUpn()); }
function isCurrentUserGenehmiger() { return isGenehmiger(_currentUpn()); }
/** Darf Änderungsvorschläge bearbeiten: Admins + ISMS-Verantwortliche + Vorschlags-Empfänger. */
function isCurrentUserProposalManager() {
  const u = _currentUpn();
  return isAdmin(u) || _has(_cfg().ismsVerantwortlich, u) || _has(_cfg().vorschlagEmpfaenger, u);
}

/* ── Unternehmens-Rollen / Zielgruppen ── */

/** Manuell zugeordnete Rollen für einen UPN (case-insensitive). */
function manualRolesFor(upn) {
  const map = _cfg().userRoles || {};
  const u = (upn || '').toLowerCase().trim();
  for (const k of Object.keys(map)) {
    if (k.toLowerCase().trim() === u) return Array.isArray(map[k]) ? map[k] : [];
  }
  return [];
}

/** Effektive Rollen = manuelle Zuordnung ∪ AD-Abteilung. */
function effectiveRoles(upn, department) {
  const set = new Set(manualRolesFor(upn));
  if (department && String(department).trim()) set.add(String(department).trim());
  return [...set];
}

/** Effektive Rollen des aktuell angemeldeten Users (mit AD-Abteilung via Graph). */
async function getCurrentUserRoles() {
  if (_myRolesCache) return _myRolesCache;
  let dep = '';
  try { dep = await spGetMyDepartment(); } catch (e) { /* department optional */ }
  _myRolesCache = effectiveRoles(_currentUpn(), dep);
  return _myRolesCache;
}

/**
 * Prüft, ob eine Richtlinie für eine Rollenmenge sichtbar ist.
 * Leere Zielgruppe oder "ALLE" → für alle sichtbar.
 */
function policyMatchesRoles(zielgruppen, roles) {
  if (!Array.isArray(zielgruppen) || !zielgruppen.length || zielgruppen.includes(ZIELGRUPPE_ALLE)) return true;
  const set = new Set((roles || []).map(r => String(r).toLowerCase().trim()));
  return zielgruppen.some(z => set.has(String(z).toLowerCase().trim()));
}

/* Der Aufbau der Governance-Struktur – welche Zeilen und Spalten es gibt – ist
   ein eigenes Recht: Regelungen pflegen dürfen mehrere, den Rahmen der Systematik
   ändern soll nur, wer ihn verantwortet. Eine umbenannte Ebene betrifft schließlich
   alles, was daran hängt. Admins dürfen es immer. */
function darfGovStrukturKoepfe(upn) {
  const u = upn || _currentUpn();
  return isAdmin(u) || _has(_cfg().govStrukturKoepfe, u);
}

/* ═══════════════════════════════════════════════════
   Gesellschaften: Berechtigungen nach E-Mail-Domäne trennen
   ═══════════════════════════════════════════════════
   Die DIHAG-Gruppe sind mehrere Gesellschaften mit eigenen Mail-Domänen. Bisher
   kannte die Rechtevergabe nur Personen, Rollen und Gruppen: Wer eine ganze
   Gesellschaft berechtigen wollte, musste jede Person einzeln eintragen – und
   bei jedem Eintritt daran denken.

   Zwei Bausteine, nach dem Vorbild von „Rund um den Job":

     1. Die Domäne als Träger eines Rechts: „domaene:gienanth.de" steht in
        `lesen`/`schreiben` wie eine Gruppe. Additiv – sie gibt etwas dazu.

     2. Die Domänen-Sperre je Reiter (`reiterRechte[view].domaenen`). Ist sie
        gesetzt, sieht den Reiter nur, wer aus einer dieser Gesellschaften
        kommt – unabhängig davon, was ihm sonst freigegeben wurde. Das ist der
        Teil, der wirklich trennt: Er nimmt weg statt zu geben.

   Admins bleiben von der Sperre ausgenommen. Sonst spielte man sich mit einem
   Klick aus der Verwaltung: „Einstellungen" ist admin-only, und wer dort nicht
   mehr hineinkommt, kann eine falsch gesetzte Sperre nicht zurücknehmen.

   Maßgeblich ist die Domäne des Kontos, nicht ein gepflegtes Feld – sie steht
   im Anmeldenamen und in der Mailadresse und lässt sich nicht vergessen. */

const RECHT_DOMAENE = 'domaene:';

/** Ist der Eintrag eine Gesellschaft (Domäne)? */
function istDomaenenEintrag(x) { return String(x || '').toLowerCase().startsWith(RECHT_DOMAENE); }
/** Domäne aus einem Eintrag „domaene:dihag.com". */
function domaeneIdVon(x) { return String(x || '').toLowerCase().slice(RECHT_DOMAENE.length).trim(); }
/** Eintrag aus einer Domäne bauen (auch „@dihag.com" oder eine ganze Adresse gehen). */
function domaenenEintrag(d) { return RECHT_DOMAENE + domaeneNormal(d); }

/** Die Domäne einer Adresse – oder die Eingabe selbst, wenn schon eine dasteht. */
function domaeneVon(adresse) {
  const s = String(adresse || '').toLowerCase().trim();
  const i = s.lastIndexOf('@');
  return i < 0 ? '' : s.slice(i + 1).trim();
}
/** „@Gienanth.DE" / „a@gienanth.de" / „gienanth.de" → „gienanth.de". */
function domaeneNormal(eingabe) {
  const s = String(eingabe || '').toLowerCase().trim().replace(/^@/, '');
  return s.includes('@') ? domaeneVon(s) : s;
}

/** Gepflegte Gesellschaften: { "dihag.com": "DIHAG Holding" } – nur zur Anzeige. */
function getGesellschaften() {
  const g = _cfg().gesellschaften;
  return (g && typeof g === 'object' && !Array.isArray(g)) ? g : {};
}
/**
 * Eine Gesellschaft als Datensatz: Name und ihre Werke.
 *
 * Zwei Formen werden gelesen. Anfangs stand dort nur der Anzeigename als Text;
 * seit die Inhalte getrennt werden, gehören die Werke dazu. Der Altbestand
 * bleibt lesbar, statt beim ersten Speichern still zu verschwinden.
 */
function gesellschaftDaten(domaene) {
  const d = domaeneNormal(domaene);
  const roh = getGesellschaften()[d];
  if (typeof roh === 'string') return { name: roh || d, werke: [] };
  if (roh && typeof roh === 'object' && !Array.isArray(roh)) {
    return {
      name: String(roh.name || d),
      werke: Array.isArray(roh.werke) ? roh.werke.map(String).filter(Boolean) : [],
    };
  }
  return { name: d, werke: [] };
}

/** Name der Gesellschaft zu einer Domäne (ohne Eintrag: die Domäne selbst). */
function gesellschaftLabel(domaene) { return gesellschaftDaten(domaene).name; }

/** Die Werke einer Gesellschaft – die Brücke zum Geltungsbereich der Regelwerke. */
function gesellschaftWerke(domaene) { return gesellschaftDaten(domaene).werke; }

/**
 * Die Domänen des angemeldeten Kontos: Anmeldename und, wenn bekannt, die
 * Mailadresse. Beide, weil sie in manchen Mandanten auseinanderfallen – der
 * Anmeldename endet auf `.onmicrosoft.com`, die Mail auf der Firmendomäne.
 * Wer nur eine von beiden prüft, sperrt irgendwann die Falschen aus.
 */
function meineDomaenen(upn) {
  const u = upn || _currentUpn();
  const mail = (typeof spMeineMail === 'function') ? spMeineMail() : '';
  return [...new Set([domaeneVon(u), domaeneVon(mail)].filter(Boolean))];
}
/** Die Domäne, unter der jemand hier auftritt (für die Anzeige). */
function meineDomaene(upn) { return meineDomaenen(upn)[0] || ''; }

/** Domänen-Sperre eines Reiters ([] = keine, der Reiter steht allen offen). */
function reiterDomaenen(view) {
  const r = _reiterRechte()[view] || {};
  return Array.isArray(r.domaenen)
    ? r.domaenen.map(d => domaeneNormal(d)).filter(Boolean) : [];
}

/** Kommt das Konto aus einer Gesellschaft, für die dieser Reiter offen ist? */
function reiterDomaeneErlaubt(view, upn) {
  const erlaubt = reiterDomaenen(view);
  if (!erlaubt.length) return true;                   // keine Sperre gesetzt
  const meine = meineDomaenen(upn);
  if (!meine.length) return false;                    // keine Domäne feststellbar → nicht durchlassen
  return meine.some(d => erlaubt.includes(d));
}

/** Sperrt die Trennung nach Gesellschaft diesen Reiter? (Admins nie.) */
function _domaeneGesperrt(view) {
  if (isCurrentUserAdmin()) return false;
  return !reiterDomaeneErlaubt(view, _currentUpn());
}

/* ── Trennung der Inhalte ──
   Die Reiter-Sperre oben sagt, WELCHE ANSICHT jemand öffnen darf. Sie sagt
   nichts darüber, was er dort sieht – wer das Dashboard öffnen durfte, sah die
   Regelwerke aller Gesellschaften. Eine Tür ohne Wand.

   Die Brücke zwischen Gesellschaft und Inhalt ist der **Geltungsbereich**: Den
   trägt jedes Regelwerk ohnehin (Werke oder „ALLE"). Eine Gesellschaft bekommt
   deshalb ihre Werke zugeordnet und sieht dann genau, was dort gilt – plus
   alles Konzernweite, denn das gilt auch für sie.

   Ehrlich dazugesagt: Das trennt die **Sicht**, nicht den Zugriff. Alle
   Regelwerke liegen in EINER SharePoint-Liste; wer deren Leserecht hat, kommt
   über Graph an alles heran. Eine technische Trennung brauchte getrennte Listen
   oder Sites – eine andere Größenordnung. Hier geht es darum, dass niemand
   Regelwerke sieht, die ihn nichts angehen. */

/** Ist die Trennung der Inhalte überhaupt eingeschaltet? */
function istTrennungInhalte() { return _cfg().trennungInhalte === true; }

/** Wer sieht alles – über alle Gesellschaften hinweg (Konzern-Governance). */
function getKonzernSicht() { return [...(_cfg().konzernSicht || [])]; }
function hatKonzernsicht(upn) { return _has(getKonzernSicht(), upn || _currentUpn()); }

/**
 * Die Werke, deren Inhalte jemand sehen darf – `['*']` heißt „alles".
 *
 * Auf `['*']` fällt es bewusst in drei Fällen zurück: Trennung aus,
 * Konzernsicht, oder der Gesellschaft sind gar keine Werke zugeordnet. Der
 * letzte Fall ist der wichtige: Sonst sähe jemand, dessen Gesellschaft nur zur
 * Anzeige gepflegt ist, von einem Tag auf den anderen nichts mehr.
 */
function meineWerke(upn) {
  if (!istTrennungInhalte()) return ['*'];
  if (hatKonzernsicht(upn)) return ['*'];
  const werke = [...new Set(meineDomaenen(upn).flatMap(d => gesellschaftWerke(d)))];
  return werke.length ? werke : ['*'];
}

/** Greift die Trennung für diese Person gerade? */
function trennungGreift(upn) { return !meineWerke(upn).includes('*'); }

/**
 * Darf dieser Geltungsbereich gesehen werden?
 *
 * Ungepflegt zählt wie konzernweit. Andernfalls verschwände beim Einschalten
 * schlagartig jeder Altbestand ohne Geltungsbereich – das sähe aus wie
 * Datenverlust und wäre das Gegenteil von Vertrauen.
 */
function geltungSichtbar(geltung, upn) {
  const w = meineWerke(upn);
  if (w.includes('*')) return true;
  if (!Array.isArray(geltung) || !geltung.length) return true;
  if (geltung.includes('ALLE')) return true;          // konzernweit gilt auch hier
  return geltung.some(x => w.includes(String(x)));
}

/** Dasselbe für ein Regelwerk oder Konzept. */
function regelwerkSichtbar(p, upn) { return geltungSichtbar(p && p.geltungsbereich, upn); }

/** Eine Liste auf das reduzieren, was die eigene Gesellschaft angeht. */
function filterNachGesellschaft(liste, upn) {
  const arr = Array.isArray(liste) ? liste : [];
  return trennungGreift(upn) ? arr.filter(p => regelwerkSichtbar(p, upn)) : arr.slice();
}

/** Die eigene Gesellschaft – für die Anzeige („Sie sehen …"). */
function meineGesellschaft(upn) {
  const d = meineDomaenen(upn).find(x => getGesellschaften()[x]) || meineDomaene(upn);
  return { domaene: d, name: gesellschaftLabel(d), werke: gesellschaftWerke(d) };
}

/**
 * Der Hinweis über gefilterten Listen. Still zu filtern wäre das Schlimmste:
 * Wer sein Regelwerk nicht findet, sucht zuerst den Fehler bei sich.
 */
function trennungHinweisHtml() {
  if (!trennungGreift()) return '';
  const g = meineGesellschaft();
  const w = meineWerke();
  return `<div class="field-hint" style="margin-bottom:10px">🏭 Sie sehen die Regelwerke von
    <b>${esc(g.name)}</b> (${esc(w.join(', '))}) und alles, was konzernweit gilt.
    Regelwerke anderer Gesellschaften sind ausgeblendet.</div>`;
}


/* ═══════════════════════════════════════════════════
   Reiter-Berechtigungen (pro Reiter: Lesen/Schreiben)
   ===================================================
   Zusätzlich (additiv) zu den Standard-Rollenrechten. Gepflegt in den Einstellungen
   als Checkbox-Matrix je Benutzer (E-Mail); die Engine erkennt zur Sicherheit auch
   Rollennamen in den Listen (Altbestand). „Schreiben" schließt „Lesen" ein. Admins
   haben immer Zugriff; „Einstellungen" bleibt bewusst admin-only
   (Berechtigungsvergabe = kein Privilege-Escalation). Gepflegt in access-config.json. */
/* Von sich aus sieht jede:r nur „Wissen". Alles andere – auch „Meine
   Regelwerke", die Anleitung, die Dokumentation und die Links zu den anderen
   Apps – wird in den Einstellungen freigegeben: je Person, Gruppe oder mit
   einem Eintrag für eine ganze Gesellschaft. Admins sehen immer alles. */
const REITER_OHNE_STANDARD = ['meine', 'anleitung', 'dokumentation', 'ki', 'zapp', 'freigaben', 'vorschlaege'];

const GOVERNABLE_TABS = [
  { view: 'meine',       label: 'Meine Regelwerke', kurz: 'Regelwerke' },
  // Die Bibliothek liest jede:r – „S" macht zur pflegenden Person. „L" ändert nichts.
  { view: 'wissen',      label: 'Wissen (Bibliothek pflegen)', kurz: 'Wissen' },
  { view: 'anleitung',   label: 'Anleitung', kurz: 'Anleitung' },
  { view: 'dokumentation', label: 'Dokumentation', kurz: 'Doku' },
  { view: 'cockpit',     label: 'Cockpit' , kurz: 'Cockpit' },
  { view: 'handbuch',    label: 'Managementhandbuch', kurz: 'Handbuch' },
  { view: 'verwaltung',  label: 'Regelwerk Dashboard', kurz: 'Dashboard' },
  { view: 'ismsdocs',    label: 'IMS-Dokumente', kurz: 'IMS-Dok.' },
  { view: 'governance',  label: 'Governance-Board' , kurz: 'Governance' },
  { view: 'govstruktur', label: 'Governance-Struktur', kurz: 'Gov-Struktur' },
  { view: 'prozesse',    label: 'Prozesse & Landkarte' , kurz: 'Prozesse' },
  { view: 'abdeckung',   label: 'IMS-Abdeckung (inkl. SoA)' , kurz: 'Abdeckung' },
  { view: 'faelligkeit', label: 'Fälligkeiten' , kurz: 'Fälligkeit' },
  { view: 'risiken',     label: 'Risiko-Register' , kurz: 'Risiken' },
  { view: 'assets',      label: 'Assetregister' , kurz: 'Assets' },
  { view: 'ziele',       label: 'Ziele' , kurz: 'Ziele' },
  { view: 'massnahmen',  label: 'Maßnahmen' , kurz: 'Maßnahmen' },
  { view: 'kennzahlen',  label: 'Kennzahlen' , kurz: 'Kennzahlen' },
  { view: 'vorschlaege', label: 'Vorschläge' , kurz: 'Vorschläge' },
  { view: 'freigaben',   label: 'Freigaben' , kurz: 'Freigaben' },
  { view: 'ausnahmen',   label: 'Ausnahmeregister' , kurz: 'Ausnahmen' },
  { view: 'wirksamkeit', label: 'Wirksamkeit & Verbesserung' , kurz: 'Wirksamkeit' },
  { view: 'notfall',     label: 'Notfall & Krisenstab' , kurz: 'Notfall' },
  { view: 'vorfaelle',   label: 'Vorfälle & Ereignisse' , kurz: 'Vorfälle' },
  { view: 'compliance',  label: 'Audit Report' , kurz: 'Audit' },
  // Zwei Links auf andere Apps – keine Ansichten, aber Einträge in der Leiste.
  { view: 'ki',          label: 'KI-Dashboard (Link)', kurz: 'KI' },
  { view: 'zapp',        label: 'ZAPP: Zuwendungen (Link)', kurz: 'ZAPP' },
];

/**
 * Die Ansicht, mit der jemand anfängt: „Meine Regelwerke", wenn freigegeben –
 * sonst „Wissen", das jede:r hat – sonst der erste freigegebene Reiter.
 */
function startAnsicht() {
  if (canReadTab('meine')) return 'meine';
  if (canReadTab('wissen')) return 'wissen';
  const t = GOVERNABLE_TABS.find(x => !REITER_OHNE_STANDARD.includes(x.view) && x.view !== 'wissen' && canReadTab(x.view));
  return t ? t.view : 'wissen';
}

function _reiterRechte() { return _cfg().reiterRechte || {}; }

/** Normalisierte Rechte eines Reiters: { lesen:[…], schreiben:[…] }. */
function getReiterRechte(view) {
  const r = _reiterRechte()[view] || {};
  return {
    lesen:     Array.isArray(r.lesen)     ? r.lesen.filter(Boolean)     : [],
    schreiben: Array.isArray(r.schreiben) ? r.schreiben.filter(Boolean) : [],
    domaenen:  reiterDomaenen(view),
  };
}

/* Ein Eintrag in einer Reiter-Liste ist entweder eine E-Mail, ein Rollenname
   oder – mit diesem Präfix – die Objekt-ID einer Gruppe (Sicherheits-, Verteiler-
   oder Microsoft-365-Gruppe; für die Auswertung sind sie gleichwertig). Die ID
   statt des Namens, weil eine umbenannte Gruppe sonst still ihre Rechte verlöre. */
const RECHT_GRUPPE = 'gruppe:';

/** Ist der Eintrag eine Gruppe? */
function istGruppenEintrag(x) { return String(x || '').toLowerCase().startsWith(RECHT_GRUPPE); }
/** Objekt-ID aus einem Gruppen-Eintrag. */
function gruppenIdVon(x) { return String(x || '').toLowerCase().slice(RECHT_GRUPPE.length); }
/** Beschriftung der Gruppenart. */
const GRUPPEN_ARTEN = {
  sicherheit: 'Sicherheitsgruppe',
  verteiler:  'Verteilergruppe',
  m365:       'Microsoft-365-Gruppe',
};
function gruppenArtLabel(art) { return GRUPPEN_ARTEN[art] || 'Gruppe'; }

/** Gruppen-IDs des angemeldeten Kontos (in bootApp gesetzt). */
function _currentGroupIds() {
  const gs = (typeof State !== 'undefined' && Array.isArray(State.myGroups)) ? State.myGroups : [];
  return new Set(gs.map(g => String(g && g.id || g).toLowerCase()));
}

/** Liste (E-Mails, Rollennamen ODER Gruppen) gegen den aktuellen Nutzer matchen. */
function _matchesUserOrRole(list, upn, roles) {
  if (!Array.isArray(list) || !list.length) return false;
  const u = (upn || '').toLowerCase().trim();
  const rset = new Set((roles || []).map(r => String(r).toLowerCase().trim()));
  let gset = null;   // Gruppen erst auflösen, wenn wirklich eine in der Liste steht
  let dset = null;   // Domänen ebenso: erst holen, wenn eine in der Liste steht
  return list.some(x => {
    const s = String(x).toLowerCase().trim();
    if (s.startsWith(RECHT_GRUPPE)) {
      if (!gset) gset = _currentGroupIds();
      return gset.has(s.slice(RECHT_GRUPPE.length));
    }
    if (s.startsWith(RECHT_DOMAENE)) {
      if (!dset) dset = new Set(meineDomaenen(upn));
      return dset.has(s.slice(RECHT_DOMAENE.length).trim());
    }
    return s === u || rset.has(s);
  });
}

/** Effektive Rollen des aktuellen Nutzers (synchron; aus State, in bootApp gesetzt). */
function _currentRolesSync() {
  return (typeof State !== 'undefined' && Array.isArray(State.myRoles)) ? State.myRoles : [];
}

/** Standard-Lesbarkeit eines Reiters ohne Sonderberechtigung (bisheriges Verhalten). */
/**
 * Von sich aus sieht nur ein Admin einen Reiter. Auch „Freigaben" und
 * „Vorschläge" folgen nicht mehr der Rolle (Genehmiger, Prüfer,
 * Geschäftsleitung, Vorschlags-Empfänger): Wer dort arbeiten soll, bekommt
 * den Reiter in den Einstellungen – die Rolle allein zeigt ihn nicht.
 */
function _defaultTabRead(view) {
  return isCurrentUserAdmin();
}

/** Darf der Reiter gesehen/geöffnet werden? (Standard ODER additive Freigabe). */
function canReadTab(view) {
  // Gäste haben keine Config: „Wissen“ und, was der Gast-Dienst ihnen freigibt (js/gast.js).
  if (typeof State !== 'undefined' && State && State.gast) {
    return view === 'wissen' || (Array.isArray(State.gastReiter) && State.gastReiter.includes(view));
  }
  // Die Trennung nach Gesellschaft steht vor allem anderen: Sie nimmt weg, was
  // eine Freigabe gegeben hätte – sonst wäre sie keine Trennung.
  if (_domaeneGesperrt(view)) return false;
  // Die Bibliothek ist für alle da – freiwilliges Wissen braucht keine Freigabe.
  // Schreiben (canWriteTab) bleibt bei Admins und ausdrücklich Freigegebenen.
  if (view === 'wissen') return true;
  if (_defaultTabRead(view)) return true;
  const r = getReiterRechte(view);
  const upn = _currentUpn(), roles = _currentRolesSync();
  return _matchesUserOrRole(r.lesen, upn, roles) || _matchesUserOrRole(r.schreiben, upn, roles);
}

/** Darf im Reiter geschrieben/bearbeitet werden? (Standard-Schreiber ODER schreiben-Freigabe). */
function canWriteTab(view) {
  if (typeof State !== 'undefined' && State && State.gast) return false;   // Gäste lesen nur
  if (_domaeneGesperrt(view)) return false;
  if (_defaultTabRead(view)) return true;   // Standard-Zugriffsberechtigte (v. a. Admins) schreiben wie bisher
  return _matchesUserOrRole(getReiterRechte(view).schreiben, _currentUpn(), _currentRolesSync());
}

/** Nur-Lese-Zugriff: sichtbar, aber ohne Schreibrecht. */
function isReadOnlyTab(view) { return canReadTab(view) && !canWriteTab(view); }

/* ═══════════════════════════════════════════════════
   Wer in der Prozesslandkarte steht, soll sie sehen
   ═══════════════════════════════════════════════════
   Kettenverantwortliche, Vertretungen und Prozesseigner stehen auf der Karte.
   Sehen konnten sie sie bisher nur, wenn jemand daran dachte, ihnen den Reiter
   in den Einstellungen freizugeben. Die Landkarte liefert deshalb den
   Vorschlag, die Freigabe bleibt ein Eintrag in den Reiter-Rechten: So steht
   in access-config.json weiter jede Person, die etwas sehen darf, und niemand
   bekommt still ein Recht, weil eine Kachel geändert wurde. */

const LANDKARTE_PERSONENFELDER = [
  { feld: 'verantwortlich', label: 'verantwortet' },
  { feld: 'vertretung',     label: 'Vertretung' },
  { feld: 'prozesseigner',  label: 'Prozesseigner' },
];

/**
 * Alle Personen der Landkarte mit ihren Rollen. Freitext ohne Adresse (etwa
 * „Werksleitung“) ist eine Funktion und kein Konto: Er kommt getrennt zurück,
 * damit niemand glaubt, die Werksleitung habe damit Zugriff.
 * @returns {{personen: {key:string, rollen:object[]}[], funktionen: {text:string, kachel:string}[]}}
 */
function landkartePersonen(daten) {
  const personen = new Map(), funktionen = [], krisenstab = new Map();
  const karten = (daten && daten.karten && typeof daten.karten === 'object') ? daten.karten : {};
  for (const [werk, karte] of Object.entries(karten)) {
    // Der Krisenstab steht an der Karte, nicht an einer Kachel. Er braucht den Reiter
    // „Notfall & Krisenstab“, nicht die Landkarte: getrennt gezählt.
    for (const m of (((karte && karte.krisenstab) || {}).mitglieder || [])) {
      for (const [feld, zusatz] of [['name', ''], ['vertretung', ', Vertretung']]) {
        const wert = String((m && m[feld]) || '').trim().toLowerCase();
        if (!wert.includes('@')) continue;
        if (!krisenstab.has(wert)) krisenstab.set(wert, []);
        krisenstab.get(wert).push({ feld, label: 'Krisenstab', kachel: `${m.rolle || 'Mitglied'}${zusatz} (${werk === 'KONZERN' ? 'Konzern' : werk})`, werk });
      }
    }
    for (const k of ((karte && karte.kacheln) || [])) {
      for (const { feld, label } of LANDKARTE_PERSONENFELDER) {
        const wert = String((k && k[feld]) || '').trim();
        if (!wert) continue;
        const rolle = { feld, label, kachel: String(k.name || k.id || ''), nr: k.nr || '', kette: k.art === 'kette', werk };
        if (!wert.includes('@')) { funktionen.push({ text: wert, kachel: rolle.kachel }); continue; }
        const key = wert.toLowerCase();
        if (!personen.has(key)) personen.set(key, []);
        personen.get(key).push(rolle);
      }
    }
  }
  const liste = [...personen.entries()].map(([key, rollen]) => ({ key, rollen }))
    .sort((a, b) => b.rollen.filter(r => r.kette).length - a.rollen.filter(r => r.kette).length
      || a.key.localeCompare(b.key, 'de'));
  const stab = [...krisenstab.entries()].map(([key, rollen]) => ({ key, rollen }))
    .sort((a, b) => a.key.localeCompare(b.key, 'de'));
  return { personen: liste, funktionen, krisenstab: stab };
}

/* ═══════════════════════════════════════════════════
   Schreibrecht je Kette (vorbereitet, noch aus)
   ═══════════════════════════════════════════════════
   Vorerst lesen die Kettenverantwortlichen nur. Im nächsten Schritt sollen sie
   ihre eigene Kette pflegen dürfen, ohne die übrigen 26 anzufassen. SharePoint
   kann eine Datei nicht teilweise freigeben: Wer die Landkarte speichern darf,
   darf technisch die ganze Datei schreiben. Die Grenze je Kette zieht deshalb
   das RMS, und der Verlauf hält fest, wer was geändert hat. Solange der
   Schalter `kettenSchreibrecht` aus ist, ändert sich nichts. */

/** Gilt das Schreibrecht je Kette schon? */
function istKettenSchreibrecht(cfg) { return ((cfg || _cfg()).kettenSchreibrecht) === true; }

/**
 * Darf diese Person die Kette pflegen? Admins und wer den Reiter schreiben darf,
 * immer. Sonst nur bei eingeschaltetem Schalter und nur die eigene Kette (als
 * verantwortlich oder Vertretung).
 */
function darfKetteSchreiben(kette, upn, cfg) {
  const c = cfg || _cfg();
  const u = String(upn || '').toLowerCase().trim();
  if (!u || !kette) return false;
  if (typeof State !== 'undefined' && State && State.gast) return false;
  const recht = personHatReiter('prozesse', u, c);
  if (recht === 'admin' || recht === 'S') return true;
  if (!istKettenSchreibrecht(c)) return false;
  return [kette.verantwortlich, kette.vertretung].some(v => String(v || '').toLowerCase().trim() === u);
}

/**
 * Prüfung beim Speichern, wenn jemand nur über das Schreibrecht je Kette schreibt: Geändert sein
 * dürfen nur die eigenen Ketten, und auch dort nicht, wer verantwortlich ist oder vertritt. Alles
 * andere (andere Kacheln, Bänder, Krisenstab, Vorlagen) muss gleich bleiben. Der Verlauf darf wachsen.
 * → { ok, ketten: [Namen], grund }
 */
function kettenAenderungErlaubt(alt, neu, upn, cfg) {
  const c = cfg || _cfg();
  const u = String(upn || '').toLowerCase().trim();
  const recht = personHatReiter('prozesse', u, c);
  if (recht === 'admin' || recht === 'S') return { ok: true, ketten: [], grund: '' };
  if (!istKettenSchreibrecht(c)) return { ok: false, ketten: [], grund: 'Das Schreibrecht je Kette ist ausgeschaltet.' };
  const nein = (grund) => ({ ok: false, ketten: [], grund });
  const gleich = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
  const a = alt || {}, n = neu || {};
  const oben = new Set([...Object.keys(a), ...Object.keys(n)]);
  oben.delete('karten'); oben.delete('historie');
  for (const k of oben) if (!gleich(a[k], n[k])) return nein(`„${k}“ darf nur ändern, wer den Reiter schreiben darf.`);
  const werke = new Set([...Object.keys(a.karten || {}), ...Object.keys(n.karten || {})]);
  const ketten = [];
  for (const w of werke) {
    const ka = (a.karten || {})[w] || {}, kn = (n.karten || {})[w] || {};
    for (const f of new Set([...Object.keys(ka), ...Object.keys(kn)])) {
      if (f !== 'kacheln' && !gleich(ka[f], kn[f])) return nein(`Karte ${w}: „${f}“ ist nicht Teil einer Kette.`);
    }
    const la = new Map((ka.kacheln || []).map(t => [t.id, t])), ln = new Map((kn.kacheln || []).map(t => [t.id, t]));
    if (la.size !== ln.size || [...la.keys()].some(id => !ln.has(id))) return nein(`Karte ${w}: Kacheln dürfen nur hinzufügen oder entfernen, die den Reiter schreiben dürfen.`);
    const reihe = (m) => [...m.keys()].join('|');
    if (reihe(la) !== reihe(ln)) return nein(`Karte ${w}: Die Reihenfolge der Kacheln darf sich nicht ändern.`);
    for (const [id, t] of la) {
      const t2 = ln.get(id);
      if (gleich(t, t2)) continue;
      if (t.art !== 'kette' || !darfKetteSchreiben(t, u, c)) return nein(`„${t.name || id}“ gehört nicht zu Ihren Ketten.`);
      if (!gleich(t.verantwortlich, t2.verantwortlich) || !gleich(t.vertretung, t2.vertretung)) return nein(`„${t.name || id}“: Verantwortung und Vertretung legen die Admins fest.`);
      ketten.push(t.name || id);
    }
  }
  // Den Verlauf schreibt das RMS selbst dazu, gekürzt auf die letzten 100 Einträge: nicht geprüft.
  return { ok: true, ketten, grund: '' };
}

/* ── Gleiche Rechte, viele Einträge ──
   Neun Personen mit denselben zwölf Reitern sind neun Zeilen, die beim nächsten Wechsel
   einzeln nachgezogen werden müssen. Eine Gruppe ist eine Zeile. Hier werden gleiche
   Bündel gefunden und auf eine Gruppe übertragen, ohne dass jemand etwas verliert. */

const _RANG = { '-': 0, L: 1, S: 2 };
function _stufeIn(rr, view, key) {
  const e = (rr || {})[view] || {};
  const drin = (arr) => (arr || []).some(x => String(x).toLowerCase() === key);
  return drin(e.schreiben) ? 'S' : drin(e.lesen) ? 'L' : '-';
}

/**
 * Personen mit genau demselben Bündel (mindestens zwei Reiter, mindestens minPersonen Personen).
 * Dazu je Bündel, wer alles daraus hat und mehr (obermengen): Auch sie verlieren nichts.
 * → [{ reiter: {view: 'L'|'S'}, personen: [key], obermengen: [key] }], die größten zuerst
 */
function rechteBuendel(rr, views, keys, minPersonen) {
  const min = minPersonen || 3;
  const nach = new Map();
  for (const k of keys) {
    const b = {};
    for (const v of views) { const s = _stufeIn(rr, v, k); if (s !== '-') b[v] = s; }
    if (Object.keys(b).length < 2) continue;
    const sig = JSON.stringify(Object.entries(b).sort());
    if (!nach.has(sig)) nach.set(sig, { reiter: b, personen: [] });
    nach.get(sig).personen.push(k);
  }
  const out = [...nach.values()].filter(x => x.personen.length >= min);
  for (const b of out) {
    b.obermengen = keys.filter(k => !b.personen.includes(k)
      && Object.entries(b.reiter).every(([v, s]) => _RANG[_stufeIn(rr, v, k)] >= _RANG[s]));
  }
  return out.sort((x, y) => y.personen.length - x.personen.length || Object.keys(y.reiter).length - Object.keys(x.reiter).length);
}

/**
 * Bündel auf eine Gruppe übertragen. Die Gruppe bekommt die Reiter des Bündels; bei den
 * Personen (nur denen, die sicher Mitglied sind) fällt weg, was die Gruppe jetzt gibt. Was
 * jemand darüber hinaus hat, bleibt als eigener Eintrag. Hat die Gruppe schon Rechte außerhalb
 * des Bündels, wird nichts übertragen: Sonst bekämen alle Mitglieder mehr.
 * → { reiterRechte, entfernt: Zahl, fehler: '' }
 */
function buendelAufGruppe(rr, reiter, gruppenKey, personen) {
  const g = String(gruppenKey || '').toLowerCase();
  const neu = JSON.parse(JSON.stringify(rr || {}));
  for (const v of Object.keys(neu)) {
    const s = _stufeIn(neu, v, g);
    if (s !== '-' && _RANG[s] > _RANG[reiter[v] || '-']) {
      return { reiterRechte: rr, entfernt: 0, fehler: 'Die Gruppe hat schon Rechte außerhalb dieses Bündels. Alle Mitglieder bekämen sie mit.' };
    }
  }
  const setze = (v, key, s) => {
    const e = neu[v] = neu[v] || { lesen: [], schreiben: [] };
    e.lesen = (e.lesen || []).filter(x => String(x).toLowerCase() !== key);
    e.schreiben = (e.schreiben || []).filter(x => String(x).toLowerCase() !== key);
    if (s === 'L' || s === 'S') e.lesen.push(key);
    if (s === 'S') e.schreiben.push(key);
  };
  for (const [v, s] of Object.entries(reiter)) setze(v, g, s);
  let entfernt = 0;
  for (const k of (personen || []).map(x => String(x).toLowerCase())) {
    for (const [v, s] of Object.entries(reiter)) {
      if (_stufeIn(neu, v, k) === s) { setze(v, k, '-'); entfernt++; }
    }
  }
  return { reiterRechte: neu, entfernt, fehler: '' };
}

/** Welche Ketten dürfte jemand pflegen, wenn der Schalter an wäre? (Vorschau in den Einstellungen) */
function kettenSchreibVorschau(daten) {
  const out = new Map();
  for (const [werk, karte] of Object.entries((daten && daten.karten) || {})) {
    for (const k of ((karte && karte.kacheln) || [])) {
      if (!k || k.art !== 'kette') continue;
      for (const feld of ['verantwortlich', 'vertretung']) {
        const u = String(k[feld] || '').toLowerCase().trim();
        if (!u.includes('@')) continue;
        if (!out.has(u)) out.set(u, []);
        out.get(u).push({ werk, id: k.id, name: k.name || k.id, feld });
      }
    }
  }
  return [...out.entries()].map(([key, ketten]) => ({ key, ketten }));
}

/* ── Protokoll der Rechte ──
   Wer wann wem welches Recht gegeben oder genommen hat, stand bisher nirgends:
   access-config.json wurde einfach überschrieben. Für die Überprüfung von
   Zugriffsrechten (ISO 27001 A.5.18) braucht es den Verlauf. Er steht als
   rechteHistorie in derselben Datei, neueste zuerst, begrenzt. */
const RECHTE_PROTOKOLL_MAX = 60;

const RECHTE_ROLLENLISTEN = [
  ['admins', 'Administration'], ['genehmiger', 'Genehmiger'], ['pruefer', 'Konformitätsprüfung'],
  ['geschaeftsleitung', 'Freigabe (Geschäftsleitung)'], ['konzernSicht', 'Konzernsicht'],
  ['govStrukturKoepfe', 'Aufbau der Governance-Struktur'], ['probelaufUser', 'Probelauf'],
  ['ismsVerantwortlich', 'ISMS-Verantwortliche'], ['vorschlagEmpfaenger', 'Empfänger von Vorschlägen'],
];

/**
 * Was sich an den Rechten geändert hat, als lesbare Zeilen.
 * nameVon(key) macht aus Adressen und Gruppen-Einträgen Namen (optional).
 */
function rechteAenderungen(alt, neu, nameVon) {
  const a = alt || {}, n = neu || {};
  const name = (k) => (typeof nameVon === 'function' && nameVon(k)) || k;
  const stufe = (cfg, view, key) => {
    const e = ((cfg.reiterRechte || {})[view]) || {};
    const drin = (l) => (l || []).some(x => String(x).toLowerCase().trim() === key);
    return drin(e.schreiben) ? 'S' : drin(e.lesen) ? 'L' : '-';
  };
  const traeger = (cfg) => {
    const s = new Set();
    for (const e of Object.values(cfg.reiterRechte || {})) [...((e && e.lesen) || []), ...((e && e.schreiben) || [])].forEach(x => s.add(String(x).toLowerCase().trim()));
    return s;
  };
  const views = [...new Set([...Object.keys(a.reiterRechte || {}), ...Object.keys(n.reiterRechte || {})])];
  const titel = (v) => { const t = GOVERNABLE_TABS.find(x => x.view === v); return t ? t.label : v; };
  const wort = { '-': 'kein Zugriff', L: 'Lesen', S: 'Schreiben' };
  const out = [];
  for (const key of [...new Set([...traeger(a), ...traeger(n)])].sort()) {
    const teile = views.filter(v => stufe(a, v, key) !== stufe(n, v, key))
      .map(v => `${titel(v)}: ${wort[stufe(a, v, key)]} → ${wort[stufe(n, v, key)]}`);
    if (teile.length) out.push(`${name(key)}: ${teile.join('; ')}`);
  }
  const doms = (cfg, v) => (((cfg.reiterRechte || {})[v] || {}).domaenen || []).map(d => domaeneNormal(d)).filter(Boolean).sort();
  for (const v of views) {
    const d1 = doms(a, v), d2 = doms(n, v);
    if (d1.join() !== d2.join()) out.push(`${titel(v)}: ${d2.length ? 'nur noch für ' + d2.join(', ') : 'Trennung nach Gesellschaft aufgehoben'}`);
  }
  for (const [feld, label] of RECHTE_ROLLENLISTEN) {
    const l1 = new Set((a[feld] || []).map(x => String(x).toLowerCase().trim()).filter(Boolean));
    const l2 = new Set((n[feld] || []).map(x => String(x).toLowerCase().trim()).filter(Boolean));
    const dazu = [...l2].filter(x => !l1.has(x)), weg = [...l1].filter(x => !l2.has(x));
    if (dazu.length) out.push(`${label}: ${dazu.map(name).join(', ')} aufgenommen`);
    if (weg.length) out.push(`${label}: ${weg.map(name).join(', ')} entfernt`);
  }
  if (!!a.trennungInhalte !== !!n.trennungInhalte) out.push(`Inhalte nach Gesellschaft trennen: ${n.trennungInhalte ? 'eingeschaltet' : 'ausgeschaltet'}`);
  if (!!a.vertraulichAktiv !== !!n.vertraulichAktiv) out.push(`Vertrauliche Ablage: ${n.vertraulichAktiv ? 'in Betrieb' : 'außer Betrieb'}`);
  if (!!a.kettenSchreibrecht !== !!n.kettenSchreibrecht) out.push(`Schreibrecht je Kette: ${n.kettenSchreibrecht ? 'eingeschaltet' : 'ausgeschaltet'}`);
  return out;
}

/* ── Vertrauliche Ablage ──
   Den Konfig-Ordner der App lesen alle Mitarbeitenden, sonst funktionierte das
   RMS für sie nicht. Darin lagen aber auch die Beurteilung der Sicherheitsvorfälle,
   die SoA mit Reifegrad und die Kontakte des Krisenstabs. Die Reiter blendeten das
   nur aus, die Dateien selbst waren für alle lesbar. Diese Dateien liegen jetzt in
   einem Unterordner mit eigenen Rechten. Der Schalter wird erst gesetzt, wenn die
   Dateien umgezogen sind (Einstellungen, Reiter-Berechtigungen): Bis dahin liest
   das RMS wie bisher. */
function istVertraulichAktiv() { return _cfg().vertraulichAktiv === true; }

/** Reiter, deren Daten in der vertraulichen Ablage liegen: Wer sie lesen soll, braucht dort Leserecht. */
const VERTRAULICH_REITER = ['vorfaelle', 'abdeckung', 'cockpit', 'compliance', 'notfall'];

/**
 * Welches Recht hat eine andere Person auf einen Reiter? 'admin' | 'S' | 'L' | ''.
 * Gezählt werden Admin, der eigene Eintrag und die Gesellschaft (Domäne).
 * Gruppen und Rollen fremder Konten kennt das RMS nicht: Wer nur über eine
 * Gruppe berechtigt ist, erscheint hier ohne Recht. Ein Eintrag zu viel ist
 * harmlos, ein vergessener nicht.
 */
/**
 * gruppen: Gruppen-Kennungen, in denen die Person Mitglied ist (für die Einstellungen
 * nachgeschlagen). Ohne sie zählen nur eigene Einträge und die Gesellschaft.
 */
function personHatReiter(view, upn, cfg, gruppen) {
  const c = cfg || _cfg();
  const u = String(upn || '').toLowerCase().trim();
  if (!u) return '';
  if (_has(c.admins, u)) return 'admin';
  const r = ((c.reiterRechte || {})[view]) || {};
  const dom = domaeneVon(u);
  const sperre = Array.isArray(r.domaenen) ? r.domaenen.map(d => domaeneNormal(d)).filter(Boolean) : [];
  if (sperre.length && !sperre.includes(dom)) return '';
  const trifft = (liste) => (liste || []).some(x => {
    const s = String(x).toLowerCase().trim();
    return s === u || (s.startsWith(RECHT_DOMAENE) && s.slice(RECHT_DOMAENE.length).trim() === dom)
      || (Array.isArray(gruppen) && s.startsWith(RECHT_GRUPPE) && gruppen.includes(s.slice(RECHT_GRUPPE.length).trim()));
  });
  if (trifft(r.schreiben)) return 'S';
  if (trifft(r.lesen)) return 'L';
  return '';
}

/**
 * Navigations-Einträge je nach Berechtigung ein-/ausblenden.
 * Sichtbarkeit über canReadTab (Standardrollen + additive Reiter-Freigaben).
 */
function initRoleNav() {
  const admin = isCurrentUserAdmin();
  const show = (id, on) => { const el = document.getElementById(id); if (el) el.style.display = on ? '' : 'none'; };
  // Sichtbarkeit je Reiter einmal berechnen (auch für die Gruppen-Überschriften)
  const v = {};
  ['cockpit', 'handbuch', 'verwaltung', 'ismsdocs', 'governance', 'govstruktur', 'prozesse', 'abdeckung',
   'faelligkeit', 'risiken', 'vorschlaege', 'freigaben', 'compliance', 'ausnahmen',
   'wirksamkeit', 'notfall', 'vorfaelle', 'assets', 'ziele', 'massnahmen', 'kennzahlen'].forEach(t => { v[t] = canReadTab(t); });

  // Die früher offenen Reiter – jetzt nur mit Freigabe. „Wissen" bleibt.
  show('nav-meine',         canReadTab('meine'));
  show('nav-anleitung',     canReadTab('anleitung'));
  show('nav-dokumentation', canReadTab('dokumentation'));
  show('nav-ki',            canReadTab('ki'));
  show('nav-grp-ki',        canReadTab('ki'));
  show('nav-zapp',          canReadTab('zapp'));
  // Das Compliance-Cockpit gehört zum ISMS: sichtbar für alle, die SoA, Risiken
  // oder das Cockpit lesen dürfen. Ohne eigenen Eintrag in der Reitermatrix.
  const m365Cockpit = canReadTab('abdeckung') || canReadTab('risiken') || canReadTab('cockpit');
  show('nav-m365-cockpit',  m365Cockpit);
  show('nav-grp-apps',      canReadTab('zapp') || m365Cockpit);

  // Einzelne Reiter
  show('nav-cockpit',       v.cockpit);
  show('nav-handbuch',      v.handbuch);
  show('nav-verwaltung',    v.verwaltung);
  show('nav-ismsdocs',      v.ismsdocs);
  show('nav-governance',    v.governance);
  show('nav-govstruktur',     v.govstruktur);
  show('nav-prozesse',      v.prozesse);
  show('nav-abdeckung',     v.abdeckung);
  show('nav-ausnahmen',     v.ausnahmen);
  show('nav-faelligkeit',   v.faelligkeit);
  show('nav-risiken',       v.risiken);
  show('nav-assets',        v.assets);
  show('nav-ziele',         v.ziele);
  show('nav-massnahmen',    v.massnahmen);
  show('nav-kennzahlen',    v.kennzahlen);
  show('nav-wirksamkeit',   v.wirksamkeit);
  show('nav-notfall',       v.notfall);
  show('nav-vorfaelle',     v.vorfaelle);
  show('nav-wissen',        canReadTab('wissen'));
  show('nav-vorschlaege',   v.vorschlaege);
  show('nav-freigaben',     v.freigaben);
  show('nav-compliance',    v.compliance);
  show('nav-einstellungen', admin);

  // Gruppen-Überschriften: nur zeigen, wenn mindestens ein Reiter der Gruppe sichtbar ist.
  // Die Gruppen sind die vier Phasen des Gesamtprozesses (Karte im Reiter Prozesse):
  // Planen, Umsetzen, Prüfen und verbessern, und was anlassbezogen dazukommt.
  show('nav-grp-planen',      v.governance || v.govstruktur || v.prozesse || v.assets || v.risiken || v.abdeckung || v.ziele || v.massnahmen || v.kennzahlen);
  show('nav-grp-umsetzen',    v.verwaltung || v.freigaben || v.ausnahmen || v.faelligkeit || v.vorschlaege || v.ismsdocs || v.notfall);
  show('nav-grp-pruefen',     v.wirksamkeit || v.cockpit || v.compliance || v.handbuch);
  show('nav-grp-anlass',      v.vorfaelle);
  show('nav-grp-verwaltung',  admin);

  // Zuletzt: Läuft gerade ein Probelauf, bleibt die Leiste auf das Nötige
  // beschränkt – sonst zeigt das Lernvideo Reiter, die niemand im Publikum hat.
  if (typeof probelaufNavFiltern === 'function') probelaufNavFiltern();
}
