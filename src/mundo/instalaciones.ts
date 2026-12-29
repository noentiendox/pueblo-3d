import type { Malla } from './malla';
import type { Pared } from './pared';
import { prisma } from './piezas';

/**
 * Lo que llevan las casas del pueblo encima (cableado, canalones y contadores): el mazo de cables negros
 * grapado a la fachada entre la planta baja y el primer piso, con su caja y su bajada; canalón y
 * bajante; las tapas de los contadores de luz y agua; buzón, número y antena de la tele.
 * Dónde va cada cosa en cada casa es a voleo (siempre lo mismo en cada visita), esquivando huecos.
 */

/** Huecos y balcones de la pared que se está dibujando: [s0, s1, y0, y1]. Los apunta edificios.ts. */
export const OCUPADO: [number, number, number, number][] = [];
/** Puertas de la pared: centro, ancho y suelo. */
export const PUERTAS: { s: number; w: number; g: number }[] = [];
export const ocupa = (s0: number, s1: number, y0: number, y1: number) => { OCUPADO.push([Math.min(s0, s1), Math.max(s0, s1), y0, y1]); };
const libre = (s0: number, s1: number, y0: number, y1: number) => OCUPADO.every(([a, b, c, d]) => s1 < a || s0 > b || y1 < c || y0 > d);

const CABLE = '#1f1d1c', CHAPA = '#a9aaa6', BAJANTES = ['#e9e6df', '#e9e6df', '#6a4634', '#8e9294', '#2f2b28'];

type Casa = {
  ale: number; h1: number; plantas: number; nave: boolean; mal: boolean;
  /** Al pie del faldón (canalón); los hastiales no llevan. */
  bajoFaldon: boolean; vuelo: number; pendiente: number;
  suelo: (s: number) => number; r: (k: string) => number;
};

