/**
 * Reiter „Einstellungen" – Rollen, Rechte und Verfahren
 * =====================================================
 * Pflegt access-config.json: wer Administrator/Prüfer/Geschäftsleitung ist,
 * welche Rolle welchen Reiter sehen darf, Mitbestimmungs-Adressen (KBR/BR),
 * Genehmigungsschwellen, Power-Automate-Umfang und die Mail-Empfänger.
 *
 * Ausgegliedert aus admin.js. Läuft im gemeinsamen globalen Scope –
 * Reihenfolge in index.html: nach admin.js.
 */

let _cfgEdit = null;          // Einstellungen-Entwurf

/* ═══════════════════════════════════════════════════
   Verwaltung: Liste
═══════════════════════════════════════════════════ */

/* ═══════════════════════════════════════════════════
   Einstellungen: zwei Bereiche
   ═══════════════════════════════════════════════════
   Die Reiter-Berechtigungen bekommen einen eigenen Bereich. Als eine Karte
   unter zwölf anderen ging der Überblick verloren, sobald mehr als eine
   Handvoll Personen berechtigt war – und breit genug für eine Matrix war die
   schmale Spalte auch nicht. Der Entwurf (_cfgEdit) überlebt den Wechsel,
   ungespeicherte Änderungen gehen also nicht verloren. */

let _cfgBereich = 'rollen';   // 'rollen' | 'reiter' | 'assets' | 'vorfaelle'
let _cfgTickets = null;       // { tickets, kategorien, arten } – für die Auswahl der Sicherheits-Kategorien

let _cfgBasis = null;         // der Stand, auf dem der Entwurf beruht (für Protokoll und Hinweis „ungespeichert“)
let _cfgStand = '';           // Zeitstempel von access-config.json, als der Entwurf geladen wurde

function renderEinstellungen() {
  _cfgEdit = getAccessConfig();
  _cfgBasis = JSON.parse(JSON.stringify(_cfgEdit));
  _cfgStand = '';
  _rrExtra = [];
  _rrOffen = new Set();
  _rrSuche = '';
  _rrReiterFilter = '';
  _rrGefunden = [];
  _cfgRenderBereich();
  _cfgFrischLaden();
}

/* Die Config der Sitzung stammt vom Start der App. Hat seitdem jemand anders
   gespeichert, beruhte der Entwurf auf einem alten Stand, und „Speichern“ hätte
   dessen Änderungen still überschrieben. Beim Öffnen wird deshalb frisch
   gelesen; vor dem Speichern prüft saveCfg den Zeitstempel. */
async function _cfgFrischLaden() {
  if (typeof spLoadAccessConfigStand !== 'function' || typeof accessConfigNormal !== 'function') return;
  let r;
  try { r = await spLoadAccessConfigStand(); } catch (e) { return; }
  if (!r || !r.daten) return;
  const unberuehrt = _cfgStabil(_cfgEdit) === _cfgStabil(_cfgBasis);
  const vorher = _cfgStabil(_cfgBasis);
  setRuntimeConfig(accessConfigNormal(r.daten));
  const frisch = getAccessConfig();
  if (_cfgStabil(frisch) === vorher) { _cfgStand = r.geaendertAm || ''; return; }
  if (!unberuehrt) {
    // Schon angefangen zu ändern: nichts ersetzen, aber auch nicht blind speichern lassen.
    _cfgStand = 'veraltet';
    toast('Die Einstellungen wurden seit dem Start der App an anderer Stelle geändert. Bitte die Seite neu laden, bevor Sie speichern.', 'error', 12000);
    return;
  }
  _cfgStand = r.geaendertAm || '';
  _cfgEdit = frisch;
  _cfgBasis = JSON.parse(JSON.stringify(frisch));
  if (typeof initRoleNav === 'function') initRoleNav();
  _cfgRenderBereich();
  toast('Die Einstellungen wurden inzwischen an anderer Stelle geändert. Angezeigt ist jetzt der aktuelle Stand.', 'info', 8000);
}

/** Vergleichbare Form eines Objekts: Schlüssel sortiert, damit die Reihenfolge nicht zählt. */
function _cfgStabil(o) {
  const sortiert = (x) => Array.isArray(x) ? x.map(sortiert)
    : (x && typeof x === 'object') ? Object.keys(x).sort().reduce((a, k) => { a[k] = sortiert(x[k]); return a; }, {}) : x;
  return JSON.stringify(sortiert(o));
}

/** Wie viele Änderungen an Rechten noch nicht gespeichert sind – neben dem Knopf. */
function _cfgUngespeichertZeigen() {
  const el = document.getElementById('cfg-ungespeichert');
  if (!el || typeof rechteAenderungen !== 'function') return;
  const n = rechteAenderungen(_cfgBasis, _cfgEdit).length;
  el.textContent = n ? `${n} Änderung${n === 1 ? '' : 'en'} an Rechten noch nicht gespeichert` : '';
}

/** Bereich wechseln – ohne den Entwurf zu verlieren. */
function cfgBereich(name) {
  _cfgBereich = ['reiter', 'assets', 'vorfaelle'].includes(name) ? name : 'rollen';
  _cfgRenderBereich();
}

function _cfgBereichLeiste() {
  const seg = (m, label) => {
    const on = _cfgBereich === m;
    return `<button type="button" onclick="cfgBereich(${jsArg(m)})" style="border:0;padding:8px 18px;font:inherit;font-weight:600;font-size:.85rem;cursor:pointer;background:${on ? 'var(--c-primary)' : 'transparent'};color:${on ? '#fff' : 'var(--c-text)'}">${label}</button>`;
  };
  return `<div style="display:inline-flex;border:1px solid var(--c-border);border-radius:9px;overflow:hidden;margin-bottom:14px">
    ${seg('rollen', 'Rollen &amp; Verfahren')}${seg('reiter', '🔑 Reiter-Berechtigungen')}${seg('assets', '🗂 Assetregister')}${seg('vorfaelle', '🎫 Vorfälle')}</div>`;
}

function _cfgRenderBereich() {
  const v = document.getElementById('view-einstellungen');
  if (!v) return;
  const reiter = _cfgBereich === 'reiter';
  const assets = _cfgBereich === 'assets';
  const vorfaelle = _cfgBereich === 'vorfaelle';
  v.innerHTML = `
    <div style="max-width:${reiter ? '1100px' : (assets || vorfaelle) ? '900px' : '680px'}">
      ${_cfgBereichLeiste()}
      ${reiter ? _reiterBereichHtml() : assets ? _assetsBereichHtml() : vorfaelle ? _vorfaelleBereichHtml() : _rollenBereichHtml()}
      <div style="display:flex;justify-content:flex-end;align-items:center;gap:12px;margin-top:16px">
        <span id="cfg-ungespeichert" class="field-hint" style="color:#b45309;font-weight:600"></span>
        <button class="btn btn-primary" onclick="saveCfg()">Einstellungen speichern</button>
      </div>
    </div>`;
  if (reiter) {
    rrRenderBody(); rrRenderDomaenen(); renderCfgLists(); rrRenderProtokoll(); rrRenderLandkarte();
    rrLandkarteLaden();
    rrVertraulichLaden();
    return;
  }
  if (assets) return;
  if (vorfaelle) { _cfgTicketsLaden(); return; }
  renderCfgLists();
  renderZielgruppenMails();
  renderVertretungen();
  renderRolesList();
  renderUserRolesList();
  loadAdDepartments();
}

function _rollenBereichHtml() {
  return `
      <div class="col-warning" style="display:block">
        Einstellungen liegen in <code>access-config.json</code> in der Dokumentbibliothek.
        <b>Admins</b> verwalten Richtlinien & sehen Compliance, <b>Genehmiger</b> geben frei.
        <b>Rollen/Abteilungen</b> steuern, wer welche zielgruppenspezifische Richtlinie sieht.
      </div>
      ${roleCard('admins', 'Administratoren')}
      ${roleCard('genehmiger', 'Genehmiger (einfache Freigabe, optional)')}
      ${roleCard('pruefer', 'Konformitätsprüfer')}
      ${roleCard('geschaeftsleitung', 'Geschäftsleitung (Freigabe zur Veröffentlichung)')}
      ${roleCard('kiGenehmiger', 'KI-Gremium (KI-Dashboard), leer = Genehmiger-Liste gilt')}
      ${roleCard('ismsVerantwortlich', 'ISMS-Verantwortliche (Empfänger für Änderungsvorschläge)')}
      ${roleCard('vorschlagEmpfaenger', 'Vorschlags-Empfänger (zusätzlich, eigene Adressen)')}
      ${roleCard('govStrukturKoepfe', 'Governance-Struktur: Zeilen &amp; Spalten ändern (Aufbau der Systematik)')}

      <div class="card" style="margin-bottom:14px">
        <div class="card-header"><h2>Verteiler je Zielgruppe (Bekanntgabe)</h2></div>
        <div class="card-body">
          <div class="field-hint" style="margin-bottom:10px">
            Wird ein Regelwerk veröffentlicht, geht die Bekanntgabe an den <b>Verteiler</b> der
            Zielgruppe: eine Mail statt hunderter Einzelnachrichten. Eingetragen wird die
            <b>Adresse einer Verteiler- oder Sicherheitsgruppe</b> (z. B. <code>produktion@dihag.com</code>);
            wer dazugehört, pflegt Exchange. Ohne Verteiler erscheint beim Veröffentlichen ein Hinweis,
            und die Bekanntgabe lässt sich später über <b>„📣 Zielgruppe informieren"</b> nachholen.
          </div>
          <div id="cfg-zielgruppenmails"></div>
          <datalist id="cfg-eigene-gruppen"></datalist>
        </div>
      </div>

      <div class="card" style="margin-bottom:14px">
        <div class="card-header"><h2>Vertretungen (Urlaub, Krankheit)</h2></div>
        <div class="card-body">
          <div class="field-hint" style="margin-bottom:10px">
            Solange der Zeitraum läuft, bekommt die <b>Vertretung alle Mails mit</b> und darf
            entscheiden: prüfen, freigeben, Konzepte annehmen. Die vertretene Person bleibt
            weiterhin zuständig und wird weiter angeschrieben. Im Protokoll steht dann ausdrücklich
            <b>„in Vertretung für …"</b>. Ohne Datum gilt die Vertretung unbefristet; nur
            <b>von</b> heißt „ab dann", nur <b>bis</b> heißt „bis dahin".
          </div>
          <div id="cfg-vertretungen"></div>
          <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
            <input type="email" id="cfg-vertr-person" placeholder="wird vertreten: name@dihag.com"
              style="flex:1;min-width:200px;border:1px solid #d1d5db;border-radius:7px;padding:8px 11px;font-size:.875rem;font-family:inherit"
              onkeydown="if(event.key==='Enter')vertrAdd()">
            <input type="email" id="cfg-vertr-vertreter" placeholder="Vertretung: name@dihag.com"
              style="flex:1;min-width:200px;border:1px solid #d1d5db;border-radius:7px;padding:8px 11px;font-size:.875rem;font-family:inherit"
              onkeydown="if(event.key==='Enter')vertrAdd()">
            <button class="btn btn-outline btn-sm" onclick="vertrAdd()">+ Vertretung</button>
          </div>
        </div>
      </div>

      <div class="card" style="margin-bottom:14px">
        <div class="card-header"><h2>Probelauf (Vorführung &amp; Funktionsprüfung)</h2></div>
        <div class="card-body">
          <div class="field-hint" style="margin-bottom:10px">
            Der Probelauf durchläuft die komplette Kette als <b>echten Vorgang</b>: Es entstehen echte
            Einträge in den Listen, und es gehen echte E-Mails an die hinterlegten Empfänger.
            Alles Angelegte trägt <b>[Probelauf]</b> im Titel und kann anschließend auf einen Klick
            wieder gelöscht werden.<br>
            <b>Admins sind immer freigeschaltet.</b> Hier zusätzliche Personen eintragen.
          </div>
          <div id="cfg-probelaufUser"></div>
          <div style="display:flex;gap:8px;margin-top:10px">
            <input type="email" id="cfg-input-probelaufUser" placeholder="name@dihag.com"
              style="flex:1;border:1px solid #d1d5db;border-radius:7px;padding:8px 11px;font-size:.875rem;font-family:inherit"
              onkeydown="if(event.key==='Enter')cfgAdd('probelaufUser')">
            <button class="btn btn-outline btn-sm" onclick="cfgAdd('probelaufUser')">+ Hinzufügen</button>
          </div>
        </div>
      </div>

      <div class="card" style="margin-bottom:14px">
        <div class="card-header"><h2>Genehmigungsverfahren: Schwellen</h2></div>
        <div class="card-body">
          <div class="field-hint" style="margin-bottom:10px">Ablauf: Entwurf → Konformitätsprüfung → Freigabe → Veröffentlicht.</div>
          <div class="form-grid">
            <div class="form-group"><label>„Konform", wenn …</label>
              <select onchange="_cfgEdit.konformSchwelle=this.value">
                <option value="alle" ${_cfgEdit.konformSchwelle === 'alle' ? 'selected' : ''}>alle Prüfer zustimmen</option>
                <option value="einer" ${_cfgEdit.konformSchwelle === 'einer' ? 'selected' : ''}>ein Prüfer reicht</option>
              </select></div>
            <div class="form-group"><label>Freigabe, wenn …</label>
              <select onchange="_cfgEdit.freigabeSchwelle=this.value">
                <option value="einer" ${_cfgEdit.freigabeSchwelle === 'einer' ? 'selected' : ''}>eine GL-Person reicht</option>
                <option value="alle" ${_cfgEdit.freigabeSchwelle === 'alle' ? 'selected' : ''}>alle GL-Personen</option>
              </select></div>
            <div class="form-group full"><label>Genehmigung über Power Automate</label>
              <select onchange="cfgSetPAScope(this.value)">
                <option value="aus"  ${_cfgEdit.genehmigungPAScope === 'aus' || (!_cfgEdit.genehmigungPAScope && !_cfgEdit.genehmigungPA) ? 'selected' : ''}>Aus: App versendet die Mails (Standard)</option>
                <option value="gl"   ${_cfgEdit.genehmigungPAScope === 'gl' ? 'selected' : ''}>Nur Freigabe (Geschäftsleitung) über Power Automate</option>
                <option value="alle" ${_cfgEdit.genehmigungPAScope === 'alle' || (!_cfgEdit.genehmigungPAScope && _cfgEdit.genehmigungPA) ? 'selected' : ''}>Prüfung + Freigabe über Power Automate</option>
              </select></div>
          </div>
          <div class="field-hint" style="margin-top:10px">Legt fest, welche Etappen per <b>actionable Outlook-Mail</b> (Genehmigen/Ablehnen ohne Portal) über Power Automate laufen. Für die betroffene Etappe schaltet die App ihre eigene Hinweis-Mail ab. <b>Nur Freigabe (GL)</b>: Prüfer/Mitbestimmung bleiben in der App, nur der letzte Schritt läuft über Power Automate.</div>
        </div>
      </div>

      <div class="card" style="margin-bottom:14px">
        <div class="card-header"><h2>Mitbestimmung (KBR / Betriebsräte)</h2></div>
        <div class="card-body">
          <div class="field-hint" style="margin-bottom:10px">
            Mailadressen für die Mitbestimmungsprüfung. Markieren Sie im Regelwerk-Editor den
            <b>Konzernbetriebsrat</b> oder den <b>Betriebsrat eines Werks</b> als betroffen, geht die
            Richtlinie beim Einreichen zur Konformitätsprüfung automatisch (mit Dokument) an die hier
            hinterlegte Adresse. Adressen dürfen auf Gruppengesellschafts-Domains liegen (z. B. ewa-guss.de).
          </div>
          <div class="form-grid">
            <div class="form-group full"><label>Konzernbetriebsrat (KBR)</label>
              <input type="email" value="${esc(_cfgEdit.kbrMail || '')}" oninput="_cfgEdit.kbrMail=this.value.trim()"></div>
          </div>
          <div style="font-weight:600;font-size:.82rem;margin:12px 0 8px">Betriebsräte je Werk</div>
          <div class="form-grid">
            ${(typeof MITBESTIMMUNG_WERKE !== 'undefined' ? MITBESTIMMUNG_WERKE : []).map(code => `
              <div class="form-group"><label>${esc(code)}</label>
                <input type="email" value="${esc((_cfgEdit.brMails || {})[code] || '')}"
                  oninput="mitSetBrMail(${jsArg(code)}, this.value)"></div>`).join('')}
          </div>
          <div class="field-hint" style="margin-top:10px">Leer lassen, wenn (noch) kein Betriebsrat hinterlegt ist. Fehlt eine Adresse für ein betroffenes Werk, erscheint beim Einreichen ein Hinweis.</div>
        </div>
      </div>

      <div class="card" style="margin-bottom:14px">
        <div class="card-header"><h2>C-Level-Bericht (Audit / Management)</h2></div>
        <div class="card-body">
          <div class="field-hint" style="margin-bottom:10px">
            Empfänger für den <b>C-Level-/Management-Bericht</b> aus dem Reiter <b>Audit Report</b>.
            Der Bericht fasst den ISMS-Status (ISO 27001 / NIS2) mit den wesentlichen Kennzahlen und einer
            Normkonformitäts-Prüfung zusammen und wird per Mausklick versendet. Mehrere Adressen mit Komma/Semikolon trennen.
          </div>
          <div class="form-grid">
            <div class="form-group full"><label>Empfänger C-Level-Bericht</label>
              <input type="text" value="${esc(_cfgEdit.clevelMail || '')}" oninput="_cfgEdit.clevelMail=this.value.trim()"
                placeholder="geschaeftsfuehrung@dihag.com, ciso@dihag.com"></div>
          </div>
        </div>
      </div>

      <div class="card" style="margin-bottom:14px">
        <div class="card-header"><h2>Erinnerungen &amp; Eskalation (automatisch)</h2></div>
        <div class="card-body">
          <div class="field-hint" style="margin-bottom:10px">
            Diese Werte steuern den zeitgesteuerten Versand (GitHub-Actions-Cron). Erinnert wird an noch
            offene Prüfer bzw. Geschäftsleitung. <b>Zugangsdaten</b> (Client Secret usw.) bleiben aus
            Sicherheitsgründen in den GitHub-Secrets.
          </div>
          <div class="form-grid">
            <div class="form-group"><label>Erinnerungen aktiv</label>
              <select onchange="_cfgEdit.erinnerungenAktiv=(this.value==='ja')">
                <option value="ja" ${_cfgEdit.erinnerungenAktiv !== false ? 'selected' : ''}>Ja, automatisch senden</option>
                <option value="nein" ${_cfgEdit.erinnerungenAktiv === false ? 'selected' : ''}>Nein, pausiert</option>
              </select>
              <div class="field-hint">Pausiert verschickt der Zeitplan nichts, auch keine Eskalation und keine Wiedervorlage.
                Die Mails im Ablauf (an Prüfer, Betriebsrat und Geschäftsleitung beim Einreichen und Weitergeben) gehen weiter raus.</div></div>
            <div class="form-group"><label>Absender-Postfach</label>
              <input type="email" value="${esc(_cfgEdit.mailSender || '')}" oninput="_cfgEdit.mailSender=this.value" placeholder="postfach@dihag.com">
              <div class="field-hint">Nur Rückfall: Im Betrieb sendet der Cron immer als das Postfach aus dem GitHub-Secret <code>MAIL_SENDER</code>. Ein abweichender Eintrag hier wird ignoriert, sonst könnte, wer diese Einstellungen ändert, als beliebiges Postfach senden.</div></div>
            <div class="form-group"><label>Erste Erinnerung nach (Tagen)</label>
              <input type="number" min="1" value="${esc(_cfgEdit.erinnerungErsteNachTagen || 7)}" onchange="_cfgEdit.erinnerungErsteNachTagen=parseInt(this.value,10)||7"></div>
            <div class="form-group"><label>Danach alle (Tagen)</label>
              <input type="number" min="1" value="${esc(_cfgEdit.erinnerungDannAlleTage || 3)}" onchange="_cfgEdit.erinnerungDannAlleTage=parseInt(this.value,10)||3"></div>
            <div class="form-group"><label>Eskalation ab (Tagen)</label>
              <input type="number" min="1" value="${esc(_cfgEdit.eskalationAbTagen || 14)}" onchange="_cfgEdit.eskalationAbTagen=parseInt(this.value,10)||14"></div>
            <div class="form-group"><label>Eskalations-Mail (Ersatz-Empfänger)</label>
              <input type="email" value="${esc(_cfgEdit.eskalationMail || '')}" oninput="_cfgEdit.eskalationMail=this.value" placeholder="ersatz-pruefer@dihag.com"></div>
          </div>
          <div class="field-hint" style="margin-top:10px">Beispiel mit Standardwerten: erste Erinnerung nach <b>7</b> Tagen, danach alle <b>3</b> Tage; ab <b>14</b> Tagen zusätzlich an die Eskalations-Mail. Das Absender-Postfach muss ein lizenziertes Exchange-Postfach sein und die erlaubte Empfänger-Domain bestimmen.</div>

          <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--c-border)">
            <div style="font-weight:700;font-size:.9rem;margin-bottom:6px">Offene Kenntnisnahmen (Mitarbeitende)</div>
            <div class="field-hint" style="margin-bottom:10px">
              Erinnert die <b>Mitarbeitenden</b> daran, dass ein veröffentlichtes Regelwerk noch zu lesen
              und zu bestätigen ist (samt Wissenstest, falls gefordert). Gezählt wird ab Veröffentlichung;
              jede Person bekommt <b>eine</b> Mail über <b>alle</b> ihre offenen Regelwerke, nicht eine je Regelwerk.
              Betroffen ist nur, wer laut Zielgruppe gemeint ist, und nur solange die Bestätigung fehlt.
            </div>
            <div class="form-grid">
              <div class="form-group"><label>Kenntnisnahme-Erinnerungen</label>
                <select onchange="_cfgEdit.kenntnisErinnerungAktiv=(this.value==='ja')">
                  <option value="ja" ${_cfgEdit.kenntnisErinnerungAktiv !== false ? 'selected' : ''}>Ja, automatisch senden</option>
                  <option value="nein" ${_cfgEdit.kenntnisErinnerungAktiv === false ? 'selected' : ''}>Nein, pausiert</option>
                </select></div>
              <div class="form-group"><label>Erste Erinnerung nach (Tagen)</label>
                <input type="number" min="1" value="${esc(_cfgEdit.kenntnisErsteNachTagen || 7)}" onchange="_cfgEdit.kenntnisErsteNachTagen=parseInt(this.value,10)||7"></div>
              <div class="form-group"><label>Danach alle (Tagen)</label>
                <input type="number" min="1" value="${esc(_cfgEdit.kenntnisDannAlleTage || 7)}" onchange="_cfgEdit.kenntnisDannAlleTage=parseInt(this.value,10)||7"></div>
              <div class="form-group"><label>Eskalation ab (Tagen)</label>
                <input type="number" min="1" value="${esc(_cfgEdit.kenntnisEskalationAbTagen || 21)}" onchange="_cfgEdit.kenntnisEskalationAbTagen=parseInt(this.value,10)||21"></div>
              <div class="form-group full"><label>Eskalation an (leer = Eskalations-Mail oben)</label>
                <input type="email" value="${esc(_cfgEdit.kenntnisEskalationMail || '')}" oninput="_cfgEdit.kenntnisEskalationMail=this.value" placeholder="ims@dihag.com"></div>
            </div>
            <div class="field-hint" style="margin-top:10px">
              Die Eskalation ist eine <b>Sammelmeldung</b> an eine Stelle (nicht an Vorgesetzte): welches Regelwerk
              wie lange offen ist und wer noch fehlt. Voraussetzung ist, dass das Cron-Konto die Mitarbeitenden
              lesen darf (Graph-Anwendungsrecht <code>User.Read.All</code>), sonst überspringt der Lauf diesen Teil
              und schreibt es ins Protokoll.
            </div>
            <div style="font-weight:700;font-size:.9rem;margin:16px 0 6px">Pflichtschulungen (Reiter „Wissen")</div>
            <div class="field-hint" style="margin-bottom:10px">
              Erinnert an <b>Pflichtschulungen</b>, die noch offen sind, und kündigt die <b>Auffrischung</b> an, bevor
              ein Abschluss abläuft. Eine Mail je Person über alle ihre Schulungen; freiwillige Beiträge werden nie angemahnt.
            </div>
            <div class="form-grid">
              <div class="form-group"><label>Schulungs-Erinnerungen</label>
                <select onchange="_cfgEdit.schulungErinnerungAktiv=(this.value==='ja')">
                  <option value="ja" ${_cfgEdit.schulungErinnerungAktiv !== false ? 'selected' : ''}>Ja, automatisch senden</option>
                  <option value="nein" ${_cfgEdit.schulungErinnerungAktiv === false ? 'selected' : ''}>Nein, pausiert</option>
                </select></div>
              <div class="form-group"><label>Offen: erste Erinnerung nach (Tagen)</label>
                <input type="number" min="1" value="${esc(_cfgEdit.schulungErsteNachTagen || 7)}" onchange="_cfgEdit.schulungErsteNachTagen=parseInt(this.value,10)||7"></div>
              <div class="form-group"><label>Danach alle (Tagen)</label>
                <input type="number" min="1" value="${esc(_cfgEdit.schulungDannAlleTage || 14)}" onchange="_cfgEdit.schulungDannAlleTage=parseInt(this.value,10)||14"></div>
              <div class="form-group"><label>Auffrischung ankündigen (Tage vor Ablauf)</label>
                <input type="number" min="1" value="${esc(_cfgEdit.schulungVorlaufTage || 14)}" onchange="_cfgEdit.schulungVorlaufTage=parseInt(this.value,10)||14"></div>
            </div>
          </div>
        </div>
      </div>

      <div class="card" style="margin-bottom:14px">
        <div class="card-header"><h2>Verfügbare Rollen / Abteilungen</h2></div>
        <div class="card-body">
          <div class="field-hint" style="margin-bottom:10px">Stehen als Zielgruppe für Richtlinien und für die Mitarbeiter-Zuordnung zur Verfügung. Am besten identisch zu den Azure-AD-Abteilungen benennen.</div>
          <div id="cfg-roles"></div>
          <div style="display:flex;gap:8px;margin-top:10px">
            <input type="text" id="cfg-input-roles" placeholder="z. B. Produktion"
              style="flex:1;border:1px solid #d1d5db;border-radius:7px;padding:8px 11px;font-size:.875rem;font-family:inherit"
              onkeydown="if(event.key==='Enter')cfgAddRole()">
            <button class="btn btn-outline btn-sm" onclick="cfgAddRole()">+ Rolle</button>
          </div>
        </div>
      </div>

      <div class="card" style="margin-bottom:14px">
        <div class="card-header"><h2>Azure-AD-Abteilungen (automatische Zuordnung)</h2></div>
        <div class="card-body">
          <div class="field-hint" style="margin-bottom:10px">Diese Abteilungen (<code>department</code>) stehen in den AD-Profilen eurer Mitarbeiter. Eine Person gilt <b>automatisch</b> für eine Rolle, wenn ihre Abteilung exakt dem Rollennamen entspricht. Übernimm die passende Abteilung als Rolle.</div>
          <div id="ad-departments"><div class="doc-loading">Lade Mitarbeiter aus Azure-AD …</div></div>
        </div>
      </div>

      <div class="card" style="margin-bottom:14px">
        <div class="card-header"><h2>Mitarbeiter-Rollen (manuell)</h2></div>
        <div class="card-body">
          <div class="field-hint" style="margin-bottom:10px">Optional. Die Abteilung aus dem Azure-AD-Profil greift automatisch. Hier können Sie einzelnen Personen zusätzliche Rollen zuweisen (z. B. wenn die AD-Abteilung abweicht oder fehlt).</div>
          <div id="cfg-userroles"></div>
          <div style="display:flex;gap:8px;margin-top:10px">
            <input type="email" id="cfg-input-ur" placeholder="name@dihag.com"
              style="flex:1;border:1px solid #d1d5db;border-radius:7px;padding:8px 11px;font-size:.875rem;font-family:inherit"
              onkeydown="if(event.key==='Enter')urAddUser()">
            <button class="btn btn-outline btn-sm" onclick="urAddUser()">+ Mitarbeiter</button>
          </div>
        </div>
      </div>`;
}

