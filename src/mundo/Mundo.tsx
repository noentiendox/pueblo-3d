import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { BufferGeometry, DoubleSide, Float32BufferAttribute, type DirectionalLight, type Material, type Mesh, MeshStandardMaterial } from 'three';
import { alturaSuelo, caja, dentro, type Datos } from '../datos';
import { TACTIL, setUi } from '../entrada';
import { mallaCalles } from './calles';
import { Paredes } from './colision';
import { Arboles } from './Arboles';
import { conAparejo, conTerreno, materialMuros } from './aparejo';
import { mallaEdificios, SALAS, TROZO } from './edificios';
import { mallaTapias } from './tapias';
import { mallaUrbano } from './urbano';
import { mallaMobiliario } from './mobiliario';
import { Jugador } from './Jugador';
import { Hierba } from './Hierba';
import { Matas } from './Matas';
import { Capturador, PinesNotas } from './Capturador';
import { usePines } from '../ui/Nota';
import { trocear } from './malla';
import { mallaCasco, mallaEntorno } from './terreno';
import { Ambiente } from './Ambiente';
import { situar } from './hora';
import { lucesEnEscena } from './luces';
import { conBrillo, marcarBrillo } from './brillo';
import { prepararOclusion } from './oclusion';



/** Geometría de segmentos sueltos (cables, celosías): [x0, y0, z0, x1, y1, z1, …]. */
function lineas(v: number[]) {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(v, 3));
  return g;
}

/** Una malla del pueblo partida en cuadros (trocear, en malla.ts). */
function Trozos({ trozos, ...resto }: { trozos: BufferGeometry[]; name: string; material: Material; castShadow?: boolean; receiveShadow?: boolean }) {
  return <>{trozos.map((g, i) => <mesh key={i} geometry={g} matrixAutoUpdate={false} {...resto} />)}</>;
}

/** Distancia (m) hasta la que se dibujan los detalles de las fachadas. */
const CERCA = 150;

/** Detalles de las fachadas por trozos: solo los cercanos a la cámara (el móvil lo agradece). */
function Detalles({ trozos, sombras }: { trozos: { x: number; z: number; g: BufferGeometry }[]; sombras: boolean }) {
  const refs = useRef<(Mesh | null)[]>([]);
  const mat = useMemo(() => conBrillo(new MeshStandardMaterial({
    vertexColors: true, flatShading: true, roughness: 0.9, metalness: 0, side: DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  })), []);
  useFrame(({ camera }) => {
    const lim = CERCA + TROZO * 0.71;
    trozos.forEach((t, i) => {
      const m = refs.current[i];
      if (m) m.visible = Math.hypot(t.x - camera.position.x, t.z - camera.position.z) < lim && camera.position.y < 400;
    });
  });
  return <>{trozos.map((t, i) => (
    <mesh name="detalles" key={i} ref={(m) => { refs.current[i] = m; }} geometry={t.g} material={mat} castShadow={sombras} receiveShadow />
  ))}</>;
}

const MEDIR = new URLSearchParams(location.search).has('perf');

/** ?perf: mide el montaje del pueblo, las llamadas de dibujo, los triángulos y los fotogramas por
 *  segundo, y lo deja en window.__perf (para las pruebas de rendimiento). */
function Medidor({ montaje, tiempos }: { montaje: number; tiempos: Record<string, number> }) {
  const { gl, scene } = useThree();
  const acc = useRef({ t: 0, n: 0, peor: 0 });
  useEffect(() => { Object.assign(window, { __escena: scene }); }, [scene]);
  useFrame((_, dt) => {
    const a = acc.current;
    a.t += dt; a.n++; a.peor = Math.max(a.peor, dt);
    if (a.t >= 2) {
      let mallas = 0, geos = 0;
      const grupos: Record<string, number> = {};
      scene.traverse((o) => {
        const me = o as Mesh;
        if (!me.isMesh) return;
        mallas++; if (me.visible) geos++;
        const g = me.geometry, n = Math.min(g.drawRange.count, g.index ? g.index.count : g.attributes.position.count) / 3;
        const inst = (me as unknown as { count?: number; isInstancedMesh?: boolean }).isInstancedMesh ? (me as unknown as { count: number }).count : 1;
        let k = me.name, q = me.parent;
        while (!k && q) { k = q.name; q = q.parent; }
        k = k || (inst > 1 ? 'instancias' : 'otros');
        grupos[k] = (grupos[k] ?? 0) + Math.round(n * inst);
      });
      Object.assign(window, { __perf: { montaje: Math.round(montaje), tiempos, fps: Math.round(a.n / a.t), peorMs: Math.round(a.peor * 1000), llamadas: gl.info.render.calls, triangulos: gl.info.render.triangles, geometrias: gl.info.memory.geometries, texturas: gl.info.memory.textures, mallas, visibles: geos, grupos } });
      a.t = 0; a.n = 0; a.peor = 0;
    }
  });
  return null;
}

