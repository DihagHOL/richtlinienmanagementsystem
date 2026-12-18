'use strict';

/**
 * Wissen – das Modell der Bibliothek
 * ==================================
 * Themen, Beiträge (Video, Artikel, Link, Wissenstest) und was daraus für
 * eine Person folgt: gesehen, bestanden. Keine DOM-, keine SharePoint-
 * Zugriffe – der Reiter, das Cockpit, der Audit Report und die Tests rechnen
 * alle hiermit.
 *
 * Die Bibliothek ist freiwillig. Sie steht neben den Regelwerken, nicht
 * darüber: Nichts hier ist Pflichtlektüre, nichts erzeugt eine Erinnerung.
 * Trotzdem zählt, was gelesen und bestanden wurde – ISO 27001 7.3 fragt nach
 * Bewusstsein, und ein Nachweis dafür ist mehr als eine Behauptung. Die
 * Nachweise landen in der Bestätigungen-Liste wie die Kenntnisnahmen, mit
 * der Kennung „wissen:<Beitrag>" statt einer Richtlinien-Kennung: keine neue
 * Liste, keine neue Spalte – und jede Auswertung je Regelwerk filtert nach
 * ihrer Kennung, sieht diese Einträge also nicht.
 */

const WI_ARTEN = [
  { key: 'kurs',    symbol: '🎓', label: 'Schulung',    hinweis: 'Mehrere Module nacheinander, zum Schluss der Wissenstest. Kann Pflicht sein und sich nach Monaten wiederholen.' },
  { key: 'video',   symbol: '🎬', label: 'Video',       hinweis: 'Stream/SharePoint, YouTube oder Vimeo wird in der Seite abgespielt, alles andere öffnet in einem neuen Tab.' },
  { key: 'artikel', symbol: '📄', label: 'Artikel',     hinweis: 'Kurzer Text zum Lesen. Absätze durch Leerzeile, Aufzählung mit „- ", **fett** mit Sternchen.' },
  { key: 'link',    symbol: '🔗', label: 'Link',        hinweis: 'Ein Verweis nach draußen: BSI, Datenschutzbehörde, Intranet.' },
  { key: 'test',    symbol: '❓', label: 'Wissenstest', hinweis: 'Fragen mit genau einer richtigen Antwort. Freiwillig, beliebig oft, die Reihenfolge wird gemischt.' },
  { key: 'schaubild', symbol: '📊', label: 'Schaubild', hinweis: 'Ein Bild, das das RMS selbst zeichnet, mit Erklärung darunter. Wer das Register dazu lesen darf, sieht darin unsere Zahlen.' },
];
/* Die Schaubilder, die das RMS zeichnen kann (js/schaubild.js). */
const WI_SCHAUBILDER = [
  { key: 'bereiche',    label: 'Informations-, IT- und Cybersicherheit (mit dem Assetregister)' },
  { key: 'risikokurve', label: 'Wie viel Sicherheit sich lohnt (mit dem Risiko-Register)' },
  { key: 'hauptrisiken', label: 'Unsere hohen Risiken mit dem Stand ihrer Maßnahmen (Risiko-Register)' },
  { key: 'massnahmen', label: 'Stand der Maßnahmen, was über der Frist ist (Risiko-Register)' },
  { key: 'gf', label: 'Offene Maßnahmen bei der Geschäftsführung (Risiko-Register)' },
];
/* Bereiche, nach denen die Themen in der Leiste gruppiert sind – damit die
   Bibliothek nicht wie eine IT-Sammlung aussieht, sobald ein Thema aus
   Compliance oder Arbeitssicherheit dazukommt. Freitext; das sind Vorschläge. */
const WI_BEREICHE = ['Informationssicherheit', 'Datenschutz', 'Compliance & Verhalten', 'Arbeitssicherheit', 'Qualität & Umwelt', 'Unternehmen'];
/* Wer einen Beitrag sieht, wenn er nicht für alle ist: Rollen aus den
   Einstellungen. Leer heißt: alle. Gedacht für Unterlagen der Führung
   (Entscheidungsvorlagen, Lagebilder), die nicht in eine Bibliothek für alle
   gehören. Die Datei hinter einem Link schützt das nicht, das tun ihre Rechte
   in SharePoint. */
const WI_ROLLEN = [
  { key: 'gl',         label: 'Geschäftsleitung' },
  { key: 'genehmiger', label: 'Genehmiger' },
  { key: 'konzern',    label: 'Konzernsicht' },
  { key: 'pruefer',    label: 'Konformitätsprüfer' },
  { key: 'admin',      label: 'Administration' },
];
/* Das Thema, das der Reiter „Notfall & Krisenstab“ in Wissen öffnet. */
const WI_THEMA_NOTFALL = 'notfall';
const WI_PREFIX = 'wissen:';           // Kennung in der Bestätigungen-Liste
const WI_TAGE = 30;                    // Fenster für „zuletzt" in den Kennzahlen
const WI_BESTEHEN = 80;                // Bestehensgrenze, wenn nichts anderes gesetzt ist
// Die Werke – nur als Rückfall, wenn der Verwaltungsblock (STANDORTE) nicht geladen ist.
const WI_WERKE = ['HOL', 'SHB', 'WGC', 'SCH', 'EIS', 'DSO', 'ZAI', 'LEG', 'MEG', 'EWA'];

function wiArt(key) { return WI_ARTEN.find(a => a.key === key) || WI_ARTEN.find(a => a.key === 'artikel'); }
function wiAckId(id) { return WI_PREFIX + String(id || ''); }
function wiIstWissenAck(a) { return !!a && String(a.richtlinieId || '').indexOf(WI_PREFIX) === 0; }
function wiBeitragIdVon(a) { return wiIstWissenAck(a) ? String(a.richtlinieId).slice(WI_PREFIX.length) : ''; }
function wiNeueId(prefix) {
  return (prefix || 'b') + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36).padStart(2, '0');
}
/** Ein Kürzel aus einem Titel – für Themen, damit die Kennung lesbar bleibt. */
function wiSlug(text) {
  return String(text || '').toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'thema';
}
function _wiEsc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/**
 * Ein Artikel oder Schulungsmodul als HTML – aus einer Schreibweise, die
 * niemand lernen muss und die ein Textfeld verträgt:
 *
 *   Leerzeile           trennt Absätze
 *   # Überschrift       Zwischenüberschrift
 *   - Punkt             Aufzählung
 *   1. Schritt          nummerierte Schritte (große Ziffern)
 *   **fett**            Hervorhebung
 *   > Text              Hinweis-Kasten     >! Text  Warn-Kasten     >✓ Text  „Gut zu wissen"
 *   !! Titel: Text      ein Warnsignal als Karte (rot, mit Titel)
 *   :::mail … :::       eine nachgebaute E-Mail: Von:/An:/Betreff:/Hinweis:, dann „---", dann der Text;
 *                       [→ Beschriftung] wird darin zu einem Knopf, der nirgends hinführt
 *   :::code … :::       Zeilen, die genau so abzutippen sind (Schreibmaschinenschrift, Zeile für Zeile)
 *   `Schreibweise`      dasselbe mitten im Satz
 *   [[schaubild:name]]  ein Schaubild des RMS mit unseren Zahlen (WI_SCHAUBILDER: bereiche,
 *                       risikokurve, hauptrisiken, massnahmen, gf)
 *
 * Zeile für Zeile gelesen, damit eine Überschrift direkt über ihrer Liste
 * stehen darf – so schreibt man das nun einmal. Alles wird vorher
 * entschärft: Text bleibt Text.
 */