function cfgAddRoleNamed(i) {
  const name = (AdminState.lastDepts || [])[i];
  if (!name) return;
  if (!_cfgEdit.roles) _cfgEdit.roles = [];
  if (!_cfgEdit.roles.some(r => r.toLowerCase() === name.toLowerCase())) _cfgEdit.roles.push(name);
  renderRolesList();
  renderUserRolesList();
  loadAdDepartments();
  toast('Rolle „' + name + '" hinzugefügt. Noch speichern.', 'success');
}

function roleCard(role, title) {
  return `<div class="card" style="margin-bottom:14px">
    <div class="card-header"><h2>${title}</h2></div>
    <div class="card-body">
      <div id="cfg-${role}"></div>
      <div style="display:flex;gap:8px;margin-top:10px">
        <input type="email" id="cfg-input-${role}" placeholder="name@dihag.com"
          style="flex:1;border:1px solid #d1d5db;border-radius:7px;padding:8px 11px;font-size:.875rem;font-family:inherit"
          onkeydown="if(event.key==='Enter')cfgAdd(${jsArg(role)})">
        <button class="btn btn-outline btn-sm" onclick="cfgAdd(${jsArg(role)})">+ Hinzufügen</button>
      </div>
    </div>
  </div>`;
}

/* ═══════════════════════════════════════════════════
   Reiter-Berechtigungen (Lesen / Schreiben)
   ═══════════════════════════════════════════════════
   Überblick zuerst: eine Zeile je Person oder Gruppe, ein Kürzel je Reiter
   (– / L / S). Ein Klick auf eine Zelle schaltet weiter, ein Klick auf die
   Zeile klappt die ausführliche Ansicht mit Beschriftungen auf.

   Freigaben gehen an eine Person (E-Mail) oder an eine Gruppe – Sicherheits-,
   Verteiler- oder Microsoft-365-Gruppe.
   Gruppen stehen als „gruppe:<Objekt-ID>" in der Liste – die ID und nicht der
   Name, weil eine umbenannte Gruppe sonst still ihre Rechte verlöre. Der Name
   wird nur zur Anzeige unter `gruppenNamen` mitgeführt. */

let _rrExtra = [];             // Träger ohne (noch) ein Recht – bleiben sichtbar
let _rrOffen = new Set();      // ausgeklappte Zeilen
let _rrSuche = '';
let _rrReiterFilter = '';
let _rrPickerOffen = false;

const _rrFeldStil = 'border:1px solid #d1d5db;border-radius:7px;padding:8px 11px;font-size:.875rem;font-family:inherit';

function _reiterBereichHtml() {
  if (typeof GOVERNABLE_TABS === 'undefined') return '';
  return `
    <div class="col-warning" style="display:block">
      <b>Von sich aus sieht jede:r nur „Wissen".</b> Jeder andere Reiter (auch
      <b>„Meine Regelwerke"</b>, Anleitung, Dokumentation, <b>Freigaben</b> und <b>Vorschläge</b>
      (die Rolle als Genehmiger, Prüfer, Geschäftsleitung oder Vorschlags-Empfänger zeigt den Reiter
      nicht mehr von allein) sowie die Links zu KI-Dashboard und ZAPP) wird hier freigegeben: für einzelne Personen, <b>für Gruppen</b> (Sicherheits-, Verteiler-
      und Microsoft-365-Gruppen) und <b>für ganze Gesellschaften</b> (E-Mail-Domäne, 🏭: ein
      Eintrag reicht). <b>Admins</b> haben immer Zugriff, <b>Schreiben</b> schließt <b>Lesen</b> ein
      (nur Lesen = Reiter sichtbar, aber nicht bearbeitbar); bei „Wissen" bedeutet „S" pflegen.
      „Einstellungen" bleibt bewusst Admins vorbehalten.
      ${_rrSharePointHinweis()}
    </div>
    <div class="card" style="margin-bottom:14px">
      <div class="card-header"><h2>📍 Abgleich mit der Prozesslandkarte</h2></div>
      <div class="card-body">
        <div class="field-hint" style="margin-bottom:10px">
          Wer in der Landkarte als verantwortlich, Vertretung oder Prozesseigner steht, soll die Karte
          sehen. Hier steht, wer den Reiter „Prozesse &amp; Landkarte“ schon hat und wer nicht. Freigegeben
          wird nur <b>Lesen</b>, und erst mit „Einstellungen speichern“. Die Spalten zu SharePoint zeigen, ob
          die Person die Ablage der Landkarte und die Prozessmodelle auch lesen darf: Das entscheidet
          SharePoint, nicht das RMS.
        </div>
        <div id="rr-landkarte"><div class="doc-loading">Landkarte wird gelesen …</div></div>
      </div>
    </div>
    <div class="card" style="margin-bottom:14px">
      <div class="card-header"><h2>🚨 Abgleich mit dem Krisenstab</h2></div>
      <div class="card-body">
        <div class="field-hint" style="margin-bottom:10px">
          Wer im Krisenstab eines Werks oder des Konzerns steht, braucht im Ernstfall den Reiter „Notfall &amp; Krisenstab“
          mit Alarmierung, Treffpunkt und Kontakten. Freigegeben wird nur <b>Lesen</b>, und erst mit „Einstellungen speichern“.
        </div>
        <div id="rr-krisenstab"><div class="doc-loading">Krisenstab wird gelesen …</div></div>
      </div>
    </div>
    <div class="card" style="margin-bottom:14px">
      <div class="card-header"><h2>🔒 Vertrauliche Ablage</h2></div>
      <div class="card-body">
        <div class="field-hint" style="margin-bottom:10px">
          Den Ordner der App lesen alle Mitarbeitenden, sonst liefe das RMS für sie nicht. Die Beurteilung der Vorfälle,
          die SoA mit dem Reifegrad und die Kontakte des Krisenstabs gehören nicht dorthin: Die Reiter blenden sie aus,
          die Dateien selbst wären lesbar. Sie ziehen deshalb in einen Unterordner mit eigenen Rechten.
        </div>
        <div id="rr-vertraulich"><div class="doc-loading">Ablage wird geprüft …</div></div>
      </div>
    </div>
    <div class="card" style="margin-bottom:14px">
      <div class="card-header"><h2>Wer darf welchen Reiter?</h2></div>
      <div class="card-body">
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px">
          <input type="search" id="rr-suche" placeholder="🔍 Person oder Gruppe suchen …"
            value="${esc(_rrSuche)}" oninput="rrSuche(this.value)"
            style="flex:1;min-width:220px;${_rrFeldStil}">
          <select class="sort-select" onchange="rrReiterFilter(this.value)" aria-label="Nach Reiter filtern">
            <option value="">Alle Reiter</option>
            ${GOVERNABLE_TABS.map(t => `<option value="${t.view}"${_rrReiterFilter === t.view ? ' selected' : ''}>${esc(t.label)}</option>`).join('')}
          </select>
        </div>
        <div id="rr-body"></div>
        <div id="rr-buendel"></div>
        <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
          <input type="text" id="rr-input-user" list="rr-people" autocomplete="off"
            placeholder="Name oder Adresse, auch mehrere Adressen auf einmal"
            title="Einen Namen aus der Liste wählen oder Adressen einfügen, etwa aus Outlook kopiert (durch Komma oder Semikolon getrennt)"
            onkeydown="if(event.key==='Enter')rrAddUser()" style="flex:1;min-width:200px;${_rrFeldStil}">
          <datalist id="rr-people">${_rrPersonenOptionen()}</datalist>
          <button class="btn btn-outline btn-sm" onclick="rrAddUser()">+ Person</button>
          <button class="btn btn-outline btn-sm" onclick="rrPicker()">👥 + Gruppe</button>
          <button class="btn btn-outline btn-sm" onclick="cfgBereichZuDomaenen()"
            title="Eine ganze Gesellschaft berechtigen (die Sperre steht weiter unten bei der Trennung nach Gesellschaft)">🏭 + Gesellschaft</button>
        </div>
        <div id="rr-picker" style="display:none;margin-top:12px;border:1px solid var(--c-border);border-radius:10px;padding:12px"></div>
        <div class="field-hint" id="rr-gruppen-status" style="margin-top:12px">${_rrGruppenStatus()}</div>
      </div>
    </div>
    <div class="card" style="margin-bottom:14px">
      <div class="card-header"><h2>✎ Schreibrecht je Kette</h2></div>
      <div class="card-body" id="rr-ketten"><div class="doc-loading">Landkarte wird gelesen …</div></div>
    </div>
    <div class="card" style="margin-bottom:14px">
      <div class="card-header"><h2>Änderungen an den Berechtigungen</h2></div>
      <div class="card-body" id="rr-protokoll"></div>
    </div>
    <div class="card" style="margin-bottom:14px">
      <div class="card-header"><h2>Trennung nach Gesellschaft</h2></div>
      <div class="card-body">
        <div class="field-hint" style="margin-bottom:10px">
          Die Freigaben oben <b>geben</b> etwas dazu. Hier wird <b>getrennt</b>: Ist bei einem Reiter
          mindestens eine Gesellschaft angehakt, sehen ihn nur noch Konten aus diesen Domänen,
          auch dann, wenn ihnen der Reiter oben freigegeben wurde. Ohne Haken bleibt der Reiter
          offen für alle. Maßgeblich ist die Domäne des Kontos (Anmeldename und Mailadresse),
          nicht ein gepflegtes Feld: Sie lässt sich nicht vergessen.
          <b>Administratoren sind ausgenommen</b>, sonst käme niemand mehr in die Einstellungen,
          um eine falsch gesetzte Trennung zurückzunehmen.
        </div>
        <div id="rr-domaenen"></div>
      </div>
    </div>

    <div class="card" style="margin-bottom:14px">
      <div class="card-header"><h2>Inhalte nach Gesellschaft trennen</h2></div>
      <div class="card-body">
        <div class="field-hint" style="margin-bottom:10px">
          Die Sperre oben trennt die <b>Reiter</b>. Sie sagt nicht, was jemand dort sieht. Wer das
          Dashboard öffnen darf, sieht bisher die Regelwerke <b>aller</b> Gesellschaften. Mit diesem
          Schalter sieht jede Gesellschaft nur noch, was für <b>ihre Werke</b> gilt, plus alles
          Konzernweite. Dieselbe Trennung greift für die Prozesslandkarten.
          <br><br>Die Brücke ist der <b>Geltungsbereich</b>, den jedes Regelwerk ohnehin trägt,
          deshalb bekommt oben jede Gesellschaft ihre Werke zugeordnet. Ohne zugeordnete Werke
          ändert sich für sie nichts: Sie sieht weiter alles.
          <br><br><b>Ehrlich dazugesagt:</b> Das trennt die <b>Sicht</b>, nicht den Zugriff. Alle
          Regelwerke liegen in einer SharePoint-Liste; wer deren Leserecht hat, käme technisch an
          alles heran. Für eine echte Trennung bräuchte es getrennte Listen oder Sites.
        </div>
        <label class="ack-check" style="font-weight:500">
          <input type="checkbox" id="cfg-trennung" ${_cfgEdit && _cfgEdit.trennungInhalte ? 'checked' : ''}
            onchange="rrTrennungSchalten(this.checked)">
          <span>Jede Gesellschaft sieht nur ihre eigenen Regelwerke und Prozesse</span>
        </label>
        <div id="rr-trennung-status" style="margin-top:10px"></div>
      </div>
    </div>
    ${roleCard('konzernSicht', 'Konzernsicht (sieht alle Gesellschaften)')}`;
}

