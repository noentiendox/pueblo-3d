import {
  ClampToEdgeWrapping, DataTexture, DataUtils, HalfFloatType, LinearFilter, RedFormat, RGFormat, UnsignedByteType, Vector4,
} from 'three';
import { caja, type Datos } from '../datos';

/**
 * Oclusión del ambiente: lo que oscurece el pie de los muros, los rincones y las calles estrechas,
 * donde llega menos cielo. Sin ella las casas y los árboles parecen flotar.
 *
 * No se calcula en pantalla (caro en el móvil): al montar el pueblo se pinta un plano visto desde
 * arriba con lo que tapa el cielo (casas, tapias y copas) y se difumina con dos radios, uno corto
 * (contacto) y otro ancho (la calle entera). Cada píxel lee ese plano y la cota del terreno, y según
 * lo alto que esté sobre el suelo se queda con más o menos sombra: dos lecturas de textura.
 */
const UNI = {
  uOcPlano: { value: null as DataTexture | null }, uOcCota: { value: null as DataTexture | null },
  uOcCaja: { value: new Vector4() }, // x0, z0, 1/ancho, 1/fondo
  uOcCotaUV: { value: new Vector4() }, // escala y desfase para caer en el centro de las muestras
};

/** Metros por celda del plano, y radios (m) del difuminado de contacto y del de calle. */
const CELDA = 0.7, CERCA = 1.1, LEJOS = 5;

/** Rellena un polígono (con huecos, par-impar) en el plano, quedándose con el valor más alto (o el nuevo, con `encima`). */
export function rellenar(v: Float32Array, nx: number, nz: number, x0: number, z0: number, anillos: number[][], valor: number, encima = false, celda = CELDA) {
  const b = caja(anillos[0]);
  const j0 = Math.max(0, Math.floor((b.z0 - z0) / celda)), j1 = Math.min(nz - 1, Math.ceil((b.z1 - z0) / celda));
  const cortes: number[] = [];
  for (let j = j0; j <= j1; j++) {
    const z = z0 + (j + 0.5) * celda;
    cortes.length = 0;
    for (const p of anillos) {
      for (let a = 0, c = p.length - 2; a < p.length; c = a, a += 2) {
        const za = p[a + 1], zc = p[c + 1];
        if (za > z !== zc > z) cortes.push(p[a] + ((p[c] - p[a]) * (z - za)) / (zc - za));
      }
    }
    cortes.sort((m, n) => m - n);
    for (let k = 0; k + 1 < cortes.length; k += 2) {
      const i0 = Math.max(0, Math.ceil((cortes[k] - x0) / celda - 0.5)), i1 = Math.min(nx - 1, Math.floor((cortes[k + 1] - x0) / celda - 0.5));
      for (let i = i0; i <= i1; i++) v[j * nx + i] = encima ? valor : Math.max(v[j * nx + i], valor);
    }
  }
}

/** Media móvil de radio r celdas en las dos direcciones, dos veces (casi una gaussiana). */
function difuminar(v: Float32Array, nx: number, nz: number, r: number): Float32Array {
  let a = v.slice(), b = new Float32Array(v.length);
  const w = 1 / (2 * r + 1);
  const pasada = (n: number, m: number, salto: number, linea: number) => {
    for (let l = 0; l < m; l++) {
      const o = l * linea;
      let s = 0;
      for (let k = -r; k <= r; k++) s += a[o + Math.min(n - 1, Math.max(0, k)) * salto];
      for (let k = 0; k < n; k++) {
        b[o + k * salto] = s * w;
        s += a[o + Math.min(n - 1, k + r + 1) * salto] - a[o + Math.max(0, k - r) * salto];
      }
    }
    [a, b] = [b, a];
  };
  for (let k = 0; k < 2; k++) { pasada(nx, nz, 1, nx); pasada(nz, nx, nx, 1); }
  return a;
}