function wiTextHtml(text) {
  const out = [];
  let absatz = [], liste = [], nummern = [], kasten = null, signale = [], mail = null, code = null;
  const inline = (s) => _wiEsc(s).replace(/`([^`]+)`/g, '<code class="wi-code-inline">$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/\[→\s*([^\]]+)\]/g, '<span class="wi-mail-knopf">→ $1</span>');
  const absatzZu = () => { if (absatz.length) { out.push('<p>' + absatz.map(inline).join('<br>') + '</p>'); absatz = []; } };
  const listeZu = () => { if (liste.length) { out.push('<ul>' + liste.map(z => '<li>' + inline(z) + '</li>').join('') + '</ul>'); liste = []; } };
  const nummernZu = () => { if (nummern.length) { out.push('<ol class="wi-schritte">' + nummern.map(z => '<li><div>' + inline(z) + '</div></li>').join('') + '</ol>'); nummern = []; } };
  const kastenZu = () => { if (kasten) { out.push(`<div class="wi-box ${kasten.art}">` + kasten.zeilen.map(inline).join('<br>') + '</div>'); kasten = null; } };
  const signaleZu = () => { if (signale.length) { out.push('<div class="wi-signale">' + signale.map(s => `<div class="wi-signal"><b>${inline(s.titel)}</b>${s.text ? '<span>' + inline(s.text) + '</span>' : ''}</div>`).join('') + '</div>'); signale = []; } };
  const alleZu = () => { absatzZu(); listeZu(); nummernZu(); kastenZu(); signaleZu(); };
  const mailZu = () => {
    if (!mail) return;
    const kopf = mail.kopf.map(k => k.name === 'Hinweis'
      ? `<div class="wi-mail-warn">${inline(k.wert)}</div>`
      : `<div><span>${inline(k.name)}:</span> ${inline(k.wert)}</div>`).join('');
    out.push(`<div class="wi-mail"><div class="wi-mail-kopf">${kopf}</div><div class="wi-mail-text">${mail.text.map(inline).join('<br>')}</div></div>`);
    mail = null;
  };
  String(text || '').replace(/\r/g, '').split('\n').forEach(z => {
    const t = z.trim();
    // Abzutippende Zeilen bleiben, wie sie sind: keine Formatierung, nur entschärft.
    if (code) {
      if (t === ':::') { out.push('<pre class="wi-code">' + code.map(_wiEsc).join('\n') + '</pre>'); code = null; }
      else code.push(z.replace(/\s+$/, ''));
      return;
    }
    if (t === ':::code') { alleZu(); code = []; return; }
    if (mail) {
      if (t === ':::') { mailZu(); return; }
      if (t === '---') { mail.rumpf = true; return; }
      const m = !mail.rumpf && t.match(/^(Von|An|Betreff|Hinweis):\s*(.*)$/);
      if (m) mail.kopf.push({ name: m[1], wert: m[2] });
      else if (t || mail.rumpf) mail.text.push(t);
      return;
    }
    if (t === ':::mail') { alleZu(); mail = { kopf: [], text: [], rumpf: false }; return; }
    // Ein Schaubild des RMS (js/schaubild.js); die Seite füllt den Platzhalter mit unseren Zahlen.
    const bild = t.match(/^\[\[schaubild:([a-z]+)\]\]$/);
    if (bild) { alleZu(); out.push(`<div class="sb-bild" data-schaubild="${bild[1]}"></div>`); return; }
    if (!t) { alleZu(); return; }
    if (/^#+\s+/.test(t)) { alleZu(); out.push('<h4>' + inline(t.replace(/^#+\s+/, '')) + '</h4>'); return; }
    if (/^>/.test(t)) {
      const art = /^>!/.test(t) ? 'warn' : /^>✓/.test(t) ? 'ok' : 'info';
      const zeile = t.replace(/^>[!✓]?\s?/, '');
      if (!kasten || kasten.art !== art) { alleZu(); kasten = { art, zeilen: [] }; }
      kasten.zeilen.push(zeile); return;
    }
    if (/^!!\s+/.test(t)) {
      absatzZu(); listeZu(); nummernZu(); kastenZu();
      const m = t.replace(/^!!\s+/, '').match(/^([^:]{2,80}):\s*(.*)$/);
      signale.push(m ? { titel: m[1], text: m[2] } : { titel: t.replace(/^!!\s+/, ''), text: '' }); return;
    }
    if (/^\d+[.)]\s+/.test(t)) { absatzZu(); listeZu(); kastenZu(); signaleZu(); nummern.push(t.replace(/^\d+[.)]\s+/, '')); return; }
    if (/^[-*•]\s+/.test(t)) { absatzZu(); nummernZu(); kastenZu(); signaleZu(); liste.push(t.replace(/^[-*•]\s+/, '')); return; }
    listeZu(); nummernZu(); kastenZu(); signaleZu(); absatz.push(t);
  });
  mailZu(); alleZu();
  if (code) out.push('<pre class="wi-code">' + code.map(_wiEsc).join('\n') + '</pre>');   // ohne schließendes ::: geht nichts verloren
  return out.join('');
}

/**
 * Eine Schulung als Folien (für folien.js): eine Titelfolie, je Modul eine Folie,
 * und, wenn es einen gibt, der Hinweis auf den Wissenstest. Der Modultext steht in
 * `.vs-inhalt`; passt er nicht, verkleinert ihn der Rahmen.
 */
function wiFolienHtml(b) {
  const E = _wiEsc;
  const module = (b && Array.isArray(b.module)) ? b.module : [];
  const n = module.length, zwei = (i) => String(i).padStart(2, '0');
  const fragen = (b && Array.isArray(b.fragen)) ? b.fragen.length : 0;
  const titel = `<section class="vs-folie vs-titel"><div class="vs-linie"></div><h1>${E(b.titel)}</h1>${b.kurz ? `<p class="vs-unter">${E(b.kurz)}</p>` : ''}
    <p class="vs-fuss">${n} Module${b.dauer ? ` · ca. ${b.dauer} Minuten` : ''}${b.quelle ? ` · Quelle: ${E(b.quelle)}` : ''}</p></section>`;
  const seiten = module.map((m, i) => `<section class="vs-folie vs-modul"><div class="vs-modulnr">${zwei(i + 1)} / ${zwei(n)}</div>
    <h2>${E(m.titel)}</h2><div class="vs-inhalt">${wiTextHtml(m.text)}</div><p class="vs-fuss">${E(b.titel)}</p></section>`);
  const test = fragen ? `<section class="vs-folie vs-titel"><div class="vs-linie"></div><h1>Wissenstest</h1>
    <p class="vs-unter">${fragen} Fragen zu „${E(b.titel)}“, im RMS unter Wissen. Freiwillig und beliebig oft.</p></section>` : '';
  return titel + seiten.join('') + test;
}

/** Monate auf ein ISO-Datum – für die Wiederholung einer Schulung. */
function wiMonateSpaeter(iso, monate) {
  if (!iso || !(monate > 0)) return '';
  const d = new Date(iso);
  if (isNaN(d)) return '';
  d.setMonth(d.getMonth() + Number(monate));
  return d.toISOString();
}

/** Die Datei auf eine verlässliche Form bringen – fehlende Felder gefüllt, Fremdes weg. */
function wiNormalisieren(roh) {
  const d = (roh && typeof roh === 'object') ? roh : {};
  const themen = (Array.isArray(d.themen) ? d.themen : []).map(t => ({
    id: String(t.id || wiSlug(t.titel)), titel: String(t.titel || '').trim(), symbol: String(t.symbol || '📚'), kurz: String(t.kurz || ''),
    bereich: String(t.bereich || '').trim(),
  })).filter(t => t.id && t.titel);
  const beitraege = (Array.isArray(d.beitraege) ? d.beitraege : []).map(b => ({
    id: String(b.id || wiNeueId()), art: wiArt(b.art).key, thema: String(b.thema || ''),
    titel: String(b.titel || '').trim(), kurz: String(b.kurz || ''), url: String(b.url || ''), text: String(b.text || ''),
    quelle: String(b.quelle || ''), dauer: Math.max(0, Number(b.dauer) || 0), bild: String(b.bild || ''),
    geltung: Array.isArray(b.geltung) && b.geltung.length ? b.geltung.map(String) : ['ALLE'],
    fuer: [...new Set((Array.isArray(b.fuer) ? b.fuer : []).map(String))].filter(k => WI_ROLLEN.some(r => r.key === k)),
    aktiv: b.aktiv !== false, stand: String(b.stand || '1'),
    bestehen: Math.max(1, Math.min(100, Number(b.bestehen) || WI_BESTEHEN)),
    fragen: (Array.isArray(b.fragen) ? b.fragen : []).map(q => ({
      frage: String(q.frage || ''), optionen: (Array.isArray(q.optionen) ? q.optionen : []).map(String), richtig: Number(q.richtig) || 0,
    })),
    // Schulung: Einstieg, Lernziele, Zielgruppe, Pflicht, Wiederholung (Monate), Module
    intro: String(b.intro || ''), zielgruppe: String(b.zielgruppe || ''),
    ziele: (Array.isArray(b.ziele) ? b.ziele : String(b.ziele || '').split('\n')).map(z => String(z).trim()).filter(Boolean),
    pflicht: b.pflicht === true, wiederholung: Math.max(0, Number(b.wiederholung) || 0),
    module: (Array.isArray(b.module) ? b.module : []).map((m, i) => ({
      id: String(m.id || ('m' + (i + 1))), titel: String(m.titel || '').trim(), text: String(m.text || ''),
    })),
    erstelltAm: String(b.erstelltAm || ''), erstelltVon: String(b.erstelltVon || ''),
    geaendertAm: String(b.geaendertAm || ''), geaendertVon: String(b.geaendertVon || ''),
  })).filter(b => b.id);
  return { version: 1, themen, beitraege };
}

function wiThema(daten, id) { return ((daten && daten.themen) || []).find(t => t.id === String(id)) || null; }
function wiBeitrag(daten, id) { return ((daten && daten.beitraege) || []).find(b => b.id === String(id)) || null; }

/** Was einem Beitrag fehlt, um gespeichert zu werden – leer heißt: nichts. */
function wiBeitragFehler(b) {
  const f = [];
  if (!b || !String(b.titel || '').trim()) f.push('Ein Titel fehlt.');
  const art = wiArt(b && b.art).key;
  if ((art === 'video' || art === 'link') && !/^https?:\/\//i.test(String(b.url || '').trim()) && !/<iframe/i.test(String(b.url || '')))
    f.push(art === 'video' ? 'Eine Video-Adresse oder der Einbetten-Code fehlt.' : 'Eine Adresse (https://…) fehlt.');
  if (art === 'artikel' && !String(b.text || '').trim()) f.push('Der Text des Artikels fehlt.');
  if (art === 'schaubild' && !WI_SCHAUBILDER.some(s => s.key === b.bild)) f.push('Welches Schaubild? Bitte eines auswählen.');
  if (art === 'kurs') {
    const module = Array.isArray(b.module) ? b.module : [];
    if (!module.length) f.push('Eine Schulung braucht mindestens ein Modul.');
    module.forEach((m, i) => {
      if (!String(m.titel || '').trim()) f.push(`Modul ${i + 1} hat keinen Titel.`);
      if (!String(m.text || '').trim()) f.push(`Modul ${i + 1} hat keinen Inhalt.`);
    });
  }
  if (art === 'test' || (art === 'kurs' && Array.isArray(b.fragen) && b.fragen.length)) {
    const fragen = Array.isArray(b.fragen) ? b.fragen : [];
    if (!fragen.length) f.push('Ein Wissenstest braucht mindestens eine Frage.');
    fragen.forEach((q, i) => {
      const opts = (q.optionen || []).map(o => String(o || '').trim());
      if (!String(q.frage || '').trim()) f.push(`Frage ${i + 1} hat keinen Text.`);
      if (opts.filter(Boolean).length < 2) f.push(`Frage ${i + 1} braucht mindestens zwei Antworten.`);
      if (opts.some(o => !o)) f.push(`Frage ${i + 1} hat eine leere Antwort.`);
      if (!(q.richtig >= 0 && q.richtig < opts.length)) f.push(`Frage ${i + 1}: Welche Antwort ist richtig?`);
    });
  }
  return f;
}

/**
 * Sichtbar für diese Person: aktiv, im Geltungsbereich und, wenn der Beitrag
 * nur für bestimmte Rollen ist, mit einer davon. Fehlt die Rollenprüfung,
 * bleibt ein solcher Beitrag verborgen.
 */
function wiSichtbar(b, opt) {
  if (!b || b.aktiv === false) return false;
  const pruefe = opt && typeof opt.geltungSichtbar === 'function' ? opt.geltungSichtbar : null;
  if (pruefe && !pruefe(b.geltung)) return false;
  const fuer = Array.isArray(b.fuer) ? b.fuer : [];
  if (!fuer.length) return true;
  const hat = opt && typeof opt.rolleHat === 'function' ? opt.rolleHat : null;
  return !!hat && fuer.some(k => !!hat(k));
}

/** „Geschäftsleitung, Konzernsicht“ – für die Karte und den Dialog; leer, wenn für alle. */
function wiRollenText(b) {
  return (Array.isArray(b && b.fuer) ? b.fuer : []).map(k => (WI_ROLLEN.find(r => r.key === k) || { label: k }).label).join(', ');
}

/**
 * Der Stand einer Person zu einem Beitrag – aus ihren Nachweisen.
 * Bei einer Schulung zählt der Abschluss (alle Module, Test bestanden); mit
 * Wiederholung läuft er ab: `faelligAm` ist der Tag, ab dem die Auffrischung
 * ansteht, `gueltig` sagt, ob der Abschluss heute noch trägt.
 */
function wiStand(b, acks, jetzt) {
  const leer = { ack: null, gesehen: false, bestanden: false, score: 0, versuche: 0, am: '', erledigt: false, faelligAm: '', gueltig: false, abgelaufen: false };
  if (!b) return leer;
  const a = (acks || []).find(x => String(x.richtlinieId) === wiAckId(b.id) && String(x.version || '1') === String(b.stand || '1'));
  if (!a) return leer;
  const s = { ack: a, gesehen: !!a.gelesenAm, bestanden: !!a.quizBestanden, score: Number(a.quizScore) || 0,
    versuche: Number(a.quizVersuche) || 0, am: a.abgeschlossenAm || a.gelesenAm || '', erledigt: false, faelligAm: '', gueltig: false, abgelaufen: false };
  if (b.art === 'kurs') {
    const mitTest = Array.isArray(b.fragen) && b.fragen.length > 0;
    s.erledigt = !!a.abgeschlossenAm && (!mitTest || !!a.quizBestanden);
    s.faelligAm = s.erledigt ? wiMonateSpaeter(a.abgeschlossenAm, b.wiederholung) : '';
    const heute = jetzt ? new Date(jetzt).toISOString() : new Date().toISOString();
    s.abgelaufen = !!s.faelligAm && s.faelligAm <= heute;
    s.gueltig = s.erledigt && !s.abgelaufen;
  } else {
    s.erledigt = b.art === 'test' ? s.bestanden : s.gesehen;
    s.gueltig = s.erledigt;
  }
  return s;
}

/** Ein ISO-Datum als Tag: 18.09.2027 – ohne Uhrzeit, ohne Zeitzone. */
function wiTag(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : '';
}

/**
 * Der Modul-Fortschritt einer Schulung steht im Nachweis selbst (Spalte
 * „Fortschritt" der Bestätigungen-Liste): {"s":"<Stand>","m":["m1","m2"]}.
 * In SharePoint, nicht im Browser – auf einem anderen Gerät geht es dort
 * weiter, wo man aufgehört hat. Ein anderer Stand zählt nicht.
 */
function wiFortschrittVon(b, ack) {
  if (!b || !ack || !ack.fortschritt) return [];
  try {
    const f = JSON.parse(String(ack.fortschritt));
    if (!f || String(f.s || '1') !== String(b.stand || '1') || !Array.isArray(f.m)) return [];
    const ids = new Set((b.module || []).map(m => m.id));
    return f.m.map(String).filter(id => ids.has(id));
  } catch (e) { return []; }
}
function wiFortschrittText(b, module) {
  return JSON.stringify({ s: String((b && b.stand) || '1'), m: [...new Set((module || []).map(String))] });
}

/** Wo eine Schulung für diese Person steht – als Wort und als Farbe. */
function wiKursStatus(b, acks, jetzt) {
  const s = wiStand(b, acks, jetzt);
  if (s.gueltig) return { key: 'erledigt', text: 'abgeschlossen' + (s.faelligAm ? ', gültig bis ' + wiTag(s.faelligAm) : ''), stand: s };
  if (s.abgelaufen) return { key: 'faellig', text: 'Auffrischung fällig', stand: s };
  if (s.gesehen) return { key: 'laeuft', text: 'begonnen', stand: s };
  return { key: 'offen', text: b.pflicht ? 'Pflicht, noch offen' : 'noch nicht begonnen', stand: s };
}

/**
 * Pflichtschulungen: wie viele der Mitarbeitenden haben einen gültigen
 * Abschluss? `members` sind die Personen des Hauses (UPN); ohne sie gibt es
 * nur die Zahl der gültigen Abschlüsse, keine Quote.
 */
function wiPflichtQuote(daten, acks, members, jetzt) {
  const kurse = ((daten && daten.beitraege) || []).filter(b => b.art === 'kurs' && b.pflicht && b.aktiv !== false);
  const upns = (members || []).map(m => String((m && m.upn) || m || '').toLowerCase()).filter(Boolean);
  const imHaus = new Set(upns);
  return kurse.map(k => {
    const rel = (acks || []).filter(a => String(a.richtlinieId) === wiAckId(k.id) && String(a.version || '1') === String(k.stand || '1'));
    const gueltig = new Set(rel.filter(a => wiStand(k, [a], jetzt).gueltig).map(a => String(a.benutzerUpn || '').toLowerCase()).filter(Boolean));
    const ist = upns.length ? upns.filter(u => gueltig.has(u)).length : gueltig.size;
    const soll = upns.length;
    // Gäste (z. B. die Gienanth-Konten) stehen nicht in der Personenliste des Hauses:
    // Sie gehören nicht in die Quote, aber ihre Abschlüsse dürfen nicht fehlen.
    const extern = upns.length ? [...gueltig].filter(u => !imHaus.has(u)).length : 0;
    return { kurs: k, soll, ist, extern, gueltig: gueltig.size, quote: soll ? Math.round(ist / soll * 100) : null };
  });
}

/**
 * Kennzahlen über die Bibliothek – für Cockpit und Audit Report.
 * `acks` sind die Nachweise ALLER Personen (Admin-Sicht); mit den eigenen
 * ergibt sich nur der eigene Stand.
 */
function wiKennzahlen(daten, acks, opt) {
  const o = opt || {};
  const jetzt = o.jetzt ? new Date(o.jetzt) : new Date();
  const grenze = new Date(jetzt.getTime() - (o.tage || WI_TAGE) * 86400000).toISOString();
  const beitraege = ((daten && daten.beitraege) || []).filter(b => b.aktiv !== false);
  const ids = new Set(beitraege.map(b => b.id));
  const rel = (acks || []).filter(a => wiIstWissenAck(a) && ids.has(wiBeitragIdVon(a)));
  const personen = new Set(rel.map(a => String(a.benutzerUpn || '').toLowerCase()).filter(Boolean));
  const zuletzt = rel.filter(a => (a.abgeschlossenAm || a.gelesenAm || '') >= grenze);
  const tests = beitraege.filter(b => b.art === 'test');
  const testIds = new Set(tests.map(t => t.id));
  const testAcks = rel.filter(a => testIds.has(wiBeitragIdVon(a)) && Number(a.quizVersuche) > 0);
  const bestanden = testAcks.filter(a => a.quizBestanden);
  const kurse = beitraege.filter(b => b.art === 'kurs');
  const kursAbschluesse = kurse.reduce((n, k) => n + rel.filter(a => wiBeitragIdVon(a) === k.id && wiStand(k, [a], jetzt).gueltig).length, 0);
  return {
    beitraege: beitraege.length, themen: ((daten && daten.themen) || []).length,
    videos: beitraege.filter(b => b.art === 'video').length, artikel: beitraege.filter(b => b.art === 'artikel').length,
    links: beitraege.filter(b => b.art === 'link').length, tests: tests.length,
    kurse: kurse.length, pflichtKurse: kurse.filter(k => k.pflicht).length, kursAbschluesse,
    personen: personen.size, nachweise: rel.length, zuletzt: zuletzt.length,
    testTeilnahmen: testAcks.length, testBestanden: bestanden.length,
    quote: testAcks.length ? Math.round(bestanden.length / testAcks.length * 100) : 0,
  };
}

/** Je Beitrag: wie viele Personen gesehen, wie viele Tests bestanden, Ø Ergebnis. */
function wiAuswertung(daten, acks) {
  return ((daten && daten.beitraege) || []).map(b => {
    const rel = (acks || []).filter(a => String(a.richtlinieId) === wiAckId(b.id));
    const gesehen = new Set(rel.filter(a => a.gelesenAm).map(a => String(a.benutzerUpn || '').toLowerCase())).size;
    const teil = rel.filter(a => Number(a.quizVersuche) > 0);
    const best = teil.filter(a => a.quizBestanden).length;
    const schnitt = teil.length ? Math.round(teil.reduce((s, a) => s + (Number(a.quizScore) || 0), 0) / teil.length) : 0;
    const gueltig = b.art === 'kurs' ? new Set(rel.filter(a => wiStand(b, [a]).gueltig).map(a => String(a.benutzerUpn || '').toLowerCase())).size : 0;
    const abgelaufen = b.art === 'kurs' ? new Set(rel.filter(a => wiStand(b, [a]).abgelaufen).map(a => String(a.benutzerUpn || '').toLowerCase())).size : 0;
    return { beitrag: b, gesehen, teilnahmen: teil.length, bestanden: best, schnitt, gueltig, abgelaufen };
  });
}

/* ── Der Startbestand ──
   Themen mit je einem Artikel und einem Wissenstest, dazu zwei Schulungen – allgemein gehalten, damit
   sie in jedem Werk stimmen. Ein Vorschlag zum Anpassen, keine Hausregel: Wo
   ein Regelwerk etwas anderes sagt, gilt das Regelwerk. Videos stehen bewusst
   nicht drin – die dreht das Haus selbst oder wählt sie aus. */
const WI_STARTBESTAND = {
  themen: [
    { id: 'grundlagen',   titel: 'Sicherheit verstehen',     symbol: '🧭', kurz: 'Was wir schützen und wie viel Schutz sich lohnt.', bereich: 'Informationssicherheit' },
    { id: 'phishing',     titel: 'Phishing & E-Mail',        symbol: '🎣', kurz: 'Die häufigste Tür für Angreifer, und die, die jede:r selbst zuhält.', bereich: 'Informationssicherheit' },
    { id: 'passwoerter',  titel: 'Passwörter & Zugänge',     symbol: '🔑', kurz: 'Ein Dienst, ein Passwort, ein zweiter Faktor.', bereich: 'Informationssicherheit' },
    { id: 'arbeitsplatz', titel: 'Arbeitsplatz & unterwegs', symbol: '💼', kurz: 'Bildschirm, Schreibtisch, Homeoffice, Bahn.', bereich: 'Informationssicherheit' },
    { id: 'melden',       titel: 'Vorfall melden',           symbol: '🚨', kurz: 'Lieber einmal zu viel als einmal zu spät.', bereich: 'Informationssicherheit' },
    { id: 'ki',           titel: 'KI im Arbeitsalltag',      symbol: '🤖', kurz: 'Was in einen KI-Chat darf: und was nicht.', bereich: 'Informationssicherheit' },
    { id: 'datenschutz',  titel: 'Datenschutz im Alltag',    symbol: '🛡️', kurz: 'Was personenbezogen ist: und was daraus folgt.', bereich: 'Datenschutz' },
    { id: 'verhalten',    titel: 'Verhaltenskodex & Compliance', symbol: '⚖️', kurz: 'Geschenke, Einladungen, Interessenkonflikte, und wo man Bedenken loswird.', bereich: 'Compliance & Verhalten' },
    { id: 'arbeitssicherheit', titel: 'Sicher arbeiten',    symbol: '🦺', kurz: 'Schutzausrüstung, Beinaheunfälle, das Recht, Nein zu sagen.', bereich: 'Arbeitssicherheit' },
    { id: 'prozesse',     titel: 'Prozesse & BPMN',          symbol: '🔀', kurz: 'Abläufe lesen, aufschreiben und im RMS modellieren.', bereich: 'Qualität & Umwelt' },
  ],
  beitraege: [
    { id: 'start-verhalten-artikel', art: 'artikel', thema: 'verhalten', titel: 'Geschenke, Einladungen, Interessenkonflikte: die drei Alltagsfragen', dauer: 3,
      kurz: 'Die meisten Compliance-Fragen sind keine Rechtsfragen, sondern Anstandsfragen mit einer Grenze.',
      text: `Compliance klingt nach Juristerei. Im Alltag sind es drei Fragen, die immer wieder auftauchen, und für alle drei gibt es eine einfache Prüfung: **Würde ich es meiner Vorgesetzten, einem Kunden und der Zeitung genauso erzählen?**