export function instalaciones(m: Malla, P: Pared, c: Casa) {
  const L = P.L, { r } = c;
  // Canalón en el borde del alero y bajante por una esquina
  if (c.bajoFaldon && L > 3 && !c.mal && r('ca') < 0.6) {
    const col = BAJANTES[Math.floor(r('cc') * BAJANTES.length)], y = c.ale - c.pendiente * c.vuelo - 0.1, d = c.vuelo + 0.01;
    P.caja(m, 0.02, L - 0.02, y - 0.07, y + 0.05, d, d + 0.11, col);
    const lados = r('cl') < 0.5 ? [0.16, L - 0.16] : [L - 0.16, 0.16];
    for (const s of lados) {
      const g = c.suelo(s);
      if (!libre(s - 0.08, s + 0.08, g, y)) continue;
      P.caja(m, s - 0.04, s + 0.04, y - 0.16, y - 0.08, 0, d + 0.08, col);
      P.caja(m, s - 0.045, s + 0.045, g, y - 0.08, 0.02, 0.11, col, false);
      for (const h of [0.9, 2.6]) if (g + h < y - 0.4) P.caja(m, s - 0.06, s + 0.06, g + h, g + h + 0.04, 0, 0.12, CHAPA, false);
      ocupa(s - 0.1, s + 0.1, g, y);
      break;
    }
  }
  // Mazo de cables a lo largo de la fachada, a la altura del forjado (o bajo el alero en las bajas)
  if (r('cb') < 0.82) {
    const alturas = c.plantas > 1 ? [c.h1 + 3.0, c.h1 + 2.8, c.h1 + 3.2] : [c.ale - 0.45, c.ale - 0.7];
    const y = alturas.find((q) => q > c.suelo(L / 2) + 2.3 && libre(0.1, L - 0.1, q - 0.05, q + 0.05));
    if (y !== undefined) {
      const n = Math.max(1, Math.round(L / 2.2));
      for (let k = 0; k < n; k++) { // un poco vencido entre grapa y grapa
        const s0 = (k * L) / n, s1 = ((k + 1) * L) / n, sm = (s0 + s1) / 2, v = 0.05 + 0.05 * r('v' + k);
        for (const [a, b, ya, yb] of [[s0, sm, y, y - v], [sm, s1, y - v, y]]) {
          m.quad(P.en(a, ya - 0.035, 0.05), P.en(b, yb - 0.035, 0.05), P.en(b, yb + 0.03, 0.05), P.en(a, ya + 0.03, 0.05), CABLE, [P.nx, 0, P.nz]);
          m.quad(P.en(a, ya + 0.03, 0), P.en(b, yb + 0.03, 0), P.en(b, yb + 0.03, 0.05), P.en(a, ya + 0.03, 0.05), CABLE, [0, 1, 0]);
        }
      }
      // Caja de conexiones y la bajada hasta el contador
      const s = L * (0.2 + 0.6 * r('cx')), g = c.suelo(s);
      if (r('cj') < 0.55 && libre(s - 0.2, s + 0.2, y - 0.55, y)) {
        P.caja(m, s - 0.14, s + 0.14, y - 0.5, y - 0.12, 0, 0.13, r('cg') < 0.75 ? '#c9c8c2' : '#8f3b30');
        P.plano(m, s - 0.02, s + 0.02, y - 0.12, y, 0.04, CABLE);
        if (!c.nave && libre(s - 0.24, s + 0.24, g + 0.9, y - 0.5)) {
          P.plano(m, s - 0.018, s + 0.018, g + 1.62, y - 0.5, 0.035, '#77736c');
          P.caja(m, s - 0.2, s + 0.2, g + 1.1, g + 1.62, 0, 0.03, '#8c8468');
          P.plano(m, s - 0.17, s + 0.17, g + 1.13, g + 1.59, 0.036, '#a59c7c');
          ocupa(s - 0.22, s + 0.22, g + 1, y);
        }
      }
    }
  }
  if (c.nave) return;
  // Tapa del contador del agua, a ras de suelo
  for (let k = 0; k < 4; k++) {
    const s = L * (0.12 + 0.76 * r('ag' + k)), g = c.suelo(s);
    if (r('ag') > 0.75 || !libre(s - 0.28, s + 0.28, g, g + 0.8)) continue;
    P.caja(m, s - 0.22, s + 0.22, g + 0.32, g + 0.62, 0, 0.025, '#8d8e8b');
    P.plano(m, s - 0.19, s + 0.19, g + 0.35, g + 0.59, 0.03, CHAPA);
    break;
  }
  // Número en azulejo y buzón, al lado de la puerta
  const p = PUERTAS[0];
  if (p) for (const l of r('nl') < 0.5 ? [1, -1] : [-1, 1]) {
    const s = p.s + l * (p.w / 2 + 0.42);
    if (s < 0.3 || s > L - 0.3 || !libre(s - 0.18, s + 0.18, p.g + 1.15, p.g + 2.2)) continue;
    P.caja(m, s - 0.1, s + 0.1, p.g + 1.98, p.g + 2.13, 0, 0.02, '#f1eee4');
    P.plano(m, s - 0.055, s - 0.015, p.g + 2.01, p.g + 2.1, 0.025, '#2f4f8f');
    P.plano(m, s + 0.015, s + 0.055, p.g + 2.01, p.g + 2.1, 0.025, '#2f4f8f');
    if (r('bz') < 0.5) {
      P.caja(m, s - 0.15, s + 0.15, p.g + 1.22, p.g + 1.46, 0, 0.1, r('bc') < 0.6 ? '#23262b' : '#d9d8d2');
      P.plano(m, s - 0.11, s + 0.11, p.g + 1.39, p.g + 1.41, 0.105, '#55585c');
    }
    break;
  }
}

/** Antena de la tele: mástil con su yagi apuntando al repetidor (todas al mismo lado). */
export function antena(m: Malla, x: number, y: number, z: number, t: number) {
  const H = 1.7 + t * 1.3, GRIS = '#8b8d8f', a = 0.7 + t * 0.12, ux = Math.cos(a), uz = Math.sin(a);
  prisma(m, x, z, 1, 0, 0.045, 0.045, y - 0.4, y + H, GRIS);
  prisma(m, x + ux * 0.25, z + uz * 0.25, ux, uz, 1.1, 0.025, y + H - 0.12, y + H - 0.09, GRIS);
  for (let k = 0; k < 5; k++) {
    const s = -0.25 + k * 0.24;
    prisma(m, x + ux * s, z + uz * s, -uz, ux, 0.62 - k * 0.07, 0.018, y + H - 0.115, y + H - 0.095, GRIS);
  }
}