/** Prepara el plano de oclusión del casco (una vez, al montar el pueblo). `salas`: recintos a los que se entra. */
export function prepararOclusion(d: Datos, salas: number[][]) {
  const c = d.casco, ancho = (c.nx - 1) * c.paso, fondo = (c.nz - 1) * c.paso;
  const nx = Math.round(ancho / CELDA), nz = Math.round(fondo / CELDA);
  const v = new Float32Array(nx * nz);
  for (const e of d.edificios) rellenar(v, nx, nz, c.x0, c.z0, [e.p, ...(e.huecos ?? [])], 1);
  // tapias: una franja estrecha
  for (const [k, t] of (d.tapias ?? []).entries()) {
    const tipo = d.tapiaTipos?.[k]?.tipo;
    if (tipo === 'malla' || tipo === 'verja' || tipo === 'barandilla') continue; // dejan pasar la luz
    for (let i = 0; i + 3 < t.length; i += 2) {
      const l = Math.hypot(t[i + 2] - t[i], t[i + 3] - t[i + 1]) || 1;
      const ox = (-(t[i + 3] - t[i + 1]) / l) * 0.5, oz = ((t[i + 2] - t[i]) / l) * 0.5;
      rellenar(v, nx, nz, c.x0, c.z0, [[t[i] + ox, t[i + 1] + oz, t[i + 2] + ox, t[i + 3] + oz, t[i + 2] - ox, t[i + 3] - oz, t[i] - ox, t[i + 1] - oz]], 0.6);
    }
  }
  for (const [x, z, r] of d.arboles ?? []) {
    const p: number[] = [];
    for (let k = 0; k < 8; k++) p.push(x + r * 0.9 * Math.cos((k * Math.PI) / 4), z + r * 0.9 * Math.sin((k * Math.PI) / 4));
    rellenar(v, nx, nz, c.x0, c.z0, [p], 0.75);
  }
  // dentro de las salas se entra: que no salgan negras
  for (const p of salas) rellenar(v, nx, nz, c.x0, c.z0, [p], 0.4, true);
  const cerca = difuminar(v, nx, nz, Math.max(1, Math.round(CERCA / CELDA))), lejos = difuminar(v, nx, nz, Math.round(LEJOS / CELDA));
  const px = new Uint8Array(nx * nz * 2);
  for (let k = 0; k < nx * nz; k++) { px[2 * k] = cerca[k] * 255; px[2 * k + 1] = lejos[k] * 255; }
  const plano = new DataTexture(px, nx, nz, RGFormat, UnsignedByteType);
  const alturas = new Uint16Array(c.nx * c.nz);
  for (let k = 0; k < alturas.length; k++) alturas[k] = DataUtils.toHalfFloat(c.v[k] / 10);
  const cota = new DataTexture(alturas, c.nx, c.nz, RedFormat, HalfFloatType);
  for (const t of [plano, cota]) {
    t.minFilter = t.magFilter = LinearFilter;
    t.wrapS = t.wrapT = ClampToEdgeWrapping;
    t.unpackAlignment = 1;
    t.needsUpdate = true;
  }
  UNI.uOcPlano.value?.dispose(); UNI.uOcCota.value?.dispose();
  UNI.uOcPlano.value = plano; UNI.uOcCota.value = cota;
  UNI.uOcCaja.value.set(c.x0, c.z0, 1 / ancho, 1 / fondo);
  UNI.uOcCotaUV.value.set((c.nx - 1) / c.nx, (c.nz - 1) / c.nz, 0.5 / c.nx, 0.5 / c.nz);
}

const PARS = /* glsl */ `
uniform sampler2D uOcPlano;
uniform highp sampler2D uOcCota;
uniform vec4 uOcCaja;
uniform vec4 uOcCotaUV;
`;
const CUERPO = /* glsl */ `
{
  mat3 aMundo = transpose(mat3(viewMatrix));
  vec3 pM = aMundo * (-vViewPosition) + cameraPosition;
  vec3 nM = aMundo * normal;
  vec2 uvO = (pM.xz - uOcCaja.xy) * uOcCaja.zw;
  if (uvO.x > 0. && uvO.y > 0. && uvO.x < 1. && uvO.y < 1.) {
    // los muros miran el plano un poco hacia fuera: en su propia línea la mitad ya es la casa
    vec2 oc = texture2D(uOcPlano, uvO + nM.xz * 0.9 * uOcCaja.zw).rg;
    float alt = pM.y - texture2D(uOcCota, uvO * uOcCotaUV.xy + uOcCotaUV.zw).r;
    float h = max(alt, 0.);
    float pared = 1. - abs(nM.y);
    float contacto = max(oc.r * (1. - pared), pared * 0.55) * exp(-h * 1.5);
    float calle = oc.g * exp(-h * 0.22) * (0.65 + 0.35 * pared);
    float ao = (1. - 0.7 * contacto) * (1. - 0.45 * calle);
    if (pared > 0.6 && alt > -0.5 && h < 2.2) { // humedad y barro al pie de las fachadas, a manchas
      float q = pM.x + pM.z * 1.3, m = 0.5 + 0.25 * sin(q * 1.7) + 0.25 * sin(q * 4.3 + 1.);
      float sucio = 0.3 * m * (1. - smoothstep(0.1, 0.5 + 1.6 * m, h));
      vec3 barro = mix(vec3(1.), vec3(0.72, 0.62, 0.5), sucio);
      reflectedLight.indirectDiffuse *= barro; reflectedLight.directDiffuse *= barro;
    }
    reflectedLight.indirectDiffuse *= ao;
    reflectedLight.directDiffuse *= 1. - 0.3 * contacto;
  }
}
`;

/** Añade la oclusión a un material estándar (lo hace `conLuces` con todos los de la escena). */
export function ponerOclusion(s: { uniforms: Record<string, unknown>; fragmentShader: string }) {
  Object.assign(s.uniforms, UNI);
  s.fragmentShader = s.fragmentShader
    .replace('#include <common>', '#include <common>\n' + PARS)
    .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + CUERPO);
}