# Geschenke und Einladungen
- **Annehmen** darf man, was üblich und geringwertig ist: der Kalender, die Flasche Wein, das Mittagessen im Rahmen eines Termins.
- **Melden oder ablehnen** muss man, was darüber hinausgeht oder zeitlich in eine Entscheidung fällt. Eine Einladung zum Fußballspiel in der Woche der Auftragsvergabe hat ein Geschmäckle, auch wenn nichts dahintersteckt.
- **Geben** gilt genauso: Wer Amtsträgern oder Einkäufern etwas schenkt, bewegt sich schnell im Strafrecht. Im Zweifel vorher fragen.

# Interessenkonflikte
Ein Interessenkonflikt ist kein Vorwurf, sondern eine Situation: Die Schwester arbeitet beim Lieferanten, der Freund bewirbt sich, man hält Anteile an einem Wettbewerber. **Der Fehler ist nicht die Situation. Der Fehler ist, sie zu verschweigen.** Offenlegen, und die Entscheidung trifft jemand anderes.

# Wettbewerb
Preise, Kunden, Gebiete, Konditionen. Darüber spricht man mit Wettbewerbern nicht. Auch nicht „unter uns" auf der Messe, auch nicht im Verband. Kommt es dazu, das Gespräch beenden und den Vorfall melden.

# Bedenken loswerden
Wer etwas beobachtet, das nicht in Ordnung ist, hat Wege: Vorgesetzte, Compliance, oder (wenn das nicht geht) das **Hinweisgebersystem**, auch anonym. Wer hinweist, ist geschützt; Nachteile für einen Hinweis sind selbst ein Verstoß.

>✓ Die Regel für den Zweifel: erst fragen, dann handeln. Eine Rückfrage kostet zehn Minuten. Ein Verstoß kostet die Stelle. Manchmal mehr.` },
    { id: 'start-verhalten-test', art: 'test', thema: 'verhalten', titel: 'Wissenstest: Verhaltenskodex', dauer: 2, bestehen: 80,
      kurz: 'Vier Fragen.',
      fragen: [
        { frage: 'Ein Lieferant lädt Sie in der Woche der Auftragsvergabe zum Bundesligaspiel mit Hotel ein. Was ist richtig?', optionen: ['Annehmen: das ist Kundenpflege.', 'Ablehnen oder vorher offenlegen und entscheiden lassen. Der Zeitpunkt ist das Problem.', 'Annehmen, aber niemandem erzählen.'], richtig: 1 },
        { frage: 'Ihr Bruder bewirbt sich in Ihrer Abteilung, Sie sitzen im Auswahlgespräch. Was tun Sie?', optionen: ['Nichts sagen, aber besonders streng sein.', 'Den Interessenkonflikt offenlegen und die Auswahl anderen überlassen.', 'Das Gespräch führen: Familie ist Privatsache.'], richtig: 1 },
        { frage: 'Auf der Messe erzählt ein Wettbewerber, er erhöhe im Januar die Preise um 5 %, und fragt nach Ihren Plänen. Was tun Sie?', optionen: ['Höflich eine grobe Zahl nennen.', 'Das Gespräch beenden und den Vorfall melden.', 'Zuhören, aber nichts sagen: zuhören ist erlaubt.'], richtig: 1 },
        { frage: 'Sie beobachten, dass Prüfprotokolle nachträglich geändert werden. Was ist der richtige Weg?', optionen: ['Abwarten, ob es jemand anderem auffällt.', 'Vorgesetzte oder Compliance ansprechen, oder das Hinweisgebersystem nutzen, auch anonym.', 'Die Kollegen direkt beschuldigen.'], richtig: 1 },
      ] },
    { id: 'start-arbeitssicherheit-artikel', art: 'artikel', thema: 'arbeitssicherheit', titel: 'Sicher arbeiten: vier Gewohnheiten, die Unfälle verhindern', dauer: 3,
      kurz: 'Schutzausrüstung, Beinaheunfälle, das Recht, Nein zu sagen, und warum Melden kein Petzen ist.',
      text: `Die meisten Unfälle passieren nicht bei den gefährlichen Arbeiten, sondern bei den gewohnten: der schnelle Handgriff ohne Handschuh, der Weg über die Palette statt außen herum, die Maschine, die „nur kurz" ohne Schutz läuft.

# Vier Gewohnheiten
1. **Schutzausrüstung tragen, immer, nicht meistens.** Helm, Brille, Handschuhe, Sicherheitsschuhe, Gehörschutz: Was die Unterweisung für den Bereich vorsieht, gilt für die zwei Minuten genauso wie für die Schicht.
2. **Wege sind Wege.** Markierte Verkehrswege einhalten, nicht über Material klettern, Fluchtwege und Feuerlöscher frei halten. Stapler haben Vorfahrt, und tote Winkel.
3. **Beinaheunfälle melden.** Der Stein, der neben Ihnen einschlug, das Kabel, über das Sie fast gestolpert wären: Was heute fast passiert ist, passiert morgen jemand anderem. Die Meldung ist kein Petzen, sondern die einzige Chance, es vorher zu ändern.
4. **Nein sagen dürfen.** Wer eine Arbeit für gefährlich hält, darf sie unterbrechen und Rücksprache halten. Niemand muss eine Anweisung ausführen, die ihn in Gefahr bringt.

# Im Notfall
- **Erste Hilfe:** Wer die Ersthelfer im Bereich sind, steht am Aushang. Merken, bevor es nötig ist.
- **Melden:** Notruf absetzen, Vorgesetzte informieren, den Unfall im Verbandbuch eintragen, auch die kleine Schnittwunde. Ohne Eintrag gibt es später keinen Versicherungsschutz.
- **Ruhe bewahren:** erst sichern (Maschine aus, Bereich absperren), dann helfen.

>✓ Sicherheit ist keine Regel gegen die Arbeit, sondern die Bedingung, dass alle abends heimkommen. Wer sie ernst nimmt, wird nicht belächelt. Wer sie überspringt, wird angesprochen.` },
    { id: 'start-arbeitssicherheit-test', art: 'test', thema: 'arbeitssicherheit', titel: 'Wissenstest: Sicher arbeiten', dauer: 2, bestehen: 80,
      kurz: 'Vier Fragen.',
      fragen: [
        { frage: 'Ein Kabel liegt quer über dem Weg, Sie stolpern fast, nichts passiert. Was tun Sie?', optionen: ['Nichts: es ist ja nichts passiert.', 'Kabel sichern und den Beinaheunfall melden.', 'Kollegen warnen, das reicht.'], richtig: 1 },
        { frage: 'Sie sollen „nur kurz" ohne Schutzbrille an der Maschine nachjustieren. Was gilt?', optionen: ['Kurz geht ohne.', 'Schutzausrüstung gilt auch für zwei Minuten.', 'Nur, wenn die Vorgesetzte es sagt.'], richtig: 1 },
        { frage: 'Sie halten eine angewiesene Arbeit für gefährlich. Dürfen Sie sie unterbrechen?', optionen: ['Nein, Anweisung ist Anweisung.', 'Ja: unterbrechen und Rücksprache halten.', 'Nur mit Betriebsrat.'], richtig: 1 },
        { frage: 'Eine kleine Schnittwunde, ein Pflaster. Muss das ins Verbandbuch?', optionen: ['Nein, nur größere Verletzungen.', 'Ja: ohne Eintrag fehlt später der Versicherungsschutz.', 'Nur, wenn es blutet.'], richtig: 1 },
      ] },
    { id: 'start-phishing-artikel', art: 'artikel', thema: 'phishing', titel: 'Phishing erkennen in 60 Sekunden', dauer: 2,
      kurz: 'Fünf Merkmale, die fast jede betrügerische Mail verraten.',
      text: `Phishing-Mails sehen heute echt aus: richtiges Logo, korrektes Deutsch, oft sogar ein bekannter Absendername. Verraten tun sie sich trotzdem, meist an mehr als einem dieser Punkte.

# Fünf Merkmale
- **Druck.** „Sofort", „letzte Mahnung", „Konto wird gesperrt". Wer Sie zur Eile treibt, will, dass Sie nicht nachdenken.
- **Der Absender hinter dem Namen.** Der Anzeigename ist frei wählbar. Entscheidend ist die Adresse dahinter, und ob sie wirklich zur genannten Firma passt.
- **Der Link hinter dem Text.** Mit der Maus über den Link fahren, ohne zu klicken: Die Zieladresse erscheint unten im Fenster. Passt sie nicht zum Text, ist es Phishing.
- **Anhänge, die niemand angekündigt hat.** Rechnungen, Bewerbungen, „Dokument freigegeben", von Absendern, mit denen Sie gerade nichts zu tun haben.
- **Die ungewöhnliche Bitte.** Zugangsdaten eingeben, Gutscheine kaufen, eine Überweisung „schnell" freigeben. Kein seriöser Prozess läuft so.

# Was tun
Nicht klicken, nicht antworten, nicht weiterleiten. Die Mail über die Melden-Funktion an die IT geben oder ein Ticket anlegen, auch wenn Sie nicht sicher sind. Eine Fehlmeldung kostet eine Minute; ein Klick kann Tage kosten.

