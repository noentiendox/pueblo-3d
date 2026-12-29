import { BALDOSA, HORMIGON } from './aparejo';
import { banco as bancoListones } from './objetos';
import { farolForja } from './instalaciones';
import { FAROLAS } from './mobiliario';
import { Color } from 'three';
import { azar, caja, dentro, pares, type Calle, type Datos } from '../datos';
import { Malla, matiz, type V3 } from './malla';
import { Pared } from './pared';
import { LOSAS as LOSAS_PUESTAS, poste, prisma } from './piezas';
import type { Segmento } from './edificios';

/**
 * Lo que hay en la calle además de las casas, puesto solo: aceras de baldosa al pie de las fachadas, farolas de
 * brazo, bancos, cables de la luz de lado a lado, tapas de registro y piscinas.
 */

const CALLES_CASCO = new Set(['residential', 'living_street', 'pedestrian', 'service', 'tertiary', 'unclassified', 'primary']);
const ARRIBA: V3 = [0, 1, 0];


type Muro = { p: Pared; calle: Calle | null; plaza: boolean; plantas: number };

/** Rejilla de 8 m con lo que cae en cada celda (para no recorrer 600 casas por punto). */
class Rejilla<T> {
  m = new Map<string, T[]>();
  constructor(public c = 8) {}
  meter(x0: number, z0: number, x1: number, z1: number, v: T) {
    for (let i = Math.floor(Math.min(x0, x1) / this.c); i <= Math.floor(Math.max(x0, x1) / this.c); i++)
      for (let j = Math.floor(Math.min(z0, z1) / this.c); j <= Math.floor(Math.max(z0, z1) / this.c); j++) {
        const k = i + ',' + j;
        (this.m.get(k) ?? this.m.set(k, []).get(k)!).push(v);
      }
  }
  cerca(x: number, z: number, r: number): Set<T> {
    const out = new Set<T>();
    for (let i = Math.floor((x - r) / this.c); i <= Math.floor((x + r) / this.c); i++)
      for (let j = Math.floor((z - r) / this.c); j <= Math.floor((z + r) / this.c); j++)
        for (const v of this.m.get(i + ',' + j) ?? []) out.add(v);
    return out;
  }
}

function distSeg(x: number, z: number, ax: number, az: number, bx: number, bz: number) {
  const ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez || 1;
  const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2));
  return Math.hypot(x - ax - ex * t, z - az - ez * t);
}


