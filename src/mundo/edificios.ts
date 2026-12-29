import { antena, instalaciones, ocupa, OCUPADO, PUERTAS, tuboHumos } from './instalaciones';
import { GERANIOS, ramo, tiesto, VERDE_TIESTO } from './vegetacion';
import { Color, ShapeUtils, Vector2 } from 'three';
import { alturaTerreno, azar, caja, dentro, registrarSuelo, type Datos, type Edificio, type Fachada } from '../datos';
import { CHAPA, HORMIGON, TEJA_T } from './aparejo';
import { Malla, matiz, type V3 } from './malla';
import { Pared } from './pared';

/** Altura de cada planta y de la baja (las casas viejas son altas). */
const PLANTA = 2.9, BAJA = 3.3;
/** Vuelo del alero y grosor del canto de la teja (m). */
const VUELO = 0.45, CANTO = 0.18;
const TEJA = '#a8664c';

const hsl = { h: 0, s: 0, l: 0 };
/**
 * Color del tejado. En la ortofoto la teja vieja sale beis y apagada (mediana: tono 39°, saturación
 * 0,12), casi igual que las fachadas, y desde la calle no se distinguiría. Se estiliza: el tono se
 * lleva hacia la teja árabe y se satura, pero se conserva la luminosidad de la foto, que es lo que
 * diferencia un tejado nuevo de uno viejo. Las chapas grises de las naves se quedan grises.
 */
function tejado(foto: string | null, t: number, nave: boolean, out: Color) {
  out.set(foto ?? TEJA);
  out.getHSL(hsl);
  if (nave && hsl.s < 0.1) return matiz(foto!, t, 0.05, out);
  const deg = hsl.h * 360, lejos = deg > 70 && deg < 330; // verdes o azules: reflejos, no teja
  const h = foto && !lejos ? hsl.h + ((18 / 360 - (deg >= 330 ? hsl.h - 1 : hsl.h)) * 0.7) : 18 / 360;
  out.setHSL(h + (t - 0.5) * 0.02, 0.36 + t * 0.12, Math.min(0.5, Math.max(0.3, hsl.l * 0.72)));
  return out;
}

export type Segmento = [number, number, number, number];
type P2 = [number, number];

/** Altura del alero sobre el punto más alto del terreno bajo la planta. */
function alero(e: Edificio): number {
  const n = e.plantas ?? 1;
  if (n <= 0) return 2.6;
  return BAJA + (n - 1) * PLANTA;
}

/** Signo del área en el plano (x, z). */
function area(r: P2[]) {
  let s = 0;
  for (let k = 0, l = r.length - 1; k < r.length; l = k++) s += r[l][0] * r[k][1] - r[k][0] * r[l][1];
  return s / 2;
}


/**
 * Tejado a dos aguas sobre la planta: la cumbrera va a lo largo del lado largo del rectángulo
 * mínimo que la envuelve. La altura del tejado en un punto depende solo de su distancia a la
 * cumbrera, así que cortando cada triángulo por la cumbrera salen faldones planos para cualquier
 * planta (en L, con patios…), y las paredes suben hasta el tejado formando los hastiales.
 */
function cumbrera(ext: P2[]) {
  let mejor = { area: Infinity, ux: 1, uz: 0, v0: 0, v1: 0, u0: 0, u1: 0 };
  for (let k = 0; k < ext.length; k++) {
    const [ax, az] = ext[k], [bx, bz] = ext[(k + 1) % ext.length];
    const l = Math.hypot(bx - ax, bz - az);
    if (l < 0.5) continue;
    const ux = (bx - ax) / l, uz = (bz - az) / l;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, z] of ext) {
      const u = x * ux + z * uz, v = -x * uz + z * ux;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const a = (u1 - u0) * (v1 - v0);
    if (a < mejor.area) mejor = { area: a, ux, uz, u0, u1, v0, v1 };
  }
  // Eje transversal (a través de los faldones): el lado corto del rectángulo.
  let tx = -mejor.uz, tz = mejor.ux, t0 = mejor.v0, t1 = mejor.v1;
  if (mejor.u1 - mejor.u0 < mejor.v1 - mejor.v0) { tx = mejor.ux; tz = mejor.uz; t0 = mejor.u0; t1 = mejor.u1; }
  return { tx, tz, centro: (t0 + t1) / 2, semi: Math.max(0.5, (t1 - t0) / 2) };
}

/**
 * Medianeras: lados de una planta que coinciden con el de otra (casas pegadas). No llevan
 * ventanas ni puertas. Se buscan por el punto medio en una rejilla de 4 m.
 */
function medianeras(eds: Edificio[]) {
  const celdas = new Map<string, { b: number; s: Segmento }[]>();
  const todos: { b: number; s: Segmento }[] = [];
  eds.forEach((e, b) => {
    const r = pares(e.p);
    r.forEach((p, k) => {
      const q = r[(k + 1) % r.length];
      const it = { b, s: [p[0], p[1], q[0], q[1]] as Segmento };
      todos.push(it);
      const i0 = Math.floor(Math.min(p[0], q[0]) / 4), i1 = Math.floor(Math.max(p[0], q[0]) / 4);
      const j0 = Math.floor(Math.min(p[1], q[1]) / 4), j1 = Math.floor(Math.max(p[1], q[1]) / 4);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const kk = i + ',' + j;
        (celdas.get(kk) ?? celdas.set(kk, []).get(kk)!).push(it);
      }
    });
  });
  return (b: number, p: P2, q: P2) => {
    const mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2;
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, ux = (q[0] - p[0]) / l, uz = (q[1] - p[1]) / l;
    for (const o of celdas.get(Math.floor(mx / 4) + ',' + Math.floor(mz / 4)) ?? []) {
      if (o.b === b) continue;
      const [ax, az, bx, bz] = o.s;
      const ol = Math.hypot(bx - ax, bz - az) || 1, ox = (bx - ax) / ol, oz = (bz - az) / ol;
      if (Math.abs(ux * oz - uz * ox) > 0.18) continue;
      const t = Math.max(0, Math.min(1, ((mx - ax) * ox + (mz - az) * oz) / ol));
      if (Math.hypot(mx - ax - ox * ol * t, mz - az - oz * ol * t) < 0.45) return true;
    }
    return false;
  };
}

const SILLAR = '#bfa172', SILLAR_CLARO = '#cdb791', FORJA = '#27231f', CRISTAL = '#2a2724';
const SOMBRA = '#1d1a18';
const MADERA = '#5a3d2b', LADRILLO = '#a85b3f', LOSA = '#bdb3a2', ENCALADO = '#f1ede6';
/** Los detalles (ventanas, balcones, aleros…) van en trozos de TROZO m: solo se dibujan los cercanos. */
export const TROZO = 64;
export type Detalle = { x: number; z: number; malla: Malla };

const esNave = (e: Edificio) => e.uso === 'industrial' || e.uso === 'agricola';
const centro = (r: P2[]) => r.reduce((a, p) => [a[0] + p[0] / r.length, a[1] + p[1] / r.length], [0, 0]);

/** Fachada de una casa sin ficha en scripts/fachadas.json: piedra o revoco según `piedra` (config.json), siempre lo mismo para la misma casa. */
function deSerie(e: Edificio, piedra: number): Fachada {
  const t = azar(e.id.split('_')[0] + 'm'), u = azar(e.id.split('_')[0] + 'c'), de = (l: string[]) => l[Math.floor(u * l.length)];
  if (esNave(e)) return { m: 'b', c: '#e4e0d6', k: '#9aa0a6' };
  const k = de(['#6e4a32', '#5a3d2b', '#7a5638', '#4e5a3e']);
  if (t < piedra) return { m: t < piedra * 0.25 ? 's' : 'm', c: de(['#c6b08a', '#bfa882', '#cbb898', '#b9a27c']), k };
  return { m: 'r', c: de(['#efe4cc', '#ece8de', '#e8d3b0', '#e6cfae', '#f1ede6']), k, ...(u < 0.3 ? { z: 1 } : {}) };
}

/** Tipo de aparejo (aparejo.ts) según el material de la ficha. */
const TIPO: Record<string, number> = { s: 1, m: 7, r: 3, l: 4, b: 5, x: 3 };

type Ctx = {
  e: Edificio; f: Fachada; ale: number; vuelo: number; rnd: (k: string) => number;
  suelo: (x: number, z: number) => number; carp: Color; puerta: Color; porton: Color; piedra: boolean; alfeizar: string;
  /** Puerta abierta (`O` en la composición) en la pared que se está dibujando: hueco en el muro. */
  hueco: { s0: number; s1: number; y: number; y0?: number } | null;
};

/**
 * Salas a las que se entra (`O` y `D` en la composición): lo que hace falta para andar por dentro.
 * - el suelo de la sala pasa a ser un suelo registrado (el jugador lo pisa, y lo que se pone dentro
 *   se apoya en él), con una rampita en el umbral que sube de la calle al suelo de dentro;
 * - las paredes de dentro chocan (si no, la cámara se metía en ellas o, en las salas que no ocupan
 *   toda la planta, se salía por el lado al vacío del resto de la casa);
 * - libre() en Mundo.tsx no saca al jugador de ellas.
 */
