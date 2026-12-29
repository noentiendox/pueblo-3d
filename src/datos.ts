/**
 * Carga de public/data (ver README, «Formato de public/data») y altura del suelo.
 * Ejes Three.js: x este, y altura, z sur; origen en el centro de la zona (config.json).
 */
export type Edificio = {
  id: string; p: number[]; huecos?: number[][]; plantas: number | null; sotanos?: number;
  h0: number; h1: number; color: string | null; uso?: string; estado?: string; ano?: number;
  fuente?: string; especial?: string; fachada?: Fachada;
};
/**
 * Fachada anotada a mano o por la IA (scripts/fachadas.json + build.py). m: material (s sillar,
 * m mampostería, r revoco, l ladrillo, b bloque, x piedra y revoco); c: color del muro; k: color de
 * la carpintería; b: balcones; arco: portal de medio punto; z/zc: zócalo y su color ('piedra');
 * pb: en las mixtas, 1 = baja de piedra y pisos revocados, 2 = al revés; rc: recercados ('piedra' o
 * color); q: esquinas de sillar; al: alero (madera, ladrillo, blanco); bc: balcón corrido;
 * mi: mirador; ch: chimenea; rj: rejas; po: portón (madera, metal); te: terraza;
 * frente: la pared que sale en la foto [x0, z0, x1, z1]; h: composición de huecos de esa pared (ver AGENTS.md).
 */
export type Fachada = {
  m: string; c: string; k: string; b?: number; arco?: number; z?: number; e?: string; frente?: number[]; h?: string;
  zc?: string; hm?: string; pb?: number; pj?: number; rc?: string; q?: number; al?: string; bc?: number; mi?: number; ch?: number;
  rj?: number; po?: string; /** 'no': fachada ciega, sin puerta (scripts/calle.json) */ pu?: string; te?: number; mp?: number;
  /** ancho y alto del portón (G) cuando es más grande que el de una casa (naves, cocheras) */ gw?: number; gh?: number;
  /** color de las persianas, de la faja entre pisos y de la planta baja, si son distintos */ pr?: string; im?: string; cb?: string;
  /** color de la puerta y del portón, si no son como las ventanas */ kp?: string; kg?: string;
  /** composición de otras paredes que no son la principal */ otras?: { frente: number[]; h: string }[];
};
export type Calle = { id: number; tipo: string; nombre?: string; ancho: number; firme?: string; p: number[] };
export type Zona = { id?: number; tipo: string; nombre?: string; p: number[]; huecos?: number[][] };
export type Poi = { nombre: string; tipo: string; x: number; y: number; z: number };
type MetaRejilla = { x0: number; z0: number; paso: number; nx: number; nz: number; offset: number };
export type Rejilla = MetaRejilla & { v: Int16Array };
type Json = {
  origen: { lat: number; lon: number; alt: number; nombre: string };
  /** De config.json: parte de casas de piedra (0–1) y dónde se empieza: [x, z, hacia dónde se mira (0 = norte, 90 = este)] */
  piedra?: number; inicio?: number[];
  terreno: { casco: MetaRejilla; entorno: MetaRejilla; colorCasco?: number };
  edificios: Edificio[]; calles: Calle[]; cauces: Calle[]; zonas: Zona[]; pois: Poi[];
  /** [x, z, radio de copa, tipo] — 0 frondoso, 1 pino, 2 chopo */
  arboles?: number[][];
  /** Tapias: polilíneas [x0, z0, x1, z1, …] (build.py, `tapias()`) */
  tapias?: number[][];
  /** Vallas de malla de las fincas rústicas con nave: polilíneas [x0, z0, x1, z1, …] (build.py, `cerramientos()`) */
  /** Tipo de cada tapia (mismo orden que `tapias`; {} = mampostería con teja). De
   * scripts/cerramientos.json: los retoques a mano de cada sitio. */
  tapiaTipos?: TipoTapia[];
  /** Círculos [x, z, r] sin muros de contención automáticos (cerramientos.json, `contencion: false`) */
  sinContencion?: number[][];
  /** Mobiliario de la calle (scripts/mobiliario.json): tipo, posición y,
   * si va contra una pared, el rumbo (grados, 0 = norte) hacia el que mira */
  mobiliario?: { t: string; x: number; z: number; r?: number }[];
  attribution: { texto: string; fuentes: { nombre: string; licencia: string; url: string }[] };
};
/** colorCasco: RGB por vértice del casco sacado de la ortofoto (build.py, `color_suelo`). */
export type TipoTapia = {
  tipo?: 'piedra' | 'encalada' | 'sillar' | 'tapial' | 'poyete' | 'verja' | 'barandilla' | 'jardin' | 'malla' | 'terraza';
  alto?: number; color?: string; teja?: boolean; opaca?: boolean; murete?: number;
  porton?: 'no' | 'madera' | 'verde' | 'gris' | 'arco'; porton_en?: [number, number]; zocalo?: string; porton_marco?: string; porton_w?: number; porton_h?: number;
  /** color y alto de la reja o malla, si no son los de su tipo */ reja_color?: string; reja_h?: number;
};
export type Datos = Json & { casco: Rejilla; entorno: Rejilla; colorCasco?: Uint8Array };

