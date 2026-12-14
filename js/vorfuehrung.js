/* ══════════════════════════════════════════════════════════════════════════
   Vorführung: Das RMS führt sich selbst vor, Schritt für Schritt wie ein
   Tutorial. Jeder Halt öffnet die Stelle im RMS, hebt sie hervor und erklärt
   sie in zwei, drei Sätzen. Weiter klickt das RMS selbst, man sieht den Klick.

   Die Texte rechnen mit den Daten aus SharePoint (Landkarte, Modelle,
   Mitarbeiterliste, Assetregister). Namen und Zahlen stehen nie im Code.
   Welche Ketten gezeigt werden, wählt der Admin beim Start; gespeichert wird
   das an der Konzern-Landkarte (Feld „vorfuehrung“).

   Nur für Admins.
   ══════════════════════════════════════════════════════════════════════════ */

let _vfLauf = null;   // { halte, i, laeuft, timer }

/** Darf die angemeldete Person vorführen? Nur Admins. */
function vfDarf() {
  return typeof isCurrentUserAdmin === 'function' && !!isCurrentUserAdmin();
}

/* ── Daten: welche Ketten, welche Schritte ─────────────────────────────── */

/** Ketten der offenen Karte mit ihren Schritten (nur solche mit Schritten). */
function vfKetten() {
  return lkKacheln().filter(k => lkIstKette(k) && !lkIstAbgeloest(k))
    .map(k => ({ k, s: lkKettenSchritte(k) })).filter(x => x.s.length);
}

const _vfBeschrieben = (x) => x.s.filter(s => s.modelle > 0).length;

/**
 * Beispielkette und Kette mit Lücken. Gewählt beim Start und an der Karte
 * gespeichert; ohne Wahl: die Kette mit Verantwortlichem und den meisten
 * beschriebenen Schritten, und eine Kette, in der noch nichts beschrieben ist.
 */
function vfWahl(wahl) {
  const ketten = vfKetten();
  const w = wahl || {};
  const finde = (id) => ketten.find(x => x.k.id === id) || null;
  const beispiel = finde(w.kette) || ketten.slice().sort((a, b) =>
    (lkVerantwortlich(b.k) ? 1 : 0) - (lkVerantwortlich(a.k) ? 1 : 0)
    || _vfBeschrieben(b) - _vfBeschrieben(a) || b.s.length - a.s.length)[0] || null;
  const luecke = finde(w.luecke) || ketten.filter(x => x !== beispiel && !_vfBeschrieben(x))
    .sort((a, b) => b.s.length - a.s.length)[0] || null;
  return { beispiel, luecke };
}

/** Name statt Adresse; ohne Mitarbeiterliste der Nachname aus der Adresse. */
function _vfName(upn) {
  const u = String(upn || '').trim();
  if (!u) return '';
  const n = lkPersonName(u);
  return n.includes('@') ? lkKurzname(u) : n;
}

/** Ein langer Schritt bis zum ersten Semikolon oder Satzende, höchstens rund 110 Zeichen. */
function _vfKurz(s) {
  const x = String(s || '').trim();
  const m = /^(.{20,}?)(;|\.\s)/.exec(x);
  const k = m ? m[1] : x;
  return k.length > 110 ? k.slice(0, k.lastIndexOf(' ', 107)) + ' …' : (m ? k + '.' : x);
}

/** „a, b und c“ */
function _vfListe(a) {
  const l = (a || []).filter(Boolean);
  return l.length < 2 ? (l[0] || '') : l.slice(0, -1).join(', ') + ' und ' + l[l.length - 1];
}

const _vfMehrzahl = (n, eins, viele) => n + ' ' + (n === 1 ? eins : viele);

/** Gibt es das Regelwerk im RMS? Ohne geladene Regelwerke zählt jede Kennung. */
function _vfRegelDa(id) {
  if (typeof policyZuId === 'function') return !!policyZuId(id);
  const alle = (typeof State !== 'undefined' && Array.isArray(State.policies)) ? State.policies : [];
  return !alle.length || alle.some(p => String(p.id) === String(id));
}

/** Ketten im Kerngeschäft: wie viele, wie viele ohne Verantwortlichen, wie viel beschrieben. */
function vfKern() {
  const ketten = lkKacheln().filter(k => lkIstKette(k) && !lkIstAbgeloest(k) && lkBandTyp(k.band) === 'kern');
  const schritte = ketten.flatMap(k => lkKettenSchritte(k));
  return { n: ketten.length, ohne: ketten.filter(k => !lkVerantwortlich(k)).length,
    schritte: schritte.length, beschrieben: schritte.filter(s => s.modelle > 0).length };
}

/** Werkzeuge der IT auf der ganzen Karte: wie viele Prozesse, welche Werkzeuge. */
function vfItBeitrag() {
  if (typeof lkWerkzeugeVon !== 'function') return { prozesse: 0, werkzeuge: [] };
  const werkzeuge = new Set();
  let prozesse = 0;
  lkKacheln().filter(lkIstProzess).forEach(k => {
    const eigen = lkWerkzeugeVon(k).filter(w => w.eigen && w.title);
    if (eigen.length) prozesse++;
    eigen.forEach(w => werkzeuge.add(w.title));
  });
  return { prozesse, werkzeuge: [...werkzeuge] };
}

/* ── Die Route durch die Prozesse ──────────────────────────────────────── */

/**
 * Die Halte der Vorführung, mit fertigen Texten. Rein aus den Daten; was das
 * RMS dabei tut (öffnen, hervorheben), steht in aufbau, klick und ziel.
 */
