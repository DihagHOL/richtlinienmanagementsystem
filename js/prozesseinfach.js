'use strict';

/**
 * Der Ablauf in einfach: nur der Regelweg, gezeichnet mit BPMN-Zeichen
 * =====================================================================
 * Ein vollständiges Modell zeigt jede Ausnahme und jede Bahn. Wer nur wissen
 * will, wie die Sache normalerweise läuft, braucht davon die Hälfte. Diese
 * Ansicht folgt dem Regelweg vom Auslöser bis zum Ergebnis und bricht ihn in
 * Zeilen um, damit nichts geschoben werden muss. Die Rolle steht unter der
 * Aufgabe statt in einer Bahn, Abzweigungen stehen als Stichwort unter der
 * Entscheidung.
 *
 * Gerechnet wird aus der Schrittliste (`prozessAblauf` in prozessschema.js).
 * Am Modell ändert sich nichts. Dieses Modul lädt nichts und fasst keine
 * Seite an, damit es im Test und für den Bild-Export gleich läuft.
 *
 * Welcher Ausgang ist der Regelfall?
 *   1. Nur Ausgänge, die ohne Rückweg zu einem guten Ergebnis führen.
 *   2. Bei ja/nein „ja“, bei einer negativ gestellten Frage („Abweichung?“) „nein“.
 *   3. Endet „ja“ gleich und beginnt nach „nein“ der eigentliche Ablauf, gilt „nein“
 *      („Kleinbetrag?“, „Archiv-Mail?“): Das „ja“ ist dann die Ausnahme.
 *   4. Ohne ja und nein der Ausgang, nach dem noch am meisten kommt.
 * Der Standardfluss des Modells zählt nicht: Er heißt in BPMN „in allen anderen
 * Fällen“ und liegt im Bestand meist auf „nein“.
 */

/* Fragen, bei denen „nein" der gute Fall ist. „Ohne Fehler?" zählt nicht dazu. */
const PE_NEGATIV = /fehl(t|en|er)|abweich|\b(rot|gelb)\b|warnung|verstoß|beanstand|störung|rückfrage|überschritten|m(a|ä)ngel|unklar|überfällig|verspätet|zurückziehen|stornier|ablehn|abbrech|gesperrt|\bkeine?\b|\bnicht\b|\bandere\S*\s.*\bals\b/i;

/** Alles, was von hier aus erreichbar ist, ohne durch `tabu` zu gehen. */
function _peReichweite(id, beiId, tabu) {
  const r = new Set(), offen = [id];
  while (offen.length) {
    const i = offen.pop();
    if (r.has(i) || tabu.has(i) || !beiId[i]) continue;
    r.add(i);
    beiId[i].aus.forEach(a => offen.push(a.nach));
  }
  return r;
}

/** Der Ausgang, der zum Regelweg gehört → Eintrag aus `aus` | null */
function _peRegelfall(k, beiId, gegangen) {
  let kand = k.aus.map((a, i) => {
    const r = _peReichweite(a.nach, beiId, gegangen);
    return { a, i, r, n: r.size, gut: [...r].some(x => beiId[x].art === 'ende') };
  }).filter(x => x.n);
  if (!kand.length) return null;
  if (kand.some(x => x.gut)) kand = kand.filter(x => x.gut);
  if (kand.length === 1) return kand[0].a;
  // „nein, Scan" ist auch ein Nein.
  const mit = (re) => kand.find(x => re.test(String(x.a.label || '').trim()));
  const ja = mit(/^ja\b/i), nein = mit(/^nein\b/i);
  if (ja && nein) {
    if (PE_NEGATIV.test(String(k.name).replace(/\bohne\s+\S+/gi, ''))) return nein.a;
    const abkuerzung = nein.n >= 6 && nein.n >= 2 * ja.n && !nein.r.has(ja.a.nach);
    return (abkuerzung ? nein : ja).a;
  }
  return kand.slice().sort((x, y) => y.n - x.n || x.i - y.i)[0].a;
}

/** Ein Zusammenführen ohne Namen ist im Bild nur ein Knoten im Pfeil. */
function _peNurKnoten(k) { return (k.art === 'frage' || k.art === 'parallel') && k.aus.length <= 1; }

/**
 * Der Regelweg eines Ablaufs.
 *
 * @param {{schritte:Array}} a  Ergebnis von prozessAblauf
 * @returns {{weg:Array, ergebnisse:Array, gesamt:number, lose:number, rand:number, rollen:number}}
 *   weg: { id, art, name, bahn, weiter, neben: [{ label, text, art }] }
 *   ergebnisse: die übrigen Enden, { name, art }
 */