export function mallaUrbano(d: Datos, suelo: (x: number, z: number) => number) {
  const m = new Malla(), segmentos: Segmento[] = [], cables: number[] = [];

  // --- Índices: casas, tramos de calle y la plaza -------------------------------------------
  const casas = new Rejilla<{ p: number[]; b: ReturnType<typeof caja> }>();
  for (const e of d.edificios) { const b = caja(e.p); casas.meter(b.x0, b.z0, b.x1, b.z1, { p: e.p, b }); }
  const enCasa = (x: number, z: number) => [...casas.cerca(x, z, 0)].some((q) => x >= q.b.x0 && x <= q.b.x1 && z >= q.b.z0 && z <= q.b.z1 && dentro(x, z, q.p));
  const tramos = new Rejilla<{ c: Calle; a: [number, number]; b: [number, number] }>();
  const delCasco = d.calles.filter((c) => CALLES_CASCO.has(c.tipo));
  for (const c of delCasco) for (let k = 0; k + 3 < c.p.length; k += 3) {
    const a: [number, number] = [c.p[k], c.p[k + 2]], b: [number, number] = [c.p[k + 3], c.p[k + 5]];
    tramos.meter(a[0], a[1], b[0], b[1], { c, a, b });
  }
  /** Calle a la que da un punto (si está en su calzada o a 2,5 m de ella). */
  const calleEn = (x: number, z: number): Calle | null => {
    let mejor: Calle | null = null, md = Infinity;
    for (const t of tramos.cerca(x, z, 10)) {
      const dd = distSeg(x, z, t.a[0], t.a[1], t.b[0], t.b[1]) - t.c.ancho / 2;
      if (dd < 2.5 && dd < md) { md = dd; mejor = t.c; }
    }
    return mejor;
  };
  const plazas = d.zonas.filter((z) => z.tipo === 'plaza');
  const enPlaza = (x: number, z: number) => plazas.some((q) => dentro(x, z, q.p));

  // --- Fachadas que dan a la calle o a la plaza ---------------------------------------------
  const muros: Muro[] = [];
  const porMuro = new Rejilla<Muro>();
  for (const e of d.edificios) {
    const r = pares(e.p);
    for (let i = 0; i < r.length; i++) {
      const [ax, az] = r[i], [bx, bz] = r[(i + 1) % r.length];
      const L = Math.hypot(bx - ax, bz - az);
      if (L < 1.5) continue;
      const ux = (bx - ax) / L, uz = (bz - az) / L;
      let p = new Pared(ax, az, ux, uz, L);
      const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      if (dentro(mx + p.nx * 0.3, mz + p.nz * 0.3, e.p)) p = new Pared(bx, bz, -ux, -uz, L); // normal hacia fuera
      const [ox, , oz] = p.en(L / 2, 0, 0.6);
      if (enCasa(ox, oz)) continue; // medianera
      const [cx, , cz] = p.en(L / 2, 0, 1.5);
      const calle = calleEn(cx, cz), plaza = enPlaza(cx, cz);
      if (!calle && !plaza) continue;
      const w = { p, calle, plaza, plantas: e.plantas ?? 1 };
      muros.push(w);
      porMuro.meter(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), w);
    }
  }
  /** La fachada más cercana a (x, z) que mira hacia el punto, a menos de `r` m. */
  const fachadaHacia = (x: number, z: number, r: number) => {
    let mejor: { w: Muro; s: number; dist: number } | null = null;
    for (const w of porMuro.cerca(x, z, r)) {
      const P = w.p, vx = x - P.x, vz = z - P.z;
      const s = vx * P.ux + vz * P.uz, dd = vx * P.nx + vz * P.nz;
      if (s < 0.6 || s > P.L - 0.6 || dd <= 0.3 || dd > r) continue;
      if (!mejor || dd < mejor.dist) mejor = { w, s, dist: dd };
    }
    return mejor;
  };

  // --- Aceras: baldosa rosada de 0,85 m al pie de las fachadas -------------------------------
  // Hormigón hasta la acera: donde la calle no llega a la fachada quedaba una franja de tierra con
  // hierba, y lo normal es que esté pavimentado de pared a pared
  for (const w of muros) {
    const P = w.p, c = w.calle;
    if (!c || w.plaza || (c.tipo !== 'residential' && c.tipo !== 'living_street')) continue;
    const n = Math.max(1, Math.round(P.L / 1.5)), llega = (s: number) => {
      for (let dd = 0.85; dd <= 7.5; dd += 0.35) {
        const [x, , z] = P.en(s, 0, dd);
        if (enCasa(x, z)) return 0;
        for (const t of tramos.cerca(x, z, 1)) if (t.c === c && distSeg(x, z, t.a[0], t.a[1], t.b[0], t.b[1]) < c.ancho / 2 - 0.15) return dd;
      }
      return 0;
    };
    let antes = llega(0.05);
    for (let k = 0; k < n; k++) {
      const s0 = (k * P.L) / n, s1 = ((k + 1) * P.L) / n, d0 = antes, d1 = llega(Math.min(P.L - 0.05, s1));
      antes = d1;
      if (!d0 || !d1 || Math.max(d0, d1) < 1.1) continue;
      m.aspecto = (q) => [q[0] * 0.8 + q[2] * 0.6, q[2] * 0.8 - q[0] * 0.6, HORMIGON, 9];
      const nj = Math.max(1, Math.ceil(Math.max(d0, d1) / 1.3));
      for (let j = 0; j < nj; j++) {
        const q = (s: number, dd: number): V3 => { const [x, , z] = P.en(s, 0, dd); return [x, suelo(x, z) + 0.1, z]; };
        m.quad(q(s0, (d0 * j) / nj), q(s1, (d1 * j) / nj), q(s1, (d1 * (j + 1)) / nj), q(s0, (d0 * (j + 1)) / nj), matiz('#aea594', azar(P.x + k * 3), 0.03), ARRIBA);
      }
      m.aspecto = null;
      const D = Math.max(d0, d1), [x, , z] = P.en((s0 + s1) / 2, 0, D / 2);
      LOSAS_PUESTAS.set(`pie${P.x},${P.z},${k}`, { x, z, ux: P.ux, uz: P.uz, largo: s1 - s0 + 0.3, ancho: D + 0.3 });
    }
  }

  // En las esquinas, el bordillo se corta a inglete con el de la pared de al lado; donde se acaba la
  // fila de casas, remata en chaflán (antes cada tramo iba a escuadra y quedaban picos y muescas)
  const ACERA = 0.85;
  const remate = (w: Muro, s: number): number => {
    const P = w.p, [x, , z] = P.en(s, 0, 0), hacia = s > 0 ? 1 : -1;
    let cerca = false;
    for (const o of porMuro.cerca(x, z, 1.5)) {
      if (o === w) continue;
      const Q = o.p, t = Math.max(0, Math.min(Q.L, (x - Q.x) * Q.ux + (z - Q.z) * Q.uz)), [qx, , qz] = Q.en(t, 0, 0);
      const dd = Math.hypot(qx - x, qz - z);
      if (dd > 1.2) continue;
      cerca = true;
      if (dd > 0.2 || (t > 0.2 && t < Q.L - 0.2)) continue;
      const cos = P.nx * Q.nx + P.nz * Q.nz;
      if (cos < -0.3) continue;
      return Math.max(-1.2, Math.min(1.2, ((Q.nx * P.ux + Q.nz * P.uz) / (1 + cos)) * ACERA));
    }
    return cerca ? 0 : -hacia * Math.min(0.5, P.L / 4);
  };
  for (const w of muros) {
    if (w.plaza && !w.calle) continue;
    const P = w.p, n = Math.max(1, Math.round(P.L / 1.6)), ancho = ACERA, r0 = remate(w, 0), r1 = remate(w, P.L);
    const color = w.calle && (w.calle.tipo === 'primary' || w.calle.tipo === 'tertiary') ? '#b7b0a4' : '#c79c88';
    for (let k = 0; k < n; k++) {
      const s0 = (k * P.L) / n, s1 = ((k + 1) * P.L) / n, f0 = k ? s0 : r0, f1 = k < n - 1 ? s1 : P.L + r1;
      const y = (s: number, dd: number) => { const [x, , z] = P.en(s, 0, dd); return suelo(x, z) + 0.17; };
      const a = P.en(s0, y(s0, 0), 0), b = P.en(s1, y(s1, 0), 0), c = P.en(f1, y(f1, ancho), ancho), e = P.en(f0, y(f0, ancho), ancho);
      m.aspecto = (q) => [(q[0] - P.x) * P.ux + (q[2] - P.z) * P.uz, (q[0] - P.x) * P.nx + (q[2] - P.z) * P.nz, BALDOSA, 1];
      m.quad(a, b, c, e, matiz(color, azar(P.x * 7 + P.z + k), 0.05), ARRIBA);
      m.aspecto = null;
      m.quad(e, c, [c[0], c[1] - 0.14, c[2]], [e[0], e[1] - 0.14, e[2]], '#9c8576', [P.nx, 0, P.nz]); // canto
      if (!k) m.quad(a, e, [e[0], e[1] - 0.14, e[2]], [a[0], a[1] - 0.14, a[2]], '#9c8576', [-P.ux, 0, -P.uz]);
      if (k === n - 1) m.quad(b, c, [c[0], c[1] - 0.14, c[2]], [b[0], b[1] - 0.14, b[2]], '#9c8576', [P.ux, 0, P.uz]);
    }
  }

  // --- Farolas de brazo, bancos y cables, recorriendo las calles -----------------------------
  const farola = (P: Pared, s: number, g: number) => farolForja(m, P, s, g + 3.7);
  const banco = (P: Pared, s: number, g: number) => {
    const a = s - 0.8, b = s + 0.8, [bx, , bz] = P.en(s, 0, 0.45);
    bancoListones(m, bx, bz, g, P.ux, P.uz, -P.nx, -P.nz, 1.6);
    const [x0, , z0] = P.en(a, 0, 0.72), [x1, , z1] = P.en(b, 0, 0.72);
    segmentos.push([x0, z0, x1, z1]);
  };
  // Las farolas y bancos de scripts/mobiliario.json mandan: no se pone otra farola a
  // menos de 12 m de una de verdad, y los bancos automáticos se quitan si hay inventario de bancos
  const puestos: [number, number][] = (d.mobiliario ?? []).filter((p) => FAROLAS.has(p.t)).map((p) => [p.x, p.z]);
  const bancosReales = (d.mobiliario ?? []).some((p) => p.t === 'banco');
  const libreDe = (x: number, z: number, r: number) => puestos.every(([px, pz]) => Math.hypot(px - x, pz - z) > r);
  for (const c of delCasco) {
    const pts = pares(c.p.filter((_, k) => k % 3 !== 1));
    let acc = azar(c.id) * 20, lado = azar(c.id + 1) < 0.5 ? 1 : -1, nCable = azar(c.id + 2) * 30, nBanco = 8 + azar(c.id + 3) * 30;
    for (let k = 0; k + 1 < pts.length; k++) {
      const [ax, az] = pts[k], [bx, bz] = pts[k + 1], L = Math.hypot(bx - ax, bz - az);
      if (L < 0.1) continue;
      const ux = (bx - ax) / L, uz = (bz - az) / L, nx = -uz, nz = ux;
      for (let s = 0; s < L; s += 2) {
        const x = ax + ux * s, z = az + uz * s;
        acc += 2; nCable -= 2; nBanco -= 2;
        const lejos = c.ancho / 2 + 4;
        if (acc >= 22) {
          const f = fachadaHacia(x + nx * lado * 0.5, z + nz * lado * 0.5, lejos) ?? fachadaHacia(x - nx * lado * 0.5, z - nz * lado * 0.5, lejos);
          if (f) {
            const [fx, , fz] = f.w.p.en(f.s, 0, 0);
            if (libreDe(fx, fz, 12)) { farola(f.w.p, f.s, suelo(fx, fz)); puestos.push([fx, fz]); acc = 0; lado = -lado; }
          }
        }
        if (!bancosReales && nBanco <= 0 && c.tipo !== 'primary' && c.tipo !== 'tertiary') {
          const f = fachadaHacia(x + nx * lado, z + nz * lado, lejos);
          if (f && f.s > 1.2 && f.s < f.w.p.L - 1.2) {
            const sb = f.s;
            const [fx, , fz] = f.w.p.en(sb, 0, 0);
            banco(f.w.p, sb, suelo(fx, fz) + 0.17);
            nBanco = 30 + azar(x * 3 + z) * 40;
          }
        }
        if (nCable <= 0) {
          // Cable de la luz de fachada a fachada, a ~5,5 m, con su comba
          const i = fachadaHacia(x + nx, z + nz, lejos + 2), o = fachadaHacia(x - nx, z - nz, lejos + 2);
          if (i && o && i.w.plantas > 1 && o.w.plantas > 1) { // en las bajas colgaría del aire
            const [x0, , z0] = i.w.p.en(i.s, 0, 0.05), [x1, , z1] = o.w.p.en(o.s, 0, 0.05);
            const y0 = suelo(x0, z0) + 5.4 + azar(x) * 0.6, y1 = suelo(x1, z1) + 5.3 + azar(z) * 0.6;
            const N = 8, comba = 0.25 + Math.hypot(x1 - x0, z1 - z0) * 0.02;
            for (let t = 0; t < N; t++) {
              const p = (u: number): V3 => [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u - comba * 4 * u * (1 - u), z0 + (z1 - z0) * u];
              cables.push(...p(t / N), ...p((t + 1) / N));
            }
            nCable = 24 + azar(x + z * 5) * 16;
          }
        }
      }
    }
  }

  // --- Tapas de registro y sumideros, por el eje y al pie de las aceras ----------
  const rejilla = new Color('#3a3a38'), hierro = new Color('#5a5954');
  for (const c of delCasco) {
    if (c.tipo !== 'residential' && c.tipo !== 'primary') continue;
    const pts = pares(c.p.filter((_, k) => k % 3 !== 1));
    let falta = 6 + azar(c.id + 9) * 14;
    for (let k = 0; k + 1 < pts.length; k++) {
      const [ax, az] = pts[k], [bx, bz] = pts[k + 1], L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / (L || 1), uz = (bz - az) / (L || 1);
      for (let s = falta; s < L; s += 0) {
        const t = azar(c.id + k * 7 + s), o = (t - 0.5) * 1.6, x = ax + ux * s - uz * o, z = az + uz * s + ux * o;
        falta = 17 + t * 16; s += falta;
        if (c.tipo === 'primary' && !fachadaHacia(x, z, 12)) continue; // en carretera abierta no hay tapas
        if (enCasa(x, z)) continue;
        const enY = (px: number, pz: number): V3 => [px, suelo(px, pz) + 0.175, pz];
        if (t < 0.7) { // tapa redonda con su aro
          for (const [r, col, sube] of [[0.38, '#8b867b', 0], [0.31, hierro, 0.006]] as const) for (let q = 0; q < 10; q++) {
            const a = (q / 10) * Math.PI * 2, b = ((q + 1) / 10) * Math.PI * 2, u = (g: number) => { const w = enY(x + Math.cos(g) * r, z + Math.sin(g) * r); w[1] += sube; return w; };
            const cc = enY(x, z); cc[1] += sube;
            m.tri(cc, u(a), u(b), col, ARRIBA);
          }
        } else { // sumidero de rejilla, atravesado
          const e = c.ancho / 2 - 1.2, cx = x - uz * (t < 0.85 ? e : -e) + uz * o, cz = z + ux * (t < 0.85 ? e : -e) - ux * o;
          const q = (i: number, j: number, sube = 0): V3 => { const w = enY(cx + ux * i - uz * j, cz + uz * i + ux * j); w[1] += sube; return w; };
          m.quad(q(-0.3, -0.2), q(0.3, -0.2), q(0.3, 0.2), q(-0.3, 0.2), hierro, ARRIBA);
          for (let b = 0; b < 6; b++) { const i = -0.24 + b * 0.09; m.quad(q(i, -0.16, 0.006), q(i + 0.045, -0.16, 0.006), q(i + 0.045, 0.16, 0.006), q(i, 0.16, 0.006), rejilla, ARRIBA); }
        }
      }
      falta = Math.max(1, falta - L);
    }
  }

  // --- Piscina: playa de losa, vaso grande y vaso pequeño, y el seto del recinto -------------
  for (const q of d.zonas.filter((z) => z.tipo === 'piscina')) {
    const r = pares(q.p);
    if (r.length !== 4) continue;
    piscina(m, r, suelo, segmentos);
  }

  return { malla: m, segmentos, cables };
}

