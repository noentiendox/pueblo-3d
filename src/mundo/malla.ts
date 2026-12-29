import { BufferAttribute, BufferGeometry, Color, Sphere, Vector3 } from 'three';

export type V3 = [number, number, number];

/** Colores ya interpretados: `Color.set('#…')` lee el texto y pasa de sRGB a lineal cada vez, y al
 *  montar el pueblo se piden cientos de miles de veces los mismos. */
const LEIDOS = new Map<string, Color>();
export function leerColor(c: string): Color {
  let k = LEIDOS.get(c);
  if (!k) LEIDOS.set(c, (k = new Color(c)));
  return k;
}

/**
 * Acumula triángulos sueltos con un color por cara: el estilo facetado sale de no compartir
 * vértices (cada cara tiene su normal y su color). Todo lo de un tipo va a una sola malla.
 * Los búferes crecen al doble y al acabar se compactan: 32 bytes por vértice (color de 16 bits y
 * normal de 8) en vez de 52, que en el teléfono son decenas de megas y se notan al cargar.
 */
export class Malla {
  private n = 0; // vértices puestos
  private pos = new Float32Array(3 * 768);
  private col = new Uint16Array(4 * 768);
  private nor = new Int8Array(4 * 768);
  /** Por vértice: (u a lo largo de la pared, altura, tipo de aparejo, largo de la pared); ver aparejo.ts. */
  private asp: Float32Array | null = null;
  /** Pared sobre la que se está dibujando (para el aparejo); null = sin aparejo. */
  marco: { ox: number; oz: number; ux: number; uz: number; tipo: number; L: number } | null = null;
  /** Aspecto calculado punto a punto (tejados, calles); manda sobre `marco`. */
  aspecto: ((v: V3) => [number, number, number, number]) | null = null;

  private crecer() {
    const doble = <T extends Float32Array | Uint16Array | Int8Array>(a: T): T => { const b = new (a.constructor as new (n: number) => T)(a.length * 2); b.set(a); return b; };
    this.pos = doble(this.pos); this.col = doble(this.col); this.nor = doble(this.nor);
    if (this.asp) this.asp = doble(this.asp);
  }

  /**
   * Añade el triángulo a-b-c. Si se pasa `hacia`, se le da la vuelta para que su cara visible
   * mire en esa dirección (así no importa el sentido en que vengan los polígonos).
   */
  tri(a: V3, b: V3, c: V3, color: Color | string, hacia?: V3) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (hacia && nx * hacia[0] + ny * hacia[1] + nz * hacia[2] < 0) { const t = b; b = c; c = t; nx = -nx; ny = -ny; nz = -nz; }
    const l = 127 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
    nx = Math.round(nx * l); ny = Math.round(ny * l); nz = Math.round(nz * l);
    if ((this.n + 3) * 3 > this.pos.length) this.crecer();
    const k = typeof color === 'string' ? leerColor(color) : color;
    const cr = Math.min(65535, Math.max(0, k.r * 65535 + 0.5)), cg = Math.min(65535, Math.max(0, k.g * 65535 + 0.5)), cb = Math.min(65535, Math.max(0, k.b * 65535 + 0.5));
    const f = this.marco, as = this.aspecto, { pos, col, nor } = this;
    if ((as || f) && !this.asp) this.asp = new Float32Array((pos.length / 3) * 4);
    const asp = this.asp;
    for (let i = 0; i < 3; i++) {
      const v = i === 0 ? a : i === 1 ? b : c, p = this.n * 3, q = this.n * 4;
      pos[p] = v[0]; pos[p + 1] = v[1]; pos[p + 2] = v[2];
      col[q] = cr; col[q + 1] = cg; col[q + 2] = cb; col[q + 3] = 65535;
      nor[q] = nx; nor[q + 1] = ny; nor[q + 2] = nz;
      if (as) asp!.set(as(v), q);
      else if (f) { asp![q] = (v[0] - f.ox) * f.ux + (v[2] - f.oz) * f.uz; asp![q + 1] = v[1]; asp![q + 2] = f.tipo; asp![q + 3] = f.L; }
      this.n++;
    }
  }

  quad(a: V3, b: V3, c: V3, d: V3, color: Color | string, hacia?: V3) {
    this.tri(a, b, c, color, hacia);
    this.tri(a, c, d, color, hacia);
  }

  get triangulos() { return this.n / 3; }

  geometria(): BufferGeometry {
    const g = new BufferGeometry(), n = this.n;
    g.setAttribute('position', new BufferAttribute(this.pos.slice(0, n * 3), 3));
    g.setAttribute('color', new BufferAttribute(this.col.slice(0, n * 4), 4, true));
    g.setAttribute('normal', new BufferAttribute(this.nor.slice(0, n * 4), 4, true));
    if (this.asp) g.setAttribute('aspecto', new BufferAttribute(this.asp.slice(0, n * 4), 4));
    // esfera que la envuelve, desde el centro de su caja (de una pasada, sin objetos por medio)
    const p = this.pos, a = [Infinity, Infinity, Infinity], b = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < n * 3; k++) { const e = k % 3, v = p[k]; if (v < a[e]) a[e] = v; if (v > b[e]) b[e] = v; }
    const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2, cz = (a[2] + b[2]) / 2;
    let r2 = 0;
    for (let k = 0; k < n * 3; k += 3) { const x = p[k] - cx, y = p[k + 1] - cy, z = p[k + 2] - cz, d = x * x + y * y + z * z; if (d > r2) r2 = d; }
    if (n) g.boundingSphere = new Sphere(new Vector3(cx, cy, cz), Math.sqrt(r2));
    return g;
  }
}