function vfProzesseRoute(wahl) {
  const { beispiel, luecke } = vfWahl(wahl);
  const baender = (typeof lkBaender === 'function' ? lkBaender() : []).map(b => b.titel).filter(Boolean);
  const kern = vfKern();
  const it = vfItBeitrag();
  const halte = [];

  halte.push({ key: 'karte', titel: 'Die Prozesslandkarte',
    text: 'Die Landkarte zeigt alles, was die Gruppe tut, auf einer Seite. Wir gehen von oben Ebene für Ebene hinein, bis zum einzelnen Schritt, und denselben Weg zurück.',
    aufbau: () => _vfKarte(true), ziel: () => _vfEl('#prozesse-mount .lk-karte') });

  if (baender.length) halte.push({ key: 'bereiche', titel: 'Ganz oben: die Bereiche',
    text: `${_vfMehrzahl(baender.length, 'Bereich', 'Bereiche')}: ${_vfListe(baender)}. Über diese Karte entscheidet die Geschäftsleitung.`,
    aufbau: () => _vfKarte(true), ziel: () => _vfAlle('#prozesse-mount .lk-zeile-titel') });

  if (beispiel) {
    const k = beispiel.k, s = beispiel.s, n = s.length, ja = _vfBeschrieben(beispiel);
    const wer = _vfName(String(k.prozesseigner || '').trim() || lkVerantwortlich(k));
    let i1 = s.findIndex(x => x.modelle > 0 && !x.neben);
    if (i1 < 0) i1 = 0;
    const st = s[i1];
    const naechster = st.neben ? null : s.slice(i1 + 1).find(x => !x.neben);
    const regeln = st.regeln ? st.regeln.ids.filter(_vfRegelDa).length : 0;
    const werkzeuge = (st.werkzeuge || []).map(w => w.title).filter(Boolean);
    const mitRegeln = s.filter(x => x.regeln && x.regeln.ids.length).length;
    const mitWerkzeug = s.filter(x => (x.werkzeuge || []).length).length;
    const itSchritte = s.filter(x => (x.werkzeuge || []).some(w => w.eigen));
    const itNamen = [...new Set(itSchritte.flatMap(x => x.werkzeuge.filter(w => w.eigen).map(w => w.title)).filter(Boolean))];

    halte.push({ key: 'kette', titel: 'Eine Ebene tiefer: die Kette',
      text: `${k.name} ist ein Ablauf von Anfang bis Ende. ${wer ? `Die ganze Kette verantwortet ${wer}.` : 'Wer die Kette verantwortet, ist noch offen.'} `
        + `Darunter die ${n} Schritte von links nach rechts. Ein voller Punkt heißt: Der Ablauf ist beschrieben. Das sind bisher ${ja} von ${n}.`,
      klick: () => _vfKachel(k.id), aufbau: () => _vfKette(k.id), ziel: () => _vfEl('.modal .lk-linie') });

    const teile = [`${st.kachel.name}${st.kachel.unter ? ': ' + st.kachel.unter : ''}.`,
      st.rollen.length ? `Wer macht es: ${_vfListe(st.rollen)}.` : 'Wer es macht, ist noch offen.'];
    if (st.ein.length) teile.push(`Kommt auch von: ${_vfListe(st.ein.map(x => x.kachel.name))}. Die Ketten hängen zusammen.`);
    if (naechster) teile.push(`Danach: ${naechster.kachel.name}. An solchen Übergaben entstehen die meisten Fehler.`);
    halte.push({ key: 'schritt', titel: 'Noch tiefer: der Schritt', text: teile.join(' '),
      klick: () => _vfPunkt(i1), aufbau: () => _vfSchritt(k.id, i1), ziel: () => _vfEl('#lk-linie-det') });

    halte.push({ key: 'prozess', titel: 'Im Prozess: Ablauf, Regeln, Werkzeug',
      text: `Zu jedem Prozess gehören drei Dinge. Der Ablauf, also wer was macht: ${st.modelle ? _vfMehrzahl(st.modelle, 'Modell', 'Modelle') + ' hinterlegt' : 'noch nicht beschrieben'}. `
        + `Die Regeln, also was dabei gilt: ${regeln ? _vfMehrzahl(regeln, 'Regelwerk', 'Regelwerke') : 'noch keine'}. `
        + `Das Werkzeug: ${werkzeuge.length ? _vfListe(werkzeuge) : 'noch offen'}. Das Werkzeug kommt immer zuletzt.`,
      klick: () => _vfEl('#lk-linie-det .lk-linie-det-kopf button'), aufbau: () => _vfProzess(k.id, i1), ziel: () => _vfEl('.modal') });

    halte.push({ key: 'zurueck', titel: 'Der Weg zurück',
      text: `Jetzt andersherum. Wer im Werk ${st.kachel.name} macht, gehört zur Kette ${k.name}${wer ? `, und die verantwortet ${wer}` : ''}. Hakt es irgendwo, weiß jeder, wohin die Frage gehört.`,
      klick: () => _vfEl('.modal .lk-zurueck'), aufbau: () => _vfZurueck(k.id, i1), ziel: () => _vfEl('.modal .lk-linie') });

    halte.push({ key: 'ebenen', titel: 'Vier Ebenen an jedem Schritt',
      text: `Unter jedem Punkt stehen vier Kästchen: wer, Ablauf, Regeln und Werkzeug. Blau ist belegt, grau fehlt noch. `
        + `In dieser Kette haben ${mitRegeln} von ${n} Schritten Regeln und ${mitWerkzeug} von ${n} ein Werkzeug.`,
      aufbau: () => _vfSchritt(k.id, i1), ziel: () => _vfEl('.modal .lk-hs[aria-pressed="true"]') || _vfEl('.modal .lk-linie') });

    if (it.prozesse) halte.push({ key: 'it', titel: 'Wo die IT beigetragen hat',
      text: (itSchritte.length ? `Grün umrandet sind die Schritte, die mit einem Werkzeug der IT arbeiten, hier ${_vfListe(itNamen)}. ` : '')
        + `Auf der ganzen Karte arbeiten ${_vfMehrzahl(it.prozesse, 'Prozess', 'Prozesse')} mit Werkzeugen, die die IT selbst gebaut hat: `
        + (it.werkzeuge.length > 5 ? `${it.werkzeuge.slice(0, 4).join(', ')} und ${it.werkzeuge.length - 4} weitere.` : `${_vfListe(it.werkzeuge)}.`),
      aufbau: () => _vfSchritt(k.id, i1), ziel: () => (itSchritte.length ? _vfAlle('.modal .lk-hs-it') : null) || _vfEl('.modal .lk-linie') });

    // Der Hebel: ein weiterer beschriebener Schritt, der möglichst überall gilt.
    const breite = (x) => { const g = Array.isArray(x.kachel.geltung) ? x.kachel.geltung : []; return g.includes('ALLE') ? 99 : g.length; };
    const kandidaten = s.map((x, i) => ({ x, i })).filter(o => o.i !== i1 && o.x.modelle > 0);
    const hebel = kandidaten.sort((a, b) => breite(b.x) - breite(a.x))[0];
    if (hebel) {
      const h = hebel.x;
      const codes = Array.isArray(h.kachel.geltung) ? h.kachel.geltung.filter(Boolean) : [];
      const gb = codes.length >= 5 && !codes.includes('ALLE') ? `${codes.length} Gesellschaften, von ${codes[0]} bis ${codes[codes.length - 1]}`
        : (typeof geltungsbereichLabel === 'function') ? geltungsbereichLabel(h.kachel.geltung) : '';
      const kz = (Array.isArray(h.kachel.kennzahlen) ? h.kachel.kennzahlen : []).find(z => z && z.name && String(z.ist ?? '').trim() !== '');
      halte.push({ key: 'hebel', titel: 'Wo es sich lohnt: der Hebel',
        text: `Alles auf einmal zu beschreiben bringt wenig. Wirkung entsteht dort, wo täglich viel durchläuft. ${h.kachel.name} gilt ${gb ? 'für ' + gb : 'an mehreren Standorten'}`
          + `${kz ? `, Kennzahl ${kz.name}: ${kz.ist}${kz.einheit ? ' ' + kz.einheit : ''}` : ''}. Jede Minute weniger je Vorgang zählt hier vielfach. `
          + `Wer das in jedem Werk macht: ${h.rollen.length ? _vfListe(h.rollen) + ', die Namen tragen die Werke ein' : 'noch offen'}.`,
        klick: () => _vfPunkt(hebel.i), aufbau: () => _vfSchritt(k.id, hebel.i), ziel: () => _vfEl('#lk-linie-det') });
    }
  }

  if (luecke) {
    const k = luecke.k, n = luecke.s.length, ja = _vfBeschrieben(luecke);
    halte.push({ key: 'luecke', titel: 'Erst die Ebenen darüber',
      text: `${k.name}: ${n} Schritte, ${ja ? `${ja} davon beschrieben` : 'kein Punkt gefüllt'}. Jede Ebene hat eigene Entscheider. `
        + 'Über die Karte entscheidet die Geschäftsleitung, über den Ablauf die Person an der Kette mit den Fachbereichen. '
        + 'Die Regeln schlägt der Fachbereich vor, die Geschäftsführung gibt sie frei. Das Werkzeug kommt von der IT, und zwar zuletzt.',
      vorKlick: () => _vfKarte(false), klick: () => _vfKachel(k.id), aufbau: () => _vfKette(k.id), ziel: () => _vfEl('.modal .lk-linie') });
  }

  if (kern.n) halte.push({ key: 'kern', titel: 'Was noch fehlt',
    text: `Im Kerngeschäft stehen ${_vfMehrzahl(kern.n, 'Kette', 'Ketten')}. `
      + (!kern.ohne ? 'Jede hat eine verantwortliche Person. '
        : kern.ohne < kern.n ? `Bei ${kern.ohne} davon steht „offen“, für sie ist noch niemand verantwortlich. `
        : kern.n === 1 ? 'Dort steht „offen“, noch ist niemand verantwortlich. '
        : 'Bei allen steht „offen“. Für keine ist jemand verantwortlich. ')
      + (kern.schritte ? `Beschrieben sind dort ${kern.beschrieben} von ${kern.schritte} Schritten.` : 'Schritte sind dort noch keine hinterlegt.'),
    aufbau: () => _vfKarte(false), ziel: () => _vfAlle('#prozesse-mount .lk-zeile-kern') });

  const fragen = [];
  if (kern.ohne) fragen.push(`Wer kümmert sich um ${kern.ohne === 1 ? 'die Kette' : `die ${kern.ohne} Ketten`} im Kerngeschäft ohne Verantwortlichen, und wer benennt sie bis wann?`);
  fragen.push('Welche Prozesse nehmen wir uns zuerst vor? Vorschlag: nicht alles grob beschreiben, sondern die Hebel, je Kette der Schritt, der täglich am häufigsten läuft.');
  fragen.push('Wer benennt die Ansprechpartner in den Werken?');
  halte.push({ key: 'fragen', titel: 'Offene Fragen', liste: fragen,
    text: 'Was heute offen bleibt, bekommt einen Namen und einen Termin, eingetragen im RMS.',
    aufbau: () => _vfKarte(false), ziel: () => null });

  return halte;
}