export type Sala = { p: number[]; y: number; puerta?: [number, number, number, number]; /** Donde se quita el terreno. */ corte?: [number, number][][] };
/**
 * Altura del suelo de dentro: a ras de la puerta, como en la realidad. El terreno que quede más alto
 * dentro de la sala se recorta (`corte`, en terreno.ts).
 * Se mide sobre el terreno, no sobre `suelo`: al montar dos veces (modo estricto) este ya es el de la sala.
 */
function nivelSala(puerta: [number, number], suelo: (x: number, z: number) => number, d?: Datos) {
  const t = (x: number, z: number) => (d ? alturaTerreno(d, x, z) : suelo(x, z)), gp = t(...puerta);
  return { gp, y0: gp + 0.1 };
}
export const SALAS: Sala[] = [];
export function abrirSala(d: Datos | undefined, segs: Segmento[], sala: [number, number][], y0: number,
  puerta: { u: [number, number]; w: [number, number]; g: number } | null, suelo: (x: number, z: number) => number) {
  const p = sala.flat();
  // (con React en modo estricto el mundo se monta dos veces: las paredes van otra vez, el resto no)
  const nueva = !SALAS.some((q) => q.p.length === p.length && q.p.every((v, i) => Math.abs(v - p[i]) < 1e-6));
  let ux = 0, uz = 0, nx = 0, nz = 0, W = 0;
  if (puerta) {
    W = Math.hypot(puerta.w[0] - puerta.u[0], puerta.w[1] - puerta.u[1]);
    ux = (puerta.w[0] - puerta.u[0]) / W; uz = (puerta.w[1] - puerta.u[1]) / W;
    // la normal que va hacia dentro de la sala
    const cx = sala.reduce((t, q) => t + q[0], 0) / sala.length, cz = sala.reduce((t, q) => t + q[1], 0) / sala.length;
    nx = -uz; nz = ux;
    if ((cx - puerta.u[0]) * nx + (cz - puerta.u[1]) * nz < 0) { nx = -nx; nz = -nz; }
  }
  if (nueva) {
    const corte: [number, number][][] = [sala];
    if (puerta) { const { u, w } = puerta; corte.push([[u[0] - nx * 0.05, u[1] - nz * 0.05], [w[0] - nx * 0.05, w[1] - nz * 0.05], [w[0] + nx * 0.4, w[1] + nz * 0.4], [u[0] + nx * 0.4, u[1] + nz * 0.4]]); }
    SALAS.push({ p, y: y0, puerta: puerta ? [...puerta.u, ...puerta.w] : undefined, corte });
  }
  // paredes de dentro, menos el hueco de la puerta
  for (let k = 0; k < sala.length; k++) {
    const a = sala[k], b = sala[(k + 1) % sala.length];
    if (puerta) {
      const da = (a[0] - puerta.u[0]) * nx + (a[1] - puerta.u[1]) * nz, db = (b[0] - puerta.u[0]) * nx + (b[1] - puerta.u[1]) * nz;
      if (Math.abs(da) < 0.7 && Math.abs(db) < 0.7) {
        // la pared de la puerta: se parte por los dos lados del hueco
        const sa = (a[0] - puerta.u[0]) * ux + (a[1] - puerta.u[1]) * uz, sb = (b[0] - puerta.u[0]) * ux + (b[1] - puerta.u[1]) * uz;
        const at = (sv: number): [number, number] => [a[0] + ((b[0] - a[0]) * (sv - sa)) / (sb - sa || 1), a[1] + ((b[1] - a[1]) * (sv - sa)) / (sb - sa || 1)];
        const lo = Math.min(sa, sb), hi = Math.max(sa, sb);
        if (lo < -0.02) segs.push([...at(lo), ...at(Math.min(hi, 0))] as Segmento);
        if (hi > W + 0.02) segs.push([...at(Math.max(lo, W)), ...at(hi)] as Segmento);
        continue;
      }
    }
    segs.push([a[0], a[1], b[0], b[1]]);
  }
  if (!d || !nueva) return;
  // rampita del umbral (de 0,5 m fuera a 0,4 m dentro), antes que el suelo de la sala para que mande
  if (puerta) {
    const T0 = -0.5, T1 = 0.4, gOut = suelo(puerta.u[0] + ux * W / 2 - nx * 0.5, puerta.u[1] + uz * W / 2 - nz * 0.5);
    const st = (x: number, z: number) => [(x - puerta.u[0]) * ux + (z - puerta.u[1]) * uz, (x - puerta.u[0]) * nx + (z - puerta.u[1]) * nz];
    const cs = [[0, T0], [W, T0], [W, T1], [0, T1]].map(([sv, t]) => [puerta.u[0] + ux * sv + nx * t, puerta.u[1] + uz * sv + nz * t]);
    const bb = caja(cs.flat());
    if (Math.abs(y0 - gOut) > 0.03) registrarSuelo(d, {
      ...bb,
      dentro: (x, z) => { const [sv, t] = st(x, z); return sv >= -0.05 && sv <= W + 0.05 && t >= T0 && t <= T1; },
      y: (x, z) => { const [, t] = st(x, z); return gOut + (y0 - gOut) * Math.max(0, Math.min(1, (t - T0) / (0.15 - T0))); },
    });
  }
  const bb = caja(p);
  registrarSuelo(d, { ...bb, dentro: (x, z) => dentro(x, z, p), y: () => y0 });
}