/** Zur Gesellschafts-Karte springen – dort wird sie angelegt. */
function cfgBereichZuDomaenen() {
  const el = document.getElementById('rr-domaenen');
  if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const inp = document.getElementById('rr-input-domaene');
  if (inp) inp.focus();
}

/** Hinweis, ob gruppenbasierte Freigaben überhaupt greifen können. */
function _rrGruppenStatus() {
  const lesbar = (typeof spGruppenLesbar === 'function') ? spGruppenLesbar() : null;
  const n = ((typeof State !== 'undefined' && State.myGroups) || []).length;
  if (lesbar === false) {
    return '⚠ Die Gruppen-Mitgliedschaften Ihres Kontos konnten nicht gelesen werden. '
      + 'Gruppenbasierte Freigaben greifen dann nicht. Freigaben an einzelne Personen sind davon unberührt.';
  }
  if (lesbar === true) {
    return `Gruppen-Auswertung aktiv: Ihr Konto gehört zu ${n} Gruppe(n) `
      + '(Sicherheits-, Verteiler- und Microsoft-365-Gruppen). Dynamische Verteilerlisten aus '
      + 'Exchange lassen sich nicht berechtigen: Sie existieren nur dort, nicht im Verzeichnis.';
  }
  return '';
}

/* ── Träger, Stufen, Filter (rein rechnend – ohne DOM) ── */

/** Anzeigename einer Gruppe aus dem Entwurf. */
function _rrGruppenName(id) {
  return ((_cfgEdit && _cfgEdit.gruppenNamen) || {})[String(id).toLowerCase()] || id;
}

/** Beschriftung der Gruppenart aus dem Entwurf (unbekannt → schlicht „Gruppe"). */
function _rrGruppenArtLabel(id) {
  const art = ((_cfgEdit && _cfgEdit.gruppenTypen) || {})[String(id).toLowerCase()] || '';
  return (typeof gruppenArtLabel === 'function') ? gruppenArtLabel(art) : 'Gruppe';
}

/** Alle Träger: was in den Listen steht plus frisch Hinzugefügtes. */
function _rrEintraege() {
  const set = new Set(_rrExtra);
  for (const v of Object.values((_cfgEdit && _cfgEdit.reiterRechte) || {})) {
    (v.lesen || []).forEach(x => set.add(String(x).toLowerCase()));
    (v.schreiben || []).forEach(x => set.add(String(x).toLowerCase()));
  }
  const rang = { gesellschaft: 0, gruppe: 1, person: 2 };
  return [...set]
    .map(key => {
      if (typeof istDomaenenEintrag === 'function' && istDomaenenEintrag(key)) {
        const d = domaeneIdVon(key);
        return { key, art: 'gesellschaft', name: gesellschaftLabel(d), domaene: d };
      }
      return (typeof istGruppenEintrag === 'function' && istGruppenEintrag(key))
        ? { key, art: 'gruppe', name: _rrGruppenName(gruppenIdVon(key)) }
        : { key, art: 'person', name: _rrName(key) };
    })
    // Gesellschaften zuerst, dann Gruppen, dann Personen: nach der Zahl der
    // Betroffenen – wer viele betrifft, gehört nach oben.
    .sort((a, b) => (a.art === b.art)
      ? String(a.name).localeCompare(String(b.name), 'de')
      : rang[a.art] - rang[b.art]);
}

/* Schreiben auf manchen Reitern speichert in Dateien im Konfig-Ordner der App-Site.
   Dort prüft SharePoint selbst: Ohne „Bearbeiten“ auf die Datei scheitert das
   Speichern mit 403, auch wenn das RMS „S“ zeigt. Das RMS vergibt dieses Recht nicht. */

/** Die Dateien, die ein Reiter beim Speichern schreibt (leer = keine im Konfig-Ordner). */
function _rrDateien(view) {
  return (typeof spReiterDateien === 'function') ? spReiterDateien(view) : [];
}

/** Satz für den Hinweiskasten: welche Reiter zusätzlich SharePoint-Rechte brauchen. */
function _rrSharePointHinweis() {
  const reiter = (typeof GOVERNABLE_TABS !== 'undefined' ? GOVERNABLE_TABS : [])
    .filter(t => _rrDateien(t.view).length).map(t => t.kurz || t.label);
  if (!reiter.length) return '';
  return `<br><b>* Schreiben braucht zusätzlich SharePoint:</b> ${esc(reiter.join(', '))} speichern in Dateien
      im Ordner der App. Wer dort „S“ bekommt, braucht in SharePoint „Bearbeiten“ auf die Datei des Reiters,
      sonst scheitert das Speichern mit 403. Das RMS vergibt dieses Recht nicht.`;
}

/** Warnung beim Vergeben von „S“, wenn der Reiter in Dateien der App-Site schreibt. */
function _rrSchreibWarnung(view, key) {
  const dateien = _rrDateien(view);
  if (!dateien.length) return '';
  const t = (typeof GOVERNABLE_TABS !== 'undefined' ? GOVERNABLE_TABS : []).find(x => x.view === view);
  const name = t ? (t.kurz || t.label) : view;
  const wer = (typeof istDomaenenEintrag === 'function' && istDomaenenEintrag(key)) ? 'die Gesellschaft'
    : (typeof istGruppenEintrag === 'function' && istGruppenEintrag(key)) ? 'die Gruppe' : 'die Person';
  return `„${name}“ speichert in ${dateien.join(' und ')}. Bitte ${wer} in SharePoint mit „Bearbeiten“ `
    + `auf ${dateien.length > 1 ? 'diese Dateien' : 'diese Datei'} berechtigen, sonst scheitert das Speichern mit 403.`;
}

/** Recht eines Trägers auf einem Reiter: '-' | 'L' | 'S'. */
function _rrStufe(view, key) {
  const e = (((_cfgEdit && _cfgEdit.reiterRechte) || {})[view]) || {};
  const drin = (arr) => (arr || []).some(x => String(x).toLowerCase() === key);
  if (drin(e.schreiben)) return 'S';
  if (drin(e.lesen)) return 'L';
  return '-';
}

/** Suche (Name/E-Mail) und Reiter-Filter anwenden. */
function _rrGefiltert(eintraege, suche, reiter) {
  const q = String(suche || '').toLowerCase().trim();
  return (eintraege || []).filter(e => {
    if (q && !String(e.name).toLowerCase().includes(q) && !String(e.key).toLowerCase().includes(q)) return false;
    if (reiter && _rrStufe(reiter, e.key) === '-') return false;
    return true;
  });
}

/* ── Anzeige ── */

function rrSuche(v) { _rrSuche = v || ''; rrRenderBody(); }
function rrReiterFilter(v) { _rrReiterFilter = v || ''; rrRenderBody(); }
function rrToggleOffen(key) {
  if (_rrOffen.has(key)) _rrOffen.delete(key); else _rrOffen.add(key);
  rrRenderBody();
}

function rrRenderBody() {
  const host = document.getElementById('rr-body');
  if (!host) return;
  const alle = _rrEintraege();
  if (!alle.length) {
    host.innerHTML = '<div class="field-hint">Noch niemand zusätzlich berechtigt. Unten eine Person '
      + 'oder eine Gruppe hinzufügen, dann in der Zeile die Reiter freigeben.</div>';
    return;
  }
  const zeilen = _rrGefiltert(alle, _rrSuche, _rrReiterFilter);
  const kopf = `<tr style="text-align:left;color:var(--c-muted);font-size:.75rem">
      <th style="padding:6px 8px;position:sticky;left:0;background:var(--c-bg);min-width:230px">Person / Gruppe</th>
      ${GOVERNABLE_TABS.map(t => {
        const dateien = _rrDateien(t.view);
        const titel = dateien.length ? `${t.label}. Schreiben braucht zusätzlich „Bearbeiten“ in SharePoint auf ${dateien.join(', ')}` : t.label;
        return `<th title="${esc(titel)}" style="padding:6px 4px;text-align:center;font-weight:600">${esc(t.kurz || t.label)}${dateien.length ? '*' : ''}</th>`;
      }).join('')}
      <th style="width:38px"></th></tr>`;

  const zelle = (t, e) => {
    const st = _rrStufe(t.view, e.key);
    const farbe = st === 'S' ? 'background:var(--c-primary);color:#fff'
      : st === 'L' ? 'background:#e3edf7;color:var(--c-primary)'
      : 'color:var(--c-muted)';
    const titel = `${e.name} · ${t.label}: ${st === 'S' ? 'Schreiben' : st === 'L' ? 'Lesen' : 'kein Zugriff'} (klicken zum Weiterschalten)`;
    return `<td style="padding:3px 4px;text-align:center">
      <button type="button" onclick="rrCycle(${jsArg(t.view)},${jsArg(e.key)})" title="${esc(titel)}"
        style="border:1px solid var(--c-border);border-radius:6px;width:30px;height:26px;cursor:pointer;font:inherit;font-size:.75rem;font-weight:700;${farbe}">${st === '-' ? '–' : st}</button></td>`;
  };

  const detail = (e) => `<tr><td colspan="${GOVERNABLE_TABS.length + 2}" style="padding:0 8px 12px">
      <div style="border:1px solid var(--c-border);border-radius:10px;padding:10px 12px;background:var(--c-bg-soft,transparent)">
        <table style="border-collapse:collapse;font-size:.83rem;width:100%">
          <thead><tr style="text-align:left;color:var(--c-muted)">
            <th style="padding:3px 8px">Reiter</th>
            <th style="padding:3px 8px;text-align:center;width:90px">Lesen</th>
            <th style="padding:3px 8px;text-align:center;width:90px">Schreiben</th></tr></thead>
          <tbody>${GOVERNABLE_TABS.map(t => {
            const st = _rrStufe(t.view, e.key);
            return `<tr>
              <td style="padding:3px 8px">${esc(t.label)}${_rrDateien(t.view).length ? `<span class="field-hint" title="${esc('Schreiben braucht zusätzlich „Bearbeiten“ in SharePoint auf ' + _rrDateien(t.view).join(', '))}"> *</span>` : ''}</td>
              <td style="padding:3px 8px;text-align:center"><input type="checkbox" ${st !== '-' ? 'checked' : ''} onchange="rrToggle(${jsArg(t.view)},'lesen',${jsArg(e.key)},this.checked)"></td>
              <td style="padding:3px 8px;text-align:center"><input type="checkbox" ${st === 'S' ? 'checked' : ''} onchange="rrToggle(${jsArg(t.view)},'schreiben',${jsArg(e.key)},this.checked)"></td>
            </tr>`;
          }).join('')}</tbody>
        </table>
        ${_rrVorbilder(e.key).length ? `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:10px">
          <label class="field-hint" for="rr-wie-${esc(e.key)}" style="margin:0">Rechte übernehmen von</label>
          <select id="rr-wie-${esc(e.key)}" class="sort-select" onchange="rrRechteUebernehmen(${jsArg(e.key)}, this.value)">
            <option value="">bitte wählen …</option>
            ${_rrVorbilder(e.key).map(v => `<option value="${esc(v.key)}">${esc(v.name)} (${v.anzahl} Reiter)</option>`).join('')}
          </select>
          <span class="field-hint">setzt alle Reiter dieser Zeile genau so wie beim Vorbild</span>
        </div>` : ''}
      </div></td></tr>`;

  const koerper = zeilen.map(e => {
    const offen = _rrOffen.has(e.key);
    const anzahl = GOVERNABLE_TABS.filter(t => _rrStufe(t.view, e.key) !== '-').length;
    const hinweis = e.art === 'person' ? _rrKontoHinweis(e.key) : '';
    const zusatz = e.art === 'gruppe'
      ? `<span class="field-hint" style="font-weight:400"> · ${esc(_rrGruppenArtLabel(gruppenIdVon(e.key)))}</span>`
      : e.art === 'gesellschaft'
      ? `<span class="field-hint" style="font-weight:400"> · alle @${esc(e.domaene)}</span>`
      : (e.name !== e.key ? `<span class="field-hint" style="font-weight:400"> · ${esc(e.key)}</span>` : '')
        + (_rrInLandkarte(e.key) ? '<span class="field-hint" style="font-weight:400" title="Steht in der Prozesslandkarte"> · 📍 Landkarte</span>' : '')
        + (hinweis ? `<br><span style="font-size:.75rem;color:#b45309;font-weight:600">⚠ ${esc(hinweis)}</span>` : '');
    return `<tr>
        <td style="padding:5px 8px;position:sticky;left:0;background:var(--c-bg)">
          <div style="display:flex;align-items:center;gap:6px">
            <button type="button" onclick="rrToggleOffen(${jsArg(e.key)})" aria-expanded="${offen}"
              title="Einzelne Reiter mit Beschriftung anzeigen"
              style="border:0;background:none;cursor:pointer;font:inherit;color:var(--c-muted);padding:0 2px">${offen ? '▾' : '▸'}</button>
            <span>${e.art === 'gesellschaft' ? '🏭' : e.art === 'gruppe' ? '👥' : '👤'}</span>
            <span style="min-width:0;overflow-wrap:anywhere"><b>${esc(e.name)}</b>${zusatz}
              <span class="field-hint" style="font-weight:400"> · ${anzahl} Reiter</span></span>
          </div></td>
        ${GOVERNABLE_TABS.map(t => zelle(t, e)).join('')}
        <td style="padding:5px 4px;text-align:right">
          <button class="btn btn-ghost btn-sm" onclick="rrRemove(${jsArg(e.key)})" title="Alle Reiter-Rechte dieses Eintrags entfernen">✕</button></td>
      </tr>${offen ? detail(e) : ''}`;
  }).join('');

  const personen = alle.filter(e => e.art === 'person').length;
  const gesellschaften = alle.filter(e => e.art === 'gesellschaft').length;
  const gruppen = alle.length - personen - gesellschaften;
  const freigaben = alle.reduce((n, e) => n + GOVERNABLE_TABS.filter(t => _rrStufe(t.view, e.key) !== '-').length, 0);
  const mitHinweis = alle.filter(e => e.art === 'person' && _rrKontoHinweis(e.key)).length;
  const kopfzeile = `<div class="field-hint" style="margin-bottom:8px">
      ${personen} Person(en), ${gruppen} Gruppe(n), ${gesellschaften} Gesellschaft(en) · ${freigaben} Freigabe(n)
      ${mitHinweis ? ` · <b style="color:#b45309" title="Konto deaktiviert, nicht gefunden, Gast, Admin ohnehin berechtigt oder Ablage nicht lesbar: in der Zeile steht, was es ist">⚠ ${mitHinweis} zum Aufräumen</b>` : ''}
      ${zeilen.length !== alle.length ? ` · <b>${zeilen.length}</b> passen zum Filter` : ''}
      · <b>L</b> = Lesen, <b>S</b> = Schreiben${GOVERNABLE_TABS.some(t => _rrDateien(t.view).length) ? ' · <b>*</b> = Schreiben braucht zusätzlich SharePoint-Rechte' : ''}</div>`;

  host.innerHTML = kopfzeile + (zeilen.length
    ? `<div style="overflow-x:auto"><table style="border-collapse:collapse;width:100%;font-size:.83rem">
         <thead>${kopf}</thead><tbody>${koerper}</tbody></table></div>`
    : '<div class="field-hint">Keine Treffer für Suche/Filter.</div>');
  _cfgUngespeichertZeigen();
}

/* ── Ändern ── */

/** Stufe setzen; 'S' schließt 'L' ein. Der Eintrag bleibt sichtbar, auch wenn nichts mehr gesetzt ist. */
function _rrSetzen(view, key, stufe, still) {
  const vorher = _rrStufe(view, key);
  if (!_cfgEdit.reiterRechte) _cfgEdit.reiterRechte = {};
  const e = _cfgEdit.reiterRechte[view] = _cfgEdit.reiterRechte[view] || { lesen: [], schreiben: [] };
  const ohne = (arr) => (arr || []).filter(x => String(x).toLowerCase() !== key);
  e.lesen = ohne(e.lesen);
  e.schreiben = ohne(e.schreiben);
  if (stufe === 'L') e.lesen.push(key);
  if (stufe === 'S') { e.schreiben.push(key); e.lesen.push(key); }
  if (!_rrExtra.includes(key)) _rrExtra.push(key);
  if (still) return;   // Sammeländerungen zeichnen einmal am Ende
  rrRenderBody();
  rrRenderLandkarte();
  const warnung = (stufe === 'S' && vorher !== 'S') ? _rrSchreibWarnung(view, key) : '';
  if (warnung && typeof toast === 'function') toast(warnung, 'info', 9000);
}