/* ── Was das RMS bei jedem Halt tut ────────────────────────────────────── */

const _vfPause = (ms) => new Promise(r => setTimeout(r, ms));
const _vfEl = (sel) => (typeof document !== 'undefined' ? document.querySelector(sel) : null);
const _vfAlle = (sel) => { const l = typeof document !== 'undefined' ? [...document.querySelectorAll(sel)] : []; return l.length ? l : null; };

async function _vfWarte(bed, ms = 4000) {
  for (let t = 0; t < ms; t += 100) { if (bed()) return true; await _vfPause(100); }
  return !!bed();
}

/** Die Konzern-Landkarte, ohne Dialog; oben = ganz nach oben scrollen. */
async function _vfKarte(oben) {
  const view = document.getElementById('view-prozesse');
  if (!view || !view.classList.contains('active')) await switchView('prozesse');
  if (_vfEl('.modal-overlay')) closeModal();
  if (!document.getElementById('lk-werk') || (typeof _prozModus !== 'undefined' && _prozModus !== 'karte')) setProzessModus('karte');
  if (_lkWerk !== 'KONZERN') lkSetWerk('KONZERN');
  await _vfWarte(() => _vfEl('#prozesse-mount .lk-karte'));
  const mount = document.getElementById('prozesse-mount');
  if (oben && mount) mount.scrollIntoView({ block: 'start', behavior: 'smooth' });
}