function peRegelweg(a) {
  const alle = ((a && a.schritte) || []);
  const beiId = {};
  alle.forEach(s => { beiId[s.id] = s; });
  // Mehrere Auslöser: der, von dem aus am meisten folgt.
  const keine = new Set();
  const start = alle.filter(s => s.art === 'start').map(s => ({ s, n: _peReichweite(s.id, beiId, keine).size }))
    .reduce((b, x) => (!b || x.n > b.n ? x : b), null)?.s || alle[0];
  const roh = [], gegangen = new Set();
  for (let k = start; k;) {
    gegangen.add(k.id);
    const aus = _peRegelfall(k, beiId, gegangen);
    roh.push({ k, aus });
    k = aus ? beiId[aus.nach] : null;
  }
  const platz = {};
  roh.forEach((x, i) => { platz[x.k.id] = i; });
  // Das Ziel einer Abzweigung in Worten: ein Knoten ohne Namen wird übersprungen.
  const ziel = (id) => {
    let z = beiId[id];
    for (let n = 0; z && !z.name && z.aus.length === 1 && n < 20; n++) z = beiId[z.aus[0].nach];
    return z;
  };
  const weg = roh.filter(x => !_peNurKnoten(x.k)).map(({ k, aus }) => ({
    id: k.id, art: k.art, name: k.name || '', bahn: k.bahn || '', weiter: (aus && aus.label) || '',
    neben: k.aus.filter(x => x !== aus).map(x => {
      const z = ziel(x.nach);
      const wo = z && platz[z.id] !== undefined ? (platz[z.id] <= platz[k.id] ? 'zurück zu ' : 'direkt zu ') : '';
      return { label: x.label || (k.art === 'parallel' ? 'gleichzeitig' : ''), text: wo + ((z && z.name) || 'weiter'), art: (z && z.art) || 'ohne' };
    }),
  }));
  const ergebnisse = alle.filter(s => (s.art === 'ende' || s.art === 'abbruch') && platz[s.id] === undefined && !s.unerreichbar)
    .map(s => ({ name: s.name || 'Ende', art: s.art }));
  return { weg, ergebnisse, gesamt: alle.length, lose: alle.filter(s => s.unerreichbar).length, rand: alle.filter(s => s.ueberRand).length,
    rollen: new Set(alle.map(s => s.bahn).filter(Boolean)).size };
}

/* ── Zeichnen ── */

const PE_FELD = 190;               // Breite eines Feldes, Mitte zu Mitte
const PE_B = 156, PE_H = 76;       // Aufgabe
const PE_R = 19, PE_Q = 25;        // Ereignis, halbe Raute

function _peEsc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Text in Zeilen zu höchstens `breite` Zeichen. Zu lange Wörter werden getrennt, zu viele Zeilen enden mit „…". */
function peZeilen(text, breite, hoechstens) {
  const aus = [];
  let z = '';
  String(text || '').trim().split(/\s+/).filter(Boolean).forEach(wort => {
    let w = wort;
    if (z && (z + ' ' + w).length <= breite) { z += ' ' + w; return; }
    if (z) { aus.push(z); z = ''; }
    while (w.length > breite) {
      // Ein Bindestrich oder Schrägstrich im Wort ist die bessere Trennstelle.
      const s = Math.max(w.lastIndexOf('-', breite - 1), w.lastIndexOf('/', breite - 1));
      const n = s > 3 ? s + 1 : breite - 1;
      aus.push(s > 3 ? w.slice(0, n) : w.slice(0, n) + '-');
      w = w.slice(n);
    }
    z = w;
  });
  if (z) aus.push(z);
  if (hoechstens && aus.length > hoechstens) {
    const l = aus.slice(0, hoechstens);
    l[hoechstens - 1] = l[hoechstens - 1].slice(0, breite - 1).replace(/[\s,;.]+$/, '') + '…';
    return l;
  }
  return aus;
}

