import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, IcosahedronGeometry, MeshStandardMaterial, Vector3 } from 'three';
import type { Malla, V3 } from './malla';

/**
 * Vegetación: copas hechas con varias masas irregulares pegadas (sin las caras que quedan dentro),
 * más oscuras por abajo, y con flecos que rompen la silueta. Las formas de cada especie están
 * sacadas de fotos. Lo usan los árboles y matas instanciados, la hierba y las
 * plantas hechas a mano (`mata`).
 */
export type Bola = [x: number, y: number, z: number, rx: number, ry: number, rz: number];
type Cara = { a: V3; b: V3; c: V3; r: number; g: number; bl: number };

/** Ruido entero y rápido, 0–1 (`azar` pasa por texto y aquí se llama miles de veces). */
export function dado(a: number, b = 0, c = 0): number {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const ICOS = new Map<number, Float32Array>();
function ico(detalle: number) {
  let v = ICOS.get(detalle);
  if (!v) { v = new IcosahedronGeometry(1, detalle).getAttribute('position').array as Float32Array; ICOS.set(detalle, v); }
  return v;
}

/** Las caras de una copa. `rugoso`: cuánto se deforma; `flecos`: fracción de caras con un pico hacia fuera. */
export function copa(bolas: Bola[], verde: string, o: { detalle: number; semilla?: number; rugoso?: number; flecos?: number; largo?: number }): Cara[] {
  const { detalle, semilla = 1, rugoso = 0.3, flecos = 0, largo = 0.3 } = o;
  const base = new Color(verde), out: Cara[] = [], v = ico(detalle);
  const y0 = Math.min(...bolas.map((b) => b[1] - b[4])), y1 = Math.max(...bolas.map((b) => b[1] + b[4]));
  const gordo = detalle ? 1 : 1.1; // con pocas caras la bola queda más pequeña
  bolas.forEach((q, n) => {
    const punto = (i: number): V3 => {
      const x = v[i], y = v[i + 1], z = v[i + 2];
      const k = gordo * (1 + (dado(Math.round(x * 500), Math.round(y * 500) + semilla * 7919, Math.round(z * 500) + n * 31) - 0.5) * rugoso);
      return [q[0] + x * q[3] * k, q[1] + y * q[4] * k, q[2] + z * q[5] * k];
    };
    for (let i = 0; i < v.length; i += 9) {
      const a = punto(i), b = punto(i + 3), c = punto(i + 6);
      const m: V3 = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
      if (bolas.some((p, k) => k !== n && ((m[0] - p[0]) / p[3]) ** 2 + ((m[1] - p[1]) / p[4]) ** 2 + ((m[2] - p[2]) / p[5]) ** 2 < 0.72)) continue;
      const nx = (m[0] - q[0]) / q[3], ny = (m[1] - q[1]) / q[4], nz = (m[2] - q[2]) / q[5];
      const h = (m[1] - y0) / (y1 - y0 || 1);
      const k = (0.62 + 0.42 * h) * (0.88 + 0.12 * ny) * (0.88 + 0.24 * dado(i, n, semilla));
      out.push({ a, b, c, r: base.r * k, g: base.g * k, bl: base.b * k });
      for (let f = 0; f < (detalle ? 2 : 1); f++) if (dado(i, n + 57 + f * 101, semilla) < flecos) {
        // un pico de hojas hacia fuera, algo torcido, para que el borde no sea una bola
        const t = (s: number) => (dado(i, n + s + f * 211, semilla) - 0.5) * largo * 2.4;
        const p: V3 = [m[0] + nx * largo * q[3] + t(91), m[1] + ny * largo * q[4] + t(92), m[2] + nz * largo * q[5] + t(93)];
        const o: V3 = [m[0] + t(94) * 0.6, m[1] + t(95) * 0.6, m[2] + t(96) * 0.6]; // nace en cualquier punto de la cara
        const e = (w: V3): V3 => [o[0] + (w[0] - m[0]) * 0.5, o[1] + (w[1] - m[1]) * 0.5, o[2] + (w[2] - m[2]) * 0.5];
        out.push({ a: e(a), b: e(b), c: p, r: base.r * k * 1.1, g: base.g * k * 1.12, bl: base.b * k });
      }
    }
  });
  return out;
}

/** Tronco o rama: prisma que se estrecha de `a` a `b`. */
export function rama(a: V3, b: V3, ra: number, rb: number, lados: number, color: string): Cara[] {
  const eje = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
  const u = new Vector3(eje.y, -eje.x, 0.3).cross(eje).normalize(), w = u.clone().cross(eje), c = new Color(color), out: Cara[] = [];
  const p = (o: V3, r: number, i: number): V3 => {
    const t = (i / lados) * Math.PI * 2, s = Math.sin(t) * r, k = Math.cos(t) * r;
    return [o[0] + u.x * k + w.x * s, o[1] + u.y * k + w.y * s, o[2] + u.z * k + w.z * s];
  };
  for (let i = 0; i < lados; i++) {
    const f = 0.85 + 0.3 * dado(i, lados), q = { r: c.r * f, g: c.g * f, bl: c.b * f };
    out.push({ a: p(a, ra, i), b: p(a, ra, i + 1), c: p(b, rb, i + 1), ...q }, { a: p(a, ra, i), b: p(b, rb, i + 1), c: p(b, rb, i), ...q });
  }
  return out;
}

/** Junta caras en una geometría con color y `viento` (cuánto se mueve cada vértice) según la altura. */
export function geometriaCaras(caras: Cara[], viento: (x: number, y: number, z: number) => number): BufferGeometry {
  const pos: number[] = [], col: number[] = [], vi: number[] = [];
  for (const c of caras) for (const p of [c.a, c.b, c.c]) { pos.push(...p); col.push(c.r, c.g, c.bl); vi.push(viento(...p)); }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  g.setAttribute('viento', new Float32BufferAttribute(vi, 1));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/**
 * n hojas sueltas repartidas por una bola de radio r (desde la altura `suelo`·r hacia arriba): cada una
 * nace cerca del centro, sale hacia fuera y dobla la punta. Más oscuras las de abajo y las de dentro.
 */
function hojas(m: Malla, x: number, y: number, z: number, r: number, verde: string, n: number, suelo: number, s: number) {
  const base = new Color(verde), c = new Color();
  for (let k = 0; k < n; k++) {
    const a = k * 2.39996 + dado(s, k, 1) * 0.9, h = suelo + (1 - suelo) * ((k + 0.5) / n), q = Math.sqrt(Math.max(0, 1 - h * h)) || 0.1;
    const ca = Math.cos(a), sa = Math.sin(a), l = r * (0.88 + dado(s, k, 2) * 0.34), d = r * (0.34 + dado(s, k, 3) * 0.16), an = r * (0.13 + dado(s, k, 4) * 0.08);
    const cae = (0.12 + dado(s, k, 5) * 0.16) * r * q, med = (d + l) / 2;
    const b: V3 = [x + ca * q * d, y + h * d, z + sa * q * d], p: V3 = [x + ca * q * l, y + h * l - cae, z + sa * q * l];
    const i: V3 = [x + ca * q * med - sa * an, y + h * med + an * 0.25, z + sa * q * med + ca * an], j: V3 = [x + ca * q * med + sa * an, y + h * med + an * 0.25, z + sa * q * med - ca * an];
    const luz = (0.72 + 0.4 * (h - suelo) / (1 - suelo)) * (0.86 + 0.3 * dado(s, k, 6)), hacia: V3 = [ca * q * 0.6, 0.6 + h, sa * q * 0.6];
    c.setRGB(base.r * luz * 1.06, base.g * luz * 1.08, base.b * luz);
    m.tri(b, i, p, c, hacia); m.tri(b, p, j, c.multiplyScalar(0.9), hacia);
  }
}

/** Mata baja de monte (romero, tomillo, aliaga) de radio 1, para instanciar: un corazón oscuro y hojitas finas por fuera, casi todas de punta. */
export function mataMonte(n = 76, gorda = 1): Cara[] {
  const out: Cara[] = [];
  for (const q of copa([[0, 0.12, 0, 0.46, 0.36, 0.46]], '#ffffff', { detalle: 0, rugoso: 0.45 })) if ((q.a[1] + q.b[1] + q.c[1]) / 3 > -0.1) out.push({ ...q, r: q.r * 0.52, g: q.g * 0.54, bl: q.bl * 0.5 });
  for (let k = 0; k < n; k++) {
    const a = k * 2.39996 + dado(k, 1) * 0.9, h = (k + 0.5) / n, q = Math.sqrt(1 - h * h * 0.98), ca = Math.cos(a), sa = Math.sin(a);
    const R = 0.36 + dado(k, 2) * 0.2, l = 0.3 + dado(k, 3) * 0.26, an = (0.06 + dado(k, 4) * 0.045) * gorda, sale = 0.35 + dado(k, 6) * 0.55, f = (0.66 + 0.4 * h) * (0.8 + 0.4 * dado(k, 5));
    // las de arriba se abren también hacia fuera, para que desde encima no se vea el corazón
    const fuera = Math.max(q, 0.55) * l * sale, b: V3 = [ca * q * R, 0.06 + h * R, sa * q * R], p: V3 = [b[0] + ca * fuera, b[1] + l * (1 - sale * 0.55), b[2] + sa * fuera];
    const w = (g: number): V3 => [b[0] * 0.45 + p[0] * 0.55 - sa * g, b[1] * 0.45 + p[1] * 0.55 + 0.02, b[2] * 0.45 + p[2] * 0.55 + ca * g];
    out.push({ a: b, b: p, c: w(an), r: f, g: f, bl: f * 0.96 }, { a: b, b: w(-an), c: p, r: f * 0.86, g: f * 0.86, bl: f * 0.82 });
  }
  return out;
}

/** Mata de flor de maceta, con la tierra a la altura y: hojas y cabezuelas de pétalos (`flores`: sus colores). */
export function ramo(m: Malla, x: number, y: number, z: number, r: number, verde: string, flores: readonly string[] = [], cuantas = 6) {
  const s = Math.round(x * 50) + Math.round(z * 50) * 13 + Math.round(y * 20), c = new Color();
  hojas(m, x, y + r * 0.1, z, r, verde, r > 0.28 ? 40 : 18, -0.05, s);
  hojas(m, x, y, z, r * 0.66, verde, r > 0.28 ? 20 : 10, 0.25, s + 7); // las de dentro, que tapan la tierra
  if (!flores.length) return;
  for (let k = 0; k < cuantas; k++) {
    const a = k * 2.39996 + dado(s, k, 11), h = 0.35 + 0.6 * ((k + 0.5) / cuantas), q = Math.sqrt(1 - h * h), l = r * (0.86 + dado(s, k, 12) * 0.25), t = Math.min(0.055, Math.max(0.028, r * 0.17));
    const n: V3 = [Math.cos(a) * q, h, Math.sin(a) * q], u: V3 = [-Math.sin(a), 0, Math.cos(a)], v: V3 = [n[1] * u[2], n[2] * u[0] - n[0] * u[2], -n[1] * u[0]];
    const o: V3 = [x + n[0] * l, y + r * 0.1 + n[1] * l, z + n[2] * l], col = flores[Math.floor(dado(s, k, 13) * flores.length)];
    for (let f = 0; f < 5; f++) { // cinco pétalos en copa
      const p = (g: number, rr: number, alza: number): V3 => { const w = ((f + g) / 5) * Math.PI * 2 + k; return [0, 1, 2].map((i) => o[i] + (u[i] * Math.cos(w) + v[i] * Math.sin(w)) * rr + n[i] * alza) as V3; };
      m.tri(o, p(0, t, t * 0.45), p(0.85, t, t * 0.45), c.set(col).multiplyScalar(0.84 + 0.3 * dado(s, k, 20 + f)), n);
    }
  }
}

/** Tiesto torneado: estrecho abajo, con su reborde y la tierra dentro. r: radio de la boca. */
export function tiesto(m: Malla, x: number, y: number, z: number, r: number, h: number, color = '#a95f3d', lados = r > 0.2 ? 10 : 7) {
  const c = new Color(), perfil: [number, number, number][] = [[0, 0.68, 0.86], [h * 0.8, 0.9, 1], [h * 0.8, 1.06, 1.06], [h, 1.08, 1.1]];
  for (let i = 0; i < lados; i++) {
    const a = (i / lados) * Math.PI * 2, b = ((i + 1) / lados) * Math.PI * 2, w = (a + b) / 2;
    const p = (t: number, k: number): V3 => [x + Math.cos(t) * perfil[k][1] * r, y + perfil[k][0], z + Math.sin(t) * perfil[k][1] * r];
    for (const k of [0, 2]) m.quad(p(a, k), p(b, k), p(b, k + 1), p(a, k + 1), c.set(color).multiplyScalar(perfil[k][2] * (0.94 + 0.12 * dado(i, 3))), [Math.cos(w), 0.1, Math.sin(w)]);
    m.tri([x, y + h * 0.93, z], p(a, 3), p(b, 3), c.set('#4a3a2c'), [0, 1, 0]);
  }
}

/** Colores de lo que hay en los balcones y puertas del pueblo: geranios, sobre todo. */
export const GERANIOS = ['#c8283c', '#d8475a', '#e27a98'] as const, VERDE_TIESTO = '#5a8038';

/** Planta o copa suelta de radio r centrada en (x, y, z), en una malla de las hechas a mano. */
export function mata(m: Malla, x: number, y: number, z: number, r: number, verde: string) {
  const s = Math.round(x * 10) + Math.round(z * 10) * 13, d = (k: number) => dado(s, k) - 0.5;
  const bolas: Bola[] = r > 0.8
    ? [[0, 0, 0, 0.8, 0.75, 0.8], [0.45, 0.2, d(1) * 0.5, 0.5, 0.48, 0.5], [-0.4, 0.05, 0.35, 0.52, 0.5, 0.5], [d(2) * 0.4, 0.5, -0.3, 0.5, 0.5, 0.5], [-0.15, -0.1, -0.5, 0.48, 0.45, 0.45]]
    : [[0, 0, 0, 0.88, 0.9, 0.88], [d(1) * 0.7, 0.35, d(2) * 0.7, 0.6, 0.6, 0.6]];
  const c = new Color();
  if (r <= 0.8) { // menuda: un corazón oscuro y las hojas sueltas alrededor (una bola con caras se veía muy poligonal)
    for (const q of copa([[0, 0, 0, 0.6, 0.62, 0.6]], verde, { detalle: 0, semilla: s, rugoso: 0.35 })) {
      const p = (w: V3): V3 => [x + w[0] * r, y + w[1] * r, z + w[2] * r];
      m.tri(p(q.a), p(q.b), p(q.c), c.setRGB(q.r * 0.72, q.g * 0.72, q.bl * 0.72));
    }
    hojas(m, x, y, z, r, verde, r > 0.3 ? 46 : 30, -0.55, s);
    return;
  }
  for (const q of copa(bolas, verde, { detalle: r > 0.8 ? 1 : 0, semilla: s, rugoso: 0.35, flecos: r > 0.15 ? 0.7 : 0, largo: 0.18 })) {
    const p = (w: V3): V3 => [x + w[0] * r, y + w[1] * r, z + w[2] * r];
    m.tri(p(q.a), p(q.b), p(q.c), c.setRGB(q.r, q.g, q.bl));
  }
}

const QUIETO = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const UNI = { uAire: { value: 0 } };
/** El reloj del viento (parado si el sistema pide menos movimiento). */
export function soplar(t: number) { if (!QUIETO) UNI.uAire.value = t % 3600; }

/**
 * Material de hojas para mallas instanciadas: se mecen con el viento (en la gráfica, sin tocar la
 * geometría) y llevan un moteado de hojas que se apaga a lo lejos. `hierba`: la normal es la del
 * suelo y las matas encogen hasta desaparecer entre `hierba[0]` y `hierba[1]` metros de la cámara.
 */
export function materialHojas(hierba?: [number, number]) {
  const m = new MeshStandardMaterial({ vertexColors: true, flatShading: !hierba, roughness: 1, metalness: 0, side: DoubleSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, UNI);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float viento;\nuniform float uAire;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  #ifdef USE_INSTANCING
  { vec3 o = instanceMatrix[3].xyz;
    ${hierba ? `transformed *= 1. - smoothstep(${hierba[0].toFixed(1)}, ${hierba[1].toFixed(1)}, distance(o.xz, cameraPosition.xz));` : ''}
    float f = o.x * 0.21 + o.z * 0.16, r = 0.6 + 0.4 * sin(uAire * 0.37 + f * 0.3); // rachas
    transformed.x += viento * r * (sin(uAire * 1.4 + f) + 0.4 * sin(uAire * 3.7 + f * 2.3 + position.y * 3.));
    transformed.z += viento * r * 0.7 * (cos(uAire * 1.1 + f * 1.3) + 0.4 * sin(uAire * 3.1 + position.x * 4.)); }
  #endif`);
    if (!hierba) s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
float hV(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  { float lV = length(vViewPosition);
    if (lV < 40.) {
      vec3 q = transpose(mat3(viewMatrix)) * (-vViewPosition) + cameraPosition;
      float n = hV(floor(q * 9.)) * 0.6 + hV(floor(q * 21. + 7.)) * 0.4;
      diffuseColor.rgb *= 1. + (n - 0.5) * 0.5 * (1. - smoothstep(12., 40., lV));
    } }`);
  };
  m.customProgramCacheKey = () => 'hojas' + (hierba ? hierba.join() : '');
  return m;
}