/**
 * Parte una geometría (sin índices) en cuadros de `lado` metros, para que la gráfica se salte los que
 * no se ven: enteras, las mallas del pueblo se dibujaban siempre de punta a punta. Los triángulos se
 * ordenan por cuadro dentro de los mismos búferes y cada trozo es una ventana sobre ellos: no ocupa más.
 */
export function trocear(g: BufferGeometry, lado = 90): BufferGeometry[] {
  const pos = g.getAttribute('position').array as Float32Array, nt = pos.length / 9;
  const cuadro = new Int32Array(nt), indice = new Map<number, number>(), cuantos: number[] = [];
  for (let t = 0; t < nt; t++) {
    const p = t * 9, k = Math.floor((pos[p] + pos[p + 3] + pos[p + 6]) / 3 / lado) * 4096 + Math.floor((pos[p + 2] + pos[p + 5] + pos[p + 8]) / 3 / lado);
    let q = indice.get(k);
    if (q === undefined) { q = cuantos.length; indice.set(k, q); cuantos.push(0); }
    cuadro[t] = q; cuantos[q]++;
  }
  if (cuantos.length < 2) return [g];
  const ini: number[] = [];
  let s = 0;
  for (const c of cuantos) { ini.push(s); s += c; }
  const sig = ini.slice(), destino = new Int32Array(nt);
  for (let t = 0; t < nt; t++) destino[t] = sig[cuadro[t]]++;
  const nuevos: [string, BufferAttribute][] = Object.entries(g.attributes).map(([nombre, a]) => {
    const v = a.array as Float32Array, w = 3 * a.itemSize, o = new (v.constructor as new (n: number) => Float32Array)(v.length);
    for (let t = 0; t < nt; t++) for (let e = 0, de = t * w, a2 = destino[t] * w; e < w; e++) o[a2 + e] = v[de + e];
    return [nombre, new BufferAttribute(o, a.itemSize, a.normalized)];
  });
  const p = nuevos.find(([n]) => n === 'position')![1].array as Float32Array;
  return cuantos.map((c, q) => {
    const h = new BufferGeometry(), a = ini[q] * 9, b = a + c * 9;
    for (const [nombre, at] of nuevos) h.setAttribute(nombre, at);
    h.setDrawRange(ini[q] * 3, c * 3);
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let k = a; k < b; k++) { const e = k % 3, v = p[k]; if (v < mn[e]) mn[e] = v; if (v > mx[e]) mx[e] = v; }
    h.boundingSphere = new Sphere(new Vector3((mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2), Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) / 2);
    return h;
  });
}

/** Color con un pequeño cambio de luminosidad (±f) para que caras vecinas no sean idénticas. `t` va de
 *  0 a 1; si llega otro número se toma como semilla (así salía fosforito el césped de la pista). */
export function matiz(base: string, t: number, f = 0.06, out = new Color()): Color {
  out.copy(leerColor(base));
  if (t < 0 || t > 1) { t = Math.sin(t * 127.1 + 311.7) * 43758.5453; t -= Math.floor(t); }
  const k = 1 + (t * 2 - 1) * f;
  return out.setRGB(out.r * k, out.g * k, out.b * k);
}