/** Die Kachel einer Kette oder eines Prozesses auf der Karte. */
function _vfKachel(id) {
  const ziel = JSON.stringify(id);
  return [...document.querySelectorAll('#prozesse-mount .lk-kachel, #prozesse-mount .lk-pfeil')]
    .find(el => String(el.getAttribute('onclick') || '').includes('lkKachelOeffnen(' + ziel + ')')) || null;
}

/** Ein Punkt der Linie im offenen Dialog. */
function _vfPunkt(i) {
  return [...document.querySelectorAll('.modal .lk-hs')]
    .find(el => new RegExp(',' + i + '\\)$').test(String(el.getAttribute('onclick') || '').trim())) || null;
}

async function _vfKette(id) {
  const k = lkKachelVonId(id);
  if (_vfEl('#lk-linie-wrap') && _lkOrt && _lkOrt.id === id && !_lkOrt.vorher) return;
  await _vfKarte(false);
  lkKachelOeffnen(id);
  await _vfWarte(() => _vfEl('#lk-linie-wrap'));
  if (k && typeof _lkLinieRollenLaden === 'function') { try { await _lkLinieRollenLaden(k); } catch (e) { /* ohne Rollen weiter */ } }
}

async function _vfSchritt(id, i) {
  await _vfKette(id);
  lkLinieZeigen(id, i);
}

async function _vfProzess(id, i) {
  await _vfSchritt(id, i);
  const s = lkKettenSchritte(lkKachelVonId(id))[i];
  if (s) lkWeiter(s.werk, s.kachel.id);
  await _vfWarte(() => _vfEl('.modal .lk-zurueck'));
}

async function _vfZurueck(id, i) {
  await _vfProzess(id, i);
  lkZurueck();
  await _vfWarte(() => _vfEl('#lk-linie-wrap'));
}

/* ── Bühne: Spotlight, Klick, Sprechblase ──────────────────────────────── */

function _vfRechteck(ziel) {
  const liste = (Array.isArray(ziel) ? ziel : [ziel]).filter(el => el && el.isConnected);
  const r = liste.map(el => el.getBoundingClientRect()).filter(x => x.width || x.height);
  if (!r.length) return null;
  const l = Math.min(...r.map(x => x.left)), t = Math.min(...r.map(x => x.top));
  return { left: l, top: t, width: Math.max(...r.map(x => x.right)) - l, height: Math.max(...r.map(x => x.bottom)) - t };
}

function _vfZielJetzt() {
  const h = _vfLauf && _vfLauf.halte[_vfLauf.i];
  if (!h || !h.ziel) return null;
  try { return h.ziel(); } catch (e) { return null; }
}

/** Spotlight und Sprechblase an die Stelle legen, die gerade gezeigt wird. */
function _vfPlatzieren() {
  if (!_vfLauf) return;
  const spot = document.getElementById('vf-spot'), blase = document.getElementById('vf-blase');
  if (!spot || !blase) return;
  // Während das RMS klickt, bleibt die Blase stehen; nur das Spotlight geht aus.
  if (_vfLauf.laeuft) { spot.style.display = 'none'; return; }
  const r = _vfRechteck(_vfZielJetzt());
  const vw = window.innerWidth, vh = window.innerHeight, rand = 8;
  if (r) {
    const l = Math.max(rand, r.left - 6), t = Math.max(rand, r.top - 6);
    const re = Math.min(vw - rand, r.left + r.width + 6), un = Math.min(vh - rand, r.top + r.height + 6);
    Object.assign(spot.style, { display: 'block', left: l + 'px', top: t + 'px', width: Math.max(0, re - l) + 'px', height: Math.max(0, un - t) + 'px' });
  } else {
    spot.style.display = 'none';
  }
  // Reihenfolge: unter der Stelle, daneben (dann notfalls schmaler), darüber, sonst unten rechts.
  blase.style.width = '';
  let bw = blase.offsetWidth || 400, bh = blase.offsetHeight || 220;
  const abstand = 16, schmal = 220;
  let x, y;
  const rechts = r ? vw - (r.left + r.width) - abstand - rand : 0, links = r ? r.left - abstand - rand : 0;
  if (!r) { x = (vw - bw) / 2; y = vh - bh - 32; }
  else if (r.top + r.height + abstand + bh < vh - rand) { x = r.left; y = r.top + r.height + abstand; }
  else if (Math.max(rechts, links) >= schmal) {
    const seite = rechts >= links ? 'rechts' : 'links';
    bw = Math.min(bw, seite === 'rechts' ? rechts : links);
    blase.style.width = Math.floor(bw) + 'px';
    bh = blase.offsetHeight || bh;
    x = seite === 'rechts' ? r.left + r.width + abstand : r.left - abstand - bw;
    y = Math.max(r.top, rand);
  }
  else if (r.top - abstand - bh > rand) { x = r.left; y = r.top - abstand - bh; }
  else {
    // Kein Platz: schmal an den Rand mit dem meisten Platz, überdeckt nur dessen Kante.
    bw = Math.min(bw, 300);
    blase.style.width = bw + 'px';
    bh = blase.offsetHeight || bh;
    x = rechts >= links ? vw - bw - rand : rand;
    y = vh - bh - 24;
  }
  blase.style.left = Math.round(Math.min(Math.max(rand, x), vw - bw - rand)) + 'px';
  blase.style.top = Math.round(Math.min(Math.max(rand, y), vh - bh - rand)) + 'px';
}