/**
 * Der Regelweg als SVG.
 *
 * @param {ReturnType<typeof peRegelweg>} r
 * @param {{proZeile?:number, klick?:string, klickbar?:Set<string>, dokKlick?:string, dokumente?:Record<string, number>, sprungKlick?:string, spruenge?:Record<string, string>}} [opt]
 *   `klick`: Name der Funktion für den Klick auf ein Zeichen, `klickbar`: auf welche (ohne Angabe alle),
 *   `dokumente`: Zahl der Dokumente je Schritt, `dokKlick`: Name der Funktion, die sie zeigt,
 *   `spruenge`: Name des Prozesses, in dem es nach dem Schritt weitergeht, `sprungKlick`: öffnet ihn
 * @returns {string} SVG mit width, height und viewBox
 */
function peSvg(r, opt) {
  const o = opt || {};
  const arten = (typeof PROZESS_ARTEN !== 'undefined') ? PROZESS_ARTEN : {};
  const farbe = (art) => arten[art] || arten.ohne || { fill: '#FFFFFF', stroke: '#8A8F98', symbol: '', titel: '' };
  const weg = r.weg;
  // So viele je Zeile wie erlaubt, aber gleichmäßig verteilt: Das Ergebnis steht sonst allein in der letzten.
  const n = Math.max(1, weg.length), proZeile = Math.ceil(n / Math.ceil(n / Math.max(1, o.proZeile || 6)));
  const text = (x, y, zeilen, z) => {
    const s = Object.assign({ g: 12, d: 14.5, f: '#1A2644', w: 600, a: 'middle' }, z || {});
    return zeilen.map((t, i) => `<text x="${x}" y="${(y + i * s.d).toFixed(1)}" text-anchor="${s.a}" font-size="${s.g}" font-weight="${s.w}" fill="${s.f}">${_peEsc(t)}</text>`).join('');
  };

  // Jedes Feld: was über und unter der Linie Platz braucht.
  const felder = weg.map(k => {
    const ereignis = ['start', 'ende', 'abbruch', 'warten'].includes(k.art), raute = k.art === 'frage' || k.art === 'parallel';
    if (ereignis) {
      const name = peZeilen(k.name || farbe(k.art).titel, 24, 5);
      return { k, form: 'kreis', name, halb: PE_R, oben: PE_R, unten: PE_R + 8 + name.length * 14.5 };
    }
    if (raute) {
      const name = peZeilen(k.name, 25, 5);
      const neben = k.neben.slice(0, 3).map(n => ({ n, zeilen: peZeilen((n.label ? n.label + ': ' : '') + n.text, 27, 3) }));
      if (k.neben.length > 3) neben.push({ n: { art: 'ohne' }, zeilen: [`und ${k.neben.length - 3} weitere`] });
      const hoch = neben.reduce((s, x) => s + x.zeilen.length * 13.5 + 5, 0);
      return { k, form: 'raute', name, neben, halb: PE_Q, oben: PE_Q + 8 + name.length * 14.5, unten: PE_Q + (neben.length ? 26 + hoch : 0) };
    }
    const rolle = r.rollen > 1 && k.bahn ? peZeilen(k.bahn, 27, 2) : [];
    return { k, form: 'kasten', name: peZeilen(k.name || '(ohne Namen)', 22, 4), rolle, halb: PE_B / 2, oben: PE_H / 2 + 8, unten: PE_H / 2 + (rolle.length ? 6 + rolle.length * 13.5 : 0) };
  });

  const zeilen = [];
  for (let i = 0; i < felder.length; i += proZeile) zeilen.push(felder.slice(i, i + proZeile));
  const rand = 26, breite = rand * 2 + proZeile * PE_FELD;
  let y = 14;
  zeilen.forEach(z => {
    const oben = Math.max(...z.map(f => f.oben)), unten = Math.max(...z.map(f => f.unten));
    z.forEach((f, j) => { f.x = rand + PE_FELD / 2 + j * PE_FELD; f.y = y + oben; f.boden = y + oben + unten; });
    y += oben + unten + 40;
  });
  const hoehe = Math.ceil(y - 40 + 14);

  const pfeil = (d) => `<path d="${d}" fill="none" stroke="#1A2644" stroke-width="1.6" marker-end="url(#pe-spitze)"/>`;
  const linien = felder.slice(0, -1).map((f, i) => {
    const z = felder[i + 1], von = f.x + f.halb, nach = z.x - z.halb - 2;
    // Nur an der Entscheidung: Zwischen zwei Aufgaben ist kein Platz für Text, und dort gibt es nichts zu wählen.
    const label = f.form === 'raute' && f.k.weiter ? peZeilen(f.k.weiter, 14, 2) : [];
    const beschriftung = label.length ? text(von + 6, f.y - 6 - (label.length - 1) * 13, label, { a: 'start', g: 11, d: 13, f: '#8A6100', w: 700 }) : '';
    if (z.y === f.y) return pfeil(`M${von} ${f.y}H${nach}`) + beschriftung;
    // Zeilenwechsel: rechts hinaus, zwischen den Zeilen zurück, links hinein
    const r1 = breite - 12, l1 = 12, m = f.boden + 20;
    return pfeil(`M${von} ${f.y}H${r1 - 8}Q${r1} ${f.y} ${r1} ${f.y + 8}V${m - 8}Q${r1} ${m} ${r1 - 8} ${m}H${l1 + 8}Q${l1} ${m} ${l1} ${m + 8}V${z.y - 8}Q${l1} ${z.y} ${l1 + 8} ${z.y}H${nach}`) + beschriftung;
  }).join('');

  const zeichen = felder.map(f => {
    const k = f.k, a = farbe(k.art), { x, y: my } = f;
    let innen = '';
    if (f.form === 'kreis') {
      const dick = k.art === 'ende' || k.art === 'abbruch';
      innen = `<circle cx="${x}" cy="${my}" r="${PE_R}" fill="${a.fill}" stroke="${a.stroke}" stroke-width="${dick ? 4 : 2}"/>`
        + (k.art === 'warten' ? `<circle cx="${x}" cy="${my}" r="${PE_R - 4}" fill="none" stroke="${a.stroke}" stroke-width="1.5"/><path d="M${x} ${my - 8}V${my}H${x + 6}" fill="none" stroke="${a.stroke}" stroke-width="2"/>` : '')
        + text(x, my + PE_R + 18, f.name, { f: a.stroke === '#8A8F98' ? '#5B616B' : a.stroke });
    } else if (f.form === 'raute') {
      const q = PE_Q, kreuz = k.art === 'parallel' ? `M${x - 11} ${my}H${x + 11}M${x} ${my - 11}V${my + 11}` : `M${x - 7} ${my - 7}L${x + 7} ${my + 7}M${x + 7} ${my - 7}L${x - 7} ${my + 7}`;
      innen = `<path d="M${x} ${my - q}L${x + q} ${my}L${x} ${my + q}L${x - q} ${my}Z" fill="${a.fill}" stroke="${a.stroke}" stroke-width="2"/><path d="${kreuz}" stroke="${a.stroke}" stroke-width="3" fill="none"/>`
        + text(x, my - q - 8 - (f.name.length - 1) * 14.5, f.name);
      if (f.neben.length) {
        innen += `<path d="M${x} ${my + q}V${my + q + 11}" fill="none" stroke="#5B616B" stroke-width="1.4" stroke-dasharray="3 2" marker-end="url(#pe-spitze-grau)"/>`;
        let ny = my + q + 29;
        f.neben.forEach(({ n, zeilen: nz }) => {
          innen += text(x, ny, nz, { g: 11, d: 13.5, w: 500, f: n.art === 'abbruch' ? '#B42318' : '#5B616B' });
          ny += nz.length * 13.5 + 5;
        });
      }
    } else {
      const bx = x - PE_B / 2, by = my - PE_H / 2;
      innen = `<rect x="${bx}" y="${by}" width="${PE_B}" height="${PE_H}" rx="10" fill="${a.fill}" stroke="${a.stroke}" stroke-width="${k.art === 'unter' ? 3.5 : 1.8}"/>`
        + text(x, my + 4.5 - (f.name.length - 1) * 7.25, f.name)
        + (a.symbol ? `<circle cx="${bx + 12}" cy="${by}" r="10" fill="#FFFFFF" stroke="${a.stroke}" stroke-width="1.5"/><text x="${bx + 12}" y="${by + 4}" text-anchor="middle" font-size="11" fill="${a.stroke}">${a.symbol}</text>` : '')
        + text(x, my + PE_H / 2 + 17, f.rolle, { g: 11, d: 13.5, w: 500, f: '#5B616B' });
    }
    const tip = [a.titel, k.name, k.bahn].filter(Boolean).join(' · ');
    const dok = (o.dokumente || {})[k.id] || 0, klickbar = o.klick && (!o.klickbar || o.klickbar.has(k.id));
    if (dok && o.dokKlick) {
      const dx = x + (f.form === 'kasten' ? PE_B / 2 - 40 : 14), dy = my - (f.form === 'kasten' ? PE_H / 2 : PE_R) - 10;
      innen += `<g data-dok="${_peEsc(k.id)}" onclick="event.stopPropagation();${o.dokKlick}(this.getAttribute('data-dok'))" style="cursor:pointer"><title>${dok === 1 ? 'Dokument öffnen' : 'Dokumente zeigen'}</title><rect x="${dx}" y="${dy}" width="36" height="19" rx="9.5" fill="#F08300"/><text x="${dx + 18}" y="${dy + 13.5}" text-anchor="middle" font-size="11" font-weight="700" fill="#FFFFFF">📎 ${dok}</text></g>`;
    }
    // SOLL-Konzept: was aus dem Schritt wird, und wie viele neue Schritte danach kommen.
    const marke = (o.marken || {})[k.id];
    if (marke) {
      const my2 = my + (f.form === 'kasten' ? PE_H / 2 - 15 : PE_R - 6), pille = (mx, t, fb) => {
        const b = 12 + t.length * 6.1;
        return `<rect x="${(mx - b / 2).toFixed(1)}" y="${my2}" width="${b.toFixed(1)}" height="17" rx="8.5" fill="${fb}"/><text x="${mx.toFixed(1)}" y="${my2 + 12.3}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#FFFFFF">${_peEsc(t)}</text>`;
      };
      innen += `<g data-marke="${_peEsc(k.id)}"><title>${_peEsc(marke.titel)}</title>${marke.text ? pille(x - 24, marke.text, marke.farbe) : ''}${
        marke.neu ? pille(x + f.halb + 4, '+ ' + marke.neu + ' neu', '#0284C7') : ''}</g>`;
    }
    const weiter = (o.spruenge || {})[k.id];
    if (weiter && o.sprungKlick) {
      const sx = x + (f.form === 'kasten' ? PE_B / 2 - 32 : 14), sy = my + (f.form === 'kasten' ? PE_H / 2 - 9 : -9);
      innen += `<g data-sprung="${_peEsc(k.id)}" onclick="event.stopPropagation();${o.sprungKlick}(this.getAttribute('data-sprung'))" style="cursor:pointer"><title>Weiter zu ${_peEsc(weiter)}</title><rect x="${sx}" y="${sy}" width="26" height="19" rx="9.5" fill="#17509E"/><text x="${sx + 13}" y="${sy + 14}" text-anchor="middle" font-size="13" font-weight="700" fill="#FFFFFF">↦</text></g>`;
    }
    return `<g data-schritt="${_peEsc(k.id)}" class="pe-z${klickbar ? ' pe-klick' : ''}"${klickbar ? ` onclick="${o.klick}(this.getAttribute('data-schritt'))" style="cursor:pointer"` : ''}><title>${_peEsc(tip)}</title>${innen}</g>`;
  }).join('');

  const spitze = (id, f) => `<marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10Z" fill="${f}"/></marker>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${breite}" height="${hoehe}" viewBox="0 0 ${breite} ${hoehe}" font-family="Exo, Arial, sans-serif" role="img" aria-label="${_peEsc('Ablauf: ' + weg.map(k => k.name).filter(Boolean).join(', '))}">`
    + `<defs>${spitze('pe-spitze', '#1A2644')}${spitze('pe-spitze-grau', '#5B616B')}</defs>${linien}${zeichen}</svg>`;
}

/** Was die einfache Ansicht weglässt, in einem Satz. */
function peHinweis(r) {
  const gezeigt = r.weg.length, rest = r.gesamt - gezeigt;
  return (rest > 0 ? `Gezeigt ist der Regelweg: ${gezeigt} von ${r.gesamt} Elementen. Ausnahmen stehen als Stichwort unter der Entscheidung.` : 'Der Ablauf hat keine Abzweigungen, gezeigt ist alles.')
    + (r.rand ? ' Was bei einem Fehler oder nach Ablauf einer Frist geschieht, zeigt nur das vollständige BPMN.' : '')
    + (r.lose ? ` ${r.lose} ${r.lose === 1 ? 'Element ist' : 'Elemente sind'} im Modell nicht mit dem Auslöser verbunden und ${r.lose === 1 ? 'fehlt' : 'fehlen'} hier.` : '')
    + (r.ergebnisse.length ? ` Andere Ergebnisse: ${[...new Set(r.ergebnisse.map(e => e.name))].join(', ')}.` : '');
}

/* Node-Export nur für Tests. */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { PE_NEGATIV, peRegelweg, peZeilen, peSvg, peHinweis };
}
