import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { type BufferGeometry, Color, InstancedMesh, Matrix4, type MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { geometriaCaras, mataMonte, materialHojas } from './vegetacion';
import { azar, caja, dentro, type Datos } from '../datos';
import { LOSAS } from './piezas';

/**
 * Matas bajas (romero, aliaga, hierba alta) en eriales, ribazos y barrancos del casco, para que el
 * suelo no parezca liso: más densas donde la ortofoto es verde y nunca en calles, casas, campos de
 * cultivo, plazas ni recintos. Mallas instanciadas por trozos, sin sombras.
 */
const FUERA = new Set(['cultivo', 'plaza', 'deporte', 'piscina', 'cementerio', 'aparcamiento', 'agua']);

function puestos(d: Datos): number[][] {
  const r = d.casco, oc = d.colorCasco;
  if (!oc) return [];
  const C = 2; // celdas de 2 m ocupadas por calles y casas
  const ocupa = new Set<number>();
  const marca = (x: number, z: number) => ocupa.add(Math.floor(x / C) * 100003 + Math.floor(z / C));
  for (const c of d.calles) for (let k = 0; k + 3 < c.p.length; k += 3) {
    const ax = c.p[k], az = c.p[k + 2], bx = c.p[k + 3], bz = c.p[k + 5], L = Math.hypot(bx - ax, bz - az), w = c.ancho / 2 + 1;
    for (let s = 0; s <= L; s += 1) for (let o = -w; o <= w; o += 1) {
      const x = ax + ((bx - ax) * s) / (L || 1) - ((bz - az) / (L || 1)) * o, z = az + ((bz - az) * s) / (L || 1) + ((bx - ax) / (L || 1)) * o;
      marca(x, z);
    }
  }
  for (const e of d.edificios) {
    const b = caja(e.p), M = e.uso === 'industrial' || e.uso === 'agricola' ? 1 : 4; // entre casas, pavimentado
    for (let x = b.x0 - M; x <= b.x1 + M; x += 1) for (let z = b.z0 - M; z <= b.z1 + M; z += 1) if (dentro(x, z, e.p) || x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) marca(x, z);
  }
  for (const t of d.tapias ?? []) for (let k = 0; k + 3 < t.length; k += 2) {
    const L = Math.hypot(t[k + 2] - t[k], t[k + 3] - t[k + 1]);
    for (let s = 0; s <= L; s += 1) marca(t[k] + ((t[k + 2] - t[k]) * s) / (L || 1), t[k + 1] + ((t[k + 3] - t[k + 1]) * s) / (L || 1));
  }
  const zonas = d.zonas.filter((z) => FUERA.has(z.tipo)).map((z) => ({ z, b: caja(z.p) }));
  const enZona = (x: number, z: number) => zonas.some(({ z: q, b }) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && dentro(x, z, q.p));
  for (const l of LOSAS.values()) for (let s = -l.largo / 2; s <= l.largo / 2; s += 1) for (let t = -l.ancho / 2; t <= l.ancho / 2; t += 1) marca(l.x + l.ux * s - l.uz * t, l.z + l.uz * s + l.ux * t);
  const out: number[][] = [];
  const paso = 2.5;
  for (let z = r.z0 + 1; z < r.z0 + (r.nz - 2) * r.paso; z += paso) for (let x = r.x0 + 1; x < r.x0 + (r.nx - 2) * r.paso; x += paso) {
    const jx = x + (azar(x * 7.1 + z) - 0.5) * paso, jz = z + (azar(x + z * 3.3) - 0.5) * paso;
    const i = Math.round((jx - r.x0) / r.paso), j = Math.round((jz - r.z0) / r.paso), k = (j * r.nx + i) * 3;
    const R = oc[k], G = oc[k + 1], B = oc[k + 2];
    const verde = G - (R + B) / 2; // verdor de la foto
    // en las laderas, matorral pardo aunque la foto no verdee
    const h = (a: number, b: number) => r.v[(j + b) * r.nx + i + a] / 10, cuesta = Math.hypot(h(1, 0) - h(-1, 0), h(0, 1) - h(0, -1)) / (2 * r.paso) > 0.3;
    const p = cuesta ? 0.5 : verde > 6 ? 0.55 : verde > 1 ? 0.25 : 0.06;
    if (azar(jx * 13.7 + jz * 5.1) > p) continue;
    if (ocupa.has(Math.floor(jx / C) * 100003 + Math.floor(jz / C)) || enZona(jx, jz)) continue;
    out.push([jx, jz, cuesta && verde <= 6 ? 2 : verde > 6 ? 1 : 0]);
  }
  return out;
}

/** Trozos de 60 m: la gráfica se salta los que caen fuera de la vista, y no se dibujan los lejanos
 *  (a más de LEJOS m una mata de un metro no se distingue). Antes iban todas en una sola malla que
 *  se dibujaba entera en cada fotograma. */
const PARDO = ['#ab9a78', '#94876a', '#b0a274', '#9c9778'].map((h) => new Color(h));
const TROZO_M = 60, LEJOS = 280, CERCA = 12;

export function Matas({ datos, suelo }: { datos: Datos; suelo: (x: number, z: number) => number }) {
  const lista = useMemo(() => puestos(datos), [datos]);
  // de cerca, con todas sus hojas; a partir de unos 40 m, con pocas y más anchas
  const [cerca, lejos] = useMemo(() => [mataMonte(), mataMonte(15, 2.4)].map((c) => geometriaCaras(c, (_x, y) => Math.max(0, y) * 0.03)), []);
  const mat = useMemo(() => materialHojas(), []);
  const trozos = useMemo(() => {
    const r = new Map<string, number[][]>();
    for (const q of lista) {
      const k = Math.floor(q[0] / TROZO_M) + ',' + Math.floor(q[1] / TROZO_M), l = r.get(k);
      if (l) l.push(q); else r.set(k, [q]);
    }
    return [...r.values()];
  }, [lista]);
  const refs = useRef<(InstancedMesh | null)[]>([]);
  useFrame(({ camera }) => {
    trozos.forEach((_, i) => {
      const im = refs.current[i];
      if (!im?.boundingSphere) return;
      const c = im.boundingSphere.center;
      const d = Math.hypot(c.x - camera.position.x, c.z - camera.position.z);
      im.visible = d < LEJOS + TROZO_M * 0.71;
      im.geometry = d < CERCA + TROZO_M * 0.71 ? cerca : lejos;
    });
  });
  return <>{trozos.map((t, i) => <Trozo key={i} lista={t} geo={lejos} mat={mat} suelo={suelo} ref_={(m) => { refs.current[i] = m; }} />)}</>;
}

function Trozo({ lista, geo, mat, suelo, ref_ }: { lista: number[][]; geo: BufferGeometry; mat: MeshStandardMaterial; suelo: (x: number, z: number) => number; ref_: (m: InstancedMesh | null) => void }) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const im = ref.current;
    if (!im) return;
    const mt = new Matrix4(), q = new Quaternion(), eje = new Vector3(0, 1, 0), c = new Color();
    const tonos = ['#7d8a4a', '#6f7d44', '#8e8f5a', '#9a9468', '#6a7a3e'].map((h) => new Color(h));
    lista.forEach(([x, z, v], i) => {
      const t = azar(x * 17 + z * 3), r = (v ? 0.45 : 0.3) + t * 0.45;
      q.setFromAxisAngle(eje, t * 6.28);
      mt.compose(new Vector3(x, suelo(x, z) - r * 0.04, z), q, new Vector3(r, r * (0.75 + t * 0.35), r * (0.8 + t * 0.4)));
      im.setMatrixAt(i, mt);
      im.setColorAt(i, c.copy(v === 2 ? PARDO[Math.floor(azar(x + z * 11) * PARDO.length)] : tonos[Math.floor(azar(x + z * 11) * tonos.length)]).multiplyScalar(0.9 + t * 0.2));
    });
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere(); // para que la gráfica pueda saltarse el trozo
    ref_(im);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lista, suelo]);
  return <instancedMesh name="matas" ref={ref} args={[geo, mat, lista.length]} receiveShadow />;
}