/** Den Klick sichtbar machen: ein Ring an der Stelle, auf die das RMS gleich klickt. */
async function _vfKlickZeigen(el) {
  if (!el || !el.isConnected) return;
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  await _vfPause(450);
  const r = el.getBoundingClientRect();
  const ring = document.createElement('div');
  ring.className = 'vf-klick';
  ring.style.left = Math.round(r.left + r.width / 2) + 'px';
  ring.style.top = Math.round(r.top + r.height / 2) + 'px';
  document.body.appendChild(ring);
  el.classList.add('vf-gedrueckt');
  await _vfPause(650);
  el.classList.remove('vf-gedrueckt');
  ring.remove();
}

function _vfBlaseHtml() {
  const h = _vfLauf.halte[_vfLauf.i];
  const n = _vfLauf.halte.length;
  const punkte = _vfLauf.halte.map((x, j) => `<i class="${j === _vfLauf.i ? 'vf-an' : j < _vfLauf.i ? 'vf-war' : ''}"></i>`).join('');
  return `<div class="vf-kopf"><span class="vf-nr">${_vfLauf.i + 1} / ${n}</span><span class="vf-punkte" aria-hidden="true">${punkte}</span>
      <button class="vf-x" onclick="vfEnde()" aria-label="Vorführung beenden" title="Beenden (Esc)">×</button></div>
    <h4>${esc(h.titel)}</h4>
    <p>${esc(h.text)}</p>
    ${h.liste ? `<ol>${h.liste.map(f => `<li>${esc(f)}</li>`).join('')}</ol>` : ''}
    <div class="vf-knoepfe">
      <button class="btn btn-ghost btn-sm" onclick="vfZurueck()"${_vfLauf.i === 0 || _vfLauf.laeuft ? ' disabled' : ''}>← Zurück</button>
      <span class="vf-tasten">Pfeiltasten · Esc</span>
      ${_vfLauf.i < n - 1
        ? `<button class="btn btn-primary btn-sm" onclick="vfWeiter()"${_vfLauf.laeuft ? ' disabled' : ''}>Weiter →</button>`
        : '<button class="btn btn-primary btn-sm" onclick="vfEnde()">Fertig</button>'}
    </div>`;
}

function _vfZeichnen() {
  const blase = document.getElementById('vf-blase');
  if (!blase || !_vfLauf) return;
  blase.innerHTML = _vfBlaseHtml();
  blase.classList.toggle('vf-laeuft', !!_vfLauf.laeuft);
  _vfPlatzieren();
}

/** Einen Halt zeigen. Vorwärts mit sichtbarem Klick, rückwärts direkt. */
async function _vfGehe(i, vorwaerts) {
  if (!_vfLauf || _vfLauf.laeuft || i < 0 || i >= _vfLauf.halte.length) return;
  const h = _vfLauf.halte[i];
  _vfLauf.laeuft = true;
  _vfLauf.i = i;
  _vfZeichnen();
  try {
    if (vorwaerts && h.vorKlick) await h.vorKlick();
    if (vorwaerts && h.klick) await _vfKlickZeigen(h.klick());
    if (h.aufbau) await h.aufbau();
  } catch (e) { console.warn('Vorführung:', e); }
  if (!_vfLauf) return;
  _vfLauf.laeuft = false;
  const ziel = _vfZielJetzt();
  const el = Array.isArray(ziel) ? ziel[0] : ziel;
  if (el && el.isConnected) { el.scrollIntoView({ block: Array.isArray(ziel) ? 'start' : 'nearest', behavior: 'smooth' }); await _vfPause(350); }
  _vfZeichnen();
}

function vfWeiter() { if (_vfLauf) _vfGehe(_vfLauf.i + 1, true); }
function vfZurueck() { if (_vfLauf) _vfGehe(_vfLauf.i - 1, false); }

function _vfTaste(e) {
  if (!_vfLauf) return;
  const feld = e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName);
  if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); vfEnde(); return; }
  if (feld) return;
  if (['ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); e.stopImmediatePropagation(); vfWeiter(); }
  else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); e.stopImmediatePropagation(); vfZurueck(); }
}

function _vfNeuLegen() { if (_vfLauf && !_vfLauf.raf) _vfLauf.raf = requestAnimationFrame(() => { if (_vfLauf) { _vfLauf.raf = 0; _vfPlatzieren(); } }); }

function vfEnde() {
  if (!_vfLauf) return;
  clearInterval(_vfLauf.timer);
  window.removeEventListener('keydown', _vfTaste, true);
  window.removeEventListener('scroll', _vfNeuLegen, true);
  window.removeEventListener('resize', _vfNeuLegen);
  ['vf-spot', 'vf-blase'].forEach(id => { const el = document.getElementById(id); if (el) el.remove(); });
  if (typeof gzBuehneWeg === 'function') gzBuehneWeg();   // die 3D-Halle (js/giesserei.js)
  _vfLauf = null;
}