/** Zelle weiterschalten: kein Zugriff → Lesen → Schreiben → kein Zugriff. */
function rrCycle(view, key) {
  const jetzt = _rrStufe(view, key);
  _rrSetzen(view, key, jetzt === '-' ? 'L' : jetzt === 'L' ? 'S' : '-');
}

function rrToggle(view, kind, key, on) {
  const jetzt = _rrStufe(view, key);
  let neu;
  if (kind === 'schreiben') neu = on ? 'S' : (jetzt === 'S' ? 'L' : jetzt);
  else neu = on ? (jetzt === 'S' ? 'S' : 'L') : '-';
  _rrSetzen(view, key, neu);
}

function rrRemove(key) {
  const lc = String(key).toLowerCase();
  _rrExtra = _rrExtra.filter(x => x !== lc);
  _rrOffen.delete(lc);
  for (const v of Object.values(_cfgEdit.reiterRechte || {})) {
    if (Array.isArray(v.lesen))     v.lesen     = v.lesen.filter(x => String(x).toLowerCase() !== lc);
    if (Array.isArray(v.schreiben)) v.schreiben = v.schreiben.filter(x => String(x).toLowerCase() !== lc);
  }
  if (typeof istGruppenEintrag === 'function' && istGruppenEintrag(lc)) {
    const gid = gruppenIdVon(lc);
    if (_cfgEdit.gruppenNamen) delete _cfgEdit.gruppenNamen[gid];
    if (_cfgEdit.gruppenTypen) delete _cfgEdit.gruppenTypen[gid];
  }
  rrRenderBody();
  rrRenderLandkarte();
}

/* ── Gesellschaften: Träger von Rechten und Sperre je Reiter ──
   Die DIHAG-Gruppe sind mehrere Gesellschaften mit eigenen Mail-Domänen. Wer
   eine ganze Gesellschaft berechtigen wollte, musste bisher jede Person
   einzeln eintragen – und bei jedem Eintritt daran denken. */

let _rrGefunden = [];   // beim Verzeichnis-Scan gefundene Domänen (Vorschläge)

/** Alle Domänen, die hier eine Rolle spielen: gepflegte, berechtigte, gesperrte, die eigene. */
function _rrDomaenen() {
  const set = new Set();
  const nimm = (d) => { const n = (typeof domaeneNormal === 'function') ? domaeneNormal(d) : String(d || '').toLowerCase(); if (n) set.add(n); };
  Object.keys((_cfgEdit && _cfgEdit.gesellschaften) || {}).forEach(nimm);
  _rrEintraege().forEach(e => { if (e.art === 'gesellschaft') nimm(domaeneIdVon(e.key)); });
  for (const v of Object.values((_cfgEdit && _cfgEdit.reiterRechte) || {})) (v.domaenen || []).forEach(nimm);
  if (typeof meineDomaene === 'function') nimm(meineDomaene());
  return [...set].sort();
}

/** Gesperrte Domänen eines Reiters aus dem Entwurf ([] = offen für alle). */
function _rrSperre(view) {
  const e = (((_cfgEdit && _cfgEdit.reiterRechte) || {})[view]) || {};
  return Array.isArray(e.domaenen) ? e.domaenen.map(d => domaeneNormal(d)).filter(Boolean) : [];
}

function rrSperreToggle(view, dom, an) {
  if (!_cfgEdit.reiterRechte) _cfgEdit.reiterRechte = {};
  const e = _cfgEdit.reiterRechte[view] = _cfgEdit.reiterRechte[view] || { lesen: [], schreiben: [] };
  const d = domaeneNormal(dom);
  const ohne = (Array.isArray(e.domaenen) ? e.domaenen : []).map(x => domaeneNormal(x)).filter(x => x && x !== d);
  e.domaenen = an ? ohne.concat(d) : ohne;
  rrRenderDomaenen();
}

/** Anzeigename einer Gesellschaft im Entwurf ändern. */
function rrGesellschaftName(dom, name) {
  if (!_cfgEdit.gesellschaften) _cfgEdit.gesellschaften = {};
  const d = domaeneNormal(dom);
  const werke = gesellschaftDatenEntwurf(d).werke;   // die Zuordnung darf ein Tippfehler nicht kosten
  const n = String(name || '').trim();
  if (n || werke.length) _cfgEdit.gesellschaften[d] = { name: n || d, werke };
  else delete _cfgEdit.gesellschaften[d];
  rrRenderDomaenen();
}

/** Die Trennung der Inhalte ein- oder ausschalten. */
function rrTrennungSchalten(an) {
  _cfgEdit.trennungInhalte = !!an;
  rrRenderDomaenen();
}

/**
 * Was der Schalter gerade bewirkt – in Klartext, bevor gespeichert wird.
 * Ein Schalter, dessen Wirkung man erst nach dem Speichern sieht, ist eine
 * Falle: Hier steht vorher, wer danach was sieht.
 */
function rrTrennungStatusHtml() {
  const an = !!(_cfgEdit && _cfgEdit.trennungInhalte);
  if (!an) return '<div class="field-hint">Aus: Alle sehen alle Regelwerke und Landkarten (wie bisher).</div>';
  const doms = _rrDomaenen();
  const mitWerken = doms.filter(d => (gesellschaftDatenEntwurf(d).werke || []).length);
  const ohne = doms.filter(d => !(gesellschaftDatenEntwurf(d).werke || []).length);
  const konzern = (_cfgEdit.konzernSicht || []).length;
  const zeilen = [];
  zeilen.push(mitWerken.length
    ? `<b>${mitWerken.length}</b> Gesellschaft(en) sind auf ihre Werke beschränkt: `
      + mitWerken.map(d => `${esc(gesellschaftDatenEntwurf(d).name)} (${esc(gesellschaftDatenEntwurf(d).werke.join(', '))})`).join(' · ')
    : '<b>Noch keine Gesellschaft hat Werke</b>, der Schalter bewirkt damit nichts. Oben in der Tabelle zuordnen.');
  if (ohne.length) zeilen.push(`Ohne zugeordnete Werke und deshalb unverändert: ${
    ohne.map(d => esc(gesellschaftDatenEntwurf(d).name)).join(' · ')}`);
  zeilen.push(konzern
    ? `<b>${konzern}</b> Person(en) mit Konzernsicht sehen weiterhin alles.`
    : '<b>Niemand hat Konzernsicht.</b> Damit sieht auch die Konzern-Governance nur noch ihre eigene '
      + 'Gesellschaft. Wer über alle Gesellschaften hinweg arbeitet, gehört unten eingetragen.');
  return `<div class="col-warning" style="display:block">${zeilen.join('<br>')}</div>`;
}

/** Eine Gesellschaft aus dem Entwurf lesen – beide gespeicherten Formen. */
function gesellschaftDatenEntwurf(dom) {
  const d = domaeneNormal(dom);
  const roh = ((_cfgEdit && _cfgEdit.gesellschaften) || {})[d];
  if (typeof roh === 'string') return { name: roh || d, werke: [] };
  if (roh && typeof roh === 'object' && !Array.isArray(roh)) {
    return { name: String(roh.name || d), werke: Array.isArray(roh.werke) ? roh.werke.map(String) : [] };
  }
  return { name: d, werke: [] };
}

/** Ein Werk einer Gesellschaft zuordnen oder wegnehmen. */
function rrWerkToggle(dom, werk, an) {
  const d = domaeneNormal(dom);
  const cur = gesellschaftDatenEntwurf(d);
  const werke = cur.werke.filter(w => w !== werk);
  if (an) werke.push(werk);
  if (!_cfgEdit.gesellschaften) _cfgEdit.gesellschaften = {};
  _cfgEdit.gesellschaften[d] = { name: cur.name, werke };
  rrRenderDomaenen();
}

/** Eine Gesellschaft aus der Pflege nehmen – Sperren und Freigaben gehen mit. */
function rrGesellschaftEntfernen(dom) {
  const d = domaeneNormal(dom);
  if (_cfgEdit.gesellschaften) delete _cfgEdit.gesellschaften[d];
  for (const v of Object.values(_cfgEdit.reiterRechte || {})) {
    if (Array.isArray(v.domaenen)) v.domaenen = v.domaenen.filter(x => domaeneNormal(x) !== d);
  }
  rrRemove(RECHT_DOMAENE + d);   // rendert die Matrix gleich mit neu
  rrRenderDomaenen();
}

/** Eine Gesellschaft als Träger von Rechten aufnehmen. */
function rrAddDomaene(vorgabe) {
  const inp = document.getElementById('rr-input-domaene');
  const roh = (vorgabe !== undefined && vorgabe !== null) ? vorgabe : ((inp && inp.value) || '');
  const d = domaeneNormal(roh);
  if (!/^[^@\s]+\.[^@\s]+$/.test(d)) { toast('Bitte eine Domäne angeben, z. B. dihag.com.', 'error'); return; }
  const key = RECHT_DOMAENE + d;
  if (!_cfgEdit.gesellschaften) _cfgEdit.gesellschaften = {};
  if (!_cfgEdit.gesellschaften[d]) {
    _cfgEdit.gesellschaften[d] = { name: d.split('.')[0].replace(/^./, c => c.toUpperCase()), werke: [] };
  }
  if (inp) inp.value = '';
  _rrGefunden = _rrGefunden.filter(g => g.domaene !== d);
  if (_rrEintraege().some(e => e.key === key)) { rrRenderDomaenen(); toast('Diese Gesellschaft steht schon in der Liste.', 'error'); return; }
  _rrExtra.push(key);
  _rrOffen.add(key);          // gleich aufgeklappt: die Reiter müssen ja noch gewählt werden
  rrRenderBody();
  rrRenderDomaenen();
}

/**
 * Welche Domänen gibt es im Mandanten? Gezählt wird über die ohnehin geladene
 * Mitarbeiterliste – dafür braucht es keine zusätzliche Berechtigung. Gefundene
 * werden vorgeschlagen, nicht eingetragen: Nicht jede Domäne im Verzeichnis ist
 * eine Gesellschaft.
 */
async function rrDomaenenScan() {
  const host = document.getElementById('rr-domaenen-scan');
  if (host) host.innerHTML = '<span class="field-hint">Verzeichnis wird gelesen …</span>';
  try {
    const leute = (typeof spGetMembers === 'function') ? await spGetMembers() : [];
    const zaehler = {};
    leute.forEach(p => {
      const d = domaeneVon(p.mail || p.upn);
      if (d) zaehler[d] = (zaehler[d] || 0) + 1;
    });
    const schon = new Set(_rrDomaenen());
    _rrGefunden = Object.entries(zaehler)
      .map(([domaene, anzahl]) => ({ domaene, anzahl }))
      .filter(g => !schon.has(g.domaene))
      .sort((a, b) => b.anzahl - a.anzahl);
    rrRenderDomaenen();
    if (!_rrGefunden.length) toast('Keine weiteren Domänen gefunden.', 'success');
  } catch (e) {
    if (host) host.innerHTML = `<span class="field-hint">Verzeichnis nicht lesbar: ${esc(e.message)}. Domäne bitte von Hand eintragen.</span>`;
  }
}

/** Die Tabelle „welcher Reiter für welche Gesellschaft" plus die Pflege der Namen. */
function rrRenderDomaenen() {
  const status = document.getElementById('rr-trennung-status');
  if (status) status.innerHTML = rrTrennungStatusHtml();
  const host = document.getElementById('rr-domaenen');
  if (!host || typeof GOVERNABLE_TABS === 'undefined') return;
  const doms = _rrDomaenen();
  const eigen = (typeof meineDomaene === 'function') ? meineDomaene() : '';

  const vorschlaege = _rrGefunden.length
    ? `<div class="field-hint" style="margin-top:10px">Im Verzeichnis gefunden, zum Übernehmen anklicken:
        ${_rrGefunden.slice(0, 12).map(g => `<button type="button" class="btn btn-ghost btn-sm"
          onclick="rrAddDomaene(${jsArg(g.domaene)})">${esc(g.domaene)} <span style="opacity:.6">· ${g.anzahl}</span></button>`).join(' ')}</div>`
    : '';

  const werkzeug = `<div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
      <input type="text" id="rr-input-domaene" placeholder="gienanth.de"
        onkeydown="if(event.key==='Enter')rrAddDomaene()" style="flex:1;min-width:200px;${_rrFeldStil}">
      <button class="btn btn-outline btn-sm" onclick="rrAddDomaene()">+ Gesellschaft</button>
      <button class="btn btn-outline btn-sm" onclick="rrDomaenenScan()"
        title="Zählt die Domänen der Mitarbeiterliste, ohne zusätzliche Berechtigung">🔍 Im Verzeichnis suchen</button>
    </div>
    <div id="rr-domaenen-scan"></div>${vorschlaege}`;

  if (!doms.length) {
    host.innerHTML = '<div class="field-hint">Noch keine Gesellschaft gepflegt. Unten eine Domäne '
      + 'eintragen. Solange keine da ist, bleibt jeder Reiter offen für alle.</div>' + werkzeug;
    return;
  }

  const standorte = (typeof STANDORTE !== 'undefined') ? STANDORTE : [];
  const werkeZellen = (d) => {
    const gesetzt = gesellschaftDatenEntwurf(d).werke;
    return standorte.map(w => {
      const an = gesetzt.includes(w);
      return `<button type="button" onclick="rrWerkToggle(${jsArg(d)},${jsArg(w)},${!an})"
        title="${esc(w)} ${an ? 'wieder wegnehmen' : 'dieser Gesellschaft zuordnen'}"
        style="border:1px solid var(--c-border);border-radius:6px;padding:2px 7px;margin:1px;cursor:pointer;
               font:inherit;font-size:.74rem;font-weight:700;${an
                 ? 'background:var(--c-primary);color:#fff' : 'background:transparent;color:var(--c-muted)'}">${esc(w)}</button>`;
    }).join('');
  };

  const namen = `<table style="border-collapse:collapse;width:100%;font-size:.83rem;margin-bottom:14px">
      <thead><tr style="text-align:left;color:var(--c-muted);font-size:.75rem">
        <th style="padding:6px 8px">Domäne</th><th style="padding:6px 8px">Gesellschaft</th>
        <th style="padding:6px 8px">Werke (Geltungsbereich)</th><th style="width:38px"></th></tr></thead>
      <tbody>${doms.map(d => `<tr>
        <td style="padding:4px 8px;vertical-align:top"><code>@${esc(d)}</code>${d === eigen
          ? ' <span class="ic-tag" title="So sind Sie gerade angemeldet">Ihre</span>' : ''}</td>
        <td style="padding:4px 8px;vertical-align:top;min-width:150px"><input type="text" value="${esc(gesellschaftDatenEntwurf(d).name)}"
          placeholder="${esc(d)}" onchange="rrGesellschaftName(${jsArg(d)},this.value)"
          style="width:100%;${_rrFeldStil}"></td>
        <td style="padding:4px 8px;vertical-align:top">${werkeZellen(d)}</td>
        <td style="padding:4px 4px;text-align:right;vertical-align:top"><button class="btn btn-ghost btn-sm"
          onclick="rrGesellschaftEntfernen(${jsArg(d)})" title="Gesellschaft entfernen, ihre Freigaben und Sperren gehen mit">✕</button></td>
      </tr>`).join('')}</tbody></table>`;

  const kopf = `<tr style="text-align:left;color:var(--c-muted);font-size:.75rem">
      <th style="padding:6px 8px;min-width:200px">Reiter</th>
      ${doms.map(d => `<th title="@${esc(d)}" style="padding:6px 4px;text-align:center;font-weight:600">${
        esc((typeof gesellschaftLabel === 'function') ? gesellschaftLabel(d) : d)}</th>`).join('')}
      <th style="padding:6px 8px;font-weight:400">Wirkung</th></tr>`;

  const zeilen = GOVERNABLE_TABS.map(t => {
    const gesperrt = _rrSperre(t.view);
    return `<tr>
      <td style="padding:4px 8px">${esc(t.label)}</td>
      ${doms.map(d => `<td style="padding:4px;text-align:center">
        <input type="checkbox" ${gesperrt.includes(d) ? 'checked' : ''}
          title="${esc(t.label)} für ${esc((typeof gesellschaftLabel === 'function') ? gesellschaftLabel(d) : d)}"
          onchange="rrSperreToggle(${jsArg(t.view)},${jsArg(d)},this.checked)"></td>`).join('')}
      <td style="padding:4px 8px" class="field-hint">${gesperrt.length
        ? 'nur ' + esc(gesperrt.map(d => (typeof gesellschaftLabel === 'function') ? gesellschaftLabel(d) : d).join(', '))
        : 'offen für alle'}</td></tr>`;
  }).join('');

  const wieviele = GOVERNABLE_TABS.filter(t => _rrSperre(t.view).length).length;
  host.innerHTML = namen
    + `<div style="overflow-x:auto"><table style="border-collapse:collapse;width:100%;font-size:.83rem">
         <thead>${kopf}</thead><tbody>${zeilen}</tbody></table></div>`
    + `<div class="field-hint" style="margin-top:8px">${wieviele
        ? `<b>${wieviele}</b> Reiter sind auf bestimmte Gesellschaften beschränkt.`
        : 'Kein Reiter ist beschränkt, alles ist offen für alle.'}</div>`
    + werkzeug;
}

/**
 * Adressen aus einer Eingabe lesen: eine oder mehrere, auch so, wie Outlook sie
 * kopiert („Name <a@b.de>; …“). Ohne Adresse zählt ein Name aus der
 * Mitarbeiterliste (die Auswahl unter dem Feld).
 */
function rrAdressenAus(text, leute) {
  const roh = String(text || '');
  const adressen = (roh.match(/[^\s<>;,()"']+@[^\s<>;,()"']+\.[^\s<>;,()"']+/g) || []).map(a => a.toLowerCase());
  if (adressen.length) return [...new Set(adressen)];
  const t = roh.trim().toLowerCase();
  const p = t ? (leute || []).find(m => String(m.name || '').toLowerCase() === t) : null;
  return p ? [String(p.upn || p.mail).toLowerCase()] : [];
}

function rrAddUser() {
  const inp = document.getElementById('rr-input-user');
  const adressen = rrAdressenAus(inp && inp.value, _rrLeute);
  if (!adressen.length) { toast('Bitte eine Adresse eingeben oder einen Namen aus der Liste wählen.', 'error'); return; }
  const schon = new Set(_rrEintraege().map(e => e.key));
  const neu = adressen.filter(a => !schon.has(a));
  if (!neu.length) { toast(adressen.length > 1 ? 'Alle stehen schon in der Liste.' : 'Bereits vorhanden.', 'error'); return; }
  neu.forEach(a => _rrExtra.push(a));
  if (neu.length === 1) _rrOffen.add(neu[0]);   // gleich aufgeklappt: die Rechte müssen ja noch gesetzt werden
  inp.value = '';
  rrRenderBody();
  rrKontenLaden();
  if (neu.length > 1) toast(`${neu.length} Personen hinzugefügt. In der Zeile die Reiter freigeben oder „Rechte übernehmen von“ nutzen.`, 'success', 7000);
}