Und wenn schon geklickt wurde: sofort melden. Wer schnell Bescheid sagt, macht nichts falsch. Wer schweigt, gibt dem Angreifer Zeit.` },
    { id: 'start-phishing-test', art: 'test', thema: 'phishing', titel: 'Wissenstest: Phishing', dauer: 3, bestehen: 80,
      kurz: 'Fünf Fragen: die Reihenfolge ist jedes Mal anders.',
      fragen: [
        { frage: 'Eine Mail vom „Geschäftsführer" bittet Sie, dringend Gutscheinkarten zu kaufen und die Codes zu schicken. Was tun Sie?',
          optionen: ['Kaufen: der Chef hat es eilig.', 'Auf einem anderen Weg (Telefon, persönlich) nachfragen und die Mail melden.', 'Antworten und um Bestätigung per Mail bitten.'], richtig: 1 },
        { frage: 'Woran erkennen Sie, wohin ein Link wirklich führt?',
          optionen: ['Am blauen, unterstrichenen Text.', 'An der Zieladresse, die erscheint, wenn man mit der Maus über den Link fährt.', 'Am Logo in der Mail.'], richtig: 1 },
        { frage: 'Was ist das sicherste Zeichen für Phishing?',
          optionen: ['Rechtschreibfehler.', 'Ein fremdes Logo.', 'Zeitdruck plus die Bitte um Zugangsdaten, Geld oder einen Klick.'], richtig: 2 },
        { frage: 'Sie haben auf einen Link geklickt und Ihr Passwort eingegeben, dann kommen Zweifel. Was jetzt?',
          optionen: ['Abwarten, ob etwas passiert.', 'Sofort melden und das Passwort ändern.', 'Die Mail löschen, dann ist es erledigt.'], richtig: 1 },
        { frage: 'Der Anzeigename einer Mail lautet „DIHAG IT-Support". Was bedeutet das?',
          optionen: ['Die Mail kommt sicher von der IT.', 'Nichts: der Anzeigename ist frei wählbar, die Adresse dahinter zählt.', 'Die Mail wurde geprüft.'], richtig: 1 },
      ] },
    { id: 'start-passwoerter-artikel', art: 'artikel', thema: 'passwoerter', titel: 'Ein Dienst, ein Passwort und ein zweiter Faktor', dauer: 2,
      kurz: 'Warum Länge wichtiger ist als Sonderzeichen und wieso ein Passwort nie zweimal verwendet wird.',
      text: `Passwörter werden nicht erraten, sie werden gestohlen, aus Datenlecks bei irgendeinem Online-Dienst. Wer dort dasselbe Passwort benutzt wie im Unternehmen, hat dem Angreifer die Tür aufgeschlossen.

# Drei Regeln
- **Jeder Dienst ein eigenes Passwort.** Ein Passwortmanager merkt sie sich. Sie merken sich nur eines.
- **Lang schlägt kompliziert.** Vier zusammenhanglose Wörter („KaffeeGießereiMondSchraube") sind sicherer als „P@ssw0rt!" und leichter zu merken.
- **Zweiter Faktor überall, wo es ihn gibt.** Die App auf dem Telefon macht ein gestohlenes Passwort wertlos.

# Was nie
- Passwörter per Mail, Chat oder Zettel weitergeben, auch nicht an die IT. Die IT fragt nicht danach.
- Eine MFA-Anfrage bestätigen, die Sie nicht selbst ausgelöst haben. Genau das ist der Angriff („MFA-Müdigkeit"): So lange Anfragen schicken, bis jemand auf „Ja" tippt.

Wenn Sie den Verdacht haben, ein Passwort sei bekannt geworden: ändern und melden, in dieser Reihenfolge, und beides heute.` },
    { id: 'start-passwoerter-test', art: 'test', thema: 'passwoerter', titel: 'Wissenstest: Passwörter & MFA', dauer: 2, bestehen: 80,
      kurz: 'Vier Fragen.',
      fragen: [
        { frage: 'Welches Passwort ist am sichersten?', optionen: ['P@ss2024!', 'Vier zusammenhanglose Wörter mit über 20 Zeichen', 'Der Name des Haustiers mit Geburtsjahr'], richtig: 1 },
        { frage: 'Ihr Telefon zeigt eine MFA-Anfrage, obwohl Sie sich gerade nirgends anmelden. Was tun Sie?', optionen: ['Bestätigen: wird schon die IT sein.', 'Ablehnen und melden, das Passwort ändern.', 'Ignorieren, das hört von selbst auf.'], richtig: 1 },
        { frage: 'Darf dasselbe Passwort für den Firmenzugang und einen Online-Shop verwendet werden?', optionen: ['Ja, wenn es lang genug ist.', 'Nein: ein Datenleck beim Shop öffnet sonst den Firmenzugang.', 'Ja, wenn MFA aktiv ist.'], richtig: 1 },
        { frage: 'Die „IT" ruft an und braucht Ihr Passwort, um ein Problem zu lösen. Was ist richtig?', optionen: ['Nennen: die IT hat ohnehin Zugriff.', 'Nie nennen: Die IT braucht Ihr Passwort nicht. Auflegen und melden.', 'Nur den ersten Teil nennen.'], richtig: 1 },
      ] },
    { id: 'start-arbeitsplatz-artikel', art: 'artikel', thema: 'arbeitsplatz', titel: 'Bildschirm, Schreibtisch, Bahn: Sicherheit ohne Technik', dauer: 2,
      kurz: 'Die Gewohnheiten, die kein Virenscanner ersetzt.',
      text: `Die meisten Informationen gehen nicht durch Hacker verloren, sondern durch Alltag: ein Ausdruck am Drucker, ein offener Bildschirm, ein Gespräch im Zug.

# Am Arbeitsplatz
- **Bildschirm sperren**, sobald Sie aufstehen. Windows-Taste + L. Es dauert eine Sekunde.
- **Schreibtisch am Abend leer**: Ausdrucke mit personenbezogenen oder vertraulichen Angaben in den Schrank oder in den Schredder, nicht in den Papierkorb.
- **Besucher begleiten.** Wer ohne Begleitung durchs Haus geht, gehört angesprochen. Freundlich, aber immer.

# Unterwegs und zu Hause
- **Öffentliches WLAN nur mit VPN.** Ohne VPN liest jeder im selben Netz mit.
- **Blickschutz im Zug**: oder das Dokument später öffnen. Über die Schulter lesen ist keine Kunst.
- **Geräte nie im Auto lassen**, auch nicht kurz. Ein Laptop im Kofferraum ist ein Laptop weniger.
- **Verlust sofort melden**, damit das Gerät gesperrt werden kann. Das ist wichtiger als die Frage nach der Schuld.

Und: Dienstliches auf dienstlichen Geräten. Der private Rechner hat keine Verschlüsselung, keine Sperre, keinen Schutz, und die Familie hat Zugriff.` },
    { id: 'start-arbeitsplatz-test', art: 'test', thema: 'arbeitsplatz', titel: 'Wissenstest: Arbeitsplatz & unterwegs', dauer: 2, bestehen: 80,
      kurz: 'Vier Fragen.',
      fragen: [
        { frage: 'Sie verlassen den Platz für zwei Minuten. Der Bildschirm …', optionen: ['… bleibt offen, das lohnt sich nicht.', '… wird gesperrt (Windows + L).', '… wird ausgeschaltet.'], richtig: 1 },
        { frage: 'Im Zug wollen Sie eine Kalkulation öffnen. Was ist richtig?', optionen: ['Öffnen, es sieht ja niemand hin.', 'Mit Blickschutz arbeiten oder warten, bis Sie allein sind.', 'Auf dem privaten Handy öffnen.'], richtig: 1 },
        { frage: 'Ein Ausdruck mit Gehaltsdaten wird nicht mehr gebraucht. Wohin damit?', optionen: ['Papierkorb.', 'Schredder oder verschlossener Datenschutzbehälter.', 'Auf dem Drucker liegen lassen.'], richtig: 1 },
        { frage: 'Das Diensthandy ist weg. Was ist der erste Schritt?', optionen: ['Ein paar Tage suchen.', 'Sofort melden, damit es gesperrt werden kann.', 'Eine neue SIM-Karte bestellen.'], richtig: 1 },
      ] },
    { id: 'start-datenschutz-artikel', art: 'artikel', thema: 'datenschutz', titel: 'Personenbezogene Daten: was das ist und was daraus folgt', dauer: 3,
      kurz: 'Name, Mail, Kennzeichen, Foto: alles, was auf einen Menschen zeigt.',
      text: `Personenbezogen ist alles, was sich einer Person zuordnen lässt: Name, Adresse, E-Mail, Telefonnummer, Personalnummer, Foto, Kfz-Kennzeichen, IP-Adresse, ein Gehalt, ein Krankheitstag. Nicht nur das, was „geheim" ist.

# Vier Grundsätze, die im Alltag reichen
- **Zweck.** Daten nur für den Zweck verwenden, für den sie erhoben wurden. Die Telefonliste ist für die Arbeit da, nicht für die Geburtstagsrunde.
- **So wenig wie nötig.** Nicht alles abfragen, was interessant wäre, nur, was gebraucht wird.
- **Nur, wer es braucht.** Eine Liste mit Krankheitstagen gehört nicht in die Abteilungsmail. Weitergabe an Dritte (auch an Dienstleister) nur mit Grundlage.
- **Nicht länger als nötig.** Was erledigt ist, wird gelöscht oder nach Vorgabe archiviert.

# Besondere Vorsicht
Gesundheit, Religion, Gewerkschaft, Herkunft: Solche Angaben sind besonders geschützt. Sie gehören nicht in Freitextfelder, nicht in Chats und nicht in Tabellen, die „nur intern" sind.

# Wenn etwas schiefgeht
Eine Mail an den falschen Verteiler, ein verlorener USB-Stick, ein Ausdruck am falschen Drucker: **innerhalb von 72 Stunden** muss das Unternehmen unter Umständen die Aufsichtsbehörde informieren. Die Frist läuft ab dem Bekanntwerden. Deshalb sofort melden, nicht erst am Wochenende darüber nachdenken.` },
    { id: 'start-datenschutz-test', art: 'test', thema: 'datenschutz', titel: 'Wissenstest: Datenschutz', dauer: 2, bestehen: 80,
      kurz: 'Vier Fragen.',
      fragen: [
        { frage: 'Welche Angabe ist personenbezogen?', optionen: ['Das Kfz-Kennzeichen eines Mitarbeiters.', 'Die Anzahl der Mitarbeitenden im Werk.', 'Der Jahresumsatz.'], richtig: 0 },
        { frage: 'Ein Kollege bittet um die Telefonliste für eine private Einladung. Was gilt?', optionen: ['Kein Problem, die ist ja intern.', 'Nein: die Liste ist für den dienstlichen Zweck da.', 'Nur die Handynummern.'], richtig: 1 },
        { frage: 'Sie haben eine Gehaltsübersicht an einen falschen Verteiler gesendet. Was jetzt?', optionen: ['Rückruf der Mail und abwarten.', 'Sofort melden: die Frist gegenüber der Aufsicht kann 72 Stunden betragen.', 'Die Empfänger bitten, es zu löschen, damit ist es erledigt.'], richtig: 1 },
        { frage: 'Welche Angabe ist besonders geschützt?', optionen: ['Die Abteilung.', 'Ein Krankheitsgrund.', 'Die Personalnummer.'], richtig: 1 },
      ] },
    { id: 'start-melden-artikel', art: 'artikel', thema: 'melden', titel: 'Lieber einmal zu viel: Was, wann, wem melden', dauer: 2,
      kurz: 'Ein Sicherheitsvorfall ist kein Fehler, den man versteckt. Er ist eine Information, die andere schützt.',
      text: `Die teuersten Vorfälle sind die, von denen die IT zu spät erfährt. Niemand wird für eine Meldung getadelt, auch nicht, wenn sich der Verdacht als harmlos herausstellt.

# Was gemeldet wird
- Eine verdächtige Mail, auch wenn Sie nicht geklickt haben.
- Ein Klick, eine Eingabe, ein geöffneter Anhang, und danach ein ungutes Gefühl.
- Ein verlorenes oder gestohlenes Gerät, ein USB-Stick unbekannter Herkunft.
- Ein Rechner, der sich plötzlich anders verhält: langsam, Fenster, die aufgehen, Dateien, die sich nicht öffnen lassen.
- Daten am falschen Ort: eine Mail an den falschen Empfänger, ein Ausdruck am falschen Drucker.
- Fremde Personen ohne Begleitung in Bereichen, in die sie nicht gehören.

# Wann
Sofort. Nicht nach dem Meeting, nicht nach Feierabend. Bei einem Verschlüsselungsverdacht: Netzwerkkabel ziehen oder WLAN aus, Gerät **nicht** ausschalten, und anrufen.

# Wem
Über das Ticketsystem oder telefonisch an die IT; wenn es schnell gehen muss, zusätzlich an die Vorgesetzten. Bei personenbezogenen Daten erfährt es zusätzlich der Datenschutz. Die Kontaktwege stehen in den Regelwerken und (für den Ernstfall) im Notfallplan.

Was Sie nicht tun: den Vorfall selbst „reparieren", Beweise löschen oder abwarten, ob es von allein weggeht.` },
    { id: 'start-melden-test', art: 'test', thema: 'melden', titel: 'Wissenstest: Vorfall melden', dauer: 2, bestehen: 80,
      kurz: 'Drei Fragen.',
      fragen: [
        { frage: 'Ihr Rechner zeigt eine Meldung, dass Ihre Dateien verschlüsselt wurden. Was ist richtig?', optionen: ['Rechner ausschalten und neu starten.', 'Vom Netz trennen, eingeschaltet lassen, sofort die IT anrufen.', 'Erst einmal den Anweisungen auf dem Bildschirm folgen.'], richtig: 1 },
        { frage: 'Sie haben eine verdächtige Mail erhalten, aber nichts angeklickt. Melden?', optionen: ['Nein, es ist ja nichts passiert.', 'Ja: die Meldung schützt die Kolleginnen und Kollegen, die dieselbe Mail bekommen.', 'Nur, wenn sie noch einmal kommt.'], richtig: 1 },
        { frage: 'Wann wird ein Vorfall gemeldet?', optionen: ['Nach Feierabend, wenn Ruhe ist.', 'Sofort: jede Stunde zählt.', 'Nachdem man selbst versucht hat, ihn zu beheben.'], richtig: 1 },
      ] },
    { id: 'start-ki-artikel', art: 'artikel', thema: 'ki', titel: 'Was in einen KI-Chat darf und was nicht', dauer: 3,
      kurz: 'KI-Assistenten sind Werkzeuge. Was Sie hineingeben, verlässt das Haus.',
      text: `Ein KI-Chat ist ein Dienst eines fremden Anbieters. Was Sie eingeben, wird dort verarbeitet, je nach Dienst auch gespeichert und zum Training verwendet. Der Maßstab ist deshalb einfach: **Was Sie nicht auf eine Postkarte schreiben würden, gehört nicht in einen öffentlichen KI-Chat.**

# Nicht hinein
- Personenbezogene Daten: Namen von Mitarbeitenden, Kunden, Bewerbern; Mails mit Absendern; Gehälter; Beurteilungen.
- Vertrauliches: Kalkulationen, Angebote, Verträge, Zeichnungen, Rezepturen, Quellcode, Kundenlisten, Strategiepapiere.
- Zugangsdaten, interne Adressen, Systemnamen.

# Darf hinein
- Allgemeine Fragen, Formulierungshilfen für Texte ohne vertrauliche Inhalte, öffentliche Informationen, Übersetzungen unkritischer Texte.
- Alles, was das Haus über einen **freigegebenen** Dienst mit Vertrag und ohne Training erlaubt. Welche das sind, sagt das KI-Regelwerk.

# Und das Ergebnis
KI erfindet. Zahlen, Paragrafen, Quellen und Zitate immer prüfen, bevor sie in ein Dokument wandern. Verantwortlich bleibt, wer das Ergebnis verwendet. Nicht das Werkzeug.

Im Zweifel: Namen und Zahlen entfernen, allgemein fragen, oder den Anwendungsfall über den KI-Antrag freigeben lassen.` },
    { id: 'start-ki-test', art: 'test', thema: 'ki', titel: 'Wissenstest: KI im Arbeitsalltag', dauer: 2, bestehen: 80,
      kurz: 'Vier Fragen.',
      fragen: [
        { frage: 'Sie wollen eine Kundenmail freundlicher formulieren lassen. Was ist richtig?', optionen: ['Die ganze Mail samt Name und Angebotspreis einfügen.', 'Namen, Firmen und Zahlen entfernen, oder einen freigegebenen Dienst nutzen.', 'Nur den Betreff einfügen, den Rest im Kopf behalten.'], richtig: 1 },
        { frage: 'Ein KI-Chat nennt einen Paragrafen als Beleg. Was tun Sie?', optionen: ['Übernehmen: die KI hat den Text gelesen.', 'Prüfen, ob es den Paragrafen gibt und ob er das sagt.', 'Den Paragrafen weglassen, den Rest übernehmen.'], richtig: 1 },
        { frage: 'Welche Eingabe ist in einem öffentlichen KI-Chat in Ordnung?', optionen: ['Die Kalkulation eines Angebots.', 'Eine allgemeine Frage zur Formatierung einer Tabelle.', 'Die Bewerbungsunterlagen eines Kandidaten.'], richtig: 1 },
        { frage: 'Wer ist verantwortlich, wenn ein KI-Ergebnis falsch in ein Dokument gelangt?', optionen: ['Der Anbieter der KI.', 'Die Person, die das Ergebnis verwendet hat.', 'Niemand: es war die KI.'], richtig: 1 },
      ] },
    // Zwei Schaubilder: Das Bild zeichnet das RMS (js/schaubild.js), die Zahlen kommen aus den Registern.
    { id: 'start-schaubild-bereiche', art: 'schaubild', bild: 'bereiche', thema: 'grundlagen', titel: 'Informations-, IT- und Cybersicherheit: was wozu gehört', dauer: 3,
      kurz: 'Drei Begriffe in einem Bild, mit unseren Assets aus dem Register.',
      text: `Die drei Begriffe werden oft durcheinander benutzt. Sie decken verschiedene Flächen ab, und daran hängt, wer sich um was kümmert.

# IT-Sicherheit
Der innere Kreis: unsere eigenen Systeme, also Anwendungen, Server, Netze und Endgeräte. Sie betreibt und schützt die IT.

# Cybersicherheit
Die große Fläche links: alles, was über Netze erreichbar ist. Dazu gehören die Steuerungen und Maschinen in den Werken, die Fernwartung durch Hersteller und die Systeme von Kunden und Lieferanten. Viele Angriffe beginnen genau dort.

# Informationssicherheit
Der Kreis rechts: jede Information, gleich ob im System, auf Papier oder im Kopf. Dazu gehören Zeichnungen und Prüfprotokolle im Ordner, das Wissen erfahrener Kolleginnen und Kollegen, Gebäude und Stromversorgung. Diesen Blick verlangt ISO 27001.

# Dazwischen
Cloud-Dienste und Dienstleister liegen in beiden Flächen: Es sind unsere Informationen auf fremden Systemen. Dort schützen Verträge und Prüfungen, was die eigene IT nicht erreicht.

>✓ Wer das Assetregister sehen darf, sieht im Bild unsere Zahlen. Ein Klick auf einen Bereich zeigt die Assets dazu. Steht dort „· 0“, fehlt der Bereich noch im Register.` },
    { id: 'start-schaubild-risikokurve', art: 'schaubild', bild: 'risikokurve', thema: 'grundlagen', titel: 'Wie viel Sicherheit lohnt sich?', dauer: 3,
      kurz: 'Schaden gegen Aufwand, und wo wir mit unseren Risiken stehen.',
      quelle: 'Darstellung nach calpana business consulting, angepasst',
      text: `Jede Maßnahme kostet Geld und Zeit. Jedes Risiko, das bleibt, kann Schaden anrichten. Das Bild legt beides über das Restrisiko, das ein Unternehmen bewusst trägt: links viel, rechts keins.

# Die Kurven
- **Erwarteter Schaden:** Je mehr Risiko bleibt, desto mehr Schaden ist im Schnitt pro Jahr zu erwarten.
- **Aufwand für Maßnahmen:** Je weniger Risiko bleiben soll, desto teurer wird jeder weitere Schritt. Ganz ohne Restrisiko geht es nicht, auch nicht mit viel Geld.
- **Summe:** Wo sie am niedrigsten ist, ist Sicherheit am wirtschaftlichsten.

# Die Bereiche
- **Fahrlässig:** Hohe Risiken bleiben liegen, ohne dass jemand entscheidet.
- **Risikomanagement:** Jedes Risiko wird bewertet und dann gesenkt, übertragen (etwa an eine Versicherung) oder bewusst getragen. Wer es trägt, begründet das.
- **Um jeden Preis:** Der Aufwand übersteigt den Schaden, den er verhindern soll.

# Wer entscheidet
Wie viel Restrisiko wir tragen, legt die Geschäftsführung fest. Das Risiko-Register zeigt, wo wir heute stehen. Ein hohes Risiko ohne Entscheidung liegt im linken Bereich. Mit Behandlung und Maßnahmen ist es entschieden. Bis die Maßnahmen wirken, tragen wir es trotzdem.` },
  ],
};