/* ── Start ─────────────────────────────────────────────────────────────── */

function _vfKonzern() { return ((_lkDaten && _lkDaten.karten) || {}).KONZERN || null; }

/** Was die Texte brauchen: Landkarte, Modelle, Namen, Werkzeuge. */
async function _vfDatenLaden() {
  if (typeof _lkDaten === 'undefined' || !_lkDaten) { if (typeof lkDatenLaden === 'function') await lkDatenLaden(); }
  try { if (typeof _processes !== 'undefined' && !_processes && typeof spListProcesses === 'function') _processes = await spListProcesses(); } catch (e) { /* ohne Modelle weiter */ }
  // Welche Regelwerke an einem Prozess hängen, steht in seinen Modellen. Ohne
  // gelesene Modelle hieße es sonst „Regeln offen", obwohl Regelwerke dran sind.
  try { if (typeof procEintraegeLaden === 'function') await procEintraegeLaden(); } catch (e) { /* dann mit dem, was der Speicher kennt */ }
  try { if (typeof _lkMembers !== 'undefined' && !_lkMembers && typeof spGetMembers === 'function') _lkMembers = (await spGetMembers()) || []; } catch (e) { /* Namen aus der Adresse */ }
  try { if (typeof _lkAssetsLaden === 'function') await _lkAssetsLaden(); } catch (e) { /* ohne Werkzeugnamen weiter */ }
}

/** Startblase: welche Ketten gezeigt werden, dann los. */
function _vfStartHtml(wahl) {
  const ketten = vfKetten();
  const w = vfWahl(wahl);
  const opt = (sel) => ketten.map(x => `<option value="${esc(x.k.id)}"${sel && sel.k.id === x.k.id ? ' selected' : ''}>${esc(x.k.name)} (${_vfBeschrieben(x)}/${x.s.length})</option>`).join('');
  return `<div class="vf-kopf"><span class="vf-nr">Vorführung</span><span></span>
      <button class="vf-x" onclick="vfEnde()" aria-label="Vorführung beenden">×</button></div>
    <h4>Einmal durch die Karte und zurück</h4>
    <p>Das RMS klickt sich selbst durch und erklärt jeden Halt in wenigen Sätzen. Die Texte kommen aus den aktuellen Daten.</p>
    <label class="vf-feld">Beispielkette<select id="vf-kette">${opt(w.beispiel)}</select></label>
    <label class="vf-feld">Kette mit Lücken<select id="vf-luecke"><option value="">keine</option>${opt(w.luecke)}</select></label>
    ${typeof gzStartZeile === 'function' ? gzStartZeile() : ''}
    <div class="vf-knoepfe">
      ${typeof pvsOeffnen === 'function' ? '<button class="btn btn-ghost btn-sm" onclick="vfFolien()" title="Die Folien zum Drucken oder als PDF">🖥 Folien</button>' : '<span></span>'}
      <span class="vf-tasten">Pfeiltasten · Esc</span>
      <button class="btn btn-primary btn-sm" onclick="vfLos()">Start →</button>
    </div>`;
}

/** Die bisherige Vorstellung als Folien, zum Drucken oder als PDF. */
function vfFolien() { vfEnde(); if (typeof pvsOeffnen === 'function') pvsOeffnen(); }

/** Start mit der gewählten Kette; die Wahl bleibt an der Karte gespeichert. */
async function vfLos() {
  if (!_vfLauf) return;
  const kette = (document.getElementById('vf-kette') || {}).value || '';
  const luecke = (document.getElementById('vf-luecke') || {}).value || '';
  const kk = _vfKonzern();
  const alt = (kk && kk.vorfuehrung) || {};
  if (kk && (alt.kette !== kette || (alt.luecke || '') !== luecke) && typeof lkDarfSchreiben === 'function' && lkDarfSchreiben()) {
    const vorher = kk.vorfuehrung;
    kk.vorfuehrung = Object.assign({}, alt, { kette, luecke });   // andere Angaben (etwa der 3D-Halle) bleiben
    const name = (id) => { const k = id && lkKachelVonId(id); return k ? k.name : 'keine'; };
    const gespeichert = await lkSpeichern('Vorführung vorbereitet.', `Vorführung: Beispielkette ${name(kette)}, Kette mit Lücken ${name(luecke)}`);
    if (!gespeichert) kk.vorfuehrung = vorher;
  }
  if (!_vfLauf) return;
  _vfLauf.halte = vfProzesseRoute({ kette, luecke });
  _vfLauf.i = -1;
  _vfGehe(0, true);
}

/** Der Knopf „▶ Vorführung“ im Reiter Prozesse. */
/** Bühne aufbauen: Spotlight, Sprechblase mit Startinhalt, Tasten und Nachführen. */
function _vfBuehneAuf(startHtml) {
  const spot = document.createElement('div');
  spot.id = 'vf-spot';
  spot.className = 'vf-spot';
  const blase = document.createElement('div');
  blase.id = 'vf-blase';
  blase.className = 'vf-blase';
  blase.setAttribute('role', 'dialog');
  blase.setAttribute('aria-label', 'Vorführung');
  document.body.append(spot, blase);
  _vfLauf = { halte: [], i: -1, laeuft: false, raf: 0, timer: 0 };
  blase.innerHTML = startHtml;
  _vfPlatzieren();
  window.addEventListener('keydown', _vfTaste, true);
  window.addEventListener('scroll', _vfNeuLegen, true);
  window.addEventListener('resize', _vfNeuLegen);
  // Inhalte zeichnen sich nach, wenn Daten kommen: Lage regelmäßig prüfen.
  _vfLauf.timer = setInterval(_vfNeuLegen, 600);
}