/** ¿Da a una calle del casco (a menos de 4 m del borde)? Solo esas paredes llevan cables y contadores. */
function junto(d?: Datos) {
  const t = (d?.calles ?? []).filter((c) => c.tipo === 'residential' || c.tipo === 'primary').flatMap((c) => {
    const r: number[][] = [];
    for (let k = 0; k + 5 < c.p.length; k += 3) r.push([c.p[k], c.p[k + 2], c.p[k + 3], c.p[k + 5], c.ancho / 2 + 4]);
    return r;
  });
  return (x: number, z: number) => t.some(([ax, az, bx, bz, r]) => {
    const l = (bx - ax) ** 2 + (bz - az) ** 2 || 1, u = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l));
    return Math.hypot(ax + (bx - ax) * u - x, az + (bz - az) * u - z) < r;
  });
}
export function mallaEdificios(eds: Edificio[], suelo: (x: number, z: number) => number, d?: Datos) {
  const aCalle = junto(d);
  const m = new Malla();
  const segmentos: Segmento[] = [];
  const esMedianera = medianeras(eds);
  const fs = eds.map((e) => e.fachada ?? deSerie(e, d?.piedra ?? 0.35));
  const trozos = new Map<string, Detalle>();
  const detalle = (x: number, z: number) => {
    const i = Math.floor(x / TROZO), j = Math.floor(z / TROZO), k = i + ',' + j;
    if (!trozos.has(k)) trozos.set(k, { x: (i + 0.5) * TROZO, z: (j + 0.5) * TROZO, malla: new Malla() });
    return trozos.get(k)!.malla;
  };
  const cTeja = new Color(), cFach = new Color(), cBaja = new Color(), cZoc = new Color(), cCanto = new Color(), cPied = new Color();
  eds.forEach((e, idx) => {
    const ext = pares(e.p);
    if (ext.length < 3) return;
    const huecos = (e.huecos ?? []).map(pares).filter((h) => h.length >= 3);
    // Orientación común: exterior con área positiva en (x, z), patios negativa.
    if (area(ext) < 0) ext.reverse();
    for (const h of huecos) if (area(h) > 0) h.reverse();

    const f = fs[idx];
    const t = azar(e.id);
    const rnd = (k: string) => azar(e.id + k);
    const nave = esNave(e);
    const ruina = e.estado === 'ruina' || f.e === 'ruina';
    const [cx, cz] = centro(ext);
    const dm = detalle(cx, cz);
    const base = e.h0 - 1.5;
    const ale = e.h1 + alero(e);
    const al = f.al ?? (f.m === 'b' || nave ? '' : rnd('al') < (f.m === 'r' ? 0.45 : 0.25) ? 'ladrillo' : rnd('al') > 0.65 ? 'madera' : '');
    const vuelo = nave ? 0.25 : al === 'madera' ? 0.62 : al === 'ladrillo' ? 0.32 : VUELO;
    const k = cumbrera(ext);
    const pendienteTejado = nave ? 0.2 : 0.32;
    const sube = Math.min(k.semi * pendienteTejado, nave ? 2.5 : 3.2);
    const dist = (x: number, z: number) => x * k.tx + z * k.tz - k.centro;
    const alto = (x: number, z: number) => ale + sube * (1 - Math.abs(dist(x, z)) / k.semi);

    tejado(e.color, t, nave, cTeja);
    matiz(f.c, rnd('f'), 0.03, cFach);
    if (ruina) cFach.lerp(new Color('#7a6a56'), 0.35);
    else if (f.e === 'mal') cFach.multiplyScalar(0.9);
    matiz(SILLAR, t, 0.06, cPied);
    // Zócalo pintado (o de piedra): sigue la calle, a ~1 m del suelo.
    const hz = f.z ? (f.zc === 'piedra' ? 1.2 : 0.8 + rnd('z') * 0.35) : 0;
    if (f.z) { if (f.zc === 'piedra') cZoc.copy(cPied); else matiz(f.zc ?? '#b0553c', t, 0.04, cZoc); }
    const tipo = TIPO[f.m] ?? 3;
    if (f.cb) matiz(f.cb, rnd('f'), 0.03, cBaja);
    // Mixtas: la planta baja de piedra y los pisos revocados (o al revés)
    const yPiso = e.h1 + BAJA - 0.1;
    const tipoPiedra = f.pb === 2 ? 2 : 1;
    const esquinas = !ruina && (f.q === 1 || f.m === 'm' || (!e.fachada && f.m === 'r' && rnd('q') < 0.12));
    const esq = (r: P2[], a: number) => {
      const o = r[(a + r.length - 1) % r.length], p = r[a], q = r[(a + 1) % r.length];
      const u1 = Math.atan2(p[1] - o[1], p[0] - o[0]), u2 = Math.atan2(q[1] - p[1], q[0] - p[0]);
      return Math.abs(Math.sin(u2 - u1)) > 0.42 || Math.cos(u2 - u1) < 0;
    };

    // Pared principal: la de la foto; si no hay, la más larga que no sea medianera.
    let principal = -1;
    if (f.frente) {
      const [fx0, fz0, fx1, fz1] = f.frente;
      principal = ext.findIndex((p, a) => {
        const q = ext[(a + 1) % ext.length];
        return (Math.hypot(p[0] - fx0, p[1] - fz0) < 0.3 && Math.hypot(q[0] - fx1, q[1] - fz1) < 0.3)
          || (Math.hypot(p[0] - fx1, p[1] - fz1) < 0.3 && Math.hypot(q[0] - fx0, q[1] - fz0) < 0.3);
      });
    }
    if (principal < 0) {
      let lm = 0;
      ext.forEach((p, a) => {
        const q = ext[(a + 1) % ext.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (l > lm && !esMedianera(idx, p, q)) { lm = l; principal = a; }
      });
    }

    const ctx: Ctx = {
      e, f, ale, vuelo, rnd, suelo, carp: new Color(f.k), puerta: new Color(f.kp ?? f.k), porton: new Color(f.kg ?? f.k),
      piedra: f.m === 's' || f.m === 'm' || (f.m === 'x' && f.pb !== 2), alfeizar: '', hueco: null,
    };
    const hm = f.hm ? matiz(f.hm, rnd('hm'), 0.03, new Color()) : null; // revoco solo a la calle; lo demás, de piedra
    let abierta: { a: number; s0: number; s1: number; y: number; y0?: number } | null = null;
    ctx.alfeizar = ctx.piedra || f.rc === 'piedra' ? SILLAR_CLARO : '#e6e0d4';

    // Paredes (exterior y patios), partidas por la cumbrera para que el hastial salga recto.
    for (const anillo of [ext, ...huecos]) {
      for (let a = 0; a < anillo.length; a++) {
        const p = anillo[a], q = anillo[(a + 1) % anillo.length];
        const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (L < 1e-3) { segmentos.push([p[0], p[1], q[0], q[1]]); continue; }
        const ux = (q[0] - p[0]) / L, uz = (q[1] - p[1]) / L;
        const medianera = anillo === ext && esMedianera(idx, p, q);
        // La fachada va antes que el muro: si lleva una puerta abierta, el muro deja el hueco
        ctx.hueco = null;
        const conFachada = anillo === ext && !ruina && !medianera;
        const P = new Pared(p[0], p[1], ux, uz, L);
        if (conFachada) {
          OCUPADO.length = 0; PUERTAS.length = 0;
          fachada(dm, P, ctx, a === principal, nave, `${a}`);
          if (!e.especial && !ruina && L > 2.2 && aCalle(...(P.en(L / 2, 0, 1.2).filter((_, i) => i !== 1) as [number, number]))) instalaciones(dm, P, {
            ale, h1: e.h1, plantas: Math.max(1, e.plantas ?? 1), nave: nave || f.m === 'b', mal: f.e === 'mal', vuelo, pendiente: sube / k.semi,
            bajoFaldon: Math.abs(ux * k.tx + uz * k.tz) < 0.4, r: (q) => rnd('ins' + a + q),
            suelo: (s) => suelo(...(P.en(s, 0, 0.6).filter((_, i) => i !== 1) as [number, number])),
          });
        }
        const hq = ctx.hueco as { s0: number; s1: number; y: number; y0?: number } | null;
        if (hq) {
          if (ctx.hueco) abierta = { a, ...hq };
          segmentos.push([p[0], p[1], p[0] + ux * hq.s0, p[1] + uz * hq.s0], [p[0] + ux * hq.s1, p[1] + uz * hq.s1, q[0], q[1]]);
        } else segmentos.push([p[0], p[1], q[0], q[1]]);
        const dp = dist(p[0], p[1]), dq = dist(q[0], q[1]);
        let trozos: P2[][] = [[p, q]];
        if (dp * dq < 0) {
          const s = dp / (dp - dq);
          const c: P2 = [p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s];
          trozos.splice(0, 1, [p, c], [c, q]);
        }
        // con puerta abierta, el tramo del hueco se parte aparte y solo se dibuja por encima
        const enHueco = (u: P2, w: P2) => !!hq && ((u[0] + w[0]) / 2 - p[0]) * ux + ((u[1] + w[1]) / 2 - p[1]) * uz > hq.s0
          && ((u[0] + w[0]) / 2 - p[0]) * ux + ((u[1] + w[1]) / 2 - p[1]) * uz < hq.s1;
        if (hq) {
          const corte = (t: P2[][], sc: number) => t.flatMap(([u, w]) => {
            const su = (u[0] - p[0]) * ux + (u[1] - p[1]) * uz, sw = (w[0] - p[0]) * ux + (w[1] - p[1]) * uz;
            if ((sc - su) * (sc - sw) >= 0) return [[u, w]];
            const c: P2 = [p[0] + ux * sc, p[1] + uz * sc];
            return [[u, c], [c, w]];
          });
          trozos = corte(corte(trozos, hq.s0), hq.s1);
        }
        const fuera: V3 = [uz, 0, -ux];
        const qq = anillo === ext && esquinas ? (esq(anillo, a) ? 10 : 0) + (esq(anillo, (a + 1) % anillo.length) ? 20 : 0) : 0;
        const banda = (u: P2, w: P2, yu0: number, yw0: number, yu1: number, yw1: number, c: Color, tp: number) => {
          if (yu1 <= yu0 + 1e-3 && yw1 <= yw0 + 1e-3) return;
          m.marco = tp ? { ox: p[0], oz: p[1], ux, uz, tipo: tp, L } : null;
          m.quad([u[0], yu0, u[1]], [w[0], yw0, w[1]], [w[0], Math.max(yw0, yw1), w[1]], [u[0], Math.max(yu0, yu1), u[1]], c, fuera);
        };
        const gz = (x: number, z: number) => suelo(x + uz * 0.6, z - ux * 0.6);
        for (const [u, w] of trozos) {
          const au = alto(u[0], u[1]), aw = alto(w[0], w[1]);
          let lu = base, lw = base;
          if (hm && a !== principal && !hq) { banda(u, w, lu, lw, au, aw, hm, 7); continue; }
          if (hq && enHueco(u, w)) {
            if (hq.y0 !== undefined && hq.y0 > base + 0.05) banda(u, w, base, base, hq.y0, hq.y0, cFach, tipo);
            banda(u, w, hq.y, hq.y, au, aw, cFach, tipo);
            continue;
          }
          if (hz && !medianera) {
            const zu = Math.min(gz(u[0], u[1]) + hz, au - 0.3), zw = Math.min(gz(w[0], w[1]) + hz, aw - 0.3);
            banda(u, w, lu, lw, zu, zw, cZoc, f.zc === 'piedra' ? 1 : 0);
            lu = zu; lw = zw;
          }
          if (f.m === 'x') {
            const pu = Math.min(Math.max(yPiso, lu), au), pw = Math.min(Math.max(yPiso, lw), aw);
            if (f.pb === 2) {
              banda(u, w, lu, lw, pu, pw, cFach, (f.pj ? 6 : 3) + qq);
              banda(u, w, pu, pw, au, aw, cPied, tipoPiedra);
            } else {
              banda(u, w, lu, lw, pu, pw, cPied, tipoPiedra);
              banda(u, w, pu, pw, au, aw, cFach, 3 + qq);
            }
          } else if (f.cb && (tipo === 3 || tipo === 4)) { // la planta baja pintada de otro color
            const pu = Math.min(Math.max(yPiso, lu), au), pw = Math.min(Math.max(yPiso, lw), aw);
            banda(u, w, lu, lw, pu, pw, cBaja, 3 + qq);
            banda(u, w, pu, pw, au, aw, cFach, tipo === 4 ? 4 : 3 + qq);
          } else banda(u, w, lu, lw, au, aw, cFach, tipo === 1 || tipo === 4 || tipo === 5 ? tipo : tipo + qq);
        }
        m.marco = null;
        if (!conFachada) continue;
        // Imposta: la faja que marca cada piso
        if (f.im && L > 1.5) for (let k = 1; k < Math.max(2, e.plantas ?? 1); k++) { const y = e.h1 + BAJA + (k - 1) * PLANTA; if (y < ale - 0.8) P.caja(dm, 0, L, y - 0.24, y - 0.06, 0, 0.04, f.im); }
        // Alero en las paredes bajo el faldón (paralelas a la cumbrera)
        if (Math.abs(ux * k.tx + uz * k.tz) < 0.4 && al && L > 1.5) cornisa(dm, P, ale, al, vuelo, sube / k.semi, rnd('c' + a));
      }
    }

    // Con una puerta abierta se puede entrar: suelo, paredes por dentro y techo de la planta baja
    if (abierta) interior(m, ext, abierta, e, suelo, d, segmentos);

    // Chimenea troncocónica sobre la cumbrera (casas)
    if (!nave && !ruina && (f.ch || rnd('ch') < 0.5) && (e.plantas ?? 0) >= 1) {
      const rx = -k.tz, rz = k.tx, sh = (rnd('chs') - 0.5) * 3;
      const px = cx - k.tx * dist(cx, cz) + rx * sh, pz = cz - k.tz * dist(cx, cz) + rz * sh;
      if (dentro(px, pz, e.p)) chimenea(dm, px + k.tx * 0.6, pz + k.tz * 0.6, alto(px + k.tx * 0.6, pz + k.tz * 0.6), rnd('chc') < 0.6 ? ENCALADO : SILLAR_CLARO);
    }

    // Antena de la tele y, en algunas, el tubo de chapa de la estufa
    if (!nave && !e.especial && !ruina && f.m !== 'b' && (e.plantas ?? 0) >= 1) for (const [q, prob] of [['an', (e.plantas ?? 1) > 1 ? 0.55 : 0.15], ['tu', 0.22]] as const) {
      if (rnd(q) > prob) continue;
      const lo = (rnd(q + 's') - 0.5) * 4, la = (rnd(q + 't') - 0.5) * k.semi, o = k.centro + la - (cx * k.tx + cz * k.tz);
      const px = cx + k.tx * o - k.tz * lo, pz = cz + k.tz * o + k.tx * lo;
      if (dentro(px, pz, e.p)) (q === 'an' ? antena : tuboHumos)(dm, px, alto(px, pz), pz, rnd(q + 'h'));
    }

    // Tejado con alero: la planta se ensancha `vuelo` m hacia fuera y el faldón sigue bajando un poco
    // más allá de la pared; un canto de teja alrededor hace que se lea el tejado desde la calle.
    const ancho = ensanchar(ext, vuelo);
    const contorno = ancho.map(([x, z]) => new Vector2(x, z));
    const agujeros = huecos.map((h) => h.map(([x, z]) => new Vector2(x, z)));
    const todos = [...contorno, ...agujeros.flat()];
    // despiece de la teja (o la chapa gris de las naves): u a lo largo de la cumbrera, v desde ella
    cTeja.getHSL(hsl);
    const cubierta = nave && hsl.s < 0.12 ? CHAPA : TEJA_T, lado0 = rnd('teja') * 3;
    m.aspecto = (v) => [v[2] * k.tx - v[0] * k.tz + lado0, Math.abs(dist(v[0], v[2])), cubierta, 1];
    for (const [i0, i1, i2] of ShapeUtils.triangulateShape(contorno, agujeros)) {
      const tri = [todos[i0], todos[i1], todos[i2]];
      for (const lado of [1, -1]) {
        const poli = cortar(tri, (v) => lado * dist(v.x, v.y));
        for (let n = 1; n + 1 < poli.length; n++) {
          const [a, b, c] = [poli[0], poli[n], poli[n + 1]].map((v): V3 => [v.x, alto(v.x, v.y), v.y]);
          m.tri(a, b, c, cTeja, [0, 1, 0]);
        }
      }
    }
    m.aspecto = null;
    cCanto.copy(cTeja).multiplyScalar(0.72);
    for (let a = 0; a < ancho.length; a++) {
      const p = ancho[a], q = ancho[(a + 1) % ancho.length];
      const dp = dist(p[0], p[1]), dq = dist(q[0], q[1]);
      const trozos: P2[][] = [[p, q]];
      if (dp * dq < 0) {
        const s = dp / (dp - dq);
        const c: P2 = [p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s];
        trozos.splice(0, 1, [p, c], [c, q]);
      }
      const fuera: V3 = [q[1] - p[1], 0, -(q[0] - p[0])];
      for (const [u, w] of trozos) {
        const hu = alto(u[0], u[1]), hw = alto(w[0], w[1]);
        m.quad([u[0], hu - CANTO, u[1]], [w[0], hw - CANTO, w[1]], [w[0], hw, w[1]], [u[0], hu, u[1]], cCanto, fuera);
      }
    }
  });
  return { malla: m, segmentos, detalles: [...trozos.values()] };
}

/**
 * Huecos de una pared exterior: vanos cada ~3 m alineados en vertical. En la pared principal (la de
 * la foto) van la puerta, el portón, los balcones y el mirador de la ficha; en las demás, ventanas.
 */
function fachada(m: Malla, P: Pared, c: Ctx, principal: boolean, nave: boolean, sem: string) {
  const { e, f, ale, rnd } = c, L = P.L;
  if (L < 2.2) return;
  const g = (s: number) => c.suelo(...(P.en(s, 0, 0.6).filter((_, i) => i !== 1) as [number, number]));
  const r = (k: string) => rnd(sem + k);
  const margen = Math.min(0.8, L * 0.2);
  const n = Math.max(1, Math.floor((L - 2 * margen + 0.4) / 2.8));
  const sx = (i: number) => margen + ((i + 0.5) * (L - 2 * margen)) / n;
  const plantas = Math.max(1, e.plantas ?? 1);
  const piso = (k: number) => e.h1 + BAJA + (k - 1) * PLANTA;

  if (f.pu === 'ciega') return; // pared ciega (scripts/calle.json)
  if (principal && f.h) { compuesta(m, P, c, f.h, g); return; }
  // Otras paredes con su composición (scripts/calle.json, `otras`: [{frente, h}])
  for (const o of f.otras ?? []) {
    const [x0, z0, x1, z1] = o.frente, [ex, , ez] = P.en(L, 0, 0);
    const cerca = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz) < 0.3;
    if ((cerca(P.x, P.z, x0, z0) && cerca(ex, ez, x1, z1)) || (cerca(P.x, P.z, x1, z1) && cerca(ex, ez, x0, z0))) {
      // la composición se escribe mirando la pared de frente, de izquierda a derecha
      compuesta(m, P, c, o.h, g);
      return;
    }
  }

  if (nave || f.m === 'b') {
    // Naves, almacenes, corrales y pajares: un portón y algún ventanuco alto
    if (f.po !== 'no' && (principal || (L > 7 && r('p') < 0.4)) && L > 3) {
      const i = Math.floor(r('i') * n), s = sx(i), w = Math.min(f.m === 'b' ? 3.8 : 2.6, L * 0.45);
      const h = Math.min(f.m === 'b' ? 3.6 : 2.7, ale - g(s) - 0.4);
      if (h > 1.6) porton(m, P, s, g(s), w, h, c.carp, f.po === 'metal' || f.m === 'b');
    }
    for (let i = 0; i < n; i++) {
      if (r('v' + i) < 0.55) continue;
      const s = sx(i) + 1.4, y1 = ale - 0.5;
      if (s < L - 0.6 && y1 - 0.5 > g(s) + 2) ventana(m, P, s, y1 - 0.5, y1, 0.6, c, { persiana: false, alfeizar: false });
    }
    return;
  }

  // Casas
  const puerta = f.pu === 'no' ? -1 : principal ? (n > 2 ? 1 + Math.floor(r('p') * (n - 2)) : Math.floor(r('p') * n)) : r('p') < 0.25 ? Math.floor(r('pp') * n) : -1;
  let porton_ = -1;
  if (principal && f.po && n >= 2) porton_ = (puerta + 1 + Math.floor(r('po') * (n - 1))) % n;
  // Balcones: en la principal los de la ficha (desde la puerta hacia los lados); en las demás, alguno suelto
  const orden = [...Array(n).keys()].sort((a, b) => Math.abs(a - (puerta < 0 ? (n - 1) / 2 : puerta)) - Math.abs(b - (puerta < 0 ? (n - 1) / 2 : puerta)));
  const balcones = new Set<string>();
  if (plantas >= 2) {
    let nb = principal ? (f.b ?? (r('nb') < 0.45 ? 1 + Math.floor(r('nb2') * 2) : 0)) : r('nb') < 0.12 ? 1 : 0;
    for (let k = 1; k < plantas && nb > 0; k++) for (const i of orden) { if (nb <= 0) break; balcones.add(k + ',' + i); nb--; }
  }
  const mirador = principal && f.mi && plantas >= 2 ? `${plantas >= 3 ? 2 : 1},${orden[Math.min(1, n - 1)]}` : '';
  const rejas = f.rj ? 0.8 : 0.45;

  for (let i = 0; i < n; i++) {
    const s = sx(i), gs = g(s);
    if (i === puerta) puertaCasa(m, P, s, gs, c, principal && !!f.arco);
    else if (i === porton_) porton(m, P, s, gs, Math.min(2.6, (L - 2 * margen) / n - 0.4), Math.min(2.7, ale - gs - 0.5), c.carp, f.po === 'metal');
    else if (r('b' + i) > (principal ? 0.12 : 0.4)) ventana(m, P, s, gs + 1.0, gs + 2.2, 0.8, c, { reja: r('r' + i) < rejas, persiana: true, alfeizar: true });
    // Balcón corrido: una losa de lado a lado de los balcones de la primera planta
    const corridos = principal && f.bc ? [...balcones].filter((b) => b.startsWith('1,')).map((b) => sx(+b.split(',')[1])) : [];
    for (let k = 1; k < plantas; k++) {
      const y = piso(k), key = k + ',' + i;
      if (y + 2.1 > ale - 0.2) break;
      if (key === mirador) { mirador_(m, P, s, y, c); continue; }
      if (balcones.has(key)) {
        ventana(m, P, s, y + 0.02, y + 2.1, 0.95, c, { persiana: true, alfeizar: false });
        if (!(k === 1 && corridos.length > 1)) balcon(m, P, s - 0.5, s + 0.5, y);
        continue;
      }
      // Última planta de las casas de 3: ventanucos del granero
      if (k === plantas - 1 && plantas >= 3 && r('g' + i) < 0.6) {
        ventana(m, P, s, y + 0.9, y + 1.5, 0.6, c, { persiana: r('gp') < 0.4, alfeizar: false });
        continue;
      }
      if (r('w' + k + i) < (principal ? 0.97 : 0.75)) ventana(m, P, s, y + 0.75, y + 2.05, 0.85, c, { persiana: true, alfeizar: true });
    }
    if (i === 0 && corridos.length > 1) balcon(m, P, Math.min(...corridos) - 0.5, Math.max(...corridos) + 0.5, piso(1));
  }
}

