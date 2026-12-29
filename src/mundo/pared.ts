import type { Color } from 'three';
import type { Malla, V3 } from './malla';

/**
 * Sistema de coordenadas de una pared: s a lo largo (desde p), y altura, d hacia fuera.
 * Sirve para colgar de la fachada ventanas, balcones, aleros… sin pensar en su orientación.
 */
export class Pared {
  nx: number; nz: number;
  constructor(public x: number, public z: number, public ux: number, public uz: number, public L: number) {
    this.nx = uz; this.nz = -ux;
  }
  en(s: number, y: number, d: number): V3 {
    return [this.x + this.ux * s + this.nx * d, y, this.z + this.uz * s + this.nz * d];
  }
  /** Rectángulo plano paralelo a la pared, a d m de ella. */
  plano(m: Malla, s0: number, s1: number, y0: number, y1: number, d: number, c: Color | string) {
    m.quad(this.en(s0, y0, d), this.en(s1, y0, d), this.en(s1, y1, d), this.en(s0, y1, d), c, [this.nx, 0, this.nz]);
  }
  /** Caja pegada a la pared (sin cara trasera): de s0 a s1, de y0 a y1, de d0 a d1 hacia fuera. */
  caja(m: Malla, s0: number, s1: number, y0: number, y1: number, d0: number, d1: number, c: Color | string, abajo = true) {
    const e = (s: number, y: number, d: number) => this.en(s, y, d);
    const n: V3 = [this.nx, 0, this.nz], u: V3 = [this.ux, 0, this.uz];
    m.quad(e(s0, y0, d1), e(s1, y0, d1), e(s1, y1, d1), e(s0, y1, d1), c, n);
    m.quad(e(s0, y1, d0), e(s1, y1, d0), e(s1, y1, d1), e(s0, y1, d1), c, [0, 1, 0]);
    if (abajo) m.quad(e(s0, y0, d0), e(s1, y0, d0), e(s1, y0, d1), e(s0, y0, d1), c, [0, -1, 0]);
    m.quad(e(s0, y0, d0), e(s0, y0, d1), e(s0, y1, d1), e(s0, y1, d0), c, [-u[0], 0, -u[2]]);
    m.quad(e(s1, y0, d1), e(s1, y0, d0), e(s1, y1, d0), e(s1, y1, d1), c, u);
  }
  /** Lámina perpendicular a la pared (barrotes laterales, jambas): en s, de d0 a d1. */
  lamina(m: Malla, s: number, y0: number, y1: number, d0: number, d1: number, c: Color | string) {
    m.quad(this.en(s, y0, d0), this.en(s, y0, d1), this.en(s, y1, d1), this.en(s, y1, d0), c, [this.ux, 0, this.uz]);
  }
  /** Arco de medio punto (relleno) de ancho w con arranque en y0 y clave en y1, a d m. */
  arco(m: Malla, sc: number, w: number, y0: number, y1: number, d: number, c: Color | string) {
    const r = w / 2, yr = y1 - r, n: V3 = [this.nx, 0, this.nz];
    if (yr > y0) this.plano(m, sc - r, sc + r, y0, yr, d, c);
    const k = 8;
    for (let i = 0; i < k; i++) {
      const a = (Math.PI * i) / k, b = (Math.PI * (i + 1)) / k;
      m.tri(this.en(sc, yr, d), this.en(sc + Math.cos(a) * r, yr + Math.sin(a) * r, d), this.en(sc + Math.cos(b) * r, yr + Math.sin(b) * r, d), c, n);
    }
  }
}