/** Der Knopf „▶ Vorführung“ im Reiter Prozesse. */
async function vfProzesseStarten() {
  if (!vfDarf()) { if (typeof toast === 'function') toast('Die Vorführung ist nur für Admins.', 'error'); return; }
  vfEnde();
  await _vfDatenLaden();
  if (typeof _lkDaten === 'undefined' || !_lkDaten) return;
  await _vfKarte(true);
  _vfBuehneAuf(_vfStartHtml((_vfKonzern() || {}).vorfuehrung));
}

/* ── Die Route durch Notfall und Krisenstab ────────────────────────────── */

/**
 * Die Halte der Notfall-Vorführung, aus denselben Daten wie die Folien
 * (vsDaten in js/vorstellung.js) und den Hauptrisiken aus dem Risiko-Register.
 * d: Daten der Folien; risiken: [{kurz, score}] oder null.
 */
function vfNotfallRoute(d, risiken) {
  const z = d.kennzahlen || {}, a = d.angaben || {};
  const wert = (v) => String(v || '').trim() || 'offen';
  const halte = [];

  halte.push({ key: 'stand', titel: 'Wo wir beim Notfallplan stehen',
    text: `${_vfMehrzahl(z.kritisch || 0, 'kritischer Prozess', 'kritische Prozesse')}, davon ${z.mitPlan || 0} mit Notfallplan und ${z.geuebt || 0} geübt. `
      + `${z.stabOk || 0} von ${z.werke || 0} Werken ${(z.stabOk || 0) === 1 ? 'hat' : 'haben'} einen vollständigen Krisenstab${z.stabFehlt ? `, ${_vfMehrzahl(z.stabFehlt, 'Werk hat', 'Werke haben')} noch keinen` : ''}.`,
    aufbau: () => _vfNotfall('bia', true), ziel: () => _vfEl('[data-vf="nf-kpi"]') });

  halte.push({ key: 'prinzip', titel: 'Der Plan hängt am Prozess',
    text: 'Ein Server, der ausfällt, ist noch kein Notfall. Ein Notfall ist der Prozess, der deshalb steht. Deshalb hat jede Zeile hier einen Prozess mit Kritikalität, Wiederanlaufzeit und Notfallplan, die wichtigsten oben.',
    aufbau: () => _vfNotfall('bia'), ziel: () => _vfEl('[data-vf="nf-inhalt"]') });

  halte.push({ key: 'zustaendig', titel: 'Zuständigkeit und Meldeweg',
    text: `Ansprechpartner für Cybersecurity: ${wert(a.ansprechpartner)}, Vertretung: ${wert(a.vertretung)}. Ein Vorfall wird gemeldet an: ${wert(a.meldeweg)}. `
      + `Die ersten Maßnahmen koordiniert: ${wert(a.koordination)}. Die Geschäftsführung informiert: ${wert(a.gfInfo)}.`,
    aufbau: () => _vfNotfall('bia'), ziel: () => null });

  const s = d.stab;
  const st = (nr) => ((s && s.stufen) || []).find(x => x.nr === nr);
  halte.push({ key: 'krisenstab', titel: `Krisenstab ${d.werkLabel || ''}`.trim(),
    text: s
      ? `${_vfMehrzahl(s.mitglieder.length, 'Rolle', 'Rollen')}, ${s.mitglieder.filter(m => m.name).length} mit Namen, ${s.mitglieder.filter(m => m.vertretung).length} mit Vertretung. `
        + [2, 3].map(nr => st(nr) ? `${st(nr).label}. Ausruf: ${wert(st(nr).erklaert)}. Alarmiert: ${wert(st(nr).alarmiert)}.` : '').filter(Boolean).join(' ')
      : 'Für dieses Werk ist noch kein Krisenstab angelegt.',
    klick: () => _vfModusKnopf('krisenstab'), aufbau: () => _vfNotfall('krisenstab'), ziel: () => _vfEl('[data-vf="nf-inhalt"]') });

  if (d.prozess && d.prozessRef) {
    const p = d.prozess;
    halte.push({ key: 'stunden', titel: `Die ersten Stunden: ${p.name}`,
      text: p.schritte.length
        ? `Der Notfallplan nennt die Sofortmaßnahmen, zuerst: ${p.schritte.slice(0, 3).map((x, i) => `${i + 1}. ${_vfKurz(x)}`).join(' ')}${p.schritte.length > 3 ? ` Dazu ${p.schritte.length - 3} weitere.` : ''}`
        : 'Für diesen Prozess sind noch keine Sofortmaßnahmen eingetragen.',
      aufbau: async () => { await _vfNotfall('bia'); if (d.prozessRef.werk && d.prozessRef.werk !== _lkWerk) nfSetWerk(d.prozessRef.werk); nfKachelOeffnen(d.prozessRef.id); await _vfWarte(() => _vfEl('.modal')); },
      ziel: () => _vfEl('.modal') });
  }

  if (d.ausfall && d.ausfallId) {
    const f = d.ausfall;
    halte.push({ key: 'ausfall', titel: `Beispielausfall: ${f.asset}`,
      text: `Fällt ${f.asset} aus, ${f.kritisch.length === 1 ? 'ist 1 wichtiger Prozess' : `sind ${f.kritisch.length} wichtige Prozesse`} betroffen`
        + `${f.kritisch.length ? ': ' + _vfListe(f.kritisch.slice(0, 3)) + (f.kritisch.length > 3 ? ` und ${f.kritisch.length - 3} weitere` : '') : ''}. `
        + `Das RMS stuft das als ${f.stufe} ein.${f.erklaert && f.erklaert !== '–' ? ` Ausruf: ${f.erklaert}.` : ''}`,
      klick: () => _vfModusKnopf('ausfall'),
      aufbau: async () => { await _vfNotfall('bia'); _nfAssetWahl = d.ausfallId; nfSetModus('ausfall'); },
      ziel: () => _vfEl('[data-vf="nf-inhalt"]') });
  }

  if (d.entwurf && d.entwurf.id) {
    const e = d.entwurf;
    halte.push({ key: 'entwurf', titel: 'Der Entwurf',
      text: `${e.titel}: ${e.status}${e.version ? `, Version ${e.version}` : ''}, gilt für ${e.geltung || 'offen'}. Nach der Prüfung geht er zur Freigabe an die Geschäftsführung.`,
      aufbau: async () => { if (_vfEl('.modal-overlay')) closeModal(); await openDetail(e.id); }, ziel: () => _vfEl('#view-detail') });
  }

  if (Array.isArray(risiken)) halte.push({ key: 'risiken', titel: 'Unsere Hauptrisiken',
    text: risiken.length
      ? `${_vfMehrzahl(risiken.length, 'Risiko ist', 'Risiken sind')} hoch bewertet. Die schwersten: ${_vfListe(risiken.slice(0, 3).map(r => `${r.kurz} (${r.score} von 25)`))}.`
      : 'Im Risiko-Register ist derzeit kein Risiko hoch bewertet.',
    aufbau: async () => { if (_vfEl('.modal-overlay')) closeModal(); await switchView('risiken'); await _vfWarte(() => _vfEl('#risiken-mount > *')); },
    ziel: () => _vfEl('#risiken-mount') });

  halte.push({ key: 'weiter', titel: 'Was noch fehlt', liste: (d.luecken || []).slice(0, 6),
    text: (d.luecken || []).length ? `Offen sind ${(d.luecken || []).length} Punkte${a.termin ? `, Termin: ${a.termin}` : ''}.` : 'Keine offenen Punkte.',
    aufbau: () => _vfNotfall('bia', true), ziel: () => null });

  return halte;
}