/* Die Schulung „Phishing erkennen" – fünf Module und ein Wissenstest, nach
   der Vorlage des Hauses. Kontaktwege (Ticket-Adresse, Notfallnummer) stehen
   im Text; wer sie ändert, ändert sie im Modul „Richtig reagieren". */
const WI_KURS_PHISHING = {
  id: 'start-phishing-kurs', art: 'kurs', thema: 'phishing', titel: 'Phishing erkennen: so erkennen Sie gefälschte E-Mails',
  kurz: '91 % aller Cyberangriffe beginnen mit einer E-Mail. Dieses Training zeigt, wie Sie sie erkennen, und was Sie dann tun.',
  intro: `**91 % aller Cyberangriffe beginnen mit einer E-Mail.** Phishing ist die häufigste und gefährlichste Angriffsmethode, und gleichzeitig eine der wenigen, die Sie persönlich verhindern können. Dieses Training zeigt Ihnen, wie.`,
  dauer: 20, zielgruppe: 'Alle Mitarbeitenden: kein Vorwissen erforderlich', pflicht: true, wiederholung: 12, bestehen: 80,
  ziele: [
    'Phishing-E-Mails an typischen Merkmalen erkennen',
    'Verschiedene Arten von Phishing-Angriffen unterscheiden',
    'Warnsignale in E-Mails, Links und Anhängen identifizieren',
    'Im Ernstfall richtig und schnell reagieren',
    'Verdächtige E-Mails korrekt melden',
  ],
  module: [
    { id: 'm1', titel: 'Was ist Phishing?', text: `# Was bedeutet „Phishing"?
Der Begriff leitet sich vom englischen „fishing" (Angeln) ab, mit einem „Ph" für „Password". Wie ein Angler wirft der Angreifer einen Köder aus und wartet, bis jemand anbeißt.

Beim Phishing versuchen Kriminelle, über gefälschte E-Mails, Nachrichten oder Webseiten an vertrauliche Daten zu gelangen: Passwörter, Zugangsdaten, Bankdaten oder persönliche Informationen.

# Wie funktioniert es? Der typische Ablauf
1. **Täuschende E-Mail wird versendet.** Der Angreifer versendet eine E-Mail, die aussieht wie eine Nachricht von einem bekannten Absender. Bank, IT-Abteilung, Microsoft oder einem Kollegen.
2. **Opfer klickt auf Link oder Anhang.** Die E-Mail enthält einen Link zu einer gefälschten Webseite oder einen infizierten Anhang. Ein einziger Klick reicht aus.
3. **Daten werden gestohlen.** Auf der gefälschten Seite gibt das Opfer seine Zugangsdaten ein, oder durch den Anhang wird Schadsoftware installiert.
4. **Angreifer nutzt die Daten.** Mit den gestohlenen Zugangsdaten greift der Angreifer auf Firmen-E-Mails, SharePoint, Bankkonten oder interne Systeme zu.

> Phishing ist kein Technik-Problem, das die IT allein löst. Der Filter fängt vieles, aber die Mail, die durchkommt, landet bei Ihnen. Deshalb dieses Training.` },
    { id: 'm2', titel: 'Arten von Phishing', text: `Nicht alle Angriffe sehen gleich aus. Die wichtigsten Varianten:

# Massen-Phishing
Dieselbe Mail an Tausende: „Ihr Paket konnte nicht zugestellt werden", „Ihr Konto wurde gesperrt". Unpersönlich, oft mit Fehlern, aber in der Masse trifft sie immer jemanden.

# Spear-Phishing
Der **gezielte Angriff auf eine bestimmte Person oder Abteilung.** Der Angreifer kennt Ihren Namen, Ihre Rolle, Ihre Projekte, aus LinkedIn, der Website, früheren Datenlecks. Die Mail passt perfekt in Ihren Arbeitstag. Das ist die gefährlichste Form, weil sie nicht wie Phishing aussieht.

# CEO-Betrug (Whaling / Business E-Mail Compromise)
Eine Mail „vom Geschäftsführer" oder von der Finanzleitung: dringende Überweisung, Gutscheinkarten, geänderte Bankverbindung eines Lieferanten. Setzt auf Autorität und Zeitdruck, und darauf, dass niemand nachfragt.

# Smishing und Vishing
**Smishing** ist Phishing per SMS oder Messenger („Ihr Paket wartet; Link"), **Vishing** per Telefon: Ein angeblicher IT-Mitarbeiter, ein angeblicher Bankberater, der „nur kurz" Ihre Zugangsdaten braucht.

# Quishing
Ein QR-Code auf einem Aushang, in einer Mail, auf einem Parkautomaten. Führt auf eine gefälschte Seite. Das Handy zeigt die Zieladresse kaum an.

# Nachgebaute Anmeldeseiten
Der Link führt auf eine täuschend echte Microsoft-, SharePoint- oder Bank-Anmeldung. Wer dort eingibt, gibt dem Angreifer den Schlüssel, oft samt zweitem Faktor, weil die Seite ihn gleich mit abfragt.

>✓ Allen Varianten ist eines gemeinsam: Sie brauchen Ihre Mitwirkung. Einen Klick, eine Eingabe, einen Anruf zurück. Ohne sie passiert nichts.` },
    { id: 'm3', titel: 'Eine gefälschte E-Mail lesen', text: `# Beispiel-Analyse
Diese E-Mail ist gefälscht: können Sie die Signale sehen?

:::mail
Von: IT-Support <support@diihag.com>
An: m.mustermann@dihag.com
Betreff: ⚠️ Ihr Konto wird gesperrt!
Hinweis: ⚠ Absender nicht verifiziert. Externe E-Mail
---
Sehr geehrte/r Herr/Frau Mustermann,
wir haben ungewöhnliche Aktivitäten festgestellt. Bestätigen Sie Ihre Identität innerhalb von 24 Stunden, sonst wird Ihr Zugang dauerhaft gesperrt.
Klicken Sie hier:
[→ Jetzt Konto bestätigen]
:::

# Die Signale
!! Falsche Absender-Domain: „diihag.com" statt „dihag.com". Ein einzelnes „i" zu viel, leicht zu übersehen.
!! Künstlicher Zeitdruck: „24 Stunden" und die Drohung mit Sperrung sollen Sie zu schnellem, unkritischem Handeln verleiten.
!! Unpersönliche Anrede: „Sehr geehrte/r Herr/Frau". Echte Unternehmenssysteme kennen Ihren Namen.
!! Link ohne sichtbares Ziel: Echte Links zeigen beim Hover immer die Zieladresse. Prüfen Sie diese vor jedem Klick.
!! Ungewöhnliche Aufforderung: Die IT fordert niemals per E-Mail zur Passwort-Eingabe oder Konto-Bestätigung auf.

> Jedes dieser Signale allein wäre verdächtig. Drei davon zusammen sind ein sicheres Zeichen.` },
    { id: 'm4', titel: 'Die 7 wichtigsten Warnsignale', text: `# Checkliste
Wenn eines dieser Signale zutrifft, halten Sie inne, bei zwei ist es fast sicher Phishing.

- ⚠ **Absender-Domain** weicht vom bekannten Unternehmen ab
- ⚠ **Dringende Aufforderung** mit Frist oder Drohung
- ⚠ **Unpersönliche oder seltsame Anrede**
- ⚠ **Aufforderung, Passwort oder Daten einzugeben**
- ⚠ **Link führt zu einer fremden oder seltsamen Adresse**, mit der Maus darüberfahren, ohne zu klicken
- ⚠ **Unerwarteter Anhang**, vor allem .zip, .exe, .docm, .html
- ⚠ **Rechtschreibfehler oder seltsame Formulierungen**

# Und was kein Signal ist
Ein Logo, ein korrekter Name, ein freundlicher Ton, sogar ein „echter" Absendername. All das lässt sich fälschen. Verlassen Sie sich nicht darauf, dass eine Mail „gut aussieht".

>✓ Im Zweifel gilt: lieber einmal zu viel nachfragen als einmal zu wenig. Niemand wird für eine Rückfrage getadelt.` },
    { id: 'm5', titel: 'Richtig reagieren', text: `# Wenn Sie eine verdächtige E-Mail erhalten
1. **Nicht klicken, nicht antworten.** Öffnen Sie keine Links und keine Anhänge. Antworten Sie nicht auf die E-Mail, auch wenn Sie nach dem Grund fragen wollen.
2. **Absender unabhängig prüfen.** Kennen Sie den Absender? Rufen Sie ihn über die bekannte, offizielle Nummer an. Nicht über eine in der E-Mail genannte Nummer.
3. **IT-Security informieren.** Leiten Sie die E-Mail weiter an **ticket@dihag.com**, oder melden Sie sie über den Knopf „Phishing melden" in Outlook.
4. **E-Mail löschen.** Nach der Meldung die E-Mail aus dem Posteingang und aus dem Papierkorb löschen.

# Wenn Sie bereits geklickt haben
>! 🚨 Ruhig bleiben, und sofort handeln:
>! • Gerät sofort vom Netzwerk trennen (WLAN aus, LAN-Kabel ziehen)
>! • IT-Security sofort anrufen: **[Telefonnummer IT-Security]**
>! • Passwörter von einem anderen Gerät aus ändern
>! • Nichts weiter auf dem betroffenen Gerät tun
>! • Ehrlich kommunizieren. Es trifft jeden, keine Scham nötig

>✓ Gut zu wissen: Wer einen Vorfall sofort meldet, hilft dem Unternehmen, schnell zu reagieren. Wer schweigt, ermöglicht dem Angreifer, unbemerkt weiterzumachen.` },
  ],
  fragen: [
    { frage: 'Was versteht man unter „Spear-Phishing"?',
      optionen: ['Phishing-Angriffe per SMS', 'Massen-Phishing an Millionen Empfänger', 'Gezielter Angriff auf eine bestimmte Person oder Abteilung'], richtig: 2 },
    { frage: 'Welche Aussage über die IT-Abteilung ist korrekt?',
      optionen: ['Die IT fragt gelegentlich per E-Mail nach Passwörtern zur Überprüfung', 'Die IT fordert Passwörter nur bei dringenden Sicherheitsvorfällen an', 'Die IT fragt niemals (unter keinen Umständen) nach Ihrem Passwort'], richtig: 2 },
    { frage: 'Sie haben versehentlich auf einen Link in einer verdächtigen E-Mail geklickt. Was tun Sie als Erstes?',
      optionen: ['Gerät neu starten und hoffen, dass nichts passiert ist', 'Gerät vom Netzwerk trennen und sofort IT-Security anrufen', 'Den Vorfall nicht melden, um keine Probleme zu bekommen'], richtig: 1 },
    { frage: 'Sie erhalten eine E-Mail von „support@miicrosoft.com" mit der Bitte, Ihr Passwort zu bestätigen. Was ist das erste Warnsignal?',
      optionen: ['Die E-Mail ist auf Englisch', 'Die Absender-Domain „miicrosoft.com" ist falsch geschrieben', 'Die E-Mail enthält kein Logo'], richtig: 1 },
    { frage: 'Eine dringende E-Mail fordert Sie auf, „innerhalb von 2 Stunden" Ihr Passwort zu ändern, sonst wird Ihr Konto gesperrt. Wie reagieren Sie?',
      optionen: ['E-Mail ignorieren, IT-Security informieren und den Link nicht klicken', 'Passwort sofort über den Link in der E-Mail ändern', 'Per Antwort-E-Mail beim Absender nachfragen'], richtig: 0 },
  ],
};
WI_STARTBESTAND.beitraege.unshift(WI_KURS_PHISHING);