/* ═══════════════════════════════════════════════════
   Namen, Konten, Landkarte und Protokoll
   ═══════════════════════════════════════════════════
   Die Matrix zeigte nur Adressen. Ob ein Konto noch aktiv ist, ob jemand Gast
   ist oder die Ablage gar nicht lesen kann, stand nirgends. Das wird jetzt
   einmal je Öffnen nachgeschlagen (ein Graph-Aufruf für bis zu 20 Konten). */

let _rrLeute = [];      // Mitarbeiterliste (für Namen und die Auswahl)
let _rrKonten = {};     // Adresse → { gefunden, id, name, aktiv, gast }
let _rrLese = {};       // Adresse → { ablage, modelle } aus spLeserechtePruefen
let _rrLk = null;       // { personen, funktionen } aus landkartePersonen, oder { fehler }
let _rrKontenLauf = null;
let _rrGruppenGeprueft = '';
let _rrGruppenVon = {}; // Adresse → [Gruppen-Kennung] aus der Matrix, in denen die Person Mitglied ist (null = nicht prüfbar)

/** Recht einer Person auf einem Reiter im Entwurf, mit den Gruppen, in denen sie Mitglied ist. */
function _rrHat(view, key) {
  const g = _rrGruppenVon[String(key || '').toLowerCase()];
  return personHatReiter(view, key, _cfgEdit, Array.isArray(g) ? g : []);
}

/** Gruppen der Matrix (Entra-Kennungen). */
function _rrMatrixGruppen() {
  return _rrEintraege().filter(e => e.art === 'gruppe').map(e => String(gruppenIdVon(e.key) || '').toLowerCase()).filter(Boolean);
}

/** Anzeigename einer Person: Mitarbeiterliste, sonst Verzeichnis, sonst die Adresse. */
function _rrName(key) {
  const k = String(key || '').toLowerCase();
  const p = (_rrLeute || []).find(m => String(m.upn || '').toLowerCase() === k || String(m.mail || '').toLowerCase() === k);
  if (p && p.name) return p.name;
  const v = _rrKonten[k];
  return (v && v.gefunden && v.name) ? v.name : k;
}

/** Name für das Protokoll: Personen, Gruppen und Gesellschaften lesbar. */
function _rrNameVon(key) {
  const k = String(key || '').toLowerCase();
  if (typeof istGruppenEintrag === 'function' && istGruppenEintrag(k)) return 'Gruppe ' + _rrGruppenName(gruppenIdVon(k));
  if (typeof istDomaenenEintrag === 'function' && istDomaenenEintrag(k)) return 'Gesellschaft ' + gesellschaftLabel(domaeneIdVon(k));
  return _rrName(k);
}

/** Auswahl unter dem Personenfeld: Name und Abteilung, Wert ist die Adresse. */
function _rrPersonenOptionen() {
  return (_rrLeute || []).slice(0, 2000).map(p => `<option value="${esc(String(p.upn || p.mail || '').toLowerCase())}">${esc(p.name || '')}${p.department ? ' · ' + esc(p.department) : ''}</option>`).join('');
}

function _rrInLandkarte(key) {
  return !!(_rrLk && Array.isArray(_rrLk.personen) && _rrLk.personen.some(p => p.key === key));
}

/** Was an diesem Eintrag nicht stimmt ('' = nichts). */
function _rrKontoHinweis(key) {
  const k = String(key || '').toLowerCase();
  if (_has(_cfgEdit && _cfgEdit.admins, k)) return 'Admin: sieht ohnehin alles, der Eintrag ist überflüssig';
  const v = _rrKonten[k];
  if (v && v.gefunden === false) return 'Konto im Verzeichnis nicht gefunden';
  if (v && v.aktiv === false) return 'Konto deaktiviert';
  if (v && v.gast) return 'Gastkonto: Gäste sehen im RMS nur „Wissen“';
  const l = _rrLese[k];
  if (l && l.ablage && l.ablage.ja === false) return 'darf die Ablage des RMS in SharePoint nicht lesen, sieht deshalb nichts';
  return '';
}

/** Andere Personen und Gruppen mit Rechten, als Vorbild für „Rechte übernehmen von“. */
function _rrVorbilder(key) {
  return _rrEintraege().filter(e => e.key !== key)
    .map(e => ({ key: e.key, name: e.name, anzahl: GOVERNABLE_TABS.filter(t => _rrStufe(t.view, e.key) !== '-').length }))
    .filter(v => v.anzahl > 0);
}

/** Alle Reiter einer Zeile so setzen wie beim Vorbild. */
function rrRechteUebernehmen(ziel, quelle) {
  if (!quelle || quelle === ziel) return;
  let schreiben = false;
  for (const t of GOVERNABLE_TABS) {
    const st = _rrStufe(t.view, quelle);
    if (st === 'S' && _rrDateien(t.view).length && _rrStufe(t.view, ziel) !== 'S') schreiben = true;
    _rrSetzen(t.view, ziel, st, true);
  }
  rrRenderBody();
  rrRenderLandkarte();
  toast(`Rechte von ${_rrNameVon(quelle)} übernommen. Mit „Einstellungen speichern“ wird es wirksam.`
    + (schreiben ? ' Für Reiter mit * braucht Schreiben zusätzlich „Bearbeiten“ in SharePoint.' : ''), 'success', 8000);
}

/** Namen, Konten und Leserechte nachschlagen, für Matrix und Abgleich. */
function rrKontenLaden() {
  if (_rrKontenLauf) return _rrKontenLauf;
  _rrKontenLauf = (async () => {
    try {
      if (!_rrLeute.length && typeof spGetMembers === 'function') {
        try { _rrLeute = (await spGetMembers()) || []; } catch (e) { _rrLeute = []; }
        const dl = document.getElementById('rr-people');
        if (dl) dl.innerHTML = _rrPersonenOptionen();
      }
      const keys = new Set(_rrEintraege().filter(e => e.art === 'person').map(e => e.key));
      ((_rrLk && _rrLk.personen) || []).forEach(p => keys.add(p.key));
      ((_rrLk && _rrLk.krisenstab) || []).forEach(p => keys.add(p.key));
      const fehlt = [...keys].filter(k => !_rrKonten[k]);
      if (fehlt.length && typeof spKontenNachschlagen === 'function') {
        try { Object.assign(_rrKonten, await spKontenNachschlagen(fehlt)); } catch (e) { console.warn('[rechte] Konten nicht nachschlagbar:', e.message); }
      }
      // Wer über eine Gruppe der Matrix berechtigt ist, fehlt in keinem Abgleich.
      const gIds = _rrMatrixGruppen();
      if (gIds.slice().sort().join() !== _rrGruppenGeprueft) { _rrGruppenVon = {}; _rrGruppenGeprueft = gIds.slice().sort().join(); }
      const ohneG = [...keys].filter(k => _rrKonten[k] && _rrKonten[k].id && !(k in _rrGruppenVon));
      if (gIds.length && ohneG.length && typeof spGruppenMitglieder === 'function') {
        const konten = {}; ohneG.forEach(k => { konten[k] = _rrKonten[k]; });
        for (let i = 0; i < gIds.length; i += 20) {
          try {
            const teil = await spGruppenMitglieder(konten, gIds.slice(i, i + 20));
            for (const [k, ids] of Object.entries(teil)) {
              if (ids === null) { if (!(k in _rrGruppenVon)) _rrGruppenVon[k] = null; continue; }
              _rrGruppenVon[k] = (Array.isArray(_rrGruppenVon[k]) ? _rrGruppenVon[k] : []).concat(ids);
            }
          } catch (e) { console.warn('[rechte] Gruppen nicht prüfbar:', e.message); }
        }
      }
      rrRenderBody();
      rrRenderLandkarte();
      const offen = {};
      for (const k of keys) if (_rrKonten[k] && _rrKonten[k].id && !_rrLese[k]) offen[k] = _rrKonten[k];
      if (Object.keys(offen).length && typeof spLeserechtePruefen === 'function') {
        try { Object.assign(_rrLese, await spLeserechtePruefen(offen)); } catch (e) { console.warn('[rechte] Leserechte nicht prüfbar:', e.message); }
        rrRenderBody();
        rrRenderLandkarte();
      }
    } finally { _rrKontenLauf = null; }
  })();
  return _rrKontenLauf;
}

/** Die Landkarte frisch lesen: Sie ist der Maßstab, nicht der Stand der Sitzung. */
async function rrLandkarteLaden() {
  try {
    const g = (typeof spLoadLandkarte === 'function') ? await spLoadLandkarte() : null;
    _rrLkRoh = (g && g.daten) || { karten: {} };
    _rrLk = landkartePersonen(g && g.daten);
  } catch (e) {
    _rrLk = { fehler: e.message, personen: [], funktionen: [], krisenstab: [] };
  }
  rrRenderLandkarte();
  rrRenderBody();
  await rrKontenLaden();
}

/** Wer aus der Landkarte den Reiter noch nicht hat und ihn bekommen kann. */
function _rrLkFehlend() {
  if (!_rrLk || !Array.isArray(_rrLk.personen)) return [];
  return _rrLk.personen.map(p => p.key).filter(k => {
    if (_rrHat('prozesse', k)) return false;
    const v = _rrKonten[k];
    return !(v && (v.gefunden === false || v.aktiv === false || v.gast));
  });
}

/** Wer Lesen über den Abgleich bekam, aber nicht mehr in der Landkarte steht. */
function _rrLkUeberzaehlig() {
  if (!_rrLk || _rrLk.fehler) return [];
  const drin = new Set((_rrLk.personen || []).map(p => p.key));
  return [...new Set(((_cfgEdit && _cfgEdit.landkarteZugriff) || []).map(x => String(x).toLowerCase()))]
    .filter(k => !drin.has(k) && _rrStufe('prozesse', k) === 'L');
}

/** Rollen einer Person in der Landkarte als kurzer Text. */
function _rrLkRollenText(rollen) {
  const nach = {};
  for (const r of (rollen || [])) (nach[r.label] = nach[r.label] || []).push(r.kachel);
  return Object.entries(nach).map(([label, kacheln]) => {
    const u = [...new Set(kacheln)];
    return `${label} ${u.slice(0, 3).join(', ')}${u.length > 3 ? ` und ${u.length - 3} weitere` : ''}`;
  }).join('; ');
}

/** Ein Urteil aus spLeserechtePruefen als Zeichen. */
function _rrLeseZeichen(u, was) {
  if (u === undefined) return '<span class="field-hint" title="wird geprüft">…</span>';
  if (!u || u.ja === null) {
    const warum = u && u.ueber ? `Nicht sicher: ${u.ueber}. SharePoint-Gruppen einer Site kann das RMS nicht lesen.` : `${was}: nicht prüfbar`;
    return `<span title="${esc(warum)}" style="color:var(--c-muted);font-weight:700">?</span>`;
  }
  return u.ja
    ? `<span title="${esc(was + ' lesbar' + (u.ueber ? ', ' + u.ueber : ''))}" style="color:#15803d;font-weight:700">✓</span>`
    : `<span title="${esc(was + ': kein Leserecht gefunden')}" style="color:#b91c1c;font-weight:700">✗</span>`;
}

/** Die Karten neben dem Abgleich hängen an denselben Daten: mit ihm neu zeichnen. */
function _rrNebenkarten() {
  rrRenderKrisenstab(); rrRenderBuendel(); rrRenderVertraulich(); rrRenderKetten();
}

function rrRenderLandkarte() {
  _rrNebenkarten();
  const host = document.getElementById('rr-landkarte');
  if (!host || !_rrLk) return;
  if (_rrLk.fehler) { host.innerHTML = `<div class="field-hint">Landkarte nicht lesbar: ${esc(_rrLk.fehler)}</div>`; return; }
  const personen = _rrLk.personen || [];
  if (!personen.length) { host.innerHTML = '<div class="field-hint">In der Landkarte ist noch niemand eingetragen.</div>'; return; }
  const fehlend = _rrLkFehlend();
  const stufeText = { admin: 'Admin', S: '✓ Schreiben', L: '✓ Lesen' };
  const zeilen = personen.map(p => {
    const st = _rrHat('prozesse', p.key);
    const v = _rrKonten[p.key];
    const konto = v && v.gefunden === false ? 'Konto nicht gefunden' : v && v.aktiv === false ? 'Konto deaktiviert'
      : v && v.gast ? 'Gast: sieht im RMS nur „Wissen“' : '';
    const recht = st ? `<span style="color:#15803d;font-weight:600">${stufeText[st]}</span>`
      : konto ? `<span style="color:#b45309;font-weight:600">${esc(konto)}</span>`
      : '<span style="color:#b91c1c;font-weight:600">fehlt</span>';
    const l = _rrLese[p.key];
    const ohneKonto = v && !v.id;
    return `<tr>
      <td style="padding:5px 8px"><b>${esc(_rrName(p.key))}</b>${_rrName(p.key) !== p.key ? `<br><span class="field-hint">${esc(p.key)}</span>` : ''}</td>
      <td style="padding:5px 8px;font-size:.8rem">${esc(_rrLkRollenText(p.rollen))}</td>
      <td style="padding:5px 8px;white-space:nowrap">${recht}</td>
      <td style="padding:5px 8px;text-align:center">${ohneKonto ? '–' : _rrLeseZeichen(l ? l.ablage : undefined, 'Ablage der Landkarte')}</td>
      <td style="padding:5px 8px;text-align:center">${ohneKonto ? '–' : _rrLeseZeichen(l ? l.modelle : undefined, 'Prozessmodelle (ISMS)')}</td>
    </tr>`;
  }).join('');
  const funktionen = [...new Map((_rrLk.funktionen || []).map(f => [f.text.toLowerCase() + '|' + f.kachel, f])).values()];
  const ueber = _rrLkUeberzaehlig();
  const modelleFehlen = personen.filter(p => _rrLese[p.key] && _rrLese[p.key].modelle && _rrLese[p.key].modelle.ja !== true).length;
  // Gäste, deaktivierte und unbekannte Konten sehen den Reiter nicht, lassen sich aber auch nicht freigeben.
  const sehen = personen.filter(p => _rrHat('prozesse', p.key)).length;
  const ohneMoeglichkeit = personen.length - sehen - fehlend.length;
  host.innerHTML = `
    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:10px">
      <span><b>${personen.length}</b> Person(en) in der Landkarte · <b>${sehen}</b> sehen den Reiter
        ${fehlend.length ? ` · <b style="color:#b91c1c">${fehlend.length} noch nicht</b>` : ''}
        ${ohneMoeglichkeit ? ` · <b style="color:#b45309">${ohneMoeglichkeit} mit Konto, das das RMS nicht freigeben kann</b>` : ''}</span>
      ${fehlend.length ? `<button class="btn btn-primary btn-sm" onclick="rrLandkarteFreigeben()">Den ${fehlend.length} fehlenden Lesen geben</button>` : ''}
    </div>
    <div style="overflow-x:auto"><table style="border-collapse:collapse;width:100%;font-size:.83rem">
      <thead><tr style="text-align:left;color:var(--c-muted);font-size:.75rem">
        <th style="padding:6px 8px">Person</th><th style="padding:6px 8px">in der Landkarte</th>
        <th style="padding:6px 8px">Reiter „Prozesse“</th>
        <th style="padding:6px 8px;text-align:center" title="SharePoint: Ordner der App auf sites/IT, dort liegt die Landkarte">Ablage</th>
        <th style="padding:6px 8px;text-align:center" title="SharePoint: Ordner „Prozesse“ der ISMS-Bibliothek">Modelle</th></tr></thead>
      <tbody>${zeilen}</tbody></table></div>
    ${modelleFehlen ? `<div class="field-hint" style="margin-top:8px">Die Modelle liegen in der ISMS-Ablage. Wer dort kein Leserecht hat,
      sieht Landkarte und Ketten, aber die BPMN-Modelle nicht. Das Leserecht vergeben die Besitzer der ISMS-Site, nicht das RMS.</div>` : ''}
    ${funktionen.length ? `<div class="field-hint" style="margin-top:8px">Als Funktion statt als Person eingetragen: ${
      funktionen.map(f => `„${esc(f.text)}“ (${esc(f.kachel)})`).join(', ')}. Eine Funktion bekommt keinen Zugriff, die Personen dahinter
      werden einzeln oder als Gruppe freigegeben.</div>` : ''}
    ${ueber.length ? `<div class="col-warning" style="display:block;margin-top:10px">Stehen nicht mehr in der Landkarte, haben aber
      Lesen über den Abgleich: ${ueber.map(k => `<b>${esc(_rrName(k))}</b> <button class="btn btn-ghost btn-sm" onclick="rrLandkarteEntziehen(${jsArg(k)})">Lesen entziehen</button>`).join(' · ')}</div>` : ''}`;
  _cfgUngespeichertZeigen();
}

/** Allen aus der Landkarte, denen der Reiter fehlt, Lesen geben (nur im Entwurf). */
function rrLandkarteFreigeben() {
  const keys = _rrLkFehlend();
  if (!keys.length) return;
  keys.forEach(k => _rrSetzen('prozesse', k, 'L', true));
  _cfgEdit.landkarteZugriff = [...new Set([...((_cfgEdit.landkarteZugriff) || []).map(x => String(x).toLowerCase()), ...keys])];
  rrRenderBody();
  rrRenderLandkarte();
  toast(`${keys.length} Person(en) bekommen „Prozesse & Landkarte“ zum Lesen. Wirksam wird es mit „Einstellungen speichern“.`, 'success', 8000);
}

/** Lesen wieder entziehen, wenn jemand nicht mehr in der Landkarte steht. */
function rrLandkarteEntziehen(key) {
  const k = String(key || '').toLowerCase();
  _rrSetzen('prozesse', k, '-', true);
  _cfgEdit.landkarteZugriff = ((_cfgEdit.landkarteZugriff) || []).filter(x => String(x).toLowerCase() !== k);
  rrRenderBody();
  rrRenderLandkarte();
}

/* ── Abgleich mit dem Krisenstab ──
   Wer im Krisenstab steht, braucht im Ernstfall den Reiter „Notfall & Krisenstab“:
   Alarmierung, Treffpunkt, Kontakte. Am 13.12.2026 hatte ihn von neun Mitgliedern
   des Konzern-Krisenstabs nur eines. Freigegeben wird auch hier nur Lesen. */

function _rrKsFehlend() {
  if (!_rrLk || !Array.isArray(_rrLk.krisenstab)) return [];
  return _rrLk.krisenstab.map(p => p.key).filter(k => {
    if (_rrHat('notfall', k)) return false;
    const v = _rrKonten[k];
    return !(v && (v.gefunden === false || v.aktiv === false || v.gast));
  });
}