/**
 * Pared fotografiada: los huecos de la composición anotada a mano (`h`): plantas de abajo arriba
 * separadas por '/', y en cada una los huecos de izquierda a derecha tal como se ven en la foto
 * (P puerta, A portal en arco, G portón, O portón abierto, D puerta de casa abierta, V ventana, R ventana con reja, B balcón, M mirador,
 * b hueco hasta el suelo con barandilla enrasada, v ventanuco, _ tramo ciego). Mirando la pared desde fuera, s crece hacia la izquierda, así que
 * el primer hueco de la foto va en el extremo de s alto.
 */
function compuesta(m: Malla, P: Pared, c: Ctx, h: string, g: (s: number) => number) {
  const { e, f, ale } = c, L = P.L;
  const filas = h.split('/').map((fila) => fila.trim().split(/\s+/));
  const margen = Math.min(0.6, L * 0.12);
  const yB = e.h1 + BAJA;
  // Altura de cada piso: la normal si caben todos bajo el alero; si no, se aprietan un poco
  const libre = ale - 0.25 - yB;
  const hp = filas.length > 1 ? Math.min(PLANTA, libre / (filas.length - 1)) : PLANTA;
  const caben = hp >= 1.5 ? filas.length : 1 + Math.max(0, Math.floor(libre / 1.5));
  const hq = filas.length > 1 && caben > 1 ? Math.min(PLANTA, libre / (caben - 1)) : PLANTA, fk = hq / PLANTA;
  const corrido = !!f.bc;
  filas.forEach((escrita, k) => {
    // letra, y si se sabe: @ posición (0–100 % de la pared, de izquierda a derecha), : ancho (m) y - unido al siguiente
    const vanos = escrita.map((t) => /^([A-Za-z_])(?:@([\d.]+))?(?::([\d.]+))?(-)?$/.exec(t) ?? ['_', '_']);
    const fila = vanos.map((v) => v[1]), medida = (i: number, w: number) => (vanos[i][3] ? Number(vanos[i][3]) : w);
    const n = fila.length, hueco = (L - 2 * margen) / n;
    const sx = (i: number) => (vanos[i][2] ? L * (1 - Number(vanos[i][2]) / 100) : L - margen - (i + 0.5) * hueco);
    if (k >= caben) {
      // No cabe el piso: si son ventanucos, van justo bajo el alero, encima de lo de la planta baja
      if (k === filas.length - 1 && fila.every((t) => t === 'v' || t === '_'))
        fila.forEach((t, i) => { const s = sx(i); if (t === 'v' && ale - 0.9 > g(s) + 2.9) ventana(m, P, s, ale - 1.0, ale - 0.45, medida(i, 0.55), c, { persiana: false, alfeizar: false }); });
      return;
    }
    const balcones: number[] = [];
    let unido: number | null = null; // extremo del balcón corrido que viene de la izquierda
    fila.forEach((t, i) => {
      const s = sx(i), w = Math.max(0.5, hueco - 0.3);
      if (k === 0) {
        const gs = g(s);
        if (t === 'O') puertaAbierta(m, P, s, gs, Math.min(2.4, hueco - 0.3), Math.min(2.5, ale - gs - 0.5), c);
        else if (t === 'D') puertaEntornada(m, P, s, gs, Math.min(1.05, hueco - 0.3), Math.min(2.2, ale - gs - 0.5), c);
        else if (t === 'P') puertaCasa(m, P, s, gs, c, false, 2.5, medida(i, 1.1));
        else if (t === 'A') puertaCasa(m, P, s, gs, c, true, medida(i, Math.min(2.5, hueco - 0.2)));
        else if (t === 'G') porton(m, P, s, gs, medida(i, Math.min(f.gw ?? (f.m === 'b' ? 3.6 : 2.6), w)), Math.min(f.gh ?? (f.m === 'b' ? 3.6 : 2.7), ale - gs - 0.5), c.porton, f.po === 'metal' || f.m === 'b');
        else if (t === 'V' || t === 'R' || t === 'B') ventana(m, P, s, gs + 1.0, gs + 2.2, medida(i, Math.min(0.85, w)), c, { reja: t === 'R' || (!!f.rj && hueco < 2), persiana: true, alfeizar: true });
        else if (t === 'v') ventana(m, P, s, gs + 1.7, gs + 2.3, medida(i, Math.min(0.55, w)), c, { persiana: false, alfeizar: false });
        else if (t === 'M') mirador_(m, P, s, gs + 0.6, c);
        return;
      }
      const y = yB + (k - 1) * hq;
      if (t === 'T' && hq >= 2.3) galeria(m, P, y, hq, c);
      else if (t === 'B' && hq >= 2.3) {
        const bw = medida(i, Math.min(0.95, w));
        ventana(m, P, s, y + 0.02, y + 2.1 * fk, bw, c, { persiana: true, alfeizar: false });
        if (corrido && k === 1) balcones.push(s);
        else if (vanos[i][4]) unido ??= s + bw / 2;
        else { balcon(m, P, s - bw / 2 - 0.05, unido ?? s + bw / 2 + 0.05, y); unido = null; }
      } else if (t === 'b' && hq >= 2.3) { // hueco hasta el suelo con la barandilla enrasada, sin losa
        const bw = medida(i, Math.min(0.95, w));
        ventana(m, P, s, y + 0.1, y + 2.1 * fk, bw, c, { persiana: true, alfeizar: true });
        antepecho(m, P, s, bw, y + 0.1);
      } else if (t === 'M' && hq >= 2.3) mirador_(m, P, s, y, c);
      else if (t === 'v') ventana(m, P, s, y + 0.9 * fk, y + 1.5 * fk, medida(i, Math.min(0.6, w)), c, { persiana: false, alfeizar: false });
      else if (t !== '_') ventana(m, P, s, y + 0.75 * fk, y + 2.05 * fk, medida(i, Math.min(0.85, w)), c, { reja: t === 'R', persiana: true, alfeizar: true });
    });
    if (balcones.length === 1) balcon(m, P, balcones[0] - 0.5, balcones[0] + 0.5, yB);
    else if (balcones.length > 1) balcon(m, P, Math.min(...balcones) - 0.5, Math.max(...balcones) + 0.5, yB);
  });
}