/* Die Schulung „Abläufe beschreiben mit BPMN" – sechs Module und ein
   Wissenstest, freiwillig. Der Inhalt ist die vorhandene Anleitung: „BPMN
   einfach erklärt" (js/bpmnhilfe.js, Stufe 1 und 2) und die Word-Anleitung
   (js/bpmnanleitung.js). Die beiden Beispiele stehen hier als Kopie, weil der
   Reiter Wissen js/bpmnhilfe.js nicht lädt; tests/wissen-bpmn prüft, dass sie
   mit den Beispielen dort übereinstimmen, die gegen das Hausschema getestet
   sind. Ändert sich die Anleitung, fällt eine veraltete Schulung dort auf. */
const WI_KURS_BPMN = {
  id: 'start-bpmn-kurs', art: 'kurs', thema: 'prozesse', titel: 'Abläufe beschreiben mit BPMN',
  kurz: 'Ein Prozessdiagramm lesen, einen Ablauf Zeile für Zeile aufschreiben und daraus im RMS ein Modell machen.',
  intro: `Wir halten unsere Abläufe als Diagramme fest, in der Zeichensprache **BPMN**. Ein BPMN-Diagramm liest jede und jeder gleich: wo es losgeht, wer was tut, wo entschieden wird und wie die Sache ausgeht. Zeichnen müssen Sie dafür nicht. Sie schreiben den Ablauf Zeile für Zeile auf, das RMS baut daraus das Diagramm.`,
  dauer: 30, zielgruppe: 'Prozessverantwortliche und alle, die einen Ablauf beschreiben oder im RMS modellieren: kein Vorwissen erforderlich',
  pflicht: false, wiederholung: 0, bestehen: 80,
  ziele: [
    'Ein BPMN-Diagramm lesen: Zeichen, Bahnen, Pfeile und Farben',
    'Einen Ablauf nach vier Regeln Zeile für Zeile aufschreiben',
    'Aus dem Text im RMS ein Modell erzeugen und im Modeler anpassen',
    'Größere Abläufe mit Handgriff, Warten, Aufteilung und Unterprozess abbilden',
    'Die Befunde der Hausschema-Prüfung verstehen und beheben',
  ],
  module: [
    { id: 'm1', titel: 'Worum es geht', text: `# Warum Abläufe als Diagramm
Ein Ablauf, der nur in den Köpfen steckt, wird in jedem Werk anders gelebt. Als Diagramm lässt er sich lesen, vergleichen und verbessern. **BPMN** ist die Zeichensprache dafür, international genormt (ISO/IEC 19510).

# Was Sie dafür brauchen
- **Sechs Zeichen**, um ein Diagramm zu lesen
- **Vier Regeln**, um einen Ablauf aufzuschreiben
- Für größere Abläufe **vier weitere Bausteine** und ein paar Muster

# Wie es im RMS zusammenhängt
1. **Prozesslandkarte:** Jedes Werk hat seine Landkarte mit seinen Prozessen.
2. **Modell:** Ein Prozess der Landkarte ist als BPMN-Modell beschrieben, mit Bahnen für die Zuständigen.
3. **Regelwerk:** Das Modell ist mit dem Regelwerk verknüpft, das es umsetzt.

> Ein Ablauf ohne Regelwerk ist Gewohnheit, keine Vorgabe. Deshalb gehört zu jedem Modell das Regelwerk, das es umsetzt.` },
    { id: 'm2', titel: 'Ein Diagramm lesen', text: `# Die sechs Zeichen
- **○ Auslöser:** Womit es losgeht. Ein Ereignis, kein Tun. Dünner Kreis. Beispiel: „Antrag geht ein"
- **👤 Aufgabe:** Ein Mensch tut etwas. Beispiel: „Antrag prüfen"
- **⚙ Automatik:** Das System tut etwas von selbst: Mail, Workflow, Schnittstelle. Beispiel: „Bestätigung versenden"
- **◇ Entscheidung:** Eine Frage. Genau ein Weg geht weiter. Raute. Beispiel: „Betrag über 5.000 €?"
- **◎ Ergebnis:** Wie die Sache ausgeht. Mehrere Ergebnisse sind normal. Dicker Kreis. Beispiel: „Antrag genehmigt"
- **▭ Bahn:** Wer zuständig ist. Immer eine Rolle, nie ein Name. Beispiel: „Einkauf"

# So liest man ein Diagramm
Von links nach rechts läuft die Zeit, von oben nach unten stehen die Zuständigen, jede Rolle in ihrer Bahn. Die Pfeile geben die Reihenfolge vor.

> Wo ein Pfeil die Bahn wechselt, wird Arbeit übergeben. An genau diesen Stellen bleibt im Alltag am meisten liegen.

# Die Farben in der Ansicht
- **Orange:** Ein Mensch tut etwas.
- **Blau:** Es läuft automatisch.
- **Gold:** eine Entscheidung
- **Grün:** Anfang und gutes Ende
- **Rot:** ein Ende, das niemand will, etwa „Antrag abgelehnt"

# Ein Beispiel lesen: der Urlaubsantrag
Die Mitarbeitenden erfassen den Antrag. Die Führungskraft entscheidet. Bei ja trägt das Personal den Urlaub ins Zeitkonto ein, und der Urlaub ist genehmigt. Bei nein teilt die Führungskraft die Ablehnung mit, und der Vorgang ist beendet. Drei Bahnen, eine Entscheidung, zwei Ergebnisse.` },
    { id: 'm3', titel: 'Einen Ablauf aufschreiben', text: `# Die vier Regeln
1. **Eine Zeile ist ein Schritt.** Vorne steht die Rolle, dann ein Doppelpunkt, dann die Tätigkeit: \`Einkauf: Angebote einholen\`.
2. **Die Tätigkeit endet auf einem Verb:** „Antrag prüfen", nicht „Antragsprüfung".
3. **Eine Entscheidung ist eine Frage mit Fragezeichen.** Was im Nein-Fall zu tun ist, steht dahinter nach \`| nein:\`.
4. **Die erste Zeile beginnt mit \`Start:\`, die letzte mit \`Ende:\`.**

# Der Urlaubsantrag als Text
:::code
Start: Urlaubsantrag gestellt
Mitarbeitende: Antrag im Portal erfassen
Führungskraft: Urlaub genehmigen? | nein: Ablehnung mitteilen
Personal: Urlaub im Zeitkonto eintragen
Ende: Urlaub genehmigt
:::
Aus genau diesen fünf Zeilen entsteht das Diagramm aus Modul 2. Die Prüfung gegen das Hausschema findet daran nichts.

>✓ Den senkrechten Strich \`|\` tippen Sie mit der Taste \`AltGr\` und der Taste \`<\` links unten.

# Damit es gut wird
- **Rollen statt Namen:** „Einkauf", nicht „Frau Weber". Personen wechseln, Rollen bleiben.
- **Ein Schritt** ist das, was eine Rolle am Stück erledigt. Sobald jemand anderes übernimmt, beginnt eine neue Zeile.
- **Jedes Ende sagt, wie die Sache ausging:** „Urlaub genehmigt", nicht „Ende" oder „fertig".
- **Offene Fragen** gehören unter den Ablauf, nicht hinein.` },
    { id: 'm4', titel: 'Vom Text zum Modell im RMS', text: `# So kommt der Text ins RMS
1. Reiter **„Prozesse"** öffnen und oben die Ansicht **„📋 Modelle"** wählen.
2. **„✨ Aus Richtlinie"** klicken, das Regelwerk wählen, das der Ablauf umsetzt, und **„Text auslesen →"**.
3. Im Textfeld steht nun der Text des Regelwerks, oder nichts, wenn kein Word-Dokument verknüpft ist. Ersetzen Sie ihn durch Ihre Zeilen.
4. **„BPMN-Entwurf erzeugen →"**. Der Modeler öffnet sich mit dem fertigen Diagramm, das Regelwerk ist schon verknüpft.
5. Rechts den **Prozessnamen** prüfen, unter **Ablage** das Werk wählen und oben **„💾 Speichern"**.

# Kleine Korrekturen im Modeler
- **Element anklicken:** Daneben erscheinen kleine Symbole. Damit hängen Sie den nächsten Schritt direkt an oder verbinden zwei Elemente.
- **Doppelklick oder E:** Beschriftung ändern.
- **🔧 oder R:** Die Art ändern, etwa einen leeren Kasten zu 👤, ⚙ oder ✋ machen.
- **🗑 oder Entf:** Löschen.
- **Strg+Z:** Rückgängig. Strg+Y stellt wieder her.

# Fertig ist ein Prozess, wenn
- es genau einen Auslöser gibt,
- jedes Ergebnis einen Namen hat,
- jeder Kasten 👤, ⚙ oder ✋ trägt,
- jeder Kasten in einer Bahn liegt und jede Bahn nach einer Rolle heißt,
- jede Raute eine Frage ist und ihre Ausgänge beschriftet sind,
- ein Regelwerk verknüpft ist.

> Genau das prüft **„🔍 Schema"** oben im Modeler, und still nach jeder Änderung. Ein roter Rahmen ist ein Verstoß, ein gestrichelter ein Hinweis.

>✓ Für Kolleginnen und Kollegen ohne RMS gibt es im Modeler unter **„❓ Hilfe"** die **Word-Anleitung zum Weitergeben**: lesen, ausfüllen, zurückschicken.` },
    { id: 'm5', titel: 'Größere Abläufe', text: `# Vier weitere Bausteine
- **✋ Handgriff:** Arbeit außerhalb jeder Anwendung: Werkstatt, Papier, Telefon. Im Text: \`… (manuell)\`
- **⏱ Warten:** Der Prozess ruht, bis eine Frist abläuft oder eine Nachricht kommt. Im Text: \`Warten: …\`
- **✛ Aufteilung:** Zwei Wege laufen gleichzeitig und treffen sich wieder. Geht nur im Modeler.
- **⊞ Unterprozess:** Ein eigener Prozess, der hier im Ganzen läuft. Einmal modelliert, überall eingebunden. Im Text: \`… (Unterprozess)\`

Heißt die Rolle **System**, **Automatik**, **Workflow** oder **Cron**, gilt der Schritt als ⚙ Automatik. Bei jeder anderen Rolle macht der Zusatz \`(automatisch)\` daraus eine.

# Ein Beispiel mit allen Zusätzen: die Reklamation
:::code
Start: Reklamation geht ein
Vertrieb: Reklamation erfassen
System: Eingang bestätigen (automatisch)
Qualität: Muster prüfen (manuell)
Qualität: Mangel berechtigt? | nein: Kunden informieren
Qualität: Ursache analysieren (Unterprozess)
Warten: Stellungnahme des Lieferanten
Vertrieb: Gutschrift erstellen
Ende: Reklamation erledigt
:::
Nach dem Erzeugen meldet die Prüfung genau einen Befund, **R10**: Die ⊞ „Ursache analysieren" weiß noch nicht, welches Modell sie einbindet. Das wählen Sie im Modeler rechts unter „Unterprozess: ein Modell einbinden". Gibt es den Prozess noch nicht, legt der Knopf daneben ihn an.

# Muster, die immer wieder vorkommen
- **Nachbessern:** Der Nein-Zweig muss nicht enden. Ein Pfeil zurück zu dem Schritt, der wiederholt wird, macht aus „abgelehnt" eine Schleife.
- **Mehrere Ergebnisse:** Jedes Ende heißt nach seinem Zustand: „Antrag genehmigt", „Antrag abgelehnt".
- **Gleichzeitig:** Eine ✛ teilt, eine zweite ✛ führt wieder zusammen. Ohne die zweite endet der Prozess doppelt.
- **Ausgänge beschriften:** Jeder Pfeil aus einer Raute bekommt seine Bedingung, meist „ja" und „nein".
- **Teil statt Kopie:** Läuft derselbe Ablauf in zwei Prozessen, wird er einmal modelliert und in beiden als ⊞ eingebunden. Was zweimal abgeschrieben ist, ist bald zweimal verschieden.
- **Weiter in einem anderen Prozess:** Geht der Ablauf an einer Stelle in einen anderen Prozess über, steht am Element ↦. Nach einer ⊞ geht es hier weiter, nach ↦ dort.
- **Formular am Schritt:** Arbeitsanweisung, Formular oder Merkblatt hängen per 📎 an dem Schritt, an dem sie gebraucht werden.

>! Aufgeklappte Teilprozesse, Datenobjekte und Gruppen aus der Palette kennt das Hausschema nicht. Statt eines Teilprozesses im Bild wird ein Modell als ⊞ eingebunden, statt eines Datenobjekts hängt das Dokument per 📎 am Schritt.` },
    { id: 'm6', titel: 'Wenn die Prüfung etwas meldet', text: `Die Prüfung gegen das Hausschema meldet jeden Befund mit seiner Regel. Ein Klick auf den Befund im Modeler zeigt die Stelle im Diagramm.

# Die zehn Regeln
!! R1 Mehr als ein Auslöser: Das sind zwei Prozesse. In zwei Modelle aufteilen und bei Bedarf per ⊞ verbinden.
!! R2 Ein Ergebnis ohne Namen: Den Zustand eintragen, etwa „Antrag genehmigt".
!! R3 Ein leerer Kasten: Mit 🔧 oder R zu 👤 Aufgabe, ⚙ Automatik oder ✋ Handgriff machen.
!! R4 Ein Element liegt in keiner Bahn: In die zuständige Bahn ziehen.
!! R5 Eine Bahn heißt wie eine Person: Die Rolle eintragen, „Einkauf" statt eines Namens.
!! R6 Ein Ausgang einer Raute ist nicht beschriftet: Den Pfeil doppelklicken und die Bedingung eintragen.
!! R7 Ein Element hängt lose: Verbinden oder löschen.
!! R8 Kein Verb oder keine Frage: „Rechnung prüfen" statt „Rechnungsprüfung", „Freigegeben?" mit Fragezeichen.
!! R9 Kein Regelwerk verknüpft: Rechts unter „Verknüpfte Richtlinien" ankreuzen.
!! R10 Eine ⊞ bindet nichts ein: Rechts unter „Unterprozess: ein Modell einbinden" das Modell wählen.

>✓ Ein roter Rahmen ist ein Verstoß, ein gestrichelter ein Hinweis. Wer die zehn Regeln einhält, hat ein Modell, das im ganzen Haus gleich gelesen wird.` },
  ],
  fragen: [
    { frage: 'Was zeigt eine Bahn in einem BPMN-Diagramm?',
      optionen: ['Die Reihenfolge der Schritte', 'Wer zuständig ist, als Rolle', 'Wie lange ein Schritt dauert'], richtig: 1 },
    { frage: 'Wie heißt eine Bahn richtig?',
      optionen: ['Frau Weber', 'Team 3, Raum 214', 'Einkauf'], richtig: 2 },
    { frage: 'Welche Zeile ist richtig geschrieben?',
      optionen: ['Einkauf: Angebote einholen', 'Einkauf: Angebotseinholung', 'Angebote einholen (Einkauf)'], richtig: 0 },
    { frage: 'Wie schreiben Sie eine Entscheidung auf?',
      optionen: ['Führungskraft: Freigabe Antrag', 'Führungskraft: Antrag freigeben? | nein: Antrag zurückgeben', 'Entscheidung: Führungskraft gibt frei'], richtig: 1 },
    { frage: 'Wie sollte ein Ergebnis heißen?',
      optionen: ['Ende', 'fertig', 'Antrag genehmigt'], richtig: 2 },
    { frage: 'Wofür steht ein Kasten mit ⚙?',
      optionen: ['Das System tut etwas von selbst', 'Ein Mensch tut etwas', 'Arbeit ohne System, etwa in der Werkstatt'], richtig: 0 },
    { frage: 'Wo bleibt im Alltag am meisten liegen?',
      optionen: ['Am Auslöser', 'Am Ende des Ablaufs', 'Wo ein Pfeil die Bahn wechselt, also bei Übergaben'], richtig: 2 },
    { frage: 'Derselbe Ablauf kommt in zwei Prozessen vor. Was tun Sie?',
      optionen: ['Ihn einmal modellieren und in beiden als ⊞ Unterprozess einbinden', 'Ihn in beide Modelle hineinzeichnen', 'Ihn nur im wichtigeren Prozess beschreiben'], richtig: 0 },
    { frage: 'Der Ablauf ruht, bis die Stellungnahme des Lieferanten eintrifft. Wie schreiben Sie das?',
      optionen: ['Lieferant: Stellungnahme abwarten (automatisch)', 'Warten: Stellungnahme des Lieferanten', 'Ende: Stellungnahme angefordert'], richtig: 1 },
    { frage: 'Die Prüfung meldet R9. Was fehlt?',
      optionen: ['Eine Bahn hat keinen Namen', 'Ein Kasten ist leer', 'Das Modell ist mit keinem Regelwerk verknüpft'], richtig: 2 },
  ],
};
WI_STARTBESTAND.beitraege.splice(1, 0, WI_KURS_BPMN);