function _rrKsUeberzaehlig() {
  if (!_rrLk || _rrLk.fehler) return [];
  const drin = new Set((_rrLk.krisenstab || []).map(p => p.key));
  return [...new Set(((_cfgEdit && _cfgEdit.krisenstabZugriff) || []).map(x => String(x).toLowerCase()))]
    .filter(k => !drin.has(k) && _rrStufe('notfall', k) === 'L');
}

function rrRenderKrisenstab() {
  const host = document.getElementById('rr-krisenstab');
  if (!host || !_rrLk) return;
  if (_rrLk.fehler) { host.innerHTML = `<div class="field-hint">Landkarte nicht lesbar: ${esc(_rrLk.fehler)}</div>`; return; }
  const personen = _rrLk.krisenstab || [];
  if (!personen.length) {
    host.innerHTML = '<div class="field-hint">Im Krisenstab ist noch niemand mit Adresse eingetragen (Reiter „Notfall &amp; Krisenstab“, je Werk).</div>';
    return;
  }
  const fehlend = _rrKsFehlend();
  const vt = typeof istVertraulichAktiv === 'function' && istVertraulichAktiv();
  const stufeText = { admin: 'Admin', S: '✓ Schreiben', L: '✓ Lesen' };
  const zeilen = personen.map(p => {
    const st = _rrHat('notfall', p.key);
    const v = _rrKonten[p.key];
    const konto = v && v.gefunden === false ? 'Konto nicht gefunden' : v && v.aktiv === false ? 'Konto deaktiviert'
      : v && v.gast ? 'Gast: sieht den Notfall-Reiter nicht' : '';
    const recht = st ? `<span style="color:#15803d;font-weight:600">${stufeText[st]}</span>`
      : konto ? `<span style="color:#b45309;font-weight:600">${esc(konto)}</span>`
      : '<span style="color:#b91c1c;font-weight:600">fehlt</span>';
    const l = _rrLese[p.key];
    const ohneKonto = v && !v.id;
    return `<tr>
      <td style="padding:5px 8px"><b>${esc(_rrName(p.key))}</b></td>
      <td style="padding:5px 8px;font-size:.8rem">${esc([...new Set(p.rollen.map(r => r.kachel))].join('; '))}</td>
      <td style="padding:5px 8px;white-space:nowrap">${recht}</td>
      <td style="padding:5px 8px;text-align:center">${ohneKonto ? '–' : _rrLeseZeichen(l ? l.ablage : undefined, 'Ablage des RMS')}</td>
      ${vt ? `<td style="padding:5px 8px;text-align:center">${ohneKonto ? '–' : _rrLeseZeichen(l ? l.vertraulich : undefined, 'Vertrauliche Ablage')}</td>` : ''}
    </tr>`;
  }).join('');
  const sehen = personen.filter(p => _rrHat('notfall', p.key)).length;
  const ohneMoeglichkeit = personen.length - sehen - fehlend.length;
  const ueber = _rrKsUeberzaehlig();
  host.innerHTML = `
    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:10px">
      <span><b>${personen.length}</b> Person(en) im Krisenstab · <b>${sehen}</b> sehen den Reiter
        ${fehlend.length ? ` · <b style="color:#b91c1c">${fehlend.length} noch nicht</b>` : ''}
        ${ohneMoeglichkeit ? ` · <b style="color:#b45309">${ohneMoeglichkeit} mit Konto, das das RMS nicht freigeben kann</b>` : ''}</span>
      ${fehlend.length ? `<button class="btn btn-primary btn-sm" onclick="rrKrisenstabFreigeben()">Den ${fehlend.length} fehlenden Lesen geben</button>` : ''}
    </div>
    <div style="overflow-x:auto"><table style="border-collapse:collapse;width:100%;font-size:.83rem">
      <thead><tr style="text-align:left;color:var(--c-muted);font-size:.75rem">
        <th style="padding:6px 8px">Person</th><th style="padding:6px 8px">im Krisenstab</th>
        <th style="padding:6px 8px">Reiter „Notfall“</th>
        <th style="padding:6px 8px;text-align:center" title="SharePoint: Ordner der App auf sites/IT">Ablage</th>
        ${vt ? '<th style="padding:6px 8px;text-align:center" title="SharePoint: Unterordner Vertraulich, dort liegen die Kontakte des Krisenstabs">Vertraulich</th>' : ''}</tr></thead>
      <tbody>${zeilen}</tbody></table></div>
    ${ueber.length ? `<div class="col-warning" style="display:block;margin-top:10px">Stehen nicht mehr im Krisenstab, haben aber
      Lesen über den Abgleich: ${ueber.map(k => `<b>${esc(_rrName(k))}</b> <button class="btn btn-ghost btn-sm" onclick="rrKrisenstabEntziehen(${jsArg(k)})">Lesen entziehen</button>`).join(' · ')}</div>` : ''}`;
}

function rrKrisenstabFreigeben() {
  const keys = _rrKsFehlend();
  if (!keys.length) return;
  keys.forEach(k => _rrSetzen('notfall', k, 'L', true));
  _cfgEdit.krisenstabZugriff = [...new Set([...((_cfgEdit.krisenstabZugriff) || []).map(x => String(x).toLowerCase()), ...keys])];
  rrRenderBody();
  rrRenderLandkarte();
  toast(`${keys.length} Person(en) bekommen „Notfall & Krisenstab“ zum Lesen. Wirksam wird es mit „Einstellungen speichern“.`, 'success', 8000);
}

function rrKrisenstabEntziehen(key) {
  const k = String(key || '').toLowerCase();
  _rrSetzen('notfall', k, '-', true);
  _cfgEdit.krisenstabZugriff = ((_cfgEdit.krisenstabZugriff) || []).filter(x => String(x).toLowerCase() !== k);
  rrRenderBody();
  rrRenderLandkarte();
}

/* ── Vertrauliche Ablage ── */

let _rrVt = null;   // Ergebnis von spVertraulichStatus, oder { fehler }

async function rrVertraulichLaden() {
  try { _rrVt = (typeof spVertraulichStatus === 'function') ? await spVertraulichStatus() : null; }
  catch (e) { _rrVt = { fehler: e.message }; }
  rrRenderVertraulich();
}

/** Wer die vertrauliche Ablage lesen muss: alle mit einem der Reiter, deren Daten dort liegen. */
function _rrVtBrauchen() {
  const reiter = (typeof VERTRAULICH_REITER !== 'undefined') ? VERTRAULICH_REITER : [];
  const out = [];
  // Alle bekannten Personen: eigene Einträge, Landkarte, Krisenstab. Wer nur über eine Gruppe
  // berechtigt ist, zählt so ebenfalls (soweit die Mitgliedschaft geprüft ist).
  const keys = new Set(_rrEintraege().filter(e => e.art === 'person').map(e => e.key));
  (((_rrLk && _rrLk.personen) || []).concat((_rrLk && _rrLk.krisenstab) || [])).forEach(p => keys.add(p.key));
  for (const key of [...keys].sort((a, b) => _rrName(a).localeCompare(_rrName(b), 'de'))) {
    if (_has(_cfgEdit && _cfgEdit.admins, key)) continue;
    const welche = reiter.filter(v => _rrHat(v, key));
    if (welche.length) out.push({ key, reiter: welche });
  }
  const gruppen = _rrEintraege().filter(e => e.art !== 'person' && reiter.some(v => _rrStufe(v, e.key) !== '-'));
  return { personen: out, gruppen };
}

function rrRenderVertraulich() {
  const host = document.getElementById('rr-vertraulich');
  if (!host) return;
  const aktiv = typeof istVertraulichAktiv === 'function' && istVertraulichAktiv();
  const st = _rrVt;
  if (!st) { host.innerHTML = '<div class="doc-loading">Ablage wird geprüft …</div>'; return; }
  if (st.fehler) { host.innerHTML = `<div class="field-hint">Nicht prüfbar: ${esc(st.fehler)}</div>`; return; }
  const ordner = `${SP.configFolder}/${SP.vertraulichOrdner}`;
  const schritte = [
    [st.ordner, `Ordner „${ordner}“ angelegt`],
    [st.ordner && st.geschuetzt === true, st.geschuetzt === false
      ? `Rechte vom Konfig-Ordner getrennt (noch nicht: lesbar für ${st.offenFuer.join(', ')})` : 'Rechte vom Konfig-Ordner getrennt'],
    [aktiv && !st.alt.some(d => VERTRAULICH_DATEIEN.includes(d)) && st.neu.includes(SP.krisenstabDatei), 'Dateien umgezogen, Krisenstab aus der Landkarte herausgelöst'],
    [aktiv, 'In Betrieb: Das RMS liest und schreibt nur noch dort'],
  ];
  const b = _rrVtBrauchen();
  const vtZeichen = (k) => {
    const v = _rrKonten[k];
    if (v && !v.id) return '–';
    const l = _rrLese[k];
    return _rrLeseZeichen(l ? l.vertraulich : undefined, 'Vertrauliche Ablage');
  };
  const reiterName = (v) => { const t = GOVERNABLE_TABS.find(x => x.view === v); return t ? (t.kurz || t.label) : v; };
  const ohne = b.personen.filter(p => { const l = _rrLese[p.key]; return l && l.vertraulich && l.vertraulich.ja === false; });
  const unveraendert = _cfgStabil(_cfgBasis) === _cfgStabil(_cfgEdit);
  const umzugMoeglich = st.ordner && st.geschuetzt === true && !aktiv;
  host.innerHTML = `
    <ol style="margin:0 0 10px 18px;padding:0;font-size:.85rem">${schritte.map(([ok, text]) =>
      `<li style="margin:2px 0">${ok ? '<span style="color:#15803d;font-weight:700">✓</span>' : '<span style="color:var(--c-muted);font-weight:700">○</span>'} ${esc(text)}</li>`).join('')}</ol>
    ${st.alt.length ? `<div class="field-hint" style="margin-bottom:8px">Noch im offenen Konfig-Ordner: ${esc(st.alt.join(', '))}${aktiv ? '. Diese Dateien sollten nach dem Umzug dort nicht mehr liegen.' : ''}</div>` : ''}
    ${umzugMoeglich ? `<div style="margin:8px 0 12px">
      <button class="btn btn-primary btn-sm" onclick="rrVertraulichUmziehen()" ${unveraendert ? '' : 'disabled title="Erst die übrigen Änderungen speichern"'}>Dateien umziehen und einschalten</button>
      <span class="field-hint" style="margin-left:6px">Verschiebt ${esc(VERTRAULICH_DATEIEN.join(', '))} samt früherer Fassungen, legt krisenstab.json an und speichert die Landkarte ohne Krisenstab.</span></div>` : ''}
    <div class="field-hint" style="margin-bottom:6px"><b>${b.personen.length}</b> Person(en) lesen Reiter mit Daten aus dieser Ablage
      (${esc((typeof VERTRAULICH_REITER !== 'undefined' ? VERTRAULICH_REITER : []).map(reiterName).join(', '))}) und brauchen dort Leserecht.
      ${ohne.length ? `<b style="color:#b91c1c">${ohne.length} davon fehlt es.</b>` : ''}</div>
    <div style="overflow-x:auto"><table style="border-collapse:collapse;width:100%;font-size:.83rem">
      <thead><tr style="text-align:left;color:var(--c-muted);font-size:.75rem">
        <th style="padding:6px 8px">Person</th><th style="padding:6px 8px">Reiter</th>
        <th style="padding:6px 8px;text-align:center">Vertraulich lesbar</th></tr></thead>
      <tbody>${b.personen.map(p => `<tr>
        <td style="padding:5px 8px"><b>${esc(_rrName(p.key))}</b></td>
        <td style="padding:5px 8px;font-size:.8rem">${esc(p.reiter.map(reiterName).join(', '))}</td>
        <td style="padding:5px 8px;text-align:center">${st.ordner ? vtZeichen(p.key) : '–'}</td></tr>`).join('')}</tbody></table></div>
    ${b.gruppen.length ? `<div class="field-hint" style="margin-top:8px">Dazu Gruppen und Gesellschaften mit diesen Reitern:
      ${b.gruppen.map(g => esc(g.name)).join(', ')}. Ihre Mitglieder brauchen das Leserecht ebenso.</div>` : ''}
    <div class="field-hint" style="margin-top:8px">Das Leserecht auf den Ordner vergibt SharePoint, am einfachsten über eine
      Entra-Gruppe, in der diese Personen stehen. Admins des RMS brauchen dort „Bearbeiten“.</div>`;
}

async function rrVertraulichUmziehen() {
  if (typeof isCurrentUserAdmin === 'function' && !isCurrentUserAdmin()) return;
  if (_cfgStabil(_cfgBasis) !== _cfgStabil(_cfgEdit)) { toast('Bitte zuerst die übrigen Änderungen speichern.', 'error'); return; }
  const ok = (typeof uiConfirm === 'function')
    ? await uiConfirm(`${VERTRAULICH_DATEIEN.join(', ')} werden in den Ordner „${SP.vertraulichOrdner}“ verschoben, der Krisenstab kommt nach krisenstab.json, `
      + 'und die Landkarte wird ohne ihn gespeichert. Wer die Ablage nicht lesen darf, sieht danach Vorfälle, SoA, Reifegrad und Krisenstab nicht mehr.\n\n'
      + 'Wer das RMS gerade offen hat, wird beim nächsten Speichern dieser Daten um Neuladen gebeten.',
      { title: 'Vertrauliche Ablage einschalten', okLabel: 'Umziehen' })
    : confirm('Dateien in die vertrauliche Ablage umziehen?');
  if (!ok) return;
  try {
    const r = await spVertraulichUmziehen();
    _cfgEdit.vertraulichAktiv = true;
    await saveCfg();
    if (!istVertraulichAktiv()) throw new Error('Der Schalter wurde nicht gespeichert. Die Dateien liegen schon im neuen Ordner: bitte die Einstellungen neu laden und erneut speichern.');
    // Landkarte ohne Krisenstab schreiben (Laden mischt ihn aus krisenstab.json ein, Speichern trennt ihn ab).
    const g = await spLoadLandkarte();
    if (g && g.daten) {
      const stand = await spSaveLandkarte(g.daten);
      if (typeof _lkGeladen !== 'undefined') _lkGeladen = false;   // die offene Karte liest beim nächsten Öffnen neu
      console.info('[vertraulich] Landkarte ohne Krisenstab gespeichert', stand);
    }
    toast(`Umgezogen: ${r.verschoben.length ? r.verschoben.join(', ') : 'keine Datei mehr im alten Ordner'}, Krisenstab von ${r.krisenstab} Karte(n). Die vertrauliche Ablage ist in Betrieb.`, 'success', 12000);
  } catch (e) {
    toast('Umzug nicht abgeschlossen: ' + e.message, 'error', 15000);
  }
  await rrVertraulichLaden();
}

/* ── Gleiche Bündel ── */

function _rrBuendel() {
  if (typeof rechteBuendel !== 'function') return [];
  const personen = _rrEintraege().filter(e => e.art === 'person' && !_has(_cfgEdit && _cfgEdit.admins, e.key)).map(e => e.key);
  return rechteBuendel((_cfgEdit && _cfgEdit.reiterRechte) || {}, GOVERNABLE_TABS.map(t => t.view), personen, 3);
}

function rrRenderBuendel() {
  const host = document.getElementById('rr-buendel');
  if (!host) return;
  const liste = _rrBuendel();
  if (!liste.length) { host.innerHTML = ''; return; }
  const gruppen = _rrEintraege().filter(e => e.art === 'gruppe');
  const reiterName = (v) => { const t = GOVERNABLE_TABS.find(x => x.view === v); return t ? (t.kurz || t.label) : v; };
  host.innerHTML = liste.slice(0, 3).map((b, i) => `
    <div class="col-warning" style="display:block;margin-top:10px">
      <b>${b.personen.length} Personen haben genau dieselben ${Object.keys(b.reiter).length} Reiter:</b>
      ${esc(b.personen.map(_rrName).join(', '))}.
      ${b.obermengen.length ? `Dieselben und weitere haben ${esc(b.obermengen.map(_rrName).join(', '))}.` : ''}
      <div class="field-hint" style="margin:4px 0">${esc(Object.entries(b.reiter).map(([v, s]) => `${reiterName(v)} ${s === 'S' ? '(S)' : ''}`.trim()).join(', '))}</div>
      Mit einer Entra-Gruppe wären es eine Zeile statt ${b.personen.length + b.obermengen.length}.
      ${gruppen.length ? `<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-top:6px">
        <select class="sort-select" id="rr-buendel-gruppe-${i}" aria-label="Gruppe für das Bündel">
          ${gruppen.map(g => `<option value="${esc(g.key)}">${esc(g.name)}</option>`).join('')}</select>
        <button class="btn btn-outline btn-sm" onclick="rrBuendelUebertragen(${i})">Auf diese Gruppe übertragen</button>
        <span class="field-hint">Übertragen wird nur für Personen, die sicher Mitglied sind. Was jemand darüber hinaus hat, bleibt einzeln.</span></div>`
        : '<div class="field-hint" style="margin-top:6px">Dazu erst die Gruppe mit „👥 + Gruppe“ in die Liste holen.</div>'}
    </div>`).join('');
}

async function rrBuendelUebertragen(i) {
  const b = _rrBuendel()[i];
  const sel = document.getElementById(`rr-buendel-gruppe-${i}`);
  if (!b || !sel || !sel.value) return;
  const gKey = sel.value;
  const gId = String(gruppenIdVon(gKey) || '').toLowerCase();
  // Die Gruppe gibt das Bündel allen ihren Mitgliedern, nicht nur den Personen hier.
  const ok = (typeof uiConfirm === 'function')
    ? await uiConfirm(`Alle Mitglieder von „${_rrGruppenName(gId)}“ bekommen diese ${Object.keys(b.reiter).length} Reiter, auch wer hier nicht aufgeführt ist. `
      + 'Die Gruppe sollte deshalb nur diese Personen enthalten.', { title: 'Bündel auf eine Gruppe übertragen', okLabel: 'Übertragen' })
    : confirm('Bündel auf die Gruppe übertragen?');
  if (!ok) return;
  const kandidaten = b.personen.concat(b.obermengen);
  await rrKontenLaden();
  const konten = {};
  kandidaten.forEach(k => { if (_rrKonten[k] && _rrKonten[k].id) konten[k] = _rrKonten[k]; });
  let mitglied = {};
  try { mitglied = await spGruppenMitglieder(konten, [gId]); } catch (e) { toast('Mitgliedschaft nicht prüfbar: ' + e.message, 'error'); return; }
  const drin = kandidaten.filter(k => Array.isArray(mitglied[k]) && mitglied[k].includes(gId));
  const draussen = kandidaten.filter(k => !drin.includes(k));
  if (!drin.length) { toast(`Niemand aus dem Bündel ist Mitglied von „${_rrGruppenName(gId)}“. Nichts übertragen.`, 'error', 9000); return; }
  const r = buendelAufGruppe(_cfgEdit.reiterRechte, b.reiter, gKey, drin);
  if (r.fehler) { toast(r.fehler, 'error', 9000); return; }
  _cfgEdit.reiterRechte = r.reiterRechte;
  if (!_rrExtra.includes(gKey)) _rrExtra.push(gKey);
  drin.forEach(k => { _rrGruppenVon[k] = (Array.isArray(_rrGruppenVon[k]) ? _rrGruppenVon[k] : []).concat([gId]); });
  rrRenderBody();
  rrRenderLandkarte();
  toast(`„${_rrGruppenName(gId)}“ trägt jetzt das Bündel, ${drin.length} Person(en) brauchen die Einzeleinträge nicht mehr.`
    + (draussen.length ? ` Nicht in der Gruppe und deshalb einzeln geblieben: ${draussen.map(_rrName).join(', ')}.` : '')
    + ' Wirksam wird es mit „Einstellungen speichern“.', 'success', 12000);
}

