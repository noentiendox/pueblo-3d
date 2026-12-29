import { ponerOclusion } from './oclusion';
import { type Camera, Color, type Material, Matrix3, type Object3D, Vector3, Vector4 } from 'three';

/**
 * Luces baratas para la noche (farolas y salas).
 *
 * Las luces de Three (PointLight, SpotLight) cuestan en cada píxel de cada material aunque estén
 * apagadas: con 13 la web iba un 37 % más lenta también de día. Estas son solo luz difusa,
 * calculada a mano en un bucle que se añade a los materiales: de día el bucle no da ni una vuelta
 * (`uLN` = 0) y de noche cada luz cuesta unas pocas operaciones por píxel.
 *
 * La atenuación es la misma que la de Three (distancia de corte y caída), así que se ven igual.
 * Cada luz ocupa una plaza fija (`ponerLuz`), en coordenadas del mundo. Antes de dibujar
 * (`prepararLuces`), las encendidas se juntan al principio y se pasan a coordenadas de la cámara:
 * el sombreador solo recorre las que dan luz y no hace cuentas de matrices.
 */

export const MAX_LUCES = 16;
const nuevas = (w = 0) => Array.from({ length: MAX_LUCES }, () => new Vector4(0, 0, 0, w));
// plazas, en el mundo
const P = nuevas(); // x, y, z, distancia de corte
const C = nuevas(); // color × intensidad, caída
const D = nuevas(-2); // dirección, cos del cono (−2 = sin cono)
const E = nuevas(); // cos de la penumbra
// lo que ve el sombreador: solo las encendidas, en coordenadas de la cámara
const UP = nuevas(), UC = nuevas(), UD = nuevas(-2), UE = nuevas();
const UNI = { uLN: { value: 0 }, uLP: { value: UP }, uLC: { value: UC }, uLD: { value: UD }, uLE: { value: UE } };
let activas = 0;

const tmp = new Color();
/** Pone la luz de la plaza `i`. Con `dir` y `angulo` es un foco (como un SpotLight). */
export function ponerLuz(i: number, x: number, y: number, z: number, color: Color | string, intensidad: number, distancia: number, caida: number,
  foco?: { dx: number; dy: number; dz: number; angulo: number; penumbra: number }) {
  P[i].set(x, y, z, distancia);
  tmp.set(color);
  C[i].set(tmp.r * intensidad, tmp.g * intensidad, tmp.b * intensidad, caida);
  if (foco) {
    const l = Math.hypot(foco.dx, foco.dy, foco.dz) || 1;
    D[i].set(foco.dx / l, foco.dy / l, foco.dz / l, Math.cos(foco.angulo));
    E[i].x = Math.cos(foco.angulo * (1 - foco.penumbra));
  } else D[i].w = -2;
}
export function apagarLuz(i: number) { C[i].set(0, 0, 0, C[i].w); }
/** Cuántas plazas se miran: 0 de día (el sombreador no da ni una vuelta). */
export function lucesActivas(n: number) { activas = n; }

const v = new Vector3(), m3 = new Matrix3();
/** Antes de dibujar: junta las luces encendidas y las pasa a coordenadas de la cámara. */
export function prepararLuces(camara: Camera) {
  const vista = camara.matrixWorldInverse;
  m3.setFromMatrix4(vista);
  let n = 0;
  for (let i = 0; i < activas; i++) {
    const c = C[i];
    if (c.x + c.y + c.z <= 0) continue;
    v.set(P[i].x, P[i].y, P[i].z).applyMatrix4(vista);
    UP[n].set(v.x, v.y, v.z, P[i].w);
    UC[n].copy(c);
    if (D[i].w > -1.5) { v.set(D[i].x, D[i].y, D[i].z).applyMatrix3(m3).normalize(); UD[n].set(v.x, v.y, v.z, D[i].w); UE[n].copy(E[i]); }
    else UD[n].w = -2;
    n++;
  }
  UNI.uLN.value = n;
}

const GLSL_PARS = /* glsl */ `
#define MAX_LUCES ${MAX_LUCES}
uniform int uLN;
uniform vec4 uLP[MAX_LUCES];
uniform vec4 uLC[MAX_LUCES];
uniform vec4 uLD[MAX_LUCES];
uniform vec4 uLE[MAX_LUCES];
`;
const GLSL_LUCES = /* glsl */ `
for (int i = 0; i < MAX_LUCES; i++) {
  if (i >= uLN) break;
  vec4 lc = uLC[i];
  vec3 L = uLP[i].xyz - geometryPosition;
  float d = length(L);
  float corte = uLP[i].w;
  if (d >= corte) continue;
  L /= d;
  float a = 1.0 / max(exp2(lc.w * log2(d)), 0.01);
  float k = d / corte; k *= k; k *= k;
  a *= (1.0 - k) * (1.0 - k);
  vec4 ld = uLD[i];
  if (ld.w > -1.5) {
    a *= smoothstep(ld.w, uLE[i].x, dot(-L, ld.xyz));
  }
  // el relieve solo matiza la luz de la pared lisa: de refilón, si no, salía a manchas negras
  float liso = dot(nonPerturbedNormal, L);
  float ndl = max(liso, 0.0) * clamp(1.0 + (dot(geometryNormal, L) - liso) * 1.3, 0.55, 1.5);
  reflectedLight.directDiffuse += lc.rgb * (a * ndl) * BRDF_Lambert(material.diffuseColor);
}
`;

/** Añade las luces baratas y la oclusión (oclusion.ts) a un material estándar (se encadena con el onBeforeCompile que tenga). */
export function conLuces<M extends Material>(m: M): M {
  if (m.userData.luces) return m;
  m.userData.luces = true;
  const antes = m.onBeforeCompile.bind(m), clave = m.customProgramCacheKey(); // la de antes (la suya propia)
  m.onBeforeCompile = (s, r) => {
    antes(s, r);
    ponerOclusion(s);
    Object.assign(s.uniforms, UNI);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + GLSL_PARS)
      .replace('#include <lights_fragment_end>', GLSL_LUCES + '\n#include <lights_fragment_end>');
  };
  m.customProgramCacheKey = () => clave + '+luces';
  m.needsUpdate = true;
  return m;
}

/** Pone las luces baratas en todos los materiales estándar de la escena que aún no las tengan. */
export function lucesEnEscena(escena: Object3D) {
  escena.traverse((o) => {
    const mat = (o as { material?: Material | Material[] }).material;
    for (const m of Array.isArray(mat) ? mat : mat ? [mat] : []) {
      if ((m as { isMeshStandardMaterial?: boolean }).isMeshStandardMaterial && !m.userData.luces) conLuces(m);
    }
  });
}