export async function cargarDatos(): Promise<Datos> {
  const base = import.meta.env.BASE_URL;
  const [json, bin] = await Promise.all([
    fetch(`${base}data/pueblo.json`).then((r) => r.json() as Promise<Json>),
    fetch(`${base}data/terreno.bin`).then((r) => r.arrayBuffer()),
  ]);
  const rejilla = (m: MetaRejilla): Rejilla => ({ ...m, v: new Int16Array(bin, m.offset, m.nx * m.nz) });
  const c = json.terreno.casco, oc = json.terreno.colorCasco;
  return {
    ...json, casco: rejilla(c), entorno: rejilla(json.terreno.entorno),
    colorCasco: oc !== undefined ? new Uint8Array(bin, oc, c.nx * c.nz * 3) : undefined,
  };
}

/** Altura (m) del vértice (i, j) de una rejilla, saltándose `salto` muestras (para la malla gruesa). */
export const cota = (r: Rejilla, i: number, j: number) => r.v[j * r.nx + i] / 10;

/**
 * Altura en (x, z) sobre los mismos triángulos con que se dibuja la rejilla: cada celda se parte por
 * la diagonal (i+1, j)–(i, j+1). Así lo que se apoya en el suelo (jugador, calles) no flota ni se hunde.
 */
export function alturaRejilla(r: Rejilla, x: number, z: number, salto = 1): number | null {
  const paso = r.paso * salto;
  const u = (x - r.x0) / paso, w = (z - r.z0) / paso;
  const ni = Math.floor((r.nx - 1) / salto), nj = Math.floor((r.nz - 1) / salto);
  if (u < 0 || w < 0 || u > ni || w > nj) return null;
  const i = Math.min(Math.floor(u), ni - 1), j = Math.min(Math.floor(w), nj - 1);
  const fx = u - i, fz = w - j;
  const a = cota(r, i * salto, j * salto), b = cota(r, (i + 1) * salto, j * salto);
  const c = cota(r, i * salto, (j + 1) * salto), d = cota(r, (i + 1) * salto, (j + 1) * salto);
  return fx + fz <= 1 ? a + (b - a) * fx + (c - a) * fz : d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
}

/** Salto de la malla del entorno: de 25 m a 50 m, de sobra para el horizonte. */
export const SALTO_ENTORNO = 2;

/** Altura del terreno tal cual. */
export function alturaTerreno(d: Datos, x: number, z: number): number {
  return alturaRejilla(d.casco, x, z) ?? alturaRejilla(d.entorno, x, z, SALTO_ENTORNO) ?? 0;
}




/**
 * Suelos que no son el terreno (el de dentro de una casa abierta, una tarima…): se registran al montar el
 * mundo y mandan sobre el terreno en su recinto, para el jugador y para lo que se apoya en el suelo.
 */
export type SueloExtra = { x0: number; z0: number; x1: number; z1: number; dentro: (x: number, z: number) => boolean; y: (x: number, z: number) => number };
const EXTRA = new WeakMap<Datos, SueloExtra[]>();
export function registrarSuelo(d: Datos, s: SueloExtra, primero = false) {
  const l = EXTRA.get(d) ?? [];
  if (primero) l.unshift(s); else l.push(s); // `primero`: manda sobre los ya registrados (rampas entre salas)
  EXTRA.set(d, l);
}

export function alturaSuelo(d: Datos, x: number, z: number): number {
  for (const s of EXTRA.get(d) ?? []) if (x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1 && s.dentro(x, z)) return s.y(x, z);
  return alturaTerreno(d, x, z);
}

/** Recorre un polígono plano [x0,z0,x1,z1,…] como pares. */
export function pares(p: number[]): [number, number][] {
  const r: [number, number][] = [];
  for (let k = 0; k < p.length; k += 2) r.push([p[k], p[k + 1]]);
  return r;
}

export function dentro(x: number, z: number, p: number[]): boolean {
  let s = false;
  for (let a = 0, b = p.length - 2; a < p.length; b = a, a += 2) {
    const xa = p[a], za = p[a + 1], xb = p[b], zb = p[b + 1];
    if ((za > z) !== (zb > z) && x < ((xb - xa) * (z - za)) / (zb - za) + xa) s = !s;
  }
  return s;
}

export function caja(p: number[]) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let k = 0; k < p.length; k += 2) {
    x0 = Math.min(x0, p[k]); x1 = Math.max(x1, p[k]); z0 = Math.min(z0, p[k + 1]); z1 = Math.max(z1, p[k + 1]);
  }
  return { x0, x1, z0, z1 };
}

/** Pseudoaleatorio estable a partir de un texto o número (para variar colores sin parpadeos). */
export function azar(semilla: string | number): number {
  let h = 2166136261;
  const s = String(semilla);
  for (let k = 0; k < s.length; k++) { h ^= s.charCodeAt(k); h = Math.imul(h, 16777619); }
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