/* ── Schreibrecht je Kette (vorbereitet) ── */

let _rrLkRoh = null;   // die Landkarte, wie sie gelesen wurde (für die Vorschau)

function rrRenderKetten() {
  const host = document.getElementById('rr-ketten');
  if (!host) return;
  if (!_rrLkRoh) { host.innerHTML = '<div class="doc-loading">Landkarte wird gelesen …</div>'; return; }
  const an = typeof istKettenSchreibrecht === 'function' && istKettenSchreibrecht(_cfgEdit);
  const liste = (typeof kettenSchreibVorschau === 'function') ? kettenSchreibVorschau(_rrLkRoh) : [];
  const ohneS = liste.filter(p => !['admin', 'S'].includes(_rrHat('prozesse', p.key)));
  host.innerHTML = `
    <label style="display:flex;gap:8px;align-items:center;font-size:.88rem;margin-bottom:8px">
      <input type="checkbox" disabled ${an ? 'checked' : ''}> Verantwortliche und Vertretungen pflegen ihre eigene Kette
      <span class="field-hint">(vorbereitet, noch aus)</span></label>
    <div class="field-hint" style="margin-bottom:8px">Eingeschaltet dürften sie an ihrer Kette Ziel, Rollen, Prozesse, Regelwerke,
      Kennzahlen und Status ändern, sonst nichts. Verantwortung und Vertretung legen weiter die Admins fest. Das prüft das RMS beim
      Speichern. SharePoint kann eine Datei nur ganz freigeben: Zum Einschalten braucht jede dieser Personen „Bearbeiten“ auf
      prozesslandkarte.json, und der Editor der Landkarte muss die Kette für sie öffnen. Beides ist noch nicht gemacht.</div>
    ${ohneS.length ? `<div style="overflow-x:auto"><table style="border-collapse:collapse;width:100%;font-size:.83rem">
      <thead><tr style="text-align:left;color:var(--c-muted);font-size:.75rem"><th style="padding:6px 8px">Person</th><th style="padding:6px 8px">dürfte pflegen</th></tr></thead>
      <tbody>${ohneS.map(p => `<tr><td style="padding:5px 8px"><b>${esc(_rrName(p.key))}</b></td>
        <td style="padding:5px 8px;font-size:.8rem">${esc(p.ketten.map(k => `${k.name}${k.feld === 'vertretung' ? ' (Vertretung)' : ''}`).join(', '))}</td></tr>`).join('')}</tbody></table></div>`
      : '<div class="field-hint">Alle Kettenverantwortlichen dürfen die Landkarte schon schreiben oder sind Admins.</div>'}`;
}

/** Die letzten gespeicherten Änderungen an Rechten. */
function rrRenderProtokoll() {
  const host = document.getElementById('rr-protokoll');
  if (!host) return;
  const h = Array.isArray(_cfgEdit && _cfgEdit.rechteHistorie) ? _cfgEdit.rechteHistorie : [];
  if (!h.length) {
    host.innerHTML = '<div class="field-hint">Noch keine Einträge. Ab jetzt steht hier jede gespeicherte Änderung an Reitern, Rollen und der Trennung nach Gesellschaft, mit Datum und Person.</div>';
    return;
  }
  const datum = (iso) => { const d = new Date(iso); return isNaN(d) ? String(iso || '') : d.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); };
  host.innerHTML = h.slice(0, 15).map(x => `<div style="padding:6px 0;border-bottom:1px solid var(--c-border)">
      <div class="field-hint">${esc(datum(x.am))} · ${esc(x.von || '')}</div>
      <ul style="margin:4px 0 0 18px;padding:0;font-size:.83rem">${(x.was || []).map(w => `<li>${esc(w)}</li>`).join('')}</ul></div>`).join('')
    + (h.length > 15 ? `<div class="field-hint" style="margin-top:6px">Dazu ${h.length - 15} ältere Einträge in access-config.json.</div>` : '');
}

/* ── Gruppen auswählen ── */

function rrPicker() {
  _rrPickerOffen = !_rrPickerOffen;
  const host = document.getElementById('rr-picker');
  if (!host) return;
  host.style.display = _rrPickerOffen ? '' : 'none';
  if (!_rrPickerOffen) return;
  host.innerHTML = `
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
      <input type="search" id="rr-gruppe-suche" placeholder="Gruppenname oder Adresse (mind. 2 Zeichen)"
        onkeydown="if(event.key==='Enter')rrGruppenSuche()" style="flex:1;min-width:200px;${_rrFeldStil}">
      <button class="btn btn-outline btn-sm" onclick="rrGruppenSuche()">Suchen</button>
    </div>
    <div id="rr-gruppen-treffer" style="margin-top:10px"></div>
    <details style="margin-top:10px">
      <summary style="cursor:pointer;font-size:.83rem;color:var(--c-muted)">Gruppe direkt per Objekt-ID eintragen</summary>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
        <input type="text" id="rr-gruppe-id" placeholder="Objekt-ID (GUID aus Entra)" style="flex:1;min-width:240px;${_rrFeldStil}">
        <input type="text" id="rr-gruppe-name" placeholder="Anzeigename" style="flex:1;min-width:160px;${_rrFeldStil}">
        <select id="rr-gruppe-art" class="sort-select" aria-label="Art der Gruppe">
          <option value="sicherheit">Sicherheitsgruppe</option>
          <option value="verteiler">Verteilergruppe</option>
          <option value="m365">Microsoft-365-Gruppe</option>
        </select>
        <button class="btn btn-outline btn-sm" onclick="rrAddGruppeManuell()">+ Übernehmen</button>
      </div>
      <div class="field-hint" style="margin-top:6px">Entra-Portal → Gruppen → Gruppe öffnen → „Objekt-ID".</div>
    </details>`;
}

async function rrGruppenSuche() {
  const q = (document.getElementById('rr-gruppe-suche')?.value || '').trim();
  const host = document.getElementById('rr-gruppen-treffer');
  if (!host) return;
  if (q.length < 2) { host.innerHTML = '<div class="field-hint">Bitte mindestens zwei Zeichen eingeben.</div>'; return; }
  host.innerHTML = '<div class="doc-loading">Suche …</div>';
  let treffer = [], hinweis = '';
  try {
    treffer = await spSearchGroups(q);
  } catch (e) {
    // Ohne Verzeichnis-Leserecht: wenigstens die eigenen Gruppen anbieten.
    const eigen = ((typeof State !== 'undefined' && State.myGroups) || []);
    treffer = eigen.filter(g => String(g.name || '').toLowerCase().includes(q.toLowerCase()));
    hinweis = 'Dieses Konto darf das Verzeichnis nicht durchsuchen. Gezeigt werden Ihre eigenen Gruppen. '
      + 'Andere Gruppen unten per Objekt-ID eintragen.';
  }
  const schon = new Set(_rrEintraege().filter(e => e.art === 'gruppe').map(e => gruppenIdVon(e.key)));
  const label = (art) => (typeof gruppenArtLabel === 'function') ? gruppenArtLabel(art) : 'Gruppe';
  host.innerHTML = (hinweis ? `<div class="field-hint" style="margin-bottom:8px">${esc(hinweis)}</div>` : '')
    + (treffer.length
      ? treffer.map(g => `<div class="dp-row" style="cursor:default">
          <span class="ic">${g.art === 'verteiler' ? '📧' : '👥'}</span>
          <span class="nm">${esc(g.name || g.id)}
            <span class="field-hint">${esc(label(g.art))}${g.mail ? ' · ' + esc(g.mail) : ''}</span></span>
          ${schon.has(g.id)
            ? '<span class="status-badge sb-done">bereits berechtigt</span>'
            : `<button class="btn btn-outline btn-sm"
                onclick="rrAddGruppe(${jsArg(g.id)},${jsArg(g.name || g.id)},${jsArg(g.art || '')})">+ Übernehmen</button>`}
        </div>`).join('')
      : '<div class="field-hint">Keine Gruppe gefunden, auch nicht unter dieser Adresse.</div>');
}

function rrAddGruppe(id, name, art) {
  const gid = String(id || '').toLowerCase().trim();
  if (!gid) return;
  const key = RECHT_GRUPPE + gid;
  if (!_cfgEdit.gruppenNamen) _cfgEdit.gruppenNamen = {};
  if (!_cfgEdit.gruppenTypen) _cfgEdit.gruppenTypen = {};
  _cfgEdit.gruppenNamen[gid] = name || gid;
  if (art) _cfgEdit.gruppenTypen[gid] = art;
  if (_rrEintraege().some(e => e.key === key)) { toast('Bereits vorhanden.', 'error'); return; }
  _rrExtra.push(key);
  _rrOffen.add(key);
  _rrPickerOffen = false;
  const host = document.getElementById('rr-picker');
  if (host) host.style.display = 'none';
  rrRenderBody();
  toast(`Gruppe „${name || gid}" hinzugefügt. Reiter freigeben und speichern.`, 'success');
}

function rrAddGruppeManuell() {
  const id = (document.getElementById('rr-gruppe-id')?.value || '').trim().toLowerCase();
  const name = (document.getElementById('rr-gruppe-name')?.value || '').trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) {
    toast('Bitte die Objekt-ID der Gruppe eingeben (GUID).', 'error'); return;
  }
  rrAddGruppe(id, name || id, (document.getElementById('rr-gruppe-art')?.value || '').trim());
}

/** Namen und Arten von Gruppen, die nirgends mehr berechtigt sind, beim Speichern wegräumen. */
function _rrGruppenNamenAufraeumen(cfg) {
  if (!cfg) return;
  const benutzt = new Set();
  for (const v of Object.values(cfg.reiterRechte || {})) {
    [...(v.lesen || []), ...(v.schreiben || [])].forEach(x => {
      if (typeof istGruppenEintrag === 'function' && istGruppenEintrag(x)) benutzt.add(gruppenIdVon(x));
    });
  }
  for (const feld of ['gruppenNamen', 'gruppenTypen']) {
    if (!cfg[feld]) continue;
    for (const id of Object.keys(cfg[feld])) if (!benutzt.has(id)) delete cfg[feld][id];
  }
}

/* ── Verteiler je Zielgruppe ──
   Die Zielgruppen stehen als Rollen am Regelwerk; hier bekommt jede Rolle die
   Adresse ihrer Gruppe. „Alle Mitarbeitenden" steht bewusst oben – das ist der
   Verteiler, der am häufigsten gebraucht wird. */

function renderZielgruppenMails() {
  const host = document.getElementById('cfg-zielgruppenmails');
  if (!host) return;
  if (!_cfgEdit.zielgruppenMails) _cfgEdit.zielgruppenMails = {};
  const werte = _cfgEdit.zielgruppenMails;
  const rollen = (typeof getCompanyRoles === 'function') ? getCompanyRoles() : [];
  const alle = (typeof ZIELGRUPPE_ALLE !== 'undefined') ? ZIELGRUPPE_ALLE : 'ALLE';
  const zeile = (key, label, hinweis) => `
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:5px 0">
      <span style="flex:0 0 220px;font-size:.85rem;font-weight:${key === alle ? '700' : '500'}">${esc(label)}
        ${hinweis ? `<span class="field-hint" style="display:block;font-weight:400">${esc(hinweis)}</span>` : ''}</span>
      <input type="email" list="cfg-eigene-gruppen" value="${esc(werte[key] || '')}"
        placeholder="verteiler@dihag.com" style="flex:1;min-width:220px;${_rrFeldStil}"
        oninput="zgMailSet(${jsArg(key)}, this.value)">
    </div>`;
  host.innerHTML = zeile(alle, 'Alle Mitarbeitenden', 'gilt, sobald ein Regelwerk „für alle" ist')
    + (rollen.length
      ? rollen.map(r => zeile(r, r, '')).join('')
      : '<div class="field-hint">Noch keine Rollen angelegt. Weiter unten unter „Verfügbare Rollen / Abteilungen".</div>');

  // Vorschläge: die eigenen Gruppen mit Mailadresse (spart Tippen und Tippfehler)
  const dl = document.getElementById('cfg-eigene-gruppen');
  if (dl) {
    const eigene = ((typeof State !== 'undefined' && State.myGroups) || []).filter(g => g.mail);
    dl.innerHTML = eigene.map(g => `<option value="${esc(g.mail)}">${esc(g.name || '')}</option>`).join('');
  }
}

function zgMailSet(key, wert) {
  if (!_cfgEdit.zielgruppenMails) _cfgEdit.zielgruppenMails = {};
  const v = String(wert || '').trim().toLowerCase();
  if (v) _cfgEdit.zielgruppenMails[key] = v;
  else delete _cfgEdit.zielgruppenMails[key];
}

/* ── Vertretungen ──
   Der Grund, warum das hier und nicht in Power Automate steckt: Dort gibt es
   keine Vertretung mit Zeitraum, ohne den halben Flow umzubauen. Hier ist es
   eine Zeile Konfiguration – und die Auswertung (access.js) zieht sie überall
   mit: Rollenprüfung, Mailversand, Protokoll. */

function renderVertretungen() {
  const host = document.getElementById('cfg-vertretungen');
  if (!host) return;
  const v = (_cfgEdit && _cfgEdit.vertretungen) || {};
  const namen = Object.keys(v).sort();
  if (!namen.length) {
    host.innerHTML = '<div class="field-hint">Keine Vertretung hinterlegt.</div>';
    return;
  }
  const heute = new Date().toISOString().slice(0, 10);
  host.innerHTML = namen.map(upn => {
    const e = v[upn] || {};
    const laeuft = (typeof vertretungAktiv === 'function')
      ? vertretungAktiv({ ...e, vertreter: e.vertreter || 'x' }) : true;
    const stil = 'border:1px solid #d1d5db;border-radius:7px;padding:6px 9px;font-size:.83rem;font-family:inherit';
    return `<div style="border:1px solid var(--c-border);border-radius:10px;padding:10px 12px;margin-bottom:8px">
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px">
        <span>👤</span><b style="overflow-wrap:anywhere">${esc(upn)}</b>
        <span style="color:var(--c-muted)">wird vertreten von</span>
        <b style="overflow-wrap:anywhere">${esc(e.vertreter || '–')}</b>
        <span class="status-badge ${laeuft ? 'sb-done' : ''}" style="${laeuft ? '' : 'background:#f1f5f9;color:#475569'}">
          ${laeuft ? 'läuft gerade' : 'nicht aktiv'}</span>
        <button class="btn btn-ghost btn-sm" style="margin-left:auto" onclick="vertrRemove(${jsArg(upn)})">✕ entfernen</button>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <label style="font-size:.8rem;color:var(--c-muted)">von
          <input type="date" value="${esc((e.von || '').slice(0, 10))}" style="${stil}"
            onchange="vertrSet(${jsArg(upn)},'von',this.value)"></label>
        <label style="font-size:.8rem;color:var(--c-muted)">bis
          <input type="date" value="${esc((e.bis || '').slice(0, 10))}" style="${stil}"
            onchange="vertrSet(${jsArg(upn)},'bis',this.value)"></label>
        <span class="field-hint">leer = unbefristet · heute ist ${esc(heute)}</span>
      </div>
    </div>`;
  }).join('');
}

function vertrAdd() {
  const mail = (id) => (document.getElementById(id)?.value || '').trim().toLowerCase();
  const person = mail('cfg-vertr-person');
  const vertreter = mail('cfg-vertr-vertreter');
  const gueltig = (x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x);
  if (!gueltig(person) || !gueltig(vertreter)) { toast('Bitte zwei gültige E-Mail-Adressen eingeben.', 'error'); return; }
  if (person === vertreter) { toast('Eine Person kann sich nicht selbst vertreten.', 'error'); return; }
  if (!_cfgEdit.vertretungen) _cfgEdit.vertretungen = {};
  _cfgEdit.vertretungen[person] = { vertreter, von: '', bis: '' };
  const p1 = document.getElementById('cfg-vertr-person'); if (p1) p1.value = '';
  const p2 = document.getElementById('cfg-vertr-vertreter'); if (p2) p2.value = '';
  renderVertretungen();
}

function vertrRemove(upn) {
  if (_cfgEdit.vertretungen) delete _cfgEdit.vertretungen[String(upn).toLowerCase()];
  renderVertretungen();
}

function vertrSet(upn, feld, wert) {
  const e = (_cfgEdit.vertretungen || {})[String(upn).toLowerCase()];
  if (!e) return;
  e[feld] = wert || '';
  renderVertretungen();
}

/* Positionen im KI-Gremium (KI-Dashboard zeigt sie als Badge an den Genehmigern). */
const KI_GREMIUM_ROLLEN = ['Legal', 'Datenschutz', 'Compliance', 'IT'];

function cfgAdd(role) {
  const inp = document.getElementById('cfg-input-' + role);
  const val = (inp.value || '').trim().toLowerCase();
  if (!val || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(val)) { toast('Bitte gültige E-Mail eingeben.', 'error'); return; }
  if (!_cfgEdit[role]) _cfgEdit[role] = [];
  if (_cfgEdit[role].some(x => x.toLowerCase() === val)) { toast('Bereits vorhanden.', 'error'); return; }
  _cfgEdit[role].push(val);
  inp.value = '';
  renderCfgLists();
}