/* Die Schulung „Prozesse im RMS bearbeiten": wie ein Prozess im Backlog von
   der Landkarte bis in den Betrieb kommt, mit Vergleich und Anmerkungen. Der
   Inhalt folgt dem Backlog (js/prozessbacklog.js) und den Kriterien der
   Phasen (pzKriterien in js/prozessmodell.js); tests/prozess-bedienung prüft,
   dass die Begriffe hier dieselben sind wie dort. Das Backlog verlinkt den
   Kurs über seine Kennung (PB_KURS_ID). */
const WI_KURS_PROZESSE_RMS = {
  id: 'start-prozesse-rms-kurs', art: 'kurs', thema: 'prozesse', titel: 'Prozesse im RMS bearbeiten',
  kurz: 'Wie Sie einen Prozess im Backlog von der Landkarte bis in den Betrieb bringen, das SOLL als Konzept festhalten und mit den Beteiligten abstimmen.',
  intro: `Wir arbeiten prozessorientiert: Jeder Prozess hat einen Eigner und steht in einer Phase. Das RMS zeigt im **Backlog** des Reiters „Prozesse", was als Nächstes zu tun ist. Dieser Kurs erklärt in etwa zehn Minuten, wie Sie dort einen Prozess bearbeiten. Wie man einen Ablauf als Diagramm aufschreibt, zeigt der Kurs „Abläufe beschreiben mit BPMN".`,
  dauer: 10, zielgruppe: 'Prozesseigner, Fachabteilungen und alle, die im RMS einen Prozess aufnehmen, verbessern oder freigeben',
  pflicht: false, wiederholung: 0, bestehen: 80,
  ziele: [
    'Die sechs Phasen des Backlogs kennen und wissen, was in jeder zu tun ist',
    'Mit der Zeile „→ fehlt" den nächsten Schritt finden und erledigen',
    'Das SOLL als Konzept am IST-Modell schreiben und jede Änderung begründen',
    'Den Optimierungswächter als Ausgangspunkt der Analyse nutzen',
    'POC, Freigabe und Umsetzung richtig eintragen',
  ],
  module: [
    { id: 'm1', titel: 'Das Backlog', text: `# Wo Sie es finden
Reiter **„Prozesse"**, oben die Ansicht **„📌 Backlog"**. Jede Karte ist ein Prozess: eine Kachel der Landkarte ohne Modell oder ein Hauptprozess als BPMN-Modell. An der Karte hängen seine Unter- und Nebenprozesse und die IST-Modelle, die er ablöst.

# Die Phasen
Die Spalten folgen dem BPM-Lebenszyklus nach Dumas, La Rosa, Mendling und Reijers (Fundamentals of Business Process Management, 2018). Ein Prozess wandert von links nach rechts:
1. **Identifiziert:** Er steht in der Landkarte.
2. **IST-Aufnahme:** Der heutige Ablauf wird als IST-Modell gezeichnet.
3. **Analyse:** Die Schwachstellen des IST werden bewertet.
4. **SOLL-Konzept:** Am IST-Modell steht, was sich ändern soll und warum.
5. **Umsetzung:** POC, Freigabe und Rollout in die Werke.
6. **Betrieb:** Der Prozess läuft und wird regelmäßig überprüft.

> Zeigen Kennzahlen oder Review im Betrieb Abweichungen, stellen Sie den Prozess zurück in die Analyse.

# Der Optimierungswächter
Die Ansicht **„🔎 Wächter"** prüft bei jedem Öffnen alle Prozesse und Modelle. Sie meldet zum Beispiel viele Übergaben, Handgriffe ohne System, verfehlte Ziele oder einen Prozess, an dem seit drei Monaten nichts geschehen ist. Eine Meldung ist ein Hinweis für die Analyse. Ob sich etwas ändert, entscheiden Sie im Konzept.` },
    { id: 'm2', titel: 'Der nächste Schritt an der Karte', text: `# Die Zeile „→ fehlt"
Unten an jeder Karte steht, was für die nächste Phase noch aussteht, etwa „→ für „Analyse" fehlt: Prozesseigner, Priorität". Jeder Punkt ist ein Link. Ein Klick öffnet das Feld, in dem er eingetragen wird, und hebt es orange hervor.

# Wo die Angaben stehen
- Prozesseigner, Priorität, Freigeber, Review-Termin, Analyse und POC stehen unter **✎ Angaben** an der Karte.
- Verknüpfte Richtlinien, Kennzahlen und Reifegrad pflegen Sie im Prozess-Editor, rechts neben dem Diagramm.
- Ein Prozess ohne Modell wird an seiner Kachel in der Landkarte bearbeitet.

Gespeichert wird in der BPMN-Datei des Prozesses, bei einer Kachel in der Landkarte mit Versionsverlauf.

# Die Phase weiterstellen
Steht an der Karte **„✓ bereit für …"**, sind die Kriterien der Phase erfüllt. Die Phase stellen Sie in der Auswahl unten an der Karte um. Die Kriterien sperren nichts. Sie dürfen auch weiterstellen, wenn noch etwas fehlt, die Karte zeigt es dann weiter an.

>✓ Unter jedem Spaltenkopf steht in einem Satz, was in der Phase zu tun ist. Oben im Backlog lässt sich „❓ So arbeiten Sie mit dem Backlog" aufklappen.` },
    { id: 'm3', titel: 'Wann eine Phase fertig ist', text: `Für jede Phase prüft das RMS einige Angaben. Sind sie vollständig, steht an der Karte „✓ bereit".
- **Identifiziert:** Prozesseigner und Priorität sind eingetragen.
- **IST-Aufnahme:** Es gibt ein IST-Modell.
- **Analyse:** Das Datum „Analyse abgeschlossen am" ist eingetragen.
- **SOLL-Konzept:** Das Konzept nennt ein Ziel und mindestens eine Änderung, eine Richtlinie ist verknüpft, ein Freigeber benannt. Gibt es noch ein eigenes SOLL-Modell, das ein IST ablöst, ist der Vergleich mit dem IST angelegt.
- **POC:** Pilotwerk und Erfolgskriterien stehen fest, der Termin der Bewertung ist eingetragen, das Ergebnis lautet „bestanden".
- **Rollout:** Das Regelwerk der Freigabe ist veröffentlicht, Kennzahl und Reifegrad sind gepflegt, das Modell zeigt den neuen Ablauf, kein abgelöstes IST ist mehr in Benutzung.
- **Betrieb:** Kennzahl und Reifegrad sind gepflegt, der Review-Termin steht und ist nicht überfällig. Ein gruppeneinheitlicher Prozess braucht mindestens Reifegrad 3.

> Kennzahlen verlangt ISO 9001 (Abschnitt 4.4), den Reifegrad bewerten wir nach ISO/IEC 33020.` },
    { id: 'm4', titel: 'Das SOLL-Konzept schreiben', text: `# Modell und Konzept
Das Modell zeigt den Ablauf, wie er heute läuft. Das **SOLL** ist ein Konzept an diesem Modell. Ein zweites Diagramm zeichnen Sie nicht. Neu gezeichnet wird erst, wenn der neue Ablauf eingeführt ist. Dann zeigt das Modell wieder das IST.

# So geht es
1. An der Karte **„📐 SOLL-Konzept"** öffnen, auch im Wächter und unter dem Modell.
2. Das Ziel in einem Satz aufschreiben, etwa „Rechnungen ohne Abtippen buchen".
3. Je Schritt die Änderung wählen und dazu eintragen, was im SOLL gilt und warum. Was es heute nicht gibt, kommt unter „Neue Schritte" dazu.
4. Zu jeder Kennzahl den Zielwert nennen und **💾 Speichern**.

# Die Änderungen
- **bleibt:** Der Schritt läuft wie bisher.
- **geändert:** andere Rolle, anderes Werkzeug oder andere Regel
- **automatisiert:** Im SOLL erledigt ihn ein System.
- **zusammengelegt:** Mehrere Schritte werden zu einem.
- **entfällt:** Im SOLL gibt es ihn nicht mehr.
- **neu:** Im IST gibt es ihn nicht.

Jede Änderung steht im Modell als farbige Marke am Schritt. Die Freigabe übernimmt das Konzept als eigenes Kapitel in die Word-Beschreibung.` },
    { id: 'm5', titel: 'Vorhandene SOLL-Modelle vergleichen', text: `# Wann es den Vergleich gibt
Einige Prozesse haben ihr SOLL noch als eigenes Modell, das ein IST ablöst. Für sie bleibt **„⇄ Vergleich IST/SOLL"** an der Karte. Oben steht das IST, darunter das SOLL.
1. Unter „Gegenüberstellung" je Zeile den IST-Schritt, den SOLL-Schritt und die Änderung wählen. „💡 Vorschläge übernehmen" ordnet Schritte mit ähnlichem Namen zu, „+ Zuordnung" legt eine Zeile an.
2. Den Grund eintragen und speichern. Mit **🖼 PNG** werden beide Diagramme ein Bild.

# Anmerkungen am Schritt
Rückfragen und Einwände schreiben Sie in der Spalte 💬 an die Zuordnung, um die es geht. Sie werden sofort gespeichert, mit Ihrem Namen und der Uhrzeit, und alle, die den Vergleich öffnen, sehen sie. Löschen können Sie nur Ihre eigenen.

> Eine Anmerkung bleibt am Prozess. Wer ihn in einem Jahr überprüft, sieht noch, warum ein Schritt weggefallen ist.` },
    { id: 'm6', titel: 'POC, Freigabe und Umsetzung', text: `# POC
Der POC erprobt das Konzept in einem Werk. Bevor er beginnt, tragen Sie unter ✎ Angaben Pilotwerk, Beginn und Ende, die Verantwortlichen und die Erfolgskriterien ein. „ALLE" steht für alle Werke. Am Review-Termin bewerten Sie jedes Kriterium und das Ergebnis: bestanden, verlängert oder nicht bestanden.

# Freigabe
Freigegeben wird der Hauptprozess über ein Regelwerk („📋 Zur Freigabe"). Unter- und Nebenprozesse gehen mit ihm. Die Freigeber erhalten eine Word-Beschreibung mit dem SOLL-Konzept.

# Nach der Einführung
Arbeiten die Werke nach dem neuen Ablauf, zeichnen Sie das Modell um und tragen im Konzept **„✓ Umgesetzt"** ein. Die frühere Fassung bleibt im Versionsverlauf der Datei.

# Ein altes IST ablösen
Ein IST-Modell, das ein eigenes neues Modell ablöst, bekommt die Phase „IST-Modell eines anderen Prozesses (EOL)", unter „Abgelöst durch" steht der Prozess, der es ablöst. Solange unter ✎ Angaben „Außer Betrieb seit" leer ist, gilt es als in Benutzung, etwa in Werken, die noch nicht umgestellt haben. Der Rollout ist abgeschlossen, wenn kein abgelöstes IST mehr läuft.` },
  ],
  fragen: [
    { frage: 'Wo sehen Sie, was an einem Prozess als Nächstes zu tun ist?',
      optionen: ['In der Zeile „→ fehlt" unten an seiner Karte im Backlog', 'Nur in der Landkarte', 'In einer Mail des Prozesseigners'], richtig: 0 },
    { frage: 'Was passiert, wenn Sie auf einen fehlenden Punkt klicken?',
      optionen: ['Die Phase wird automatisch weitergestellt', 'Das Feld, in dem er eingetragen wird, öffnet sich und ist hervorgehoben', 'Der Prozess wird gesperrt, bis der Punkt erledigt ist'], richtig: 1 },
    { frage: 'An der Karte steht „✓ bereit für SOLL-Konzept". Was tun Sie?',
      optionen: ['Nichts, das RMS stellt die Phase selbst um', 'Den Prozess neu anlegen', 'Die Phase in der Auswahl unten an der Karte umstellen'], richtig: 2 },
    { frage: 'Ein Prozess soll anders laufen. Wo halten Sie das fest, bevor es eingeführt ist?',
      optionen: ['Im SOLL-Konzept am IST-Modell', 'In einem zweiten Modell mit dem Zusatz „neu"', 'Sie zeichnen das IST-Modell sofort um'], richtig: 0 },
    { frage: 'Ein Schritt fällt im SOLL weg. Welche Änderung wählen Sie im Konzept?',
      optionen: ['bleibt', 'entfällt', 'zusammengelegt'], richtig: 1 },
    { frage: 'Wann stehen Pilotwerk und Erfolgskriterien eines POC fest?',
      optionen: ['Bevor der POC beginnt', 'Am Ende des POC', 'Erst nach der Freigabe'], richtig: 0 },
    { frage: 'Ein abgelöstes IST-Modell läuft im Werk SHB noch. Was tragen Sie unter „Außer Betrieb seit" ein?',
      optionen: ['Das heutige Datum', 'Nichts, solange es noch läuft', 'Das Datum, an dem das SOLL freigegeben wurde'], richtig: 1 },
    { frage: 'Wo verknüpfen Sie die Richtlinie, die ein Prozess umsetzt?',
      optionen: ['Unter ✎ Angaben', 'Im Feld „Grund" des Konzepts', 'Im Prozess-Editor unter „Verknüpfte Richtlinien"'], richtig: 2 },
  ],
};
WI_STARTBESTAND.beitraege.splice(2, 0, WI_KURS_PROZESSE_RMS);