/** Vaso de la piscina (el polígono de OSM), playa alrededor y el vaso pequeño de los críos. */
function piscina(m: Malla, r: [number, number][], suelo: (x: number, z: number) => number, segs: Segmento[]) {
  const cx = r.reduce((a, p) => a + p[0] / 4, 0), cz = r.reduce((a, p) => a + p[1] / 4, 0);
  const y = Math.max(...r.map(([x, z]) => suelo(x, z))) + 0.2;
  // Ejes del rectángulo: el lado largo manda
  const l1 = Math.hypot(r[1][0] - r[0][0], r[1][1] - r[0][1]), l2 = Math.hypot(r[2][0] - r[1][0], r[2][1] - r[1][1]);
  const [ux, uz] = l1 >= l2 ? [(r[1][0] - r[0][0]) / l1, (r[1][1] - r[0][1]) / l1] : [(r[2][0] - r[1][0]) / l2, (r[2][1] - r[1][1]) / l2];
  const largo = Math.max(l1, l2), ancho = Math.min(l1, l2), vx = -uz, vz = ux;
  const en = (s: number, t: number, yy = y): V3 => [cx + ux * s + vx * t, yy, cz + uz * s + vz * t];
  const rect = (s0: number, s1: number, t0: number, t1: number, yy: number, c: string) => m.quad(en(s0, t0, yy), en(s1, t0, yy), en(s1, t1, yy), en(s0, t1, yy), c, ARRIBA);
  const L = largo / 2, A = ancho / 2, P = 3;
  // Playa (con hueco para los vasos) y su canto hasta el suelo
  const GRAVA = '#c9bfae', E = L + P;
  rect(-L - P, E, -A - P, -A, y, GRAVA); rect(-L - P, E, A, A + P, y, GRAVA);
  rect(-L - P, -L, -A, A, y, GRAVA); rect(L, E, -A, A, y, GRAVA);
  const borde: [number, number][] = [[-L - P, -A - P], [E, -A - P], [E, A + P], [-L - P, A + P]];
  for (let k = 0; k < 4; k++) {
    const [s0, t0] = borde[k], [s1, t1] = borde[(k + 1) % 4];
    const a = en(s0, t0), b = en(s1, t1);
    m.quad(a, b, [b[0], suelo(b[0], b[2]) - 0.3, b[2]], [a[0], suelo(a[0], a[2]) - 0.3, a[2]], '#b9b0a0', [a[0] + b[0] - 2 * cx, 0, a[2] + b[2] - 2 * cz]);
  }
  const vaso = (s0: number, s1: number, t0: number, t1: number, hondo: number) => {
    // Coronación blanca, paredes de gresite y el agua un poco por debajo del borde
    const C = 0.7, CO = '#d9d3c6';
    rect(s0 - C, s1 + C, t0 - C, t0, y + 0.02, CO); rect(s0 - C, s1 + C, t1, t1 + C, y + 0.02, CO);
    rect(s0 - C, s0, t0, t1, y + 0.02, CO); rect(s1, s1 + C, t0, t1, y + 0.02, CO);
    const c: [number, number][] = [[s0, t0], [s1, t0], [s1, t1], [s0, t1]];
    const [vx_, , vz_] = en((s0 + s1) / 2, (t0 + t1) / 2);
    for (let k = 0; k < 4; k++) {
      const [a0, b0] = c[k], [a1, b1] = c[(k + 1) % 4];
      const p = en(a0, b0), qq = en(a1, b1);
      m.quad(en(a0, b0, y), en(a1, b1, y), en(a1, b1, y - hondo), en(a0, b0, y - hondo), '#6fb6cf', [vx_ - (p[0] + qq[0]) / 2, 0, vz_ - (p[2] + qq[2]) / 2]);
      segs.push([p[0], p[2], qq[0], qq[2]]);
    }
    // el agua, turquesa, más oscura hacia lo hondo (sin calles pintadas: no las hay)
    const N = 10, somera = new Color('#48b0c8'), honda = new Color('#1d7f9e');
    for (let k = 0; k < N; k++) m.quad(en(s0 + ((s1 - s0) * k) / N, t0, y - 0.1), en(s0 + ((s1 - s0) * (k + 1)) / N, t0, y - 0.1), en(s0 + ((s1 - s0) * (k + 1)) / N, t1, y - 0.1), en(s0 + ((s1 - s0) * k) / N, t1, y - 0.1), somera.clone().lerp(honda, 1 - k / (N - 1)), ARRIBA);
  };
  vaso(-L, L, -A, A, 0.12);
  // Escalerillas de acero en las esquinas de los dos lados largos
  for (const lado of [-1, 1]) for (const s of [-L + 1.2, L - 1.2]) for (const dt of [-0.25, 0.25]) {
    const a = en(s + dt, lado * (A + 0.25), y), b = en(s + dt, lado * (A - 0.15), y + 0.85);
    poste(m, a[0], a[2], y, y + 0.85, 0.05, '#c9ced2');
    poste(m, b[0], b[2], y - 1, y + 0.85, 0.05, '#c9ced2');
    const [mx, , mz] = en(s + dt, lado * (A + 0.05));
    prisma(m, mx, mz, vx, vz, 0.42, 0.05, y + 0.83, y + 0.89, '#c9ced2');
  }
}