type Opciones = { reja?: boolean; persiana?: boolean; alfeizar?: boolean };

/** Ventana: recercado (si lo tiene la ficha), marco y cristal, persiana enrollada, alféizar y reja. */
function ventana(m: Malla, P: Pared, s: number, y0: number, y1: number, w: number, c: Ctx, o: Opciones) {
  ocupa(s - w / 2 - 0.12, s + w / 2 + 0.12, y0 - 0.1, y1 + 0.12);
  if (y1 > c.ale - 0.25) { const d = y1 - (c.ale - 0.25); y0 -= d; y1 -= d; }
  if (y1 - y0 < 0.4 || s - w / 2 < 0.25 || s + w / 2 > P.L - 0.25) return;
  const a = s - w / 2, b = s + w / 2;
  if (c.f.rc) P.plano(m, a - 0.15, b + 0.15, y0 - 0.15, y1 + 0.15, 0.03, c.f.rc === 'piedra' ? SILLAR_CLARO : c.f.rc);
  else if (c.piedra) P.caja(m, a - 0.18, b + 0.18, y1, y1 + 0.24, 0, 0.035, SILLAR_CLARO); // dintel
  P.plano(m, a, b, y0, y1, 0.05, c.carp);
  P.plano(m, a + 0.07, b - 0.07, y0 + 0.07, y1 - 0.07, 0.06, CRISTAL);
  if (w > 0.7) P.plano(m, s - 0.025, s + 0.025, y0 + 0.07, y1 - 0.07, 0.065, c.carp); // las dos hojas
  if (o.persiana) {
    // unas echadas del todo, otras a medias; de listones, con las rayas marcadas
    const t = c.rnd('ps' + s.toFixed(1) + y0.toFixed(1)), h = (y1 - y0 - 0.1) * (t > 0.75 ? 1 : 0.15 + t * 0.8);
    const per = c.f.pr ? new Color(c.f.pr) : c.carp, raya = per.clone().multiplyScalar(0.72);
    P.plano(m, a + 0.05, b - 0.05, y1 - 0.05 - h, y1 - 0.05, 0.07, per);
    for (let yy = y1 - 0.2; yy > y1 - h; yy -= 0.16) P.plano(m, a + 0.05, b - 0.05, yy, yy + 0.02, 0.074, raya);
  }
  // la sombra del hueco, que está metido en el muro
  P.plano(m, a, b, y1 - 0.07, y1, 0.078, SOMBRA);
  P.plano(m, b - 0.05, b, y0, y1 - 0.07, 0.078, SOMBRA);
  if (o.alfeizar) P.caja(m, a - 0.08, b + 0.08, y0 - 0.07, y0, 0, 0.11, c.alfeizar);
  if (o.reja) {
    const d = 0.13;
    for (let x = a + 0.06; x < b - 0.03; x += 0.12) P.plano(m, x - 0.012, x + 0.012, y0 - 0.06, y1 + 0.06, d, FORJA);
    for (const y of [y0 - 0.02, y1 + 0.02, (y0 + y1) / 2]) P.plano(m, a - 0.03, b + 0.03, y - 0.015, y + 0.015, d, FORJA);
    for (const x of [a - 0.03, b + 0.03]) for (const y of [y0 - 0.02, y1 + 0.02]) P.lamina(m, x, y - 0.015, y + 0.015, 0, d, FORJA);
  }
}