export type Pueblo = Awaited<ReturnType<typeof montarPueblo>>;
/** Monta las mallas del pueblo por partes (una vez, antes de abrir la escena); `avance` va de 0 a 1. */
export async function montarPueblo(datos: Datos, avance: (f: number) => void) {
  const t0 = performance.now(), tiempos: Record<string, number> = {};
  let tt = t0;
  const PASOS = 9;
  let hechos = 0;
  // entre paso y paso se le devuelve el turno al navegador: la portada responde y se ve el avance
  const marca = async (k: string) => {
    const n = performance.now(); tiempos[k] = Math.round(n - tt);
    avance(++hechos / PASOS);
    await new Promise((r) => setTimeout(r)); tt = performance.now();
  };
  situar(datos.origen.lat, datos.origen.lon);
  const suelo = (x: number, z: number) => alturaSuelo(datos, x, z);
  const ed = mallaEdificios(datos.edificios, suelo, datos);
  await marca('edificios');
  const tap = mallaTapias(datos, suelo);
  await marca('tapias');
  // Los troncos también estorban: un cuadrado de 0,5 m por árbol.
  const troncos = (datos.arboles ?? []).flatMap(([x, z]): [number, number, number, number][] => {
    const r = 0.25;
    return [[x - r, z - r, x + r, z - r], [x + r, z - r, x + r, z + r], [x + r, z + r, x - r, z + r], [x - r, z + r, x - r, z - r]];
  });
  const urb = mallaUrbano(datos, suelo);
  await marca('urbano');
  const mob = mallaMobiliario(datos, suelo);
  await marca('mobiliario');
  const paredes = new Paredes([...ed.segmentos, ...tap.segmentos, ...urb.segmentos, ...mob.segmentos, ...troncos]);
  const plantas = datos.edificios.map((e) => ({ p: e.p, b: caja(e.p) }));
  // dentro de una sala abierta (la puerta abierta) se puede estar: no saca de ahí
  const enSala = (x: number, z: number) => SALAS.some((q) => dentro(x, z, q.p));
  const enEdificio = (x: number, z: number) => !enSala(x, z) && plantas.some((q) => x >= q.b.x0 && x <= q.b.x1 && z >= q.b.z0 && z <= q.b.z1 && dentro(x, z, q.p));
  /** Si el punto cae dentro de una casa, busca en espiral el sitio libre más cercano. */
  const libre = (x: number, z: number): [number, number] => {
    for (let r = 0; r < 60; r += 0.5) {
      for (let a = 0; a < 16; a++) {
        const px = x + r * Math.cos((a / 16) * Math.PI * 2), pz = z + r * Math.sin((a / 16) * Math.PI * 2);
        if (!enEdificio(px, pz)) return paredes.mover(px, pz, 0, 0, 0.36);
        if (r === 0) break;
      }
    }
    return [x, z];
  };
  if (new URLSearchParams(location.search).has('go')) Object.assign(window, { __salas: SALAS }); // para las pruebas
  if (new URLSearchParams(location.search).has('go'))
    console.info('triángulos', JSON.stringify({ edificios: ed.malla.triangulos, detalles: ed.detalles.reduce((a, d) => a + d.malla.triangulos, 0), trozos: ed.detalles.length }));
  // de noche se encienden los faroles y algunas ventanas (brillo.ts)
  const gUrbano = urb.malla.geometria(), gMob = mob.malla.geometria();
  const faroles = [...marcarBrillo(gUrbano), ...marcarBrillo(gMob)];
  const ventanas: number[] = [];
  await marca('faroles');
  const gDetalles = ed.detalles.map((d) => { const g = d.malla.geometria(); marcarBrillo(g, true, ventanas); return { x: d.x, z: d.z, g }; });
  await marca('brillo');
  prepararOclusion(datos, SALAS.map((q) => q.p));
  await marca('oclusion');
  const gCasco = mallaCasco(datos, SALAS.flatMap((q) => q.corte ?? [])).geometria(), gEntorno = mallaEntorno(datos).geometria();
  await marca('terreno');
  const gCalles = mallaCalles(datos).geometria();
  await marca('calles');
  return {
    faroles, ventanas,
    casco: trocear(gCasco),
    entorno: gEntorno,
    edificios: ed.malla.geometria(),
    detalles: gDetalles,
    muros: materialMuros(),
    calles: trocear(gCalles),
    tapias: trocear(tap.malla.geometria()),
    urbano: trocear(gUrbano),
    mobiliario: trocear(gMob),
    cables: lineas(urb.cables),
    paredes, libre, suelo,
    montaje: performance.now() - t0, tiempos,
  };
}