/** Salida de humos de chapa. */
export function tuboHumos(m: Malla, x: number, y: number, z: number, t: number) {
  const H = 0.9 + t * 0.8;
  for (const [u, w] of [[1, 0], [Math.SQRT1_2, Math.SQRT1_2]]) prisma(m, x, z, u, w, 0.17, 0.17, y - 0.4, y + H, '#8f9396');
  prisma(m, x, z, 1, 0, 0.3, 0.3, y + H + 0.08, y + H + 0.14, '#7c8083');
}

/** Farol fernandino de forja: brazo en ese, cuerpo de cristal que se abre hacia arriba y corona. */
export function farolForja(m: Malla, P: Pared, s: number, y: number, brazos = true) {
  const F = '#1f2022', D = 0.6;
  if (brazos) P.caja(m, s - 0.05, s + 0.05, y - 0.55, y - 0.05, 0, 0.04, F);
  const brazo: [number, number][] = [[0.03, -0.12], [0.16, -0.3], [0.32, -0.38], [0.48, -0.34], [D, -0.2]];
  for (let k = 0; brazos && k + 1 < brazo.length; k++) {
    const [a, ya] = brazo[k], [b, yb] = brazo[k + 1];
    for (const l of [-0.022, 0.022]) m.quad(P.en(s + l, y + ya - 0.03, a), P.en(s + l, y + yb - 0.03, b), P.en(s + l, y + yb + 0.03, b), P.en(s + l, y + ya + 0.03, a), F, [P.ux * Math.sign(l), 0, P.uz * Math.sign(l)]);
    m.quad(P.en(s - 0.022, y + ya + 0.03, a), P.en(s + 0.022, y + ya + 0.03, a), P.en(s + 0.022, y + yb + 0.03, b), P.en(s - 0.022, y + yb + 0.03, b), F, [0, 1, 0]);
    m.quad(P.en(s - 0.022, y + ya - 0.03, a), P.en(s + 0.022, y + ya - 0.03, a), P.en(s + 0.022, y + yb - 0.03, b), P.en(s - 0.022, y + yb - 0.03, b), F, [0, -1, 0]);
  }
  const anillo = (r0: number, r1: number, y0: number, y1: number, c: string, n = 6) => {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2, b = ((k + 1) / n) * Math.PI * 2, q = (t: number, r: number, h: number) => P.en(s + Math.cos(t) * r, y + h, D + Math.sin(t) * r);
      const am = (a + b) / 2, cs = Math.cos(am), sn = Math.sin(am);
      m.quad(q(a, r0, y0), q(b, r0, y0), q(b, r1, y1), q(a, r1, y1), c, [P.ux * cs + P.nx * sn, 0, P.uz * cs + P.nz * sn]);
    }
  };
  anillo(0.03, 0.1, -0.2, -0.14, F);
  anillo(0.1, 0.165, -0.14, 0.26, '#efe2b4');
  for (let k = 0; k < 6; k++) { // aristas de forja
    const a = (k / 6) * Math.PI * 2, c = Math.cos(a), e = Math.sin(a), q = (r: number, h: number, l: number) => P.en(s + c * r - e * l, y + h, D + e * r + c * l);
    m.quad(q(0.108, -0.14, -0.013), q(0.108, -0.14, 0.013), q(0.173, 0.26, 0.013), q(0.173, 0.26, -0.013), F, [P.ux * c + P.nx * e, 0, P.uz * c + P.nz * e]);
  }
  anillo(0.19, 0.19, 0.26, 0.32, F);
  anillo(0.18, 0.07, 0.32, 0.45, F);
  anillo(0.05, 0.02, 0.45, 0.56, F);
}