/** Puerta de la casa, con jambas de sillar en las de piedra; o portal de medio punto con dovelas. */
function puertaCasa(m: Malla, P: Pared, s: number, g: number, c: Ctx, arco: boolean, ancho = 2.5, w = 1.1) {
  ocupa(s - (arco ? ancho : w) / 2 - 0.15, s + (arco ? ancho : w) / 2 + 0.15, g, g + (arco ? 3.5 : 2.5)); PUERTAS.push({ s, w: arco ? ancho * 0.9 : w, g });
  const oscuro = c.puerta.clone().multiplyScalar(0.7);
  if (arco) {
    // Portal de medio punto: el grande de las casonas mide 2,5 m con las dovelas; si el hueco es menor, se encoge
    const k = Math.max(0.68, Math.min(1, ancho / 2.5));
    P.arco(m, s, 2.5 * k, g, g + 3.45 * (0.3 + 0.7 * k), 0.03, SILLAR_CLARO);
    P.arco(m, s, 1.7 * k, g, g + 3.0 * (0.3 + 0.7 * k), 0.05, c.puerta);
    P.plano(m, s - 0.015, s + 0.015, g + 0.05, g + 2.9 * (0.3 + 0.7 * k), 0.06, oscuro);
    return;
  }
  const h = 2.3;
  // Tiestos junto a la puerta (casi todas las casas habitadas tienen alguno)
  const k = c.rnd('ti' + s.toFixed(1));
  if (k < 0.4 && c.f.e !== 'mal') for (const lado of k < 0.15 ? [-1, 1] : [k < 0.27 ? -1 : 1]) {
    const x = s + lado * (w / 2 + 0.45);
    if (x < 0.4 || x > P.L - 0.4) continue;
    const [tx, , tz] = P.en(x, 0, 0.3);
    tiesto(m, tx, g - 0.04, tz, 0.18, 0.36, k < 0.2 ? '#a95f3d' : '#9a5a40');
    ramo(m, tx, g + 0.3, tz, 0.26 + k * 0.3, k < 0.2 ? VERDE_TIESTO : '#4d7237', k < 0.1 ? ['#e8c43a', '#f0dc7a'] : k < 0.3 ? GERANIOS : [], 7);
  }
  if (c.piedra || c.f.rc) P.plano(m, s - w / 2 - 0.2, s + w / 2 + 0.2, g, g + h + 0.24, 0.03, c.f.rc && c.f.rc !== 'piedra' ? c.f.rc : SILLAR_CLARO);
  P.plano(m, s - w / 2, s + w / 2, g, g + h, 0.05, c.puerta);
  P.plano(m, s - w / 2 + 0.1, s + w / 2 - 0.1, g + h * 0.62, g + h - 0.12, 0.06, oscuro); // cuarterón
  P.caja(m, s - w / 2 - 0.12, s + w / 2 + 0.12, g - 0.15, g + 0.12, 0, 0.32, SILLAR_CLARO); // escalón
}



/** Portón de madera (tablas) o de chapa (nervios), con su dintel. */
function porton(m: Malla, P: Pared, s: number, g: number, w: number, h: number, c: Color, metal: boolean) {
  if (s - w / 2 < 0.2 || s + w / 2 > P.L - 0.2 || h < 1.5) return;
  ocupa(s - w / 2 - 0.1, s + w / 2 + 0.1, g, g + h + 0.15);
  const col = metal ? c : c.clone().lerp(new Color('#5b3f2a'), 0.3), oscuro = col.clone().multiplyScalar(0.72);
  P.plano(m, s - w / 2 - 0.12, s + w / 2 + 0.12, g, g + h + 0.18, 0.03, metal ? '#8a8a86' : MADERA);
  P.plano(m, s - w / 2, s + w / 2, g, g + h, 0.05, col);
  if (metal) for (let y = g + 0.3; y < g + h - 0.1; y += 0.32) P.plano(m, s - w / 2, s + w / 2, y, y + 0.04, 0.06, oscuro);
  else for (let x = s - w / 2 + 0.2; x < s + w / 2 - 0.1; x += 0.2) P.plano(m, x - 0.012, x + 0.012, g, g + h, 0.06, oscuro);
  P.plano(m, s - 0.02, s + 0.02, g, g + h, 0.065, oscuro);
}

/** Puerta de casa abierta (`D`): una hoja de madera abierta hacia dentro, jambas de sillar y dintel de madera. */
function puertaEntornada(m: Malla, P: Pared, s: number, g: number, w: number, h: number, c: Ctx) {
  if (s - w / 2 < 0.3 || s + w / 2 > P.L - 0.3 || h < 1.9) return;
  const s0 = s - w / 2, s1 = s + w / 2, G = 0.35, hoja = '#6b4f38';
  c.hueco = { s0, s1, y: g + h };
  ocupa(s0 - 0.3, s1 + 0.3, g, g + h + 0.2);
  for (const [a, b] of [[s0 - 0.22, s0], [s1, s1 + 0.22]]) P.caja(m, a, b, g - 0.05, g + h, -G, 0.05, SILLAR_CLARO); // jambas
  P.caja(m, s0 - 0.3, s1 + 0.3, g + h, g + h + 0.22, -G, 0.08, '#5e4330'); // dintel de madera
  P.caja(m, s0 - 0.1, s1 + 0.1, g - 0.05, g + 0.04, -G, 0.12, SILLAR_CLARO); // umbral
  // la hoja, abierta contra la jamba por dentro, con sus cuarterones
  P.caja(m, s1 - 0.05, s1, g + 0.04, g + h - 0.03, -G - w + 0.05, -G, hoja);
  P.plano(m, s1 - 0.05, s1, g + 0.04, g + h - 0.03, -G - w + 0.05, hoja); // el canto de la hoja
  for (const [y0, y1] of [[0.25, 0.95], [1.15, h - 0.25]]) P.caja(m, s1 - 0.07, s1 - 0.05, g + y0, g + y1, -G - w + 0.2, -G - 0.15, '#57402d');
  cercoDentro(m, P, s0, s1, g, g + h, G, '#5e4330');
}


/** Portón de dos hojas abierto hacia dentro (`O`): marco de piedra y el hueco libre para entrar. */
function puertaAbierta(m: Malla, P: Pared, s: number, g: number, w: number, h: number, c: Ctx) {
  if (s - w / 2 < 0.4 || s + w / 2 > P.L - 0.4 || h < 1.9) return;
  const s0 = s - w / 2, s1 = s + w / 2, G = 0.35, col = c.carp.clone().lerp(new Color('#5b3f2a'), 0.3);
  c.hueco = { s0, s1, y: g + h };
  ocupa(s0 - 0.2, s1 + 0.2, g, g + h + 0.2);
  P.caja(m, s0 - 0.18, s0, g, g + h + 0.2, -G, 0.06, SILLAR_CLARO);
  P.caja(m, s1, s1 + 0.18, g, g + h + 0.2, -G, 0.06, SILLAR_CLARO);
  P.caja(m, s0 - 0.18, s1 + 0.18, g + h, g + h + 0.25, -G, 0.06, SILLAR_CLARO);
  P.caja(m, s0, s1, g + h - 0.02, g + h, -G, 0, SILLAR_CLARO, true);
  // las hojas, abiertas contra el muro por dentro
  P.caja(m, s0, s0 + 0.06, g, g + h - 0.05, -G - w / 2, -G, col);
  P.caja(m, s1 - 0.06, s1, g, g + h - 0.05, -G - w / 2, -G, col);
  for (const a of [s0, s1 - 0.06]) P.plano(m, a, a + 0.06, g, g + h - 0.05, -G - w / 2, col); // cantos
  cercoDentro(m, P, s0, s1, g, g + h, G, '#a8987c');
}

/** Cerco de la puerta por dentro: tapa el canto de las jambas, que asomaba como un hilo por la pared. */
function cercoDentro(m: Malla, P: Pared, s0: number, s1: number, y0: number, y1: number, G: number, c: string) {
  const t = 0.24, dd = -G - 0.02;
  P.plano(m, s0 - t, s0, y0 - 0.2, y1 + t, dd, c);
  P.plano(m, s1, s1 + t, y0 - 0.2, y1 + t, dd, c);
  P.plano(m, s0, s1, y1, y1 + t, dd, c);
}







