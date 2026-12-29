import { AMBIENTE } from './hora';
import { BufferGeometry, Color, Float32BufferAttribute, type Material } from 'three';

/**
 * Lo que se enciende de noche, sin luces de verdad: los faroles de las farolas y algunas ventanas.
 * Se buscan por su color en las mallas ya hechas (los faroles son '#efe2b4' o '#f3ecd2'; el cristal
 * de las ventanas, '#2a2724') y se marcan con un atributo `brillo` por vértice (1 farol, 2 ventana
 * encendida, 3 las que nunca se encienden). El sombreador les suma luz propia según `NOCHE.value`
 * (0 de día, 1 de noche), y a los cristales, un reflejo del cielo y de las casas de enfrente.
 */

export const NOCHE = { value: 0 };
/** Fracción de ventanas con luz (cambia con la hora: muchas al anochecer, casi ninguna de madrugada). */
export const VENTANAS = { value: 0 };
/** Como mucho, cuántas ventanas se encienden (las demás nunca: así hay menos halos que dibujar). */
export const MAX_VENTANAS = 0.4;

const FAROL = [new Color('#efe2b4'), new Color('#f3ecd2')];
const CRISTAL = new Color('#2a2724');
const igual = (c: Color, r: number, g: number, b: number) => Math.abs(c.r - r) + Math.abs(c.g - g) + Math.abs(c.b - b) < 0.004;

/** Azar repetible a partir de un número (mismas ventanas encendidas en cada visita). */
function azar(n: number) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }

/**
 * Marca faroles y ventanas de una geometría (sin índices, un color por cara) y devuelve dónde
 * están los faroles: el centro de cada grupo de caras de farol a menos de 0,6 m entre sí.
 * Con `ventanas`, marca también las ventanas; las que se pueden encender van a `encendibles`
 * como [x, y, z, azar, …] (para verlas encendidas desde lejos).
 */
export function marcarBrillo(g: BufferGeometry, ventanas = false, encendibles?: number[]): [number, number, number][] {
  const pos = g.getAttribute('position'), col = g.getAttribute('color');
  if (!pos || !col) return [];
  const n = pos.count, brillo = new Float32Array(n), cs = col.array, paso = col.itemSize, u = col.normalized ? 1 / 65535 : 1;
  const faroles: { x: number; y: number; z: number; n: number }[] = [];
  let racha = -1, azarV = 0; // caras de cristal seguidas = la misma ventana
  for (let v = 0; v < n; v += 3) {
    const r = cs[v * paso] * u, gg = cs[v * paso + 1] * u, b = cs[v * paso + 2] * u;
    if (FAROL.some((c) => igual(c, r, gg, b))) {
      racha = -1;
      for (let k = 0; k < 3; k++) brillo[v + k] = 1;
      const x = (pos.getX(v) + pos.getX(v + 1) + pos.getX(v + 2)) / 3;
      const y = (pos.getY(v) + pos.getY(v + 1) + pos.getY(v + 2)) / 3;
      const z = (pos.getZ(v) + pos.getZ(v + 1) + pos.getZ(v + 2)) / 3;
      const f = faroles.find((q) => Math.abs(q.x / q.n - x) < 0.6 && Math.abs(q.y / q.n - y) < 0.6 && Math.abs(q.z / q.n - z) < 0.6);
      if (f) { f.x += x; f.y += y; f.z += z; f.n++; } else faroles.push({ x, y, z, n: 1 });
    } else if (ventanas && igual(CRISTAL, r, gg, b)) {
      if (racha < 0) {
        racha = v; azarV = azar(pos.getX(v) * 0.37 + pos.getZ(v) * 0.73 + pos.getY(v) * 1.31) / MAX_VENTANAS;
        if (azarV < 1) encendibles?.push(pos.getX(v), pos.getY(v), pos.getZ(v), azarV * MAX_VENTANAS);
      }
      for (let k = 0; k < 3; k++) brillo[v + k] = 2 + Math.min(1, azarV * MAX_VENTANAS); // 3 = nunca se enciende
    } else racha = -1;
  }
  g.setAttribute('brillo', new Float32BufferAttribute(brillo, 1));
  return faroles.map((f) => [f.x / f.n, f.y / f.n, f.z / f.n]);
}

/** Añade a un material (con colores por vértice) la luz propia de faroles y ventanas. */
export function conBrillo<M extends Material>(m: M): M {
  const antes = m.onBeforeCompile.bind(m);
  m.onBeforeCompile = (s, r) => {
    antes(s, r);
    s.uniforms.uNoche = NOCHE;
    s.uniforms.uVentanas = VENTANAS;
    s.uniforms.uCieloAlto = { value: AMBIENTE.cenit };
    s.uniforms.uCieloBajo = { value: AMBIENTE.horizonte };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float brillo;\nvarying float vBrillo;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBrillo = brillo;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNoche;\nuniform float uVentanas;\nuniform vec3 uCieloAlto;\nuniform vec3 uCieloBajo;\nvarying float vBrillo;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  if (vBrillo > 1.5) {
    if (vBrillo - 2.0 < uVentanas) totalEmissiveRadiance += vec3(1.0, 0.62, 0.26) * 1.1 * uNoche;
    // cristal: refleja el cielo por arriba y las casas de enfrente por abajo, más cuanto más de lado se mira
    vec3 haciaOjo = normalize(vViewPosition);
    vec3 rebote = transpose(mat3(viewMatrix)) * reflect(-haciaOjo, normal);
    float deLado = pow(1.0 - max(dot(haciaOjo, normal), 0.0), 3.0);
    vec3 cielo = mix(uCieloBajo, uCieloAlto, smoothstep(0.1, 0.8, rebote.y));
    vec3 enfrente = uCieloBajo * vec3(0.13, 0.12, 0.11);
    totalEmissiveRadiance += mix(enfrente, cielo, smoothstep(0.18, 0.5, rebote.y + rebote.x * 0.12)) * (0.2 + 0.6 * deLado);
  }
  else if (vBrillo > 0.5) totalEmissiveRadiance += vec3(1.0, 0.78, 0.45) * 4.0 * uNoche;`);
  };
  m.customProgramCacheKey = () => 'brillo';
  return m;
}