/** Der Reiter Notfall in einer Sicht (bia, ausfall, krisenstab), ohne Dialog. */
async function _vfNotfall(modus, oben) {
  const view = document.getElementById('view-notfall');
  if (!view || !view.classList.contains('active')) await switchView('notfall');
  if (_vfEl('.modal-overlay')) closeModal();
  if (typeof _nfModus === 'undefined' || _nfModus !== modus || !_vfEl('[data-vf="nf-inhalt"]')) nfSetModus(modus);
  await _vfWarte(() => _vfEl('#notfall-mount [data-vf="nf-inhalt"]'));
  const mount = document.getElementById('notfall-mount');
  if (oben && mount) mount.scrollIntoView({ block: 'start', behavior: 'smooth' });
}

/** Der Knopf einer Sicht im Notfall-Reiter. */
function _vfModusKnopf(m) {
  return [...document.querySelectorAll('#notfall-mount button')].find(b => String(b.getAttribute('onclick') || '').includes('nfSetModus(' + JSON.stringify(m) + ')')) || null;
}

function _vfNotfallStartHtml(werkLabel) {
  return `<div class="vf-kopf"><span class="vf-nr">Vorführung</span><span></span>
      <button class="vf-x" onclick="vfEnde()" aria-label="Vorführung beenden">×</button></div>
    <h4>Notfall und Krisenstab${werkLabel ? ': ' + esc(werkLabel) : ''}</h4>
    <p>Das RMS klickt sich selbst durch und erklärt jeden Halt in wenigen Sätzen. Die Texte kommen aus den aktuellen Daten. Das Werk wählen Sie vorher oben im Reiter.</p>
    <div class="vf-knoepfe">
      ${typeof vsOeffnen === 'function' ? '<button class="btn btn-ghost btn-sm" onclick="vfNotfallFolien()" title="Die Folien zum Drucken oder als PDF">🖥 Folien</button>' : '<span></span>'}
      <span class="vf-tasten">Pfeiltasten · Esc</span>
      <button class="btn btn-primary btn-sm" onclick="vfNotfallLos()">Start →</button>
    </div>`;
}

/** Die Folien zum Notfall, zum Drucken oder als PDF. */
function vfNotfallFolien() { vfEnde(); if (typeof vsOeffnen === 'function') vsOeffnen(); }

/** Start: Daten der Folien und die Hauptrisiken lesen, dann los. */
async function vfNotfallLos() {
  if (!_vfLauf) return;
  let risiken = null;
  try {
    if (typeof sbHauptrisiken !== 'function' && typeof modulLaden === 'function') await modulLaden('schaubild');
    const roh = (typeof spGetRisksLeise === 'function') ? await spGetRisksLeise() : null;
    if (Array.isArray(roh) && typeof sbHauptrisiken === 'function') risiken = sbHauptrisiken(roh);
  } catch (e) { risiken = null; }
  if (!_vfLauf) return;
  _vfLauf.halte = vfNotfallRoute(vsDaten(), risiken);
  _vfLauf.i = -1;
  _vfGehe(0, true);
}

/** Der Knopf „▶ Vorführung“ im Reiter Notfall. */
async function vfNotfallStarten() {
  if (!vfDarf()) { if (typeof toast === 'function') toast('Die Vorführung ist nur für Admins.', 'error'); return; }
  vfEnde();
  if (typeof _lkDaten === 'undefined' || !_lkDaten || typeof vsDaten !== 'function') return;
  await _vfNotfall('bia', true);
  _vfBuehneAuf(_vfNotfallStartHtml(typeof lkWerkLabel === 'function' ? lkWerkLabel(_lkWerk) : ''));
}

if (typeof module !== 'undefined') {
  module.exports = { vfDarf, vfKetten, vfWahl, vfKern, vfItBeitrag, vfProzesseRoute, vfNotfallRoute };
}
