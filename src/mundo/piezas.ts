import { LISO } from './aparejo';
import { Color } from 'three';
import { azar, caja, dentro, type Edificio } from '../datos';
import { Malla, matiz, type V3 } from './malla';

/** Piezas sueltas de geometría facetada que comparten los demás módulos. */

export type Suelo = (x: number, z: number) => number;
const ARRIBA: V3 = [0, 1, 0];

/** Prisma cerrado de planta rectangular girada (centro, eje u, largo × ancho) de y0 a y1. */
export function prisma(m: Malla, cx: number, cz: number, ux: number, uz: number, largo: number, ancho: number, y0: number, y1: number, c: Color | string) {
  const vx = -uz, vz = ux, a = largo / 2, b = ancho / 2;
  const p = (s: number, t: number, y: number): V3 => [cx + ux * s + vx * t, y, cz + uz * s + vz * t];
  const esq: [number, number][] = [[-a, -b], [a, -b], [a, b], [-a, b]];
  for (let k = 0; k < 4; k++) {
    const [s0, t0] = esq[k], [s1, t1] = esq[(k + 1) % 4];
    const mx = (s0 + s1) / 2, mt = (t0 + t1) / 2;
    m.quad(p(s0, t0, y0), p(s1, t1, y0), p(s1, t1, y1), p(s0, t0, y1), c, [ux * mx + vx * mt, 0, uz * mx + vz * mt]);
  }
  m.quad(p(-a, -b, y1), p(a, -b, y1), p(a, b, y1), p(-a, b, y1), c, ARRIBA);
  m.quad(p(-a, -b, y0), p(a, -b, y0), p(a, b, y0), p(-a, b, y0), c, [0, -1, 0]);
}

export const poste = (m: Malla, x: number, z: number, y0: number, y1: number, g: number, c: Color | string) => prisma(m, x, z, 1, 0, g, g, y0, y1, c);

/** Las losas puestas (arena, pistas, explanadas…), para que la hierba y las matas no salgan encima. */
export const LOSAS = new Map<string, { x: number; z: number; ux: number; uz: number; largo: number; ancho: number; cesped?: boolean }>();

/** Césped cuidado: una losa verde sobre la que sí sale hierba, corta y tupida (Hierba.tsx). */
export function cesped(m: Malla, suelo: Suelo, cx: number, cz: number, ux: number, uz: number, largo: number, ancho: number, sobre: number) {
  losa(m, suelo, cx, cz, ux, uz, largo, ancho, sobre, () => '#6b8145', 2);
  LOSAS.get([cx, cz, largo, ancho].join())!.cesped = true;
}

/** Rectángulo girado pegado al terreno (subdividido para seguirlo), a `sobre` m del suelo. */
export function losa(m: Malla, suelo: Suelo, cx: number, cz: number, ux: number, uz: number, largo: number, ancho: number, sobre: number, color: (i: number, j: number) => Color | string, paso = 4, yFijo?: number) {
  LOSAS.set([cx, cz, largo, ancho].join(), { x: cx, z: cz, ux, uz, largo, ancho });
  const vx = -uz, vz = ux, ni = Math.max(1, Math.ceil(largo / paso)), nj = Math.max(1, Math.ceil(ancho / paso));
  const p = (i: number, j: number): V3 => {
    const s = -largo / 2 + (largo * i) / ni, t = -ancho / 2 + (ancho * j) / nj;
    const x = cx + ux * s + vx * t, z = cz + uz * s + vz * t;
    return [x, (yFijo ?? suelo(x, z)) + sobre, z];
  };
  const liso = !m.aspecto && !m.marco && Math.min(largo, ancho) > 1; // si nadie dice de qué es, con manchas suaves
  if (liso) m.aspecto = (v) => [v[0], v[2], LISO, 1];
  for (let i = 0; i < ni; i++) for (let j = 0; j < nj; j++) m.quad(p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1), color(i, j), ARRIBA);
  if (liso) m.aspecto = null;
}

/** Bola (remates de pilar, lámparas, figuras); las menudas, con menos caras. */
export function bola(m: Malla, x: number, y: number, z: number, r: number, c: string) {
  const n = r < 0.05 ? 6 : r < 0.2 ? 10 : 14, k = r < 0.05 ? 4 : r < 0.2 ? 6 : 8;
  for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2, b0 = -Math.PI / 2 + (j / k) * Math.PI, b1 = -Math.PI / 2 + ((j + 1) / k) * Math.PI;
    const p = (a: number, b: number): V3 => [x + Math.cos(a) * Math.cos(b) * r, y + Math.sin(b) * r, z + Math.sin(a) * Math.cos(b) * r];
    const col = matiz(c, azar(i * 5 + j + x), 0.025);
    const nrm: V3 = [Math.cos((a0 + a1) / 2) * Math.cos((b0 + b1) / 2), Math.sin((b0 + b1) / 2), Math.sin((a0 + a1) / 2) * Math.cos((b0 + b1) / 2)];
    m.quad(p(a0, b0), p(a1, b0), p(a1, b1), p(a0, b1), col, nrm);
  }
}

export function enEdificio(eds: Edificio[], x: number, z: number) {
  return eds.some((e) => { const b = caja(e.p); return x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && dentro(x, z, e.p); });
}