/**
 * Die Teilnahmebescheinigung – eine eigene Seite zum Drucken oder als PDF.
 * Sie belegt, was der Nachweis in der Bestätigungen-Liste festhält: wer,
 * welche Schulung, wann, mit welchem Ergebnis, wie lange gültig. Die
 * Nummer ist die Kennung des Nachweises – so lässt sich jede Bescheinigung
 * in der Liste wiederfinden. `o.logo` ist die absolute Adresse des
 * DIHAG-Logos; ohne sie steht der Name des Systems in Schrift.
 */
function wiZertifikatHtml(o) {
  const b = o.kurs || {}, s = o.stand || {}, name = o.name || o.upn || '', E = _wiEsc;
  const datum = wiTag(s.am || s.ack && s.ack.abgeschlossenAm || '');
  const bis = s.faelligAm ? wiTag(s.faelligAm) : '';
  const ackId = String((s.ack && s.ack.id) || '0');
  const nummer = 'RMS-W-' + (/^\d+$/.test(ackId) ? ackId.padStart(6, '0') : ackId);
  const module = (b.module || []).map(m => `<li>${E(m.titel)}</li>`).join('');
  return `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><title>Teilnahmebescheinigung: ${E(b.titel)}</title>
<style>
  @page { size: A4 landscape; margin: 14mm; }
  body { margin: 0; font-family: Exo, 'Segoe UI', Arial, sans-serif; color: #1A2644; background: #f3f4f6; }
  .blatt { max-width: 1000px; margin: 24px auto; background: #fff; padding: 46px 56px; border: 10px solid #17509E; outline: 2px solid #F08300; outline-offset: -20px; position: relative; }
  .kopf { display: flex; justify-content: space-between; align-items: center; margin-bottom: 26px; }
  .marke { display: flex; align-items: center; gap: 12px; font-weight: 800; font-size: 20px; letter-spacing: .04em; }
  .marke img { display: block; height: 60px; width: auto; }
  .nr { font-family: Consolas, monospace; color: #6b7280; font-size: 13px; text-align: right; line-height: 1.5; }
  h1 { font-size: 15px; letter-spacing: .3em; text-transform: uppercase; color: #F08300; margin: 0 0 12px; }
  .wer { font-size: 34px; font-weight: 800; margin: 6px 0 10px; }
  .was { font-size: 18px; line-height: 1.5; margin: 0 0 22px; }
  .was b { color: #17509E; }
  .fakten { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; margin: 0 0 22px; }
  .fakt { border-top: 3px solid #99B7CD; padding-top: 8px; }
  .fakt small { display: block; font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: #6b7280; margin-bottom: 4px; }
  .fakt span { font-size: 17px; font-weight: 700; }
  .module { display: flex; gap: 28px; align-items: flex-start; font-size: 13px; color: #424241; }
  .module ol { margin: 6px 0 0; padding-left: 20px; columns: 2; column-gap: 28px; line-height: 1.6; }
  .fuss { margin-top: 26px; display: flex; justify-content: space-between; align-items: flex-end; font-size: 12px; color: #6b7280; }
  .siegel { width: 92px; height: 92px; border-radius: 50%; border: 3px solid #F08300; color: #F08300; display: flex; align-items: center; justify-content: center; text-align: center; font-weight: 800; font-size: 11px; letter-spacing: .06em; transform: rotate(-8deg); }
  .knopf { position: fixed; top: 14px; right: 14px; background: #17509E; color: #fff; border: 0; border-radius: 8px; padding: 10px 16px; font: 600 14px Exo, 'Segoe UI', Arial, sans-serif; cursor: pointer; }
  @media print { body { background: #fff; } .blatt { margin: 0; border-width: 8px; box-shadow: none; } .knopf { display: none; } }
</style></head><body>
<button class="knopf" onclick="window.print()">🖨 Drucken / als PDF speichern</button>
<div class="blatt">
  <div class="kopf">
    <div class="marke">${o.logo ? `<img src="${E(o.logo)}" alt="DIHAG Industry Group">` : 'DIHAG · Regelwerk-Management'}</div>
    <div class="nr">Bescheinigung ${E(nummer)}<br>${E(datum)}</div>
  </div>
  <h1>Teilnahmebescheinigung</h1>
  <div class="wer">${E(name)}</div>
  <div class="was">hat die Schulung <b>„${E(b.titel)}"</b> erfolgreich abgeschlossen${s.score ? `, Wissenstest bestanden mit <b>${E(s.score)} %</b>` : ''}.</div>
  <div class="fakten">
    <div class="fakt"><small>Abgeschlossen am</small><span>${E(datum || '–')}</span></div>
    <div class="fakt"><small>Gültig bis</small><span>${E(bis || 'unbefristet')}</span></div>
    <div class="fakt"><small>Umfang</small><span>${(b.module || []).length} Module${(b.fragen || []).length ? ' · Wissenstest' : ''}${b.dauer ? ` · ca. ${E(b.dauer)} Min.` : ''}</span></div>
    <div class="fakt"><small>Art</small><span>${b.pflicht ? 'Pflichtschulung' : 'Freiwillige Schulung'}${b.wiederholung ? ` · alle ${E(b.wiederholung)} Monate` : ''}</span></div>
  </div>
  <div class="module"><div><b>Inhalte</b><ol>${module}</ol></div></div>
  <div class="fuss">
    <div>${E(o.upn || '')}<br>Der Nachweis liegt im Regelwerk-Management-System (Bestätigungen, Kennung ${E(WI_PREFIX + (b.id || ''))}${s.ack && s.ack.id ? `, Eintrag ${E(s.ack.id)}` : ''}).${o.jetzt ? `<br>Ausgestellt am ${E(wiTag(o.jetzt))}.` : ''}</div>
    <div class="siegel">BESTANDEN<br>✓</div>
  </div>
</div>
</body></html>`;
}

/** Was vom Startbestand in dieser Bibliothek fehlt (nach Kennung). */
function wiStartbestandFehlend(daten) {
  return WI_STARTBESTAND.beitraege.filter(b => !wiBeitrag(daten, b.id));
}

/**
 * Den Startbestand ergänzen – nur, was (nach Kennung) noch fehlt. Mit `nur`
 * (Kennungen) nur diese Beiträge und die Themen, die sie brauchen: Was jemand
 * bewusst gelöscht hat, kommt so nicht ungefragt zurück.
 * @returns Zahl der neuen Beiträge
 */
function wiStartbestandErgaenzen(daten, wer, jetzt, nur) {
  const wahl = nur ? new Set([...nur].map(String)) : null;
  const beitraege = WI_STARTBESTAND.beitraege.filter(b => !wahl || wahl.has(b.id));
  const themenNoetig = wahl ? new Set(beitraege.map(b => b.thema)) : null;
  let n = 0;
  WI_STARTBESTAND.themen.forEach(t => {
    const da = wiThema(daten, t.id);
    if (!da) { if (!themenNoetig || themenNoetig.has(t.id)) daten.themen.push(Object.assign({}, t)); }
    else if (!da.bereich && t.bereich) da.bereich = t.bereich;   // ein Thema von früher bekommt seinen Bereich, sonst bleibt es, wie es ist
  });
  beitraege.forEach(b => {
    if (wiBeitrag(daten, b.id)) return;
    const neu = wiNormalisieren({ beitraege: [Object.assign({ erstelltAm: jetzt || new Date().toISOString(), erstelltVon: wer || '' }, b)] }).beitraege[0];
    daten.beitraege.push(neu); n++;
  });
  return n;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { WI_ARTEN, WI_SCHAUBILDER, WI_BEREICHE, WI_ROLLEN, WI_THEMA_NOTFALL, wiRollenText, WI_PREFIX, WI_TAGE, WI_BESTEHEN, WI_WERKE, WI_STARTBESTAND, WI_KURS_PHISHING, WI_KURS_BPMN, WI_KURS_PROZESSE_RMS,
    wiArt, wiAckId, wiIstWissenAck, wiBeitragIdVon, wiNeueId, wiSlug, wiTextHtml, wiFolienHtml, wiMonateSpaeter, wiNormalisieren, wiThema, wiBeitrag,
    wiBeitragFehler, wiSichtbar, wiStand, wiKursStatus, wiPflichtQuote, wiKennzahlen, wiAuswertung, wiStartbestandErgaenzen, wiStartbestandFehlend, wiTag,
    wiFortschrittVon, wiFortschrittText, wiZertifikatHtml };
}
