import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { type BufferGeometry, Color, DynamicDrawUsage, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import { TACTIL } from '../entrada';
import { azar, type Datos } from '../datos';
import { type Bola, copa, geometriaCaras, materialHojas, rama, soplar } from './vegetacion';
import type { V3 } from './malla';

/**
 * Árboles sacados de la ortofoto (build.py, `arboles`: [x, z, radio, tipo]), con la forma de cada
 * especie. Dos mallas instanciadas por tipo: la de cerca, con copa detallada,
 * y la de lejos, con las mismas masas y muchas menos caras. Al andar se reparten de nuevo.
 */
type Palo = [V3, V3, number, number];
type Forma = { copa: Bola[]; palos: Palo[]; verde: string; corteza: string; escala: number; rugoso: number; flecos: number; viento: number };
const FORMAS: Forma[] = [
  // 0 frondoso: copa redonda y abierta sobre dos o tres ramas
  { escala: 1, verde: '#68823f', corteza: '#6b5a47', rugoso: 0.34, flecos: 0.7, viento: 0.035,
    copa: [[0, 1.95, 0, 0.72, 0.68, 0.72], [0.5, 1.75, 0.2, 0.52, 0.46, 0.52], [-0.45, 1.8, 0.32, 0.54, 0.48, 0.5], [-0.1, 1.72, -0.52, 0.52, 0.46, 0.5], [0.15, 2.4, 0.1, 0.5, 0.42, 0.48]],
    palos: [[[0, -0.2, 0], [0.02, 1.1, 0], 0.12, 0.085], [[0.02, 1.05, 0], [0.4, 1.7, 0.15], 0.07, 0.03], [[0.02, 1.0, 0], [-0.35, 1.7, 0.2], 0.065, 0.03]] },
  // 1 pino carrasco: copa ovalada e irregular que arranca a un tercio, algo vencida
  { escala: 1.6, verde: '#4a5f33', corteza: '#5f4c3d', rugoso: 0.42, flecos: 0.85, viento: 0.03,
    copa: [[0.05, 2.25, 0, 0.78, 0.72, 0.78], [0.42, 1.75, 0.25, 0.55, 0.42, 0.52], [-0.48, 1.9, 0.1, 0.55, 0.46, 0.55], [0.0, 1.65, -0.5, 0.52, 0.4, 0.5], [0.12, 2.95, 0.05, 0.55, 0.55, 0.52], [0.18, 3.4, -0.02, 0.32, 0.4, 0.32]],
    palos: [[[0, -0.2, 0], [0.06, 1.2, 0], 0.1, 0.075], [[0.06, 1.15, 0], [0.12, 2.6, 0], 0.075, 0.04], [[0.05, 1.1, 0], [0.45, 1.7, 0.25], 0.045, 0.02], [[0.05, 1.2, 0], [-0.45, 1.8, 0.1], 0.045, 0.02]] },
  // 2 chopo de barranco: alto y estrecho
  { escala: 2, verde: '#80954a', corteza: '#8a8272', rugoso: 0.34, flecos: 0.7, viento: 0.06,
    copa: [[0, 1.6, 0, 0.42, 0.7, 0.42], [0.12, 2.5, 0.05, 0.5, 0.8, 0.48], [-0.12, 3.3, -0.06, 0.46, 0.8, 0.46], [0.06, 4.2, 0.03, 0.36, 0.75, 0.36], [0.02, 5.0, 0, 0.2, 0.55, 0.2]],
    palos: [[[0, -0.2, 0], [0, 1.4, 0], 0.09, 0.06]] },
  // 3 ciprés: huso oscuro y apretado
  { escala: 2.1, verde: '#3a5230', corteza: '#6b5a47', rugoso: 0.22, flecos: 0.5, viento: 0.022,
    copa: [[0, 1.2, 0, 0.36, 0.95, 0.36], [0.03, 2.3, 0.02, 0.38, 1.0, 0.38], [-0.02, 3.4, 0, 0.3, 0.95, 0.3], [0, 4.4, 0, 0.16, 0.7, 0.16]],
    palos: [[[0, -0.2, 0], [0, 0.6, 0], 0.09, 0.07]] },
  // 4 pino joven: apretado, con ramas desde el suelo
  { escala: 1.5, verde: '#435a30', corteza: '#5f4c3d', rugoso: 0.42, flecos: 0.85, viento: 0.025,
    copa: [[0, 0.95, 0, 0.92, 0.7, 0.92], [0.4, 1.5, 0.2, 0.6, 0.6, 0.6], [-0.4, 1.6, -0.15, 0.62, 0.62, 0.6], [0.05, 2.3, 0.05, 0.56, 0.7, 0.56], [0.1, 3.0, 0, 0.3, 0.5, 0.3]],
    palos: [[[0, -0.2, 0], [0, 0.6, 0], 0.11, 0.09]] },
  // 5 sarga y tamariz del barranco, junto al puente: matorral ancho, pardo, sin tronco
  { escala: 0.85, verde: '#7b7256', corteza: '#6f6250', rugoso: 0.5, flecos: 1, viento: 0.05,
    copa: [[0, 0.75, 0, 0.8, 0.8, 0.8], [0.65, 0.6, 0.25, 0.6, 0.65, 0.6], [-0.6, 0.65, 0.2, 0.62, 0.7, 0.6], [0.05, 0.6, -0.6, 0.6, 0.62, 0.55], [0.15, 1.35, 0.05, 0.5, 0.5, 0.5]],
    palos: [] },
];

function geometria(f: Forma, cerca: boolean): BufferGeometry {
  const palos = cerca ? f.palos : f.palos.slice(0, 1);
  const y0 = Math.min(...f.copa.map((b) => b[1] - b[4])), y1 = Math.max(...f.copa.map((b) => b[1] + b[4]));
  return geometriaCaras([
    ...copa(f.copa, f.verde, { detalle: cerca ? 1 : 0, rugoso: f.rugoso, flecos: cerca ? f.flecos : 0, largo: 0.14 }),
    ...palos.flatMap(([a, b, ra, rb]) => rama(a, b, ra, rb, cerca ? 6 : 3, f.corteza)),
  ], (_x, y) => f.viento * Math.max(0, (y - y0 * 0.6) / (y1 - y0 * 0.6)) ** 1.4);
}

/** Hasta dónde se ve la copa detallada, y cuánto hay que andar para repartirlos otra vez. */
const CERCA = TACTIL ? 32 : 70, PASO = 6;
const MATERIAL = materialHojas();

export function Arboles({ datos, suelo, sombras }: { datos: Datos; suelo: (x: number, z: number) => number; sombras: boolean }) {
  const geos = useMemo(() => FORMAS.map((f) => [geometria(f, true), geometria(f, false)] as const), []);
  const tipos = useMemo(() => {
    const q = new Quaternion(), eje = new Vector3(0, 1, 0);
    return FORMAS.map((f, t) => (datos.arboles ?? []).filter((a) => a[3] === t).map(([x, z, r]) => {
      const u = azar(x * 31 + z), v = azar(z * 17 + x), e = (r / 1.6) * f.escala;
      return {
        x, z,
        m: new Matrix4().compose(new Vector3(x, suelo(x, z), z), q.setFromAxisAngle(eje, u * Math.PI * 2), new Vector3(e * (0.9 + v * 0.2), e * (0.85 + u * 0.35), e)),
        c: new Color().setScalar(0.84 + v * 0.26).multiply(new Color(1 + (u - 0.5) * 0.14, 1, 1)),
      };
    }));
  }, [datos, suelo]);
  const refs = useRef<(InstancedMesh | null)[]>([]);
  const donde = useRef<[number, number] | null>(null);

  const repartir = (x: number, z: number) => {
    donde.current = [x, z];
    tipos.forEach((lista, t) => {
      const cerca = refs.current[t * 2], lejos = refs.current[t * 2 + 1];
      if (!cerca || !lejos) return;
      let a = 0, b = 0;
      for (const q of lista) {
        const dx = q.x - x, dz = q.z - z;
        if (dx * dx + dz * dz < CERCA * CERCA) { cerca.setMatrixAt(a, q.m); cerca.setColorAt(a++, q.c); } else { lejos.setMatrixAt(b, q.m); lejos.setColorAt(b++, q.c); }
      }
      cerca.count = a; lejos.count = b;
      for (const im of [cerca, lejos]) {
        im.visible = im.count > 0;
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
      }
    });
  };
  useLayoutEffect(() => {
    for (const im of refs.current) im?.instanceMatrix.setUsage(DynamicDrawUsage);
    repartir(...(donde.current ?? [0, 0]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tipos]);
  useFrame(({ camera, clock }) => {
    soplar(clock.elapsedTime);
    const d = donde.current, { x, z } = camera.position;
    if (!d || Math.hypot(x - d[0], z - d[1]) > PASO) repartir(x, z);
  });
  return <>{tipos.flatMap((lista, t) => (lista.length ? [0, 1].map((k) => (
    <instancedMesh name="arboles" key={t * 2 + k} ref={(m) => { refs.current[t * 2 + k] = m; }} args={[geos[t][k], undefined, lista.length]} frustumCulled={false} castShadow={sombras} receiveShadow>
      <primitive object={MATERIAL} attach="material" />
    </instancedMesh>
  )) : []))}</>;
}