function interior(m: Malla, ext: P2[], ab: { a: number; s0: number; s1: number; y: number; y0?: number }, e: Edificio, suelo: (x: number, z: number) => number, d?: Datos, segs: Segmento[] = []) {
  const G = 0.35;
  const ins = ensanchar(ext, -G);
  const pa = ext[ab.a], qa = ext[(ab.a + 1) % ext.length], La = Math.hypot(qa[0] - pa[0], qa[1] - pa[1]);
  const fm = (ab.s0 + ab.s1) / 2 / La, niv = nivelSala([pa[0] + (qa[0] - pa[0]) * fm, pa[1] + (qa[1] - pa[1]) * fm], suelo, d), gp = niv.gp;
  const y0 = niv.y0, y1 = Math.max(y0 + 2.8, e.h1 + BAJA - 0.1);
  {
    const P = (sv: number): P2 => [pa[0] + ((qa[0] - pa[0]) * sv) / La, pa[1] + ((qa[1] - pa[1]) * sv) / La];
    abrirSala(d, segs, ins, y0, { u: P(ab.s0), w: P(ab.s1), g: gp }, suelo);
    umbral(m, P(ab.s0), P(ab.s1), ins, y0, gp);
  }
  const PARED = '#e8e1d2', SUELO = '#9c8a74', TECHO = '#d9d1c1', VIGA = '#6b4a32', RODAPIE = '#8a7d6c';
  for (let a = 0; a < ins.length; a++) {
    const p = ins[a], q = ins[(a + 1) % ins.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (L < 1e-3) continue;
    const ux = (q[0] - p[0]) / L, uz = (q[1] - p[1]) / L, dentro_: V3 = [-uz, 0, ux];
    const enPared: Malla['aspecto'] = (q) => [(q[0] - p[0]) * ux + (q[2] - p[1]) * uz, q[1] - y0, 0, L];
    const revoco: Malla['aspecto'] = (q) => { const r = enPared(q); return [r[0], r[1], 3, L]; };
    // rodapié, un dedo por delante de la pared (a ras de ella parpadeaba)
    const rodapie = (sa: number, sb: number) => {
      if (sb <= sa) return;
      const at = (sv: number, y: number): V3 => [p[0] + ux * sv - uz * 0.025, y, p[1] + uz * sv + ux * 0.025];
      m.quad(at(sa, y0 - 0.1), at(sb, y0 - 0.1), at(sb, y0 + 0.12), at(sa, y0 + 0.12), RODAPIE, dentro_);
      m.quad(at(sa, y0 + 0.12), at(sb, y0 + 0.12), [p[0] + ux * sb, y0 + 0.12, p[1] + uz * sb], [p[0] + ux * sa, y0 + 0.12, p[1] + uz * sa], RODAPIE, [0, 1, 0]);
    };
    const tramo = (sa: number, sb: number, ya: number) => {
      m.aspecto = revoco;
      m.quad([p[0] + ux * sb, ya, p[1] + uz * sb], [p[0] + ux * sa, ya, p[1] + uz * sa],
        [p[0] + ux * sa, y1, p[1] + uz * sa], [p[0] + ux * sb, y1, p[1] + uz * sb], PARED, dentro_);
      m.aspecto = null;
    };
    if (a === ab.a) {
      const f = L / La, en = (sv: number) => sv * f; // el contorno de dentro es algo más corto
      const h0 = en(ab.s0), h1 = en(ab.s1);
      tramo(0, h0, y0 - 0.1); tramo(h1, L, y0 - 0.1); tramo(h0, h1, ab.y);
      rodapie(0, h0); rodapie(h1, L);
      continue;
    }
    tramo(0, L, y0 - 0.1);
    rodapie(0, L);
  }
  const v = ins.map(([x, z]) => new Vector2(x, z)), wx = (qa[0] - pa[0]) / La, wz = (qa[1] - pa[1]) / La;
  const enPlanta = (tipo: number): Malla['aspecto'] => (q) => [(q[0] - pa[0]) * -wz + (q[2] - pa[1]) * wx, (q[0] - pa[0]) * wx + (q[2] - pa[1]) * wz, tipo, 99];
  for (const [i, j, k] of ShapeUtils.triangulateShape(v, [])) {
    const A = ins[i], B = ins[j], C = ins[k];
    m.aspecto = enPlanta(HORMIGON);
    m.tri([A[0], y0, A[1]], [B[0], y0, B[1]], [C[0], y0, C[1]], SUELO, [0, 1, 0]);
    m.aspecto = null;
    m.tri([A[0], y1, A[1]], [B[0], y1, B[1]], [C[0], y1, C[1]], TECHO, [0, -1, 0]);
  }
  m.aspecto = null;
  // vigas de madera a lo ancho
  const [p0, p1] = [ext[ab.a], ext[(ab.a + 1) % ext.length]], ux = (p1[0] - p0[0]) / La, uz = (p1[1] - p0[1]) / La;
  const xs = ins.map(([x, z]) => (x - p0[0]) * ux + (z - p0[1]) * uz), ts = ins.map(([x, z]) => -((x - p0[0]) * uz - (z - p0[1]) * ux));
  const smin = Math.min(...xs), smax = Math.max(...xs), tmax = Math.max(...ts);
  for (let sv = smin + 1.2; sv < smax - 0.6; sv += 1.6) {
    const l = tmax;
    const cx = p0[0] + ux * sv - uz * (l / 2), cz = p0[1] + uz * sv + ux * (l / 2);
    const vx = -uz, vz = ux, b = 0.09;
    for (const [nx, nz, d0] of [[ux, uz, b], [-ux, -uz, -b]] as const) {
      const ax = cx + ux * d0 - vx * l / 2, az = cz + uz * d0 - vz * l / 2, bx = cx + ux * d0 + vx * l / 2, bz = cz + uz * d0 + vz * l / 2;
      m.quad([ax, y1 - 0.2, az], [bx, y1 - 0.2, bz], [bx, y1, bz], [ax, y1, az], VIGA, [nx, 0, nz]);
    }
    m.quad([cx - ux * b - vx * l / 2, y1 - 0.2, cz - uz * b - vz * l / 2], [cx + ux * b - vx * l / 2, y1 - 0.2, cz + uz * b - vz * l / 2],
      [cx + ux * b + vx * l / 2, y1 - 0.2, cz + uz * b + vz * l / 2], [cx - ux * b + vx * l / 2, y1 - 0.2, cz - uz * b + vz * l / 2], VIGA, [0, -1, 0]);
  }
}

/** Losa del umbral, del grueso del muro, al nivel del suelo de dentro. */
function umbral(m: Malla, u: P2, w: P2, ins: P2[], y0: number, gp: number) {
  const L = Math.hypot(w[0] - u[0], w[1] - u[1]), ux = (w[0] - u[0]) / L, uz = (w[1] - u[1]) / L;
  const cx = ins.reduce((t, q) => t + q[0], 0) / ins.length, cz = ins.reduce((t, q) => t + q[1], 0) / ins.length;
  let nx = -uz, nz = ux;
  if ((cx - u[0]) * nx + (cz - u[1]) * nz < 0) { nx = -nx; nz = -nz; }
  const at = (q: P2, t: number, y: number): V3 => [q[0] + nx * t, y, q[1] + nz * t], T0 = -0.08, T1 = 0.4, y = y0 + 0.004;
  m.quad(at(u, T0, y), at(w, T0, y), at(w, T1, y), at(u, T1, y), '#b9ab92', [0, 1, 0]);
  m.quad(at(u, T0, Math.min(gp, y0) - 0.4), at(w, T0, Math.min(gp, y0) - 0.4), at(w, T0, y), at(u, T0, y), '#a99b83', [-nx, 0, -nz]);
}


/** Balcón: losa con ménsulas y barandilla de forja en tres lados. */
function balcon(m: Malla, P: Pared, s0: number, s1: number, y: number) {
  const v = 0.5, a = Math.max(0.1, s0 - 0.25), b = Math.min(P.L - 0.1, s1 + 0.25);
  P.caja(m, a, b, y - 0.13, y, 0, v, LOSA);
  ocupa(a, b, y - 0.15, y + 1.05);
  for (const x of [a + 0.15, b - 0.15]) P.caja(m, x - 0.06, x + 0.06, y - 0.4, y - 0.13, 0, v * 0.7, LOSA, false);
  const ba = a + 0.03, bb = b - 0.03, d = v - 0.03, H = 1.0;
  for (const yy of [y + 0.08, y + H]) {
    P.caja(m, ba, bb, yy - 0.04, yy, d - 0.03, d, FORJA, false);
    for (const x of [ba, bb]) P.caja(m, x - 0.015, x + 0.015, yy - 0.04, yy, 0, d, FORJA, false);
  }
  for (let x = ba; x <= bb + 1e-3; x += 0.11) P.plano(m, x - 0.01, x + 0.01, y, y + H, d - 0.015, FORJA);
  for (const x of [ba, bb]) for (let dd = 0.1; dd < d; dd += 0.11) P.lamina(m, x, y, y + H, dd - 0.01, dd + 0.01, FORJA);
  // Macetas (en muchos balcones del pueblo): tiesto de barro con geranios
  const k = azar(P.x * 13 + P.z * 7 + s0 * 3 + y);
  if (k < 0.55) {
    const n = 1 + Math.floor(k * 5);
    for (let i = 0; i < n; i++) {
      const x = ba + 0.25 + ((i + 0.5) * (bb - ba - 0.5)) / n;
      const [tx, , tz] = P.en(x, 0, 0.27);
      tiesto(m, tx, y, tz, 0.115, 0.2, '#a95f3d', 6);
      ramo(m, tx, y + 0.18, tz, 0.19, VERDE_TIESTO, azar(x + y) < 0.65 ? GERANIOS : [], 5);
    }
  }
}

/** Barandilla enrasada con el muro, delante de un hueco que llega al suelo. */
function antepecho(m: Malla, P: Pared, s: number, w: number, y: number) {
  const a = s - w / 2 - 0.04, b = s + w / 2 + 0.04, H = 0.95;
  if (a < 0.15 || b > P.L - 0.15) return;
  for (const yy of [y + 0.06, y + H]) P.caja(m, a, b, yy - 0.035, yy, 0.08, 0.13, FORJA, false);
  for (let x = a + 0.02; x <= b; x += 0.11) P.plano(m, x - 0.01, x + 0.01, y, y + H, 0.11, FORJA);
}

/** Galería (`T`): balcón volado de lado a lado sobre viguetas de madera, con su puerta y su ventana. */
function galeria(m: Malla, P: Pared, y: number, hq: number, c: Ctx) {
  const v = 0.95, a = 0.05, b = P.L - 0.05, d = v - 0.05, H = 1.0, viga = '#5a3322';
  ocupa(0, P.L, y - 0.3, y + 2.3);
  P.caja(m, a, b, y - 0.1, y, 0, v, '#8a7f72');
  for (let x = a + 0.1; x < b; x += 0.55) P.caja(m, x - 0.06, x + 0.06, y - 0.27, y - 0.1, 0, v - 0.06, viga);
  P.caja(m, a, b, y - 0.14, y + 0.02, v - 0.06, v + 0.02, viga);
  for (const yy of [y + 0.1, y + H]) {
    P.caja(m, a, b, yy - 0.04, yy, d - 0.03, d, FORJA, false);
    for (const x of [a + 0.02, b - 0.02]) P.caja(m, x - 0.015, x + 0.015, yy - 0.04, yy, 0, d, FORJA, false);
  }
  for (let x = a; x <= b; x += 0.12) P.plano(m, x - 0.01, x + 0.01, y, y + H, d - 0.015, FORJA);
  for (const x of [a + 0.02, b - 0.02]) for (let dd = 0.1; dd < d; dd += 0.12) P.lamina(m, x, y, y + H, dd - 0.01, dd + 0.01, FORJA);
  const alto = Math.min(2.05, hq - 0.35);
  P.plano(m, P.L * 0.62 - 0.45, P.L * 0.62 + 0.45, y, y + alto, 0.05, viga);
  ventana(m, P, P.L * 0.32, y + 0.85, y + alto, 0.9, c, { persiana: false, alfeizar: true });
}

/** Mirador acristalado sobre una losa. */
function mirador_(m: Malla, P: Pared, s: number, y: number, c: Ctx) {
  const w = 1.8, d = 0.6, h = 2.25;
  if (s - w / 2 < 0.2 || s + w / 2 > P.L - 0.2) return;
  ocupa(s - w / 2 - 0.1, s + w / 2 + 0.1, y - 0.2, y + h + 0.15);
  P.caja(m, s - w / 2 - 0.1, s + w / 2 + 0.1, y - 0.2, y, 0, d + 0.1, LOSA);
  P.caja(m, s - w / 2, s + w / 2, y, y + h, 0, d, c.f.mp ? SILLAR_CLARO : ENCALADO, false);
  for (let i = 0; i < 3; i++) {
    const a = s - w / 2 + 0.08 + (i * (w - 0.16)) / 3, b = a + (w - 0.16) / 3 - 0.06;
    if (c.f.mp) P.plano(m, a - 0.04, b + 0.04, y + 0.81, y + h - 0.08, d + 0.005, c.carp); // marco de madera
    P.plano(m, a, b, y + 0.85, y + h - 0.12, d + 0.01, CRISTAL);
  }
  P.caja(m, s - w / 2 - 0.08, s + w / 2 + 0.08, y + h, y + h + 0.14, 0, d + 0.1, c.carp);
}

/** Alero de una pared bajo el faldón: canecillos de madera, hiladas de ladrillo voladas o moldura blanca. */
function cornisa(m: Malla, P: Pared, ale: number, tipo: string, vuelo: number, pendiente: number, t: number) {
  const L = P.L;
  if (tipo === 'madera') {
    const y = ale - pendiente * vuelo - 0.03;
    P.caja(m, 0, L, y - 0.035, y, 0, vuelo - 0.02, MADERA, true);
    for (let x = 0.3; x < L - 0.1; x += 0.55) P.caja(m, x - 0.055, x + 0.055, y - 0.2, y - 0.035, 0, vuelo - 0.08, MADERA, true);
  } else if (tipo === 'ladrillo') {
    const col = t < 0.3 ? ENCALADO : LADRILLO;
    for (let i = 0; i < 3; i++) P.caja(m, 0, L, ale - 0.42 + i * 0.13, ale - 0.3 + i * 0.13, 0, 0.06 * (i + 1), col, true);
    if (t > 0.5) for (let x = 0.12; x < L - 0.1; x += 0.24) P.caja(m, x - 0.06, x + 0.06, ale - 0.55, ale - 0.42, 0, 0.09, col, true); // dientes
  } else {
    P.caja(m, 0, L, ale - 0.32, ale - 0.04, 0, 0.26, ENCALADO, true);
  }
}

/** Chimenea troncocónica: peana cuadrada, tronco octogonal que se estrecha y sombrerete. */
function chimenea(m: Malla, x: number, z: number, y: number, col: string) {
  const anillo = (r0: number, r1: number, y0: number, y1: number, n: number, a0: number, c: string) => {
    for (let k = 0; k < n; k++) {
      const a = a0 + (2 * Math.PI * k) / n, b = a0 + (2 * Math.PI * (k + 1)) / n, am = (a + b) / 2;
      m.quad([x + Math.cos(a) * r0, y0, z + Math.sin(a) * r0], [x + Math.cos(b) * r0, y0, z + Math.sin(b) * r0],
        [x + Math.cos(b) * r1, y1, z + Math.sin(b) * r1], [x + Math.cos(a) * r1, y1, z + Math.sin(a) * r1], c, [Math.cos(am), 0, Math.sin(am)]);
    }
  };
  anillo(0.55, 0.55, y - 0.6, y + 0.45, 4, Math.PI / 4, col);
  anillo(0.55, 0.38, y + 0.45, y + 0.55, 4, Math.PI / 4, col);
  anillo(0.36, 0.2, y + 0.55, y + 1.6, 8, 0, col);
  anillo(0.3, 0.3, y + 1.6, y + 1.72, 6, 0, '#6e6a64');
  for (let k = 0; k < 6; k++) {
    const a = (2 * Math.PI * k) / 6, b = (2 * Math.PI * (k + 1)) / 6;
    m.tri([x, y + 1.85, z], [x + Math.cos(a) * 0.3, y + 1.72, z + Math.sin(a) * 0.3], [x + Math.cos(b) * 0.3, y + 1.72, z + Math.sin(b) * 0.3], '#6e6a64', [0, 1, 0]);
  }
}


/** Desplaza el contorno `d` m hacia fuera (inglete limitado para que las esquinas agudas no pinchen). */
function ensanchar(r: [number, number][], d: number): [number, number][] {
  return r.map((p, k) => {
    const a = r[(k + r.length - 1) % r.length], b = r[(k + 1) % r.length];
    const n1 = normal(a, p), n2 = normal(p, b);
    let nx = n1[0] + n2[0], nz = n1[1] + n2[1];
    const l = Math.hypot(nx, nz);
    if (l < 1e-6) return [p[0] + n1[0] * d, p[1] + n1[1] * d];
    nx /= l; nz /= l;
    const cos = nx * n1[0] + nz * n1[1];
    const f = Math.min(2, 1 / Math.max(cos, 0.3));
    return [p[0] + nx * d * f, p[1] + nz * d * f];
  });
}
/** Normal hacia fuera del lado a→b (contorno con área positiva en x, z). */
function normal(a: [number, number], b: [number, number]): [number, number] {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
  return [dz / l, -dx / l];
}

function pares(p: number[]): P2[] {
  const r: [number, number][] = [];
  for (let k = 0; k < p.length; k += 2) r.push([p[k], p[k + 1]]);
  return r;
}

/** Parte del polígono donde f ≥ 0 (Sutherland–Hodgman con un solo plano). */
function cortar(poli: Vector2[], f: (v: Vector2) => number): Vector2[] {
  const r: Vector2[] = [];
  for (let k = 0; k < poli.length; k++) {
    const a = poli[k], b = poli[(k + 1) % poli.length];
    const fa = f(a), fb = f(b);
    if (fa >= 0) r.push(a);
    if ((fa >= 0) !== (fb >= 0)) r.push(a.clone().lerp(b, fa / (fa - fb)));
  }
  return r;
}
