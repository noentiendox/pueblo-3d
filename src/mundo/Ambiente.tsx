import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  AdditiveBlending, BackSide, BufferGeometry, CanvasTexture, Color, Float32BufferAttribute, Fog,
  type DirectionalLight, type HemisphereLight, MathUtils, type Mesh, type Points, ShaderMaterial, UniformsLib,
} from 'three';
import { TACTIL, getUi } from '../entrada';
import { AMBIENTE, actualizarAmbiente, moverHora } from './hora';
import { NOCHE, VENTANAS } from './brillo';
import { SALAS } from './edificios';
import { apagarLuz, lucesActivas, lucesEnEscena, ponerLuz, prepararLuces } from './luces';

/**
 * El cielo y la luz según la hora (hora.ts): degradado del cielo con el resplandor del sol en el
 * horizonte, disco del sol, luna y estrellas; niebla, luz de ambiente y luz directa (sol o luna).
 * De noche, las farolas: un halo en cada farol y luz de verdad solo en las más cercanas.
 */

/** Cielo: esfera con degradado del cenit al horizonte (sin texturas). Sigue a la cámara. */
function Cielo() {
  const mat = useMemo(() => new ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false,
    uniforms: {
      arriba: { value: AMBIENTE.cenit }, medio: { value: AMBIENTE.medio }, abajo: { value: AMBIENTE.horizonte },
      resplandor: { value: AMBIENTE.resplandor }, sol: { value: AMBIENTE.dirSol }, luna: { value: AMBIENTE.dirLuna },
      disco: { value: 1 }, verLuna: { value: 0 }, noche: { value: 0 }, fase: { value: 1 },
      nubeLuz: { value: AMBIENTE.nubeLuz }, nubeSombra: { value: AMBIENTE.nubeSombra }, cobertura: { value: 0.4 }, tiempo: { value: 0 },
      crudo: { value: 0 },
    },
    vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }`,
    fragmentShader: `uniform vec3 arriba; uniform vec3 medio; uniform vec3 abajo; uniform vec3 resplandor;
      uniform vec3 sol; uniform vec3 luna; uniform float disco; uniform float verLuna; uniform float noche; uniform float fase;
      uniform vec3 nubeLuz; uniform vec3 nubeSombra; uniform float cobertura; uniform float tiempo; uniform float crudo;
      varying vec3 vP;
      float h31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
      float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float ruido(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(h21(i), h21(i + vec2(1., 0.)), f.x), mix(h21(i + vec2(0., 1.)), h21(i + vec2(1., 1.)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0., a = 0.5;
        for (int i = 0; i < 4; i++) { v += a * ruido(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
        return v;
      }
      void main(){
        vec3 d = normalize(vP);
        float h = clamp(d.y, -1., 1.);
        vec3 c = h < 0.12 ? mix(abajo, medio, smoothstep(-0.02, 0.12, h)) : mix(medio, arriba, smoothstep(0.12, 0.7, h));
        // resplandor del sol: fuerte en el horizonte hacia donde está, más suave alrededor
        vec2 hs = normalize(sol.xz + 1e-5), hd = normalize(d.xz + 1e-5);
        float hacia = max(dot(hs, hd), 0.);
        c += resplandor * pow(hacia, 3.) * (1. - smoothstep(-0.05, 0.35, h)) * 0.9;
        float cs = max(dot(d, sol), 0.);
        c += resplandor * pow(cs, 24.) * 0.6;
        // disco del sol
        c = mix(c, vec3(1., 0.95, 0.82), smoothstep(0.99985, 0.99993, cs) * disco);
        // estrellas: puntos fijos en el cielo, que se apagan cerca del horizonte y con la luna llena
        float cl = dot(d, luna);
        vec3 q = floor(d * 420.);
        float e = h31(q);
        if (e > 0.9975 && noche > 0.) {
          float brillo = (e - 0.9975) / 0.0025;
          c += vec3(0.8, 0.85, 1.) * brillo * noche * (1. - 0.4 * fase * verLuna) * smoothstep(0.04, 0.25, h);
        }
        // luna: una esfera iluminada desde donde está el sol (así sale la fase sola), con halo
        const float R = 0.028; // algo más grande que la de verdad (0,0045), para que se vea la fase
        vec3 qv = d - luna * cl;
        float rr = length(qv) / R;
        if (cl > 0. && rr < 1.) {
          vec3 N = qv / R - luna * sqrt(1. - rr * rr); // normal hacia nosotros
          float lit = smoothstep(-0.06, 0.06, dot(N, sol));
          float manchas = 0.86 + 0.14 * sin(N.x * 9. + 1.3) * sin(N.y * 7. + 0.4);
          vec3 mc = mix(c + vec3(0.012, 0.016, 0.026), vec3(0.92, 0.94, 1.) * manchas, lit);
          c = mix(c, mc, smoothstep(1., 0.88, rr) * verLuna);
        }
        c += vec3(0.25, 0.3, 0.42) * pow(max(cl, 0.), 300.) * verLuna * fase * 0.5;
        // nubes: ruido sobre un techo plano, moviéndose despacio con el viento; el lado que da al
        // sol con su color (blanco, naranja al atardecer) y la panza más oscura
        if (h > 0. && cobertura > 0.) {
          vec2 uv = d.xz / (h + 0.06) * 1.6 + vec2(tiempo * 0.006, tiempo * 0.002);
          float n = fbm(uv);
          float um = 1. - cobertura;
          float a = smoothstep(um, um + 0.16, n) * smoothstep(0., 0.14, h);
          float grosor = smoothstep(um, um + 0.4, n);
          vec3 nc = mix(nubeLuz, nubeSombra, grosor * 0.8) + resplandor * pow(cs, 4.) * 0.35;
          c = mix(c, nc, a * 0.92);
        }
        gl_FragColor = vec4(c, 1.);
        // De día, los mismos pasos que las casas y la niebla: sin ellos el azul salía mucho más
        // oscuro que su color. Al atardecer y de noche se deja en crudo, que es más intenso.
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb = mix(gl_FragColor.rgb, clamp(c, 0., 1.), crudo);
      }`,
  }), []);
  const ref = useRef<Mesh>(null);
  const camera = useThree((s) => s.camera);
  useFrame(() => {
    ref.current?.position.copy(camera.position);
    mat.uniforms.disco.value = AMBIENTE.discoSol;
    mat.uniforms.verLuna.value = AMBIENTE.luna;
    mat.uniforms.noche.value = AMBIENTE.noche;
    mat.uniforms.fase.value = AMBIENTE.fraccionLuna;
    mat.uniforms.cobertura.value = AMBIENTE.nubes;
    mat.uniforms.crudo.value = 1 - MathUtils.smoothstep(AMBIENTE.elSol, 0.09, 0.38); // de 5° a 22° de sol
    mat.uniforms.tiempo.value = performance.now() / 1000;
  });
  // Se dibuja después de lo opaco (renderOrder alto) y al fondo del todo: los píxeles tapados por
  // casas y terreno no llegan a calcular el cielo (las nubes cuestan)
  return <mesh ref={ref} material={mat} renderOrder={1000} frustumCulled={false}><sphereGeometry args={[5000, 32, 16]} /></mesh>;
}

/** Halo redondo para los faroles (textura pintada en un lienzo). */
function texturaHalo() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!, r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,236,200,1)');
  r.addColorStop(0.15, 'rgba(255,210,140,0.7)');
  r.addColorStop(0.45, 'rgba(255,170,80,0.18)');
  r.addColorStop(1, 'rgba(255,150,60,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

/** Cuántas farolas dan luz a su alrededor a la vez (las más cercanas): en móvil, menos. */
const pedidas = new URLSearchParams(location.search).get('luces'); // ?luces=N, para medir
const LUCES = Math.min(10, pedidas !== null && pedidas !== '' ? Number(pedidas) : TACTIL ? 4 : 8);
/** Plazas de luz (luces.ts): farolas 0–9, salas 10–11. */
const SALA0 = 10, PLAZAS = 12;

/**
 * Puntos de luz con halo (faroles, y ventanas encendidas vistas de lejos): tamaño en metros, pero
 * nunca menos de unos píxeles, para que de noche el pueblo se vea encendido desde el cerro.
 */
function materialHalos(tex: CanvasTexture) {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, fog: true,
    uniforms: { mapa: { value: tex }, opacidad: { value: 0 }, escala: { value: 1 }, ventanas: VENTANAS, ...UniformsLib.fog },
    vertexShader: `attribute float tam; attribute float lejos; uniform float escala; uniform float ventanas; varying float vA;
      #include <fog_pars_vertex>
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.);
        float d = -mvPosition.z;
        // las ventanas solo se ven así de lejos (de cerca ya brilla la propia ventana)
        // (lejos = 1 + su azar: solo las que tienen luz a esta hora)
        vA = lejos > 0.5 ? smoothstep(110., 170., d) * step(lejos - 1., ventanas) : 1.;
        gl_PointSize = max(tam * escala / d, 2.5 + tam);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform sampler2D mapa; uniform float opacidad; varying float vA;
      #include <fog_pars_fragment>
      void main() {
        gl_FragColor = texture2D(mapa, gl_PointCoord) * opacidad * vA;
        #include <fog_fragment>
      }`,
  });
}

/** Las farolas de noche: halo en todas y luz de verdad en las LUCES más cercanas a la cámara. */
function Farolas({ faroles, ventanas }: { faroles: [number, number, number][]; ventanas: number[] }) {
  const halos = useRef<Points>(null);
  const geo = useMemo(() => {
    const g = new BufferGeometry();
    const nv = ventanas.length / 4, pos = faroles.flat(), tam = faroles.map(() => 2.4), lejos = faroles.map(() => 0);
    for (let i = 0; i < nv; i++) { pos.push(ventanas[4 * i], ventanas[4 * i + 1], ventanas[4 * i + 2]); tam.push(0.9); lejos.push(1 + ventanas[4 * i + 3]); }
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('tam', new Float32BufferAttribute(tam, 1));
    g.setAttribute('lejos', new Float32BufferAttribute(lejos, 1));
    return g;
  }, [faroles, ventanas]);
  const tex = useMemo(texturaHalo, []);
  const mat = useMemo(() => materialHalos(tex), [tex]);
  const size = useThree((s) => s.size), cam = useThree((s) => s.camera);
  const orden = useMemo(() => faroles.map((_, i) => i), [faroles]);
  const dist = useMemo(() => new Float32Array(faroles.length), [faroles]);
  useFrame(({ camera }) => {
    const n = AMBIENTE.noche;
    if (halos.current) halos.current.visible = n > 0.02;
    mat.uniforms.opacidad.value = n;
    // píxeles por metro a 1 m de distancia (para el tamaño de los halos en perspectiva)
    const fov = 'fov' in cam ? (cam as unknown as { fov: number }).fov : 70;
    mat.uniforms.escala.value = (size.height * Math.min(devicePixelRatio, 2)) / (2 * Math.tan((fov * Math.PI) / 360));
    if (n < 0.02 || !faroles.length) { for (let k = 0; k < LUCES; k++) apagarLuz(k); return; }
    const cx = camera.position.x, cz = camera.position.z;
    for (let i = 0; i < faroles.length; i++) dist[i] = Math.hypot(faroles[i][0] - cx, faroles[i][2] - cz);
    orden.sort((a, b) => dist[a] - dist[b]);
    // la última se apaga poco a poco al alejarse, para que no salten al cambiar de farola
    const borde = dist[orden[Math.min(LUCES, faroles.length - 1)]];
    for (let k = 0; k < LUCES; k++) {
      const i = orden[k];
      if (i === undefined) { apagarLuz(k); continue; }
      const [x, y, z] = faroles[i];
      const peso = Math.min(1, Math.max(0, (borde - dist[i]) / 8));
      ponerLuz(k, x, y - 0.35, z, '#ffc27a', 26 * n * peso, 26, 1.6);
    }
  });
  return (
    <>
      <points ref={halos} geometry={geo} material={mat} frustumCulled={false} renderOrder={2} />
    </>
  );
}



/**
 * Luz de dentro de las salas a las que se entra (puertas abiertas):
 * de noche, una luz cálida en las dos más cercanas a la cámara (a menos de 40 m).
 */
function LucesSalas() {
  const sitios = useMemo(() => {
    const l: [number, number, number][] = SALAS.map((q) => {
      let x = 0, z = 0;
      const n = q.p.length / 2;
      for (let i = 0; i < n; i++) { x += q.p[2 * i]; z += q.p[2 * i + 1]; }
      return [x / n, q.y + 2.4, z / n];
    });
    return l;
  }, []);
  useFrame(({ camera }) => {
    const n = AMBIENTE.noche, cx = camera.position.x, cz = camera.position.z;
    const cerca = sitios.map((p) => ({ p, d: Math.hypot(p[0] - cx, p[2] - cz) })).sort((a, b) => a.d - b.d);
    for (let k = 0; k < 2; k++) {
      const c = cerca[k];
      if (!c || n < 0.02) { apagarLuz(SALA0 + k); continue; }
      ponerLuz(SALA0 + k, c.p[0], c.p[1], c.p[2], '#ffcf8f', 16 * n * Math.min(1, Math.max(0, (40 - c.d) / 10)), 16, 1.4);
    }
  });
  return null;
}

/** Hasta dónde llegan las sombras alrededor de uno (m). */
const ALCANCE = TACTIL ? 52 : 70;

/** Si el aparato va justo (la media de 4 s seguidos), se le quita trabajo para el resto de la visita:
 *  en móvil, primero las sombras (menos de 40 fps) y luego algo de resolución (menos de 30); en
 *  ordenadores, primero la resolución y luego las sombras. La fluidez va antes. */
function CalidadSiPuede({ sol }: { sol: React.RefObject<DirectionalLight | null> }) {
  const m = useRef({ espera: 3, t: 0, n: 0, paso: 0 }), setDpr = useThree((s) => s.setDpr), gl = useThree((s) => s.gl);
  useFrame((_, dt) => {
    const a = m.current;
    if (a.paso > 1 || !getUi().dentro) return;
    if (dt > 0.5) { a.t = a.n = 0; return; } // venía de segundo plano
    if (a.espera > 0) { a.espera -= dt; return; } // los primeros segundos aún se están subiendo cosas
    a.t += dt; a.n++;
    if (a.t < 4) return;
    const fps = a.n / a.t, sombras = TACTIL ? a.paso === 0 : a.paso === 1;
    a.t = a.n = 0;
    if (fps >= (TACTIL && sombras ? 40 : 30)) return;
    if (sombras) { if (sol.current) sol.current.castShadow = false; } else setDpr(Math.min(gl.getPixelRatio(), TACTIL ? 1.15 : 1.25));
    a.paso++; a.espera = 2;
  });
  return null;
}

/** Teclas de desarrollo para mover la hora: `[` atrasa y `]` adelanta media hora. */
function TeclasHora() {
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as Element | null)?.tagName === 'INPUT' || (e.target as Element | null)?.tagName === 'TEXTAREA') return;
      if (e.key === '[') moverHora(-0.5);
      if (e.key === ']') moverHora(0.5);
    };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, []);
  return null;
}

/** Cielo, niebla, luz de ambiente, sol o luna y farolas, al día con la hora. */
export function Ambiente({ sol, faroles, ventanas }: { sol: React.RefObject<DirectionalLight | null>; faroles: [number, number, number][]; ventanas: number[] }) {
  const hemi = useRef<HemisphereLight>(null);
  const scene = useThree((s) => s.scene);
  const niebla = useMemo(() => new Fog(new Color(), 180, 3600), []);
  useEffect(() => { scene.fog = niebla; return () => { scene.fog = null; }; }, [scene, niebla]);
  // justo antes de dibujar, con la cámara ya colocada: las luces baratas en coordenadas de la cámara
  useEffect(() => { scene.onBeforeRender = (_r, _s, cam) => prepararLuces(cam); }, [scene]);
  const cuadro = useRef(0);
  useFrame(() => {
    // las luces baratas, en todos los materiales (los que se crean luego, en el siguiente repaso)
    if (cuadro.current++ % 60 === 0) lucesEnEscena(scene);
    actualizarAmbiente();
    const a = AMBIENTE;
    lucesActivas(a.noche > 0.02 ? PLAZAS : 0);
    NOCHE.value = a.noche;
    VENTANAS.value = a.ventanas;
    niebla.color.copy(a.horizonte);
    // de noche la niebla se cierra un poco: lo lejano se pierde en lo oscuro
    niebla.near = 180 - 80 * a.noche;
    niebla.far = 3600 - 2200 * a.noche;
    if (hemi.current) {
      hemi.current.color.copy(a.hemiCielo);
      hemi.current.groundColor.copy(a.hemiSuelo);
      hemi.current.intensity = a.hemiI;
    }
    if (sol.current) {
      sol.current.color.copy(a.sol);
      sol.current.intensity = a.solI;
    }
  });
  return (
    <>
      <Cielo />
      <hemisphereLight ref={hemi} args={['#dfe9f7', '#9c8466', 1.05]} />
      <directionalLight ref={sol} color="#fff0d6" intensity={2.4} castShadow
        shadow-mapSize={TACTIL ? [1024, 1024] : [2048, 2048]} shadow-bias={-0.0004} shadow-normalBias={0.04}
        shadow-camera-left={-ALCANCE} shadow-camera-right={ALCANCE} shadow-camera-top={ALCANCE} shadow-camera-bottom={-ALCANCE}
        shadow-camera-near={1} shadow-camera-far={500} />
      <Farolas faroles={faroles} ventanas={ventanas} />
      <LucesSalas />
      <CalidadSiPuede sol={sol} />
      {import.meta.env.DEV && <TeclasHora />}
    </>
  );
}
