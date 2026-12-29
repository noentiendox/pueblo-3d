import { ASFALTO, HORMIGON, LOSAS, TIERRA } from './aparejo';
import { alturaSuelo, azar, type Calle, type Datos } from '../datos';
import { Malla, matiz, type V3 } from './malla';


/** El hormigón de las calles, con el tono pardo que tiene de verdad. */
const CASCO = '#b1a898';

/** Firmes de OSM que son de piedra: van con losas. */
const PIEDRA = new Set(['sett', 'cobblestone', 'paving_stones', 'unhewn_cobblestone', 'stone']), LOSA = '#a39a8c';

/** Firme por tipo de vía. Las calles del casco son de hormigón; las pistas, de tierra. */
function firme(c: Calle): { color: string; sobre: number } {
  if (c.firme === 'asphalt' || c.tipo === 'primary' || c.tipo === 'tertiary') return { color: '#6f6b66', sobre: 0.16 };
  if (c.tipo === 'residential' || c.tipo === 'living_street' || c.tipo === 'pedestrian') return { color: CASCO, sobre: 0.13 };
  if (c.tipo === 'service') return { color: '#a39985', sobre: 0.11 };
  return { color: '#bfa780', sobre: 0.09 }; // track, path, footway
}


/**
 * Cinta de cada calle pegada al terreno: se remuestrea cada 2,5 m a lo largo y en tres puntos a lo
 * ancho para seguir las facetas del suelo (que van a 5 m) sin despegarse.
 */
export function mallaCalles(d: Datos): Malla {
  const m = new Malla();
  // Cruces de carreteras: los extremos de una que caen sobre otra. Ahí no se pintan líneas.
  const carreteras = d.calles.filter((c) => c.tipo === 'primary' || c.tipo === 'tertiary');
  const cruces: [number, number][] = [];
  for (const c of carreteras) for (const k of [0, c.p.length - 3]) {
    const x = c.p[k], z = c.p[k + 2];
    if (carreteras.some((o) => o !== c && cercaDe(o, x, z, o.ancho / 2 + 3))) cruces.push([x, z]);
  }
  for (const c of d.calles) {
    const losas = PIEDRA.has(c.firme ?? '');
    const ancho = losas ? [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1] : [-1, -0.5, 0, 0.5, 1];
    const pts: [number, number][] = [];
    for (let k = 0; k < c.p.length; k += 3) pts.push([c.p[k], c.p[k + 2]]);
    const muestras: [number, number][] = [];
    for (let k = 0; k + 1 < pts.length; k++) {
      const [ax, az] = pts[k], [bx, bz] = pts[k + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / (losas ? 1.2 : 2.5)));
      for (let s = 0; s < n; s++) muestras.push([ax + ((bx - ax) * s) / n, az + ((bz - az) * s) / n]);
    }
    muestras.push(pts[pts.length - 1]);
    if (muestras.length < 2) continue;
    const { sobre: base } = firme(c), color = losas ? LOSA : firme(c).color;
    // Las losas, un poco por encima: donde se cruzan con otra calle a la misma altura se peleaban por pintarse
    const sobre = base + (losas ? 0.03 : 0);
    const semi = c.ancho / 2;
    const filas: V3[][] = muestras.map((p, k) => {
      const a = muestras[Math.max(0, k - 1)], b = muestras[Math.min(muestras.length - 1, k + 1)];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l;
      return ancho.map((f): V3 => {
        const x = p[0] + nx * semi * f, z = p[1] + nz * semi * f;
        return [x, alturaSuelo(d, x, z) + sobre, z];
      });
    });
    // despiece del firme (aparejo.ts): metros a lo largo y a lo ancho desde el eje
    const tipo = losas ? LOSAS : color === '#6f6b66' ? ASFALTO : color === CASCO || color === '#a39985' ? HORMIGON : TIERRA;
    const sitio = new Map<V3, [number, number]>();
    let largo = azar(c.id) * 4;
    filas.forEach((fila, k) => {
      if (k) largo += Math.hypot(muestras[k][0] - muestras[k - 1][0], muestras[k][1] - muestras[k - 1][1]);
      fila.forEach((v, f) => sitio.set(v, [largo, ancho[f] * semi]));
    });
    for (let k = 0; k + 1 < filas.length; k++) {
      m.aspecto = (v) => [...sitio.get(v)!, tipo, semi];
      for (let f = 0; f + 1 < ancho.length; f++) {
        // Losas: pizarra azulada, el despiece lo pone el sombreador; hormigón: casi uniforme
        const col = matiz(color, azar(c.id * 131 + k), 0.03);
        m.quad(filas[k][f], filas[k][f + 1], filas[k + 1][f + 1], filas[k + 1][f], col, [0, 1, 0]);
      }
    }
    m.aspecto = null;
    // Marcas viales de las carreteras: líneas blancas de borde seguidas y eje a trazos
    if (c.tipo === 'primary' || c.tipo === 'tertiary') {
      let acc = 0;
      for (let k = 0; k + 1 < muestras.length; k++) {
        const [ax, az] = muestras[k], [bx, bz] = muestras[k + 1], l = Math.hypot(bx - ax, bz - az);
        const libre = cruces.every(([x, z]) => Math.hypot(ax - x, az - z) > c.ancho + 4 && Math.hypot(bx - x, bz - z) > c.ancho + 4);
        acc += l;
        if (!libre || l < 0.05) continue;
        const nx = -(bz - az) / l, nz = (bx - ax) / l;
        const tira = (o: number, w: number) => {
          const p = (x: number, z: number, f: number): V3 => { const px = x + nx * (o + f * w), pz = z + nz * (o + f * w); return [px, alturaSuelo(d, px, pz) + sobre + 0.015, pz]; };
          m.quad(p(ax, az, -0.5), p(ax, az, 0.5), p(bx, bz, 0.5), p(bx, bz, -0.5), '#e9e7e0', [0, 1, 0]);
        };
        tira(semi - 0.35, 0.12); tira(-(semi - 0.35), 0.12);
        if (acc % 7.5 < 3.5) tira(0, 0.12);
      }
    }
  }
  return m;
}

function cercaDe(c: Calle, x: number, z: number, r: number) {
  for (let k = 0; k + 3 < c.p.length; k += 3) {
    const ax = c.p[k], az = c.p[k + 2], bx = c.p[k + 3], bz = c.p[k + 5];
    const l2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1, t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l2));
    if (Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z) < r) return true;
  }
  return false;
}