/**
 * Arranque de la escena: los sombreadores se compilan sin bloquear (el navegador lo hace en otro
 * hilo) y hasta que no están no se dibuja; con los dos primeros fotogramas en pantalla se avisa de
 * que ya se puede entrar. Si el teléfono tira el contexto gráfico (memoria) y no vuelve, se avisa.
 */
function Arranque({ fase, sigue }: { fase: number; sigue: (f: number) => void }) {
  const { gl, scene, camera, setFrameloop } = useThree();
  const n = useRef(0);
  useEffect(() => {
    lucesEnEscena(scene);
    let vivo = true;
    const seguir = () => { if (vivo) setFrameloop('always'); };
    const t = setTimeout(seguir, 8000);
    gl.compileAsync(scene, camera).then(seguir, seguir);
    let espera = 0;
    const perdido = (e: Event) => { e.preventDefault(); espera = window.setTimeout(() => setUi({ perdido: true }), 1500); };
    const vuelto = () => { clearTimeout(espera); setUi({ perdido: false }); };
    gl.domElement.addEventListener('webglcontextlost', perdido); gl.domElement.addEventListener('webglcontextrestored', vuelto);
    return () => { vivo = false; clearTimeout(t); clearTimeout(espera); gl.domElement.removeEventListener('webglcontextlost', perdido); gl.domElement.removeEventListener('webglcontextrestored', vuelto); };
  }, [gl, scene, camera, setFrameloop]);
  // lo menudo (matas, hierba, rótulos, vallas…) entra después, de uno en uno, con la escena ya en pantalla
  useEffect(() => { if (fase) lucesEnEscena(scene); }, [fase, scene]);
  useFrame(() => {
    n.current++;
    if (n.current === 2) setUi({ cargado: true });
    if (fase < 2 && n.current >= 2 + 3 * (fase + 1)) sigue(fase + 1);
  });
  return null;
}

export function Mundo({ datos, pueblo }: { datos: Datos; pueblo: Pueblo }) {
  const sol = useRef<DirectionalLight>(null);
  const pines = usePines(), [fase, setFase] = useState(0);
  const { faroles, ventanas, casco, entorno, edificios, detalles, tapias, urbano, mobiliario, cables, calles, paredes, libre, suelo, muros, montaje, tiempos } = pueblo;
  // en móvil solo dan sombra las casas, las tapias y los árboles (lo menudo, no)
  const sombras = !TACTIL;
  // materiales de lo que lleva faroles: con la luz propia de noche
  const matCalle = useMemo(() => conBrillo(new MeshStandardMaterial({
    vertexColors: true, flatShading: true, roughness: 0.9, metalness: 0, side: DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  })), []);
  const mats = useMemo(() => {
    const casco = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, metalness: 0 });
    return {
      casco: conTerreno(casco),
      entorno: new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, metalness: 0 }),
      calles: conAparejo(new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })),
      urbano: conAparejo(conBrillo(new MeshStandardMaterial({
        vertexColors: true, flatShading: true, roughness: 0.9, metalness: 0, side: DoubleSide,
        polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      }))),
    };
  }, []);

  return (
    <>
      <Ambiente sol={sol} faroles={faroles} ventanas={ventanas} />
      <Capturador datos={datos} />
      {MEDIR && <Medidor montaje={montaje} tiempos={tiempos} />}
      {import.meta.env.DEV && !location.search.includes('sinpines') && <PinesNotas notas={pines} suelo={suelo} />}
      <Trozos name="casco" trozos={casco} material={mats.casco} receiveShadow />
      <mesh name="entorno" geometry={entorno} material={mats.entorno} />
      <Trozos name="calles" trozos={calles} material={mats.calles} receiveShadow />
      <mesh name="edificios" geometry={edificios} material={muros} castShadow receiveShadow />
      <Detalles trozos={detalles} sombras={sombras} />
      <Trozos name="tapias" trozos={tapias} material={muros} castShadow receiveShadow />
      <Trozos name="urbano" trozos={urbano} material={mats.urbano} castShadow={sombras} receiveShadow />
      <Trozos name="mobiliario" trozos={mobiliario} material={matCalle} castShadow={sombras} receiveShadow />
      <lineSegments geometry={cables}>
        <lineBasicMaterial color="#2a2623" />
      </lineSegments>
      <Arboles datos={datos} suelo={suelo} sombras />
      <Jugador datos={datos} paredes={paredes} libre={libre} sol={sol} />
      {fase > 0 && <Matas datos={datos} suelo={suelo} />}
      {fase > 1 && <Hierba datos={datos} suelo={suelo} />}
      <Arranque fase={fase} sigue={setFase} />
    </>
  );
}
