# three.js 0.160.0

Aus dem npm-Paket `three@0.160.0` (MIT, siehe LICENSE), geladen über cdn.jsdelivr.net am 09.12.2026:

- `build/three.module.min.js`
- `examples/jsm/controls/OrbitControls.js`
- `examples/jsm/renderers/CSS2DRenderer.js`

Einzige Änderung: In den beiden Zusätzen zeigt `from 'three'` auf `./three.module.min.js`, weil das RMS ohne Import-Map lädt.
Gebraucht von `js/giesserei.js` (Vorführung „Gießerei“, nur für Admins, lädt erst beim Start).