function cfgRemove(role, i) {
  const removed = _cfgEdit[role].splice(i, 1)[0];
  // KI-Gremium: zugehörige Positions-Zuordnung mit entfernen
  if (role === 'kiGenehmiger' && removed && _cfgEdit.kiGenehmigerRollen) {
    delete _cfgEdit.kiGenehmigerRollen[removed];
  }
  renderCfgLists();
}
function cfgAddRole() {
  const inp = document.getElementById('cfg-input-roles');
  const val = (inp.value || '').trim();
  if (!val) return;
  if (!_cfgEdit.roles) _cfgEdit.roles = [];
  if (_cfgEdit.roles.some(x => x.toLowerCase() === val.toLowerCase())) { toast('Rolle existiert bereits.', 'error'); return; }
  _cfgEdit.roles.push(val);
  inp.value = '';
  renderRolesList();
  renderUserRolesList();
}
function cfgRemoveRole(i) {
  const removed = _cfgEdit.roles.splice(i, 1)[0];
  // aus allen Mitarbeiter-Zuordnungen entfernen
  Object.keys(_cfgEdit.userRoles || {}).forEach(upn => {
    _cfgEdit.userRoles[upn] = (_cfgEdit.userRoles[upn] || []).filter(r => r !== removed);
  });
  renderRolesList();
  renderUserRolesList();
}

/** Betriebsrats-Mail eines Werks im Config-Entwurf setzen/entfernen (leer = löschen). */
function mitSetBrMail(code, val) {
  if (!_cfgEdit.brMails || typeof _cfgEdit.brMails !== 'object' || Array.isArray(_cfgEdit.brMails)) _cfgEdit.brMails = {};
  const v = String(val || '').trim();
  if (v) _cfgEdit.brMails[code] = v; else delete _cfgEdit.brMails[code];
}

/** Umfang der Power-Automate-Genehmigung setzen (+ Legacy-Boolean spiegeln). */
function cfgSetPAScope(v) {
  const scope = (v === 'gl' || v === 'alle') ? v : 'aus';
  _cfgEdit.genehmigungPAScope = scope;
  _cfgEdit.genehmigungPA = scope !== 'aus';
}


/* ═══════════════════════════════════════════════════
   Bereich „Assetregister": Kategorien und Zusatzfelder
   ====================================================
   Das Register ist erweiterbar, ohne dass jemand eine SharePoint-Spalte
   anlegt: Zusatzfelder (Text, Zahl, Datum, Auswahl, Ja/Nein) stehen hier,
   die Werte liegen als JSON am Asset. Die Kategorien sind die Standardliste
   nach BSI-Strukturanalyse – ersetzbar, wenn das Haus andere Worte hat.
═══════════════════════════════════════════════════ */

function _cfgAssetKats() {
  if (!Array.isArray(_cfgEdit.assetKategorien) || !_cfgEdit.assetKategorien.length) {
    _cfgEdit.assetKategorien = (typeof AM_KATEGORIEN_STANDARD !== 'undefined' ? AM_KATEGORIEN_STANDARD : []).map(k => Object.assign({}, k));
  }
  return _cfgEdit.assetKategorien;
}
function _cfgAssetFelder() {
  if (!Array.isArray(_cfgEdit.assetZusatzfelder)) _cfgEdit.assetZusatzfelder = [];
  return _cfgEdit.assetZusatzfelder;
}
function cfgAssetKat(i, feld, wert) { const k = _cfgAssetKats()[i]; if (k) k[feld] = wert; }
function cfgAssetKatWeg(i) { _cfgAssetKats().splice(i, 1); _cfgRenderBereich(); }
function cfgAssetKatHinzu() { _cfgAssetKats().push({ key: '', label: '', symbol: '▫' }); _cfgRenderBereich(); }
function cfgAssetKatStandard() {
  _cfgEdit.assetKategorien = (typeof AM_KATEGORIEN_STANDARD !== 'undefined' ? AM_KATEGORIEN_STANDARD : []).map(k => Object.assign({}, k));
  _cfgRenderBereich();
}
function cfgAssetFeld(i, feld, wert) {
  const f = _cfgAssetFelder()[i];
  if (!f) return;
  f[feld] = (feld === 'pflicht') ? !!wert : wert;
  if (feld === 'label' && !f.key) f.key = String(wert || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40);
  if (feld === 'typ') _cfgRenderBereich();
}
function cfgAssetFeldWeg(i) { _cfgAssetFelder().splice(i, 1); _cfgRenderBereich(); }
function cfgAssetFeldHinzu() { _cfgAssetFelder().push({ key: '', label: '', typ: 'text', optionen: '', pflicht: false }); _cfgRenderBereich(); }
function cfgAssetFeldBewegen(i, richtung) {
  const f = _cfgAssetFelder(); const j = i + richtung;
  if (j < 0 || j >= f.length) return;
  [f[i], f[j]] = [f[j], f[i]];
  _cfgRenderBereich();
}

function _assetsBereichHtml() {
  const kats = _cfgAssetKats();
  const felder = _cfgAssetFelder();
  const typen = (typeof AM_ZUSATZ_TYPEN !== 'undefined') ? AM_ZUSATZ_TYPEN : { text: 'Text' };
  const katRows = kats.map((k, i) => `<tr>
    <td><input type="text" value="${esc(k.symbol || '')}" oninput="cfgAssetKat(${i},'symbol',this.value)" style="width:48px;text-align:center"></td>
    <td><input type="text" value="${esc(k.label || '')}" oninput="cfgAssetKat(${i},'label',this.value)" placeholder="z. B. Roboter / Anlage" style="width:100%"></td>
    <td><input type="text" value="${esc(k.key || '')}" oninput="cfgAssetKat(${i},'key',this.value)" placeholder="schluessel" style="width:140px;font-family:Consolas,monospace"></td>
    <td><button class="btn btn-ghost btn-sm" onclick="cfgAssetKatWeg(${i})" title="Entfernen">✕</button></td></tr>`).join('');
  const feldRows = felder.map((f, i) => `<tr>
    <td><input type="text" value="${esc(f.label || '')}" oninput="cfgAssetFeld(${i},'label',this.value)" placeholder="z. B. Inventarnummer" style="width:100%"></td>
    <td><input type="text" value="${esc(f.key || '')}" oninput="cfgAssetFeld(${i},'key',this.value)" placeholder="wird aus dem Namen gebildet" style="width:150px;font-family:Consolas,monospace"></td>
    <td><select onchange="cfgAssetFeld(${i},'typ',this.value)">${Object.entries(typen).map(([k, l]) => `<option value="${k}"${(f.typ || 'text') === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></td>
    <td>${(f.typ === 'auswahl') ? `<input type="text" value="${esc(Array.isArray(f.optionen) ? f.optionen.join('; ') : (f.optionen || ''))}" oninput="cfgAssetFeld(${i},'optionen',this.value)" placeholder="Option A; Option B" style="width:100%">` : '<span class="field-hint">–</span>'}</td>
    <td style="text-align:center"><input type="checkbox" ${f.pflicht ? 'checked' : ''} onchange="cfgAssetFeld(${i},'pflicht',this.checked)" title="Pflichtfeld beim Speichern"></td>
    <td style="white-space:nowrap"><button class="btn btn-ghost btn-sm" onclick="cfgAssetFeldBewegen(${i},-1)" title="Nach oben">↑</button><button class="btn btn-ghost btn-sm" onclick="cfgAssetFeldBewegen(${i},1)" title="Nach unten">↓</button><button class="btn btn-ghost btn-sm" onclick="cfgAssetFeldWeg(${i})" title="Entfernen">✕</button></td></tr>`).join('');
  return `
    <div class="item-card" style="margin-bottom:14px">
      <div style="font-weight:700;margin-bottom:4px">Zusatzfelder</div>
      <div class="field-hint" style="margin-bottom:8px">Was das Register nicht von sich aus kennt (Inventarnummer, Kostenstelle, Wartungsfenster, Raum), steht hier. Jedes Feld erscheint im Asset-Editor, im CSV-Export und in der Suche; die Werte liegen als JSON am Asset, es braucht keine neue SharePoint-Spalte. Der Schlüssel bleibt stabil, auch wenn der Name sich ändert.</div>
      <div style="overflow-x:auto"><table class="tbl" style="font-size:.82rem;width:100%"><thead><tr><th>Bezeichnung</th><th>Schlüssel</th><th>Typ</th><th>Optionen (bei Auswahl)</th><th>Pflicht</th><th></th></tr></thead>
        <tbody>${feldRows || '<tr><td colspan="6" style="color:var(--c-muted)">Noch keine Zusatzfelder.</td></tr>'}</tbody></table></div>
      <button class="btn btn-outline btn-sm" style="margin-top:8px" onclick="cfgAssetFeldHinzu()">+ Zusatzfeld</button>
    </div>
    <div class="item-card">
      <div style="font-weight:700;margin-bottom:4px">Kategorien</div>
      <div class="field-hint" style="margin-bottom:8px">Standard nach BSI-Strukturanalyse. Wer das Haus mit anderen Worten beschreibt, ändert sie hier. Der Schlüssel bleibt an den Assets, nur die Beschriftung wechselt. Der Schlüssel <code>information</code> hat eine Bedeutung: Für ihn ist die Klassifizierung Pflicht (A.5.12).</div>
      <div style="overflow-x:auto"><table class="tbl" style="font-size:.82rem;width:100%"><thead><tr><th>Symbol</th><th>Bezeichnung</th><th>Schlüssel</th><th></th></tr></thead>
        <tbody>${katRows}</tbody></table></div>
      <div style="display:flex;gap:8px;margin-top:8px"><button class="btn btn-outline btn-sm" onclick="cfgAssetKatHinzu()">+ Kategorie</button>
        <button class="btn btn-ghost btn-sm" onclick="cfgAssetKatStandard()">Standard wiederherstellen</button></div>
    </div>`;
}

/* ═══════════════════════════════════════════════════
   Bereich „Vorfälle": welche Tickets Informationssicherheit sind
   ==============================================================
   Die Kategorien der Ticketliste, mit Anzahl – angehakt wird, was zählt.
   Ohne Auswahl gilt das Muster des Modells. Dazu die Zuordnung der Ticket-
   Arten (Incident, Change, Doku), falls das Haus andere Worte nutzt.
═══════════════════════════════════════════════════ */

function _cfgVorfallKats() { if (!Array.isArray(_cfgEdit.vorfallKategorien)) _cfgEdit.vorfallKategorien = []; return _cfgEdit.vorfallKategorien; }
function _cfgVorfallArten() { if (!_cfgEdit.vorfallArtZuordnung || typeof _cfgEdit.vorfallArtZuordnung !== 'object') _cfgEdit.vorfallArtZuordnung = {}; return _cfgEdit.vorfallArtZuordnung; }
function cfgVorfallKat(name, an) {
  const k = _cfgVorfallKats();
  const i = k.findIndex(x => String(x).toLowerCase() === String(name).toLowerCase());
  if (an && i < 0) k.push(name);
  if (!an && i >= 0) k.splice(i, 1);
  _cfgRenderBereich();
}
function cfgVorfallKatFrei(wert) {
  const k = _cfgVorfallKats();
  String(wert || '').split(/[;,]+/).map(s => s.trim()).filter(Boolean).forEach(n => { if (!k.some(x => x.toLowerCase() === n.toLowerCase())) k.push(n); });
  _cfgRenderBereich();
}
function cfgVorfallArt(art, key) { const z = _cfgVorfallArten(); if (key) z[art] = key; else delete z[art]; }
async function _cfgTicketsLaden() {
  if (_cfgTickets || typeof spGetTicketsLeise !== 'function') return;
  _cfgTickets = await spGetTicketsLeise() || { tickets: [], kategorien: [], arten: [], fehler: true };
  if (_cfgBereich === 'vorfaelle') _cfgRenderBereich();
}

function _vorfaelleBereichHtml() {
  const gewaehlt = _cfgVorfallKats();
  const zuordnung = _cfgVorfallArten();
  const tk = _cfgTickets;
  const zaehl = {};
  const artZaehl = {};
  for (const t of ((tk && tk.tickets) || [])) { zaehl[t.kategorie || ''] = (zaehl[t.kategorie || ''] || 0) + 1; artZaehl[t.artRoh || ''] = (artZaehl[t.artRoh || ''] || 0) + 1; }
  const kats = [...new Set(((tk && tk.kategorien) || []).concat(gewaehlt))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'de'));
  const arten = [...new Set(((tk && tk.arten) || []).concat(Object.keys(zuordnung)))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'de'));
  const muster = (typeof VF_SICHERHEIT_MUSTER !== 'undefined') ? VF_SICHERHEIT_MUSTER : /sicherheit/i;
  const istGewaehlt = (k) => gewaehlt.some(x => x.toLowerCase() === k.toLowerCase());
  const katRows = kats.map(k => `<tr>
    <td style="text-align:center"><input type="checkbox" ${istGewaehlt(k) ? 'checked' : ''} onchange="cfgVorfallKat(${jsArg(k)},this.checked)"></td>
    <td>${esc(k)}${!gewaehlt.length && muster.test(k) ? ' <span class="field-hint" title="Ohne Auswahl zählt diese Kategorie über das Muster">(Muster)</span>' : ''}</td>
    <td style="text-align:right;color:var(--c-muted)">${zaehl[k] || 0}</td></tr>`).join('');
  const artRows = arten.map(a => { const auto = (typeof vfArtVon === 'function') ? vfArtVon(a, {}) : ''; const cur = zuordnung[a] || '';
    return `<tr><td>${esc(a)}</td><td style="text-align:right;color:var(--c-muted)">${artZaehl[a] || 0}</td>
    <td><select onchange="cfgVorfallArt(${jsArg(a)},this.value)"><option value="">${auto ? `automatisch: ${esc((VF_ARTEN[auto] || {}).label || auto)}` : 'automatisch: keine Gruppe'}</option>${Object.values(typeof VF_ARTEN !== 'undefined' ? VF_ARTEN : {}).map(x => `<option value="${x.key}"${cur === x.key ? ' selected' : ''}>${x.icon} ${esc(x.label)}</option>`).join('')}</select></td></tr>`; }).join('');
  return `
    <div class="item-card" style="margin-bottom:14px">
      <div style="font-weight:700;margin-bottom:4px">Welche Tickets sind Informationssicherheit?</div>
      <div class="field-hint" style="margin-bottom:8px">Die Kategorien der Liste „Tickets" (Site „ticket") der letzten ${typeof VF_MONATE !== 'undefined' ? VF_MONATE : 24} Monate, mit Anzahl. Angehakt wird, was in den Reiter „Vorfälle" gehört: Störungen, Änderungen und Dokumentationsaufträge dieser Kategorien. Mit Auswahl lesen Vorfälle, Cockpit und Audit Report nur diese Kategorien, direkt gefiltert und über alle Zeiträume. Eine alte, nicht mehr wählbare Kategorie unten von Hand dazuschreiben. Ohne Auswahl gilt ein Muster (Sicherheit, Phishing, Malware, Datenschutz …).</div>
      ${!tk ? '<div class="doc-loading">Lade Tickets …</div>' : tk.fehler ? '<div class="col-warning" style="display:block">Ticketsystem nicht erreichbar. Kategorien lassen sich trotzdem frei eintragen.</div>' : ''}
      <div style="overflow-x:auto"><table class="tbl" style="font-size:.82rem;width:100%"><thead><tr><th style="width:40px">zählt</th><th>Kategorie</th><th style="text-align:right">Tickets</th></tr></thead>
        <tbody>${katRows || '<tr><td colspan="3" style="color:var(--c-muted)">Noch keine Kategorien bekannt.</td></tr>'}</tbody></table></div>
      <div style="display:flex;gap:8px;align-items:center;margin-top:8px"><input type="text" id="cfg-vf-kat-frei" placeholder="Kategorie von Hand (z. B. IT-Sicherheit; Datenschutz)" style="flex:1"><button class="btn btn-outline btn-sm" onclick="cfgVorfallKatFrei(document.getElementById('cfg-vf-kat-frei').value)">+ Hinzufügen</button></div>
      <div class="field-hint" style="margin-top:6px">${gewaehlt.length ? `Gewählt: <b>${gewaehlt.map(esc).join(', ')}</b>` : 'Nichts gewählt, es gilt das Muster.'}</div>
    </div>
    <div class="item-card">
      <div style="font-weight:700;margin-bottom:4px">Art des Tickets → Gruppe</div>
      <div class="field-hint" style="margin-bottom:8px">Incident, Change und Doku erkennt die App von selbst, auch als „Störung", „Änderung", „Dokumentation". Nutzt das Haus andere Worte, steht hier, was sie meinen.</div>
      <div style="overflow-x:auto"><table class="tbl" style="font-size:.82rem;width:100%"><thead><tr><th>Art in der Liste</th><th style="text-align:right">Tickets</th><th>Gruppe</th></tr></thead>
        <tbody>${artRows || '<tr><td colspan="3" style="color:var(--c-muted)">Noch keine Arten bekannt.</td></tr>'}</tbody></table></div>
    </div>`;
}

async function saveCfg() {
  try {
    // Hat inzwischen jemand anders gespeichert, wird nichts überschrieben.
    if (_cfgStand && typeof spAccessConfigMeta === 'function') {
      const jetzt = await spAccessConfigMeta();
      if (_cfgStand === 'veraltet' || (jetzt && jetzt !== _cfgStand)) {
        toast('Nicht gespeichert: Die Einstellungen wurden inzwischen an anderer Stelle geändert. Bitte die Seite neu laden und die Änderung noch einmal vornehmen.', 'error', 12000);
        return;
      }
    }
    _rrGruppenNamenAufraeumen(_cfgEdit);
    // Jede Änderung an Rechten kommt ins Protokoll, in derselben Datei: Änderung und Nachweis gehen zusammen oder gar nicht.
    const aenderungen = (typeof rechteAenderungen === 'function') ? rechteAenderungen(_cfgBasis, _cfgEdit, _rrNameVon) : [];
    if (aenderungen.length) {
      const u = (typeof State !== 'undefined' && State.user) ? State.user : {};
      const alt = Array.isArray(_cfgEdit.rechteHistorie) ? _cfgEdit.rechteHistorie : [];
      _cfgEdit.rechteHistorie = [{ am: new Date().toISOString(), von: u.name || u.upn || '', was: aenderungen.slice(0, 40) }]
        .concat(alt).slice(0, RECHTE_PROTOKOLL_MAX);
    }
    const stand = await spSaveAccessConfig(_cfgEdit);
    if (stand) _cfgStand = stand;
    setRuntimeConfig(JSON.parse(JSON.stringify(_cfgEdit)));
    _cfgBasis = JSON.parse(JSON.stringify(_cfgEdit));
    initRoleNav();
    toast(aenderungen.length
      ? `Einstellungen gespeichert ✓ ${aenderungen.length} Änderung${aenderungen.length === 1 ? '' : 'en'} an Rechten im Protokoll.`
      : 'Einstellungen gespeichert ✓', 'success');
    _cfgUngespeichertZeigen();
    rrRenderProtokoll();
  } catch (e) { toast('Fehler beim Speichern: ' + e.message, 'error'); }
}

