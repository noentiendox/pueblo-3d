import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { BufferGeometry, Color, DynamicDrawUsage, Float32BufferAttribute, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import { TACTIL } from '../entrada';
import { alturaTerreno, type Datos } from '../datos';
import { rellenar } from './oclusion';
import { LOSAS } from './piezas';
import { dado, materialHojas } from './vegetacion';

/**
 * Hierba de verdad alrededor del que pasea: briznas en las cunetas (altas y pajizas, como en Street
 * View), en los eriales donde la ortofoto verdea y más alta junto a los barrancos. Solo existe a
 * unos metros: al andar se planta por delante y se recoge por detrás, siempre la misma en el mismo
 * sitio, y encoge hasta desaparecer en el borde.
 */
const RADIO = TACTIL ? 14 : 26, PASO = TACTIL ? 0.55 : 0.42, ANDAR = 3, TOPE = TACTIL ? 1100 : 5500;
const CELDA = 0.5;
const NADA = 1, CUNETA = 2, RIBERA = 3, CAMPO = 4, CESPED = 5;
const SIN_HIERBA = new Set(['plaza', 'deporte', 'piscina', 'cementerio', 'aparcamiento', 'agua']);

function esquinas(l: { x: number; z: number; ux: number; uz: number; largo: number; ancho: number }) {
  const e = (s: number, t: number) => [l.x + (l.ux * s * l.largo - l.uz * t * l.ancho) / 2, l.z + (l.uz * s * l.largo + l.ux * t * l.ancho) / 2];
  return [...e(-1, -1), ...e(1, -1), ...e(1, 1), ...e(-1, 1)];
}

/** Plano del casco con lo que hay en cada medio metro: 0 erial, y los tipos de arriba. */
function plano(d: Datos) {
  const r = d.casco, nx = Math.ceil(((r.nx - 1) * r.paso) / CELDA), nz = Math.ceil(((r.nz - 1) * r.paso) / CELDA);
  const v = new Float32Array(nx * nz);
  const poner = (p: number[], t: number, encima = false) => rellenar(v, nx, nz, r.x0, r.z0, [p], t, encima, CELDA);
  /** Franja de medio ancho w a lo largo de una línea [x, y, z, …] (salto 3) o [x, z, …] (salto 2). */
  const franja = (p: number[], salto: number, w: number, t: number) => {
    const n = salto - 1;
    for (let k = 0; k + salto + n < p.length; k += salto) {
      const ax = p[k], az = p[k + n], bx = p[k + salto], bz = p[k + salto + n], l = Math.hypot(bx - ax, bz - az);
      if (!l) continue;
      const ex = ((bx - ax) / l) * w, ez = ((bz - az) / l) * w; // se alarga w por los extremos, para tapar los codos
      poner([ax - ex - ez, az - ez + ex, bx + ex - ez, bz + ez + ex, bx + ex + ez, bz + ez - ex, ax - ex + ez, az - ez - ex], t, true);
    }
  };
  for (const z of d.zonas) if (z.tipo === 'cultivo' || z.tipo === 'verde') poner(z.p, CAMPO, true);
  for (const c of d.cauces) franja(c.p, 3, 5, RIBERA);
  // en las calles del casco no hay cuneta: hormigón o acera hasta la pared
  for (const c of d.calles) if (c.tipo !== 'residential' && c.tipo !== 'living_street' && c.tipo !== 'pedestrian') franja(c.p, 3, c.ancho / 2 + 1.5, CUNETA);
  for (const c of d.calles) if (c.tipo === 'residential') franja(c.p, 3, c.ancho / 2 + 0.7, NADA);
  for (const c of d.calles) franja(c.p, 3, c.ancho / 2 + 0.15, NADA);
  for (const z of d.zonas) if (SIN_HIERBA.has(z.tipo)) poner(z.p, NADA, true);
  for (const l of LOSAS.values()) if (l.cesped) poner(esquinas(l), CESPED, true);
  for (const e of d.edificios) { poner(e.p, NADA, true); franja([...e.p, e.p[0], e.p[1]], 2, e.uso === 'industrial' || e.uso === 'agricola' ? 0.6 : 4, NADA); } // entre casas, pavimentado
  for (const t of d.tapias ?? []) franja(t, 2, 0.35, NADA);
  for (const l of LOSAS.values()) if (!l.cesped) poner(esquinas(l), NADA, true);
  return { v, nx, nz };
}

/** Un manojo de briznas de 1 m de alto (se escala al plantarlo). */
function manojo(): BufferGeometry {
  const pos: number[] = [], col: number[] = [], nor: number[] = [], vi: number[] = [], n = TACTIL ? 7 : 11;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + dado(i, 3), r = 0.05 + dado(i, 4) * 0.4, h = 0.6 + dado(i, 5) * 0.4, abre = r + 0.05 + dado(i, 6) * 0.25, g = 0.021;
    const x = Math.cos(a) * r, z = Math.sin(a) * r, k = 0.85 + dado(i, 7) * 0.3;
    pos.push(x - Math.sin(a) * g, 0, z + Math.cos(a) * g, x + Math.sin(a) * g, 0, z - Math.cos(a) * g, x + Math.cos(a) * abre, h, z + Math.sin(a) * abre);
    col.push(0.8 * k, 0.8 * k, 0.75 * k, 0.8 * k, 0.8 * k, 0.75 * k, 1.35 * k, 1.35 * k, 1.25 * k);
    nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    vi.push(0, 0, 0.12);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.setAttribute('viento', new Float32BufferAttribute(vi, 1));
  return g;
}

const PAJA = new Color('#c2b27c'), VERDE = new Color('#84934a'), PRADO = new Color('#a6d27c'), ARRIBA = new Vector3(0, 1, 0);

export function Hierba({ datos, suelo }: { datos: Datos; suelo: (x: number, z: number) => number }) {
  const ref = useRef<InstancedMesh>(null);
  const donde = useRef<[number, number] | null>(null);
  const p = useMemo(() => plano(datos), [datos]);
  const geo = useMemo(manojo, []);
  const mat = useMemo(() => materialHojas([RADIO * 0.6, RADIO - ANDAR]), []);
  const t = useMemo(() => ({ m: new Matrix4(), q: new Quaternion(), o: new Vector3(), e: new Vector3(), c: new Color() }), []);

  const plantar = (cx: number, cz: number) => {
    const im = ref.current, r = datos.casco, oc = datos.colorCasco;
    if (!im || !oc) return;
    donde.current = [cx, cz];
    let n = 0;
    const i0 = Math.floor((cx - RADIO) / PASO), i1 = Math.ceil((cx + RADIO) / PASO), j0 = Math.floor((cz - RADIO) / PASO), j1 = Math.ceil((cz + RADIO) / PASO);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1 && n < TOPE; i++) {
      const x = (i + dado(i, j, 1)) * PASO, z = (j + dado(i, j, 2)) * PASO;
      if ((x - cx) ** 2 + (z - cz) ** 2 > RADIO * RADIO) continue;
      const a = Math.floor((x - r.x0) / CELDA), b = Math.floor((z - r.z0) / CELDA);
      if (a < 0 || b < 0 || a >= p.nx || b >= p.nz) continue;
      const tipo = p.v[b * p.nx + a];
      if (tipo === NADA) continue;
      const k = (Math.round((z - r.z0) / r.paso) * r.nx + Math.round((x - r.x0) / r.paso)) * 3;
      const verdor = oc[k + 1] - (oc[k] + oc[k + 2]) / 2;
      // a corros, no repartida por igual
      const corro = dado(Math.floor(x / 1.7), Math.floor(z / 1.7), 9);
      const cuanta = (tipo === CUNETA ? 0.6 : tipo === RIBERA ? 0.75 : tipo === CAMPO ? 0.3 : verdor > 6 ? 0.5 : verdor > 1 ? 0.28 : 0.1) * (0.35 + 1.3 * corro) + (tipo === CESPED ? 1 : 0);
      if (dado(i, j, 3) > cuanta) continue;
      const y = suelo(x, z);
      if (Math.abs(y - alturaTerreno(datos, x, z)) > 0.02) continue; // plataformas e interiores
      const u = dado(i, j, 4), alto = (tipo === RIBERA ? 0.75 : tipo === CUNETA ? 0.36 : tipo === CAMPO ? 0.15 : tipo === CESPED ? 0.15 : 0.2) * (0.6 + 0.8 * u), ancho = (tipo === CESPED ? 0.75 : 0.45) + alto * 0.6;
      t.m.compose(t.o.set(x, y + (tipo === CESPED ? 0.015 : -0.02), z), t.q.setFromAxisAngle(ARRIBA, u * 6.28), t.e.set(ancho, alto, ancho));
      im.setMatrixAt(n, t.m);
      const seca = tipo === CESPED ? 0.05 : tipo === CAMPO ? 0.15 : Math.min(1, Math.max(0, 0.75 - verdor * 0.05)) * (0.5 + 0.8 * dado(i, j, 5));
      im.setColorAt(n++, t.c.copy(tipo === CESPED ? PRADO : VERDE).lerp(PAJA, Math.min(1, seca)).multiplyScalar(0.85 + 0.3 * u));
    }
    im.count = n;
    im.visible = n > 0;
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
  };
  useLayoutEffect(() => {
    ref.current?.instanceMatrix.setUsage(DynamicDrawUsage);
    plantar(...(donde.current ?? [0, 0]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p, suelo]);
  useFrame(({ camera }) => {
    const d = donde.current, { x, y, z } = camera.position;
    if (!d || Math.hypot(x - d[0], z - d[1]) > ANDAR) plantar(x, z);
    const im = ref.current;
    if (im) im.visible = im.count > 0 && y - suelo(x, z) < 15; // desde el aire no se distingue
  });
  return <instancedMesh name="hierba" ref={ref} args={[geo, mat, TOPE]} frustumCulled={false} receiveShadow />;
}
