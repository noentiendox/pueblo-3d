import type { Color } from 'three';
import type { Segmento } from './edificios';
import { matiz, type Malla, type V3 } from './malla';
import { prisma } from './piezas';

/**
 * Objetos sueltos con forma: porterías con red, coches, contenedores, bancos y columnas.
 */
const resta = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cruz = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const uno = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Tubo redondo de a a b, de radio r. */
export function tubo(m: Malla, a: V3, b: V3, r: number, c: Color | string, n = 8, tapas = false) {
  const e = uno(resta(b, a)), u = uno(cruz(e, Math.abs(e[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), w = cruz(e, u);
  const p = (o: V3, i: number): V3 => { const t = (i / n) * Math.PI * 2, k = Math.cos(t) * r, s = Math.sin(t) * r; return [o[0] + u[0] * k + w[0] * s, o[1] + u[1] * k + w[1] * s, o[2] + u[2] * k + w[2] * s]; };
  for (let i = 0; i < n; i++) {
    m.quad(p(a, i), p(a, i + 1), p(b, i + 1), p(b, i), c, resta(p([0, 0, 0], i + 0.5), [0, 0, 0]));
    if (tapas) { m.tri(a, p(a, i), p(a, i + 1), c, [-e[0], -e[1], -e[2]]); m.tri(b, p(b, i), p(b, i + 1), c, e); }
  }
}

/** Tubo que pasa por varios puntos. */
export function tubos(m: Malla, v: V3[], r: number, c: Color | string, n = 6) {
  for (let k = 0; k + 1 < v.length; k++) tubo(m, v[k], v[k + 1], r, c, n);
}

/** Cuerda: una tira fina de a a b, de ancho g a lo largo de `lado`. */
function cuerda(m: Malla, a: V3, b: V3, lado: V3, g: number, c: string) {
  const d: V3 = [lado[0] * g / 2, lado[1] * g / 2, lado[2] * g / 2];
  m.quad(resta(a, d), resta(b, d), [b[0] + d[0], b[1] + d[1], b[2] + d[2]], [a[0] + d[0], a[1] + d[1], a[2] + d[2]], c);
}

/** Portería de tubo redondo con su red: (ux, uz) mira hacia fuera del campo. */
export function porteria(m: Malla, cx: number, cz: number, y: number, ux: number, uz: number, ancho: number, alto: number, fondo: number, segs?: Segmento[]) {
  const vx = -uz, vz = ux, B = '#f4f3ee', H = '#c3c6c6', RED = '#e9ebe8', T = ancho / 2, a1 = fondo * 0.5;
  const p = (a: number, t: number, h: number): V3 => [cx + ux * a + vx * t, y + h, cz + uz * a + vz * t];
  for (const s of [-1, 1]) {
    tubo(m, p(0, s * T, 0), p(0, s * T, alto), 0.055, B, 10);
    tubos(m, [p(0, s * T, alto - 0.03), p(a1, s * T, alto - 0.05), p(fondo, s * T, 0.03), p(0, s * T, 0.03)], 0.022, H); // el bastidor de atrás
  }
  tubo(m, p(0, -T - 0.055, alto), p(0, T + 0.055, alto), 0.055, B, 10, true);
  tubo(m, p(fondo, -T, 0.03), p(fondo, T, 0.03), 0.022, H, 6); tubo(m, p(a1, -T, alto - 0.05), p(a1, T, alto - 0.05), 0.018, H, 6);
  // La red: sale del larguero, cae por detrás algo floja y cierra los lados
  const G = 0.016, K = 9, perfil = [...Array(K + 1).keys()].map((k): [number, number] => {
    const f = k / K;
    if (f < 0.25) return [a1 * (f / 0.25), alto - 0.03 - 0.05 * Math.sin((f / 0.25) * Math.PI)];
    const g = (f - 0.25) / 0.75;
    return [a1 + (fondo - a1) * g - 0.1 * Math.sin(g * Math.PI), (alto - 0.05) * (1 - g) + 0.03];
  });
  const lado: V3 = [vx, 0, vz], n = Math.round(ancho / 0.2);
  for (let i = 0; i <= n; i++) { const t = -T + (i * ancho) / n; for (let k = 0; k < K; k++) cuerda(m, p(perfil[k][0], t, perfil[k][1]), p(perfil[k + 1][0], t, perfil[k + 1][1]), lado, G, RED); }
  for (let k = 0; k <= K; k++) cuerda(m, p(perfil[k][0], -T, perfil[k][1]), p(perfil[k][0], T, perfil[k][1]), k * 4 < K ? [ux, 0, uz] : [0, 1, 0], G, RED);
  for (const s of [-1, 1]) {
    for (let k = 3; k < K; k++) cuerda(m, p(0, s * T, perfil[k][1]), p(perfil[k][0], s * T, perfil[k][1]), [0, 1, 0], G, RED);
    for (let a = 0.2; a < fondo - 0.05; a += 0.2) {
      const q = a <= a1 ? alto - 0.05 : (alto - 0.05) * (1 - (a - a1) / (fondo - a1));
      cuerda(m, p(a, s * T, 0.02), p(a, s * T, q), [ux, 0, uz], G, RED);
    }
  }
  if (segs) {
    const q = (a: number, t: number) => [cx + ux * a + vx * t, cz + uz * a + vz * t];
    for (const [a, b] of [[q(0, -T), q(fondo, -T)], [q(fondo, -T), q(fondo, T)], [q(fondo, T), q(0, T)]]) segs.push([...a, ...b] as Segmento);
  }
}

/** Malla de alambre entre dos puntos del suelo, de h0 a h1, con cuadros de `paso`. */
export function alambrada(m: Malla, a: [number, number], b: [number, number], y: number, h0: number, h1: number, paso: number, c: string, g = 0.012) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), u: V3 = [(b[0] - a[0]) / l, 0, (b[1] - a[1]) / l], n = Math.round(l / paso), k = Math.round((h1 - h0) / paso);
  const p = (s: number, h: number): V3 => [a[0] + u[0] * s, y + h, a[1] + u[2] * s];
  for (let i = 0; i <= n; i++) cuerda(m, p((i * l) / n, h0), p((i * l) / n, h1), u, g, c);
  for (let i = 0; i <= k; i++) cuerda(m, p(0, h0 + ((h1 - h0) * i) / k), p(l, h0 + ((h1 - h0) * i) / k), [0, 1, 0], g, c);
}


/** Coche compacto de cinco puertas; (ux, uz) hacia el morro. */
export function coche(m: Malla, x: number, z: number, y: number, ux: number, uz: number, col: string) {
  const vx = -uz, vz = ux, P = (a: number, b: number, h: number): V3 => [x + ux * a + vx * b, y + h, z + uz * a + vz * b];
  const NEGRO = '#1b1c1e', VID = '#3d4a53', c = (k: number) => matiz(col, k, 0.05);
  // carrocería: secciones de delante atrás [a, bajo, alto, medio ancho]
  const S: [number, number, number, number][] = [[2.05, 0.34, 0.62, 0.62], [1.95, 0.24, 0.72, 0.74], [1.55, 0.2, 0.83, 0.83], [0.95, 0.2, 0.93, 0.86], [-0.4, 0.2, 0.96, 0.87], [-1.5, 0.22, 0.98, 0.85], [-1.95, 0.27, 0.95, 0.78], [-2.05, 0.38, 0.88, 0.7]];
  const anillo = ([a, h0, h1, w]: number[]): V3[] => { const hm = h0 + (h1 - h0) * 0.55; return [P(a, w * 0.92, h0), P(a, w, hm), P(a, w * 0.97, h1 - 0.05), P(a, w * 0.88, h1), P(a, -w * 0.88, h1), P(a, -w * 0.97, h1 - 0.05), P(a, -w, hm), P(a, -w * 0.92, h0)]; };
  for (let k = 0; k + 1 < S.length; k++) {
    const A = anillo(S[k]), B = anillo(S[k + 1]), o = P((S[k][0] + S[k + 1][0]) / 2, 0, 0.55);
    for (let i = 0; i < 7; i++) { const w: V3 = [(A[i][0] + B[i + 1][0]) / 2, (A[i][1] + B[i + 1][1]) / 2, (A[i][2] + B[i + 1][2]) / 2]; m.quad(A[i], B[i], B[i + 1], A[i + 1], i === 3 ? c(0.7) : i === 0 || i === 6 ? c(0.3) : c(0.5), i === 3 ? [0, 1, 0] : resta(w, o)); }
  }
  for (const [k, s] of [[0, 1], [S.length - 1, -1]] as const) { const A = anillo(S[k]); for (let i = 1; i < 7; i++) m.tri(A[0], A[i], A[i + 1], c(0.45), [ux * s, 0, uz * s]); }
  // habitáculo: base y techo, con los cristales metidos en cada cara
  const base = [P(1.0, 0.78, 0.92), P(-1.82, 0.74, 0.95), P(-1.82, -0.74, 0.95), P(1.0, -0.78, 0.92)], techo = [P(0.18, 0.6, 1.42), P(-1.42, 0.58, 1.43), P(-1.42, -0.58, 1.43), P(0.18, -0.6, 1.42)];
  const en = (a: V3, b: V3, d: V3, e: V3, s: number, t: number, sal: V3): V3 => [0, 1, 2].map((i) => (a[i] * (1 - s) + b[i] * s) * (1 - t) + (e[i] * (1 - s) + d[i] * s) * t + sal[i]) as V3;
  for (let k = 0; k < 4; k++) {
    const j = (k + 1) % 4, n = uno(cruz(resta(base[j], base[k]), resta(techo[k], base[k]))), o = resta(base[k], P(-0.4, 0, 0.92)), s = n[0] * o[0] + n[2] * o[2] < 0 ? -1 : 1, h: V3 = [n[0] * s, n[1] * s, n[2] * s], sal: V3 = [h[0] * 0.012, h[1] * 0.012, h[2] * 0.012];
    m.quad(base[k], base[j], techo[j], techo[k], c(0.5), h);
    const q = (a: number, b: number, t0: number, t1: number, col2: string) => m.quad(en(base[k], base[j], techo[j], techo[k], a, t0, sal), en(base[k], base[j], techo[j], techo[k], b, t0, sal), en(base[k], base[j], techo[j], techo[k], b, t1, sal), en(base[k], base[j], techo[j], techo[k], a, t1, sal), col2, h);
    if (k % 2) q(0.06, 0.94, 0.08, 0.9, VID); // lunas
    else for (const [a, b] of k ? [[0.05, 0.27], [0.31, 0.6], [0.64, 0.9]] : [[0.1, 0.36], [0.4, 0.69], [0.73, 0.95]]) q(a, b, 0.08, 0.88, VID);
  }
  const alto = P(-0.62, 0, 1.47);
  for (let k = 0; k < 4; k++) m.tri(techo[k], techo[(k + 1) % 4], alto, c(0.75), [0, 1, 0]);
  // ruedas con su llanta y el hueco del paso de rueda
  for (const a of [1.28, -1.3]) for (const s of [-1, 1]) {
    const w = a > 0 ? 0.85 : 0.87, disco = (r: number, b: number, h: number, cc: string, n = 14) => { const o = P(a, s * b, h), q = (i: number) => P(a + Math.cos((i / n) * Math.PI * 2) * r, s * b, h + Math.sin((i / n) * Math.PI * 2) * r); for (let i = 0; i < n; i++) m.tri(o, q(i), q(i + 1), cc, [vx * s, 0, vz * s]); };
    disco(0.36, w + 0.008, 0.34, '#101112');
    tubo(m, P(a, s * (w - 0.18), 0.31), P(a, s * (w + 0.02), 0.31), 0.31, NEGRO, 14);
    disco(0.31, w + 0.022, 0.31, NEGRO); disco(0.2, w + 0.03, 0.31, '#a7acb0', 10); disco(0.05, w + 0.036, 0.31, '#5c6164', 6);
  }
  for (const s of [-1, 1]) {
    // faros, pilotos, retrovisores, puertas y tiradores
    const lat = (a0: number, a1: number, h0: number, h1: number, w0: number, w1: number, cc: string) => m.quad(P(a0, s * w0, h0), P(a1, s * w1, h0), P(a1, s * w1, h1), P(a0, s * w0, h1), cc, [vx * s + ux * 0.2, 0, vz * s + uz * 0.2]);
    m.quad(P(2.06, s * 0.36, 0.55), P(1.965, s * 0.74, 0.57), P(1.93, s * 0.74, 0.7), P(2.055, s * 0.36, 0.63), '#eef1f0', [ux, 0, uz]);
    m.quad(P(-2.06, s * 0.46, 0.68), P(-1.965, s * 0.785, 0.68), P(-1.965, s * 0.78, 0.88), P(-2.06, s * 0.46, 0.86), '#b3242a', [-ux, 0, -uz]);
    prisma(m, x + ux * 0.72 + vx * s * 0.92, z + uz * 0.72 + vz * s * 0.92, vx, vz, 0.2, 0.1, y + 0.95, y + 1.08, col);
    for (const a of [0.78, -0.28, -1.12]) lat(a, a - 0.014, 0.34, 0.93, 0.878, 0.878, '#2b2d30');
    for (const a of [-0.12, -1.0]) lat(a, a - 0.16, 0.8, 0.83, 0.882, 0.882, '#d5d8d9');
  }
  prisma(m, x + ux * 2.03, z + uz * 2.03, vx, vz, 1.1, 0.06, y + 0.36, y + 0.48, '#2a2c2f'); // parrilla
  for (const s of [-1, 1]) prisma(m, x + ux * s * 2.07, z + uz * s * 2.07, vx, vz, 0.5, 0.02, y + (s > 0 ? 0.49 : 0.5), y + (s > 0 ? 0.6 : 0.61), '#f1f0ea'); // matrículas, sin número
}

/** Contenedor de cuatro ruedas (1.100 l): cubeta que se estrecha hacia abajo y tapa curva; (ux, uz) a lo largo. */
export function contenedor(m: Malla, x: number, z: number, y: number, ux: number, uz: number, col: string) {
  const vx = -uz, vz = ux, P = (s: number, t: number, h: number): V3 => [x + ux * s + vx * t, y + h, z + uz * s + vz * t], c = (k: number) => matiz(col, k, 0.06);
  const an = (h: number, w: number, f: number) => [P(-w, -f, h), P(w, -f, h), P(w, f, h), P(-w, f, h)], A = an(0.2, 0.56, 0.38), B = an(1.08, 0.66, 0.5), H: V3[] = [[-vx, 0, -vz], [ux, 0, uz], [vx, 0, vz], [-ux, 0, -uz]];
  for (let k = 0; k < 4; k++) m.quad(A[k], A[(k + 1) % 4], B[(k + 1) % 4], B[k], c(k % 2 ? 0.35 : 0.5), H[k]);
  m.quad(A[0], A[1], A[2], A[3], c(0.2), [0, -1, 0]);
  for (const s of [-0.4, 0, 0.4]) for (const f of [-1, 1]) m.quad(P(s * 0.86 - 0.035, f * 0.41, 0.28), P(s * 0.86 + 0.035, f * 0.41, 0.28), P(s + 0.035, f * 0.51, 1.04), P(s - 0.035, f * 0.51, 1.04), c(0.75), [vx * f, 0, vz * f]); // nervios
  prisma(m, x, z, ux, uz, 1.38, 1.06, y + 1.06, y + 1.12, c(0.25)); // reborde
  const N = 6, tapa = (k: number): [number, number] => { const a = (k / N) * Math.PI; return [-Math.cos(a) * 0.53, 1.12 + Math.sin(a) * 0.24]; };
  for (let k = 0; k < N; k++) {
    const [t0, h0] = tapa(k), [t1, h1] = tapa(k + 1);
    m.quad(P(-0.69, t0, h0), P(0.69, t0, h0), P(0.69, t1, h1), P(-0.69, t1, h1), c(0.62), [vx * (t0 + t1), 0.4, vz * (t0 + t1)]);
    for (const s of [-1, 1]) m.tri(P(s * 0.69, 0, 1.12), P(s * 0.69, t0, h0), P(s * 0.69, t1, h1), c(0.4), [ux * s, 0, uz * s]);
  }
  tubo(m, P(-0.5, -0.57, 1.14), P(0.5, -0.57, 1.14), 0.018, '#2b2d2e', 5); // asa
  for (const s of [-0.45, 0.45]) for (const t of [-0.3, 0.3]) { tubo(m, P(s, t - 0.03, 0.1), P(s, t + 0.03, 0.1), 0.1, '#1d1e1f', 8, true); prisma(m, x + ux * s + vx * t, z + uz * s + vz * t, ux, uz, 0.06, 0.1, y + 0.12, y + 0.22, '#7d8285'); }
  for (const s of [-1, 1]) tubo(m, P(s * 0.62, 0, 0.92), P(s * 0.74, 0, 0.92), 0.03, '#8d9295', 6, true); // bulones para el camión
}


/** Banco de parque: listones de madera sobre dos patas de forja; (nx, nz) hacia el respaldo. */
export function banco(m: Malla, x: number, z: number, y: number, ux: number, uz: number, nx: number, nz: number, largo = 1.7) {
  const MAD = '#80593a', F = '#232426', P = (s: number, t: number, h: number): V3 => [x + ux * s + nx * t, y + h, z + uz * s + nz * t];
  /** Listón de lado a lado, con su grueso, entre dos puntos del perfil. */
  const liston = (t0: number, h0: number, t1: number, h1: number, k: number) => {
    const l = Math.hypot(t1 - t0, h1 - h0), dt = (-(h1 - h0) / l) * 0.03, dh = ((t1 - t0) / l) * 0.03, a = -largo / 2, b = largo / 2, c = matiz(MAD, k, 0.07);
    const q: [number, number][] = [[t0, h0], [t1, h1], [t1 + dt, h1 + dh], [t0 + dt, h0 + dh]], o: [number, number] = [(t0 + t1 + dt) / 2, (h0 + h1 + dh) / 2];
    q.forEach((v, i) => { const w = q[(i + 1) % 4], mt = (v[0] + w[0]) / 2 - o[0], mh = (v[1] + w[1]) / 2 - o[1]; m.quad(P(a, ...v), P(b, ...v), P(b, ...w), P(a, ...w), c, [nx * mt, mh, nz * mt]); });
    for (const s of [a, b]) m.quad(P(s, ...q[0]), P(s, ...q[1]), P(s, ...q[2]), P(s, ...q[3]), c, [ux * s, 0, uz * s]);
  };
  [-0.22, -0.1, 0.02, 0.14].forEach((t, k) => liston(t, 0.43 - k * 0.006, t + 0.1, 0.425 - k * 0.006, (k * 0.37) % 1));
  [0, 1, 2].forEach((k) => liston(0.31 + k * 0.035, 0.68 + k * 0.125, 0.275 + k * 0.035, 0.575 + k * 0.125, (k * 0.61 + 0.2) % 1));
  for (const s of [-largo / 2 + 0.18, largo / 2 - 0.18]) {
    tubos(m, [P(s, -0.24, 0), P(s, -0.17, 0.2), P(s, -0.21, 0.41), P(s, 0.22, 0.39), P(s, 0.37, 0.92)], 0.022, F, 5);
    tubos(m, [P(s, 0.3, 0), P(s, 0.17, 0.2), P(s, 0.22, 0.39)], 0.022, F, 5);
    tubos(m, [P(s, -0.2, 0.42), P(s, -0.2, 0.62), P(s, 0.3, 0.66)], 0.018, F, 5); // brazo
  }
}

/** Columna de farola fernandina: basa, fuste que se estrecha y anillos; el farol va encima (farolForja). */
export function columna(m: Malla, x: number, z: number, y: number, alto: number) {
  const F = '#1f2123', n = 8, pf: [number, number][] = [[0.17, 0], [0.17, 0.12], [0.12, 0.2], [0.11, 0.55], [0.075, 0.68], [0.085, 0.72], [0.055, 0.78], [0.042, alto - 0.35], [0.07, alto - 0.3], [0.04, alto - 0.24], [0.035, alto]];
  for (let k = 0; k + 1 < pf.length; k++) for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2, q = (t: number, [r, h]: [number, number]): V3 => [x + Math.cos(t) * r, y + h, z + Math.sin(t) * r];
    m.quad(q(a, pf[k]), q(b, pf[k]), q(b, pf[k + 1]), q(a, pf[k + 1]), F, [Math.cos((a + b) / 2), 0.1, Math.sin((a + b) / 2)]);
  }
}
