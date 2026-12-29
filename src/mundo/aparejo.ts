import { DataTexture, DoubleSide, LinearFilter, type Material, MeshStandardMaterial, RedFormat, RepeatWrapping, UnsignedByteType } from 'three';

/**
 * Los materiales del pueblo dibujados en el sombreador, sin texturas ni geometría. Cada vértice lleva
 * `aspecto` = (u, v, tipo, L) en metros y el fragmento pinta el despiece sobre el color del vértice.
 *
 * Muros (u a lo largo de la pared, v altura, L largo): 1 sillar, 2 mampostería, 3 revoco, 4 ladrillo,
 * 5 bloque, 6 piedras encaladas con juntas oscuras, 7 mampostería de casa, con mortero claro (la
 * corriente en las casas); 8, encalado gordo y rugoso de corral; la 2, de junta oscura, es la de tapias y muros de contención. Sumando 10 / 20 al tipo se añaden esquinas de
 * sillar al principio / al final de la pared.
 * Tejados (u a lo largo de la cumbrera, v metros desde ella): 101 teja, 102 chapa.
 * Suelos (u a lo largo, v a lo ancho desde el eje, L medio ancho): 103 hormigón, 104 asfalto,
 * 105 camino de tierra, 106 baldosa de acera (v desde la pared), 107 losas de piedra,
 * 108 tablas (u a lo largo de la tabla; también en paredes y techos forrados).
 *
 * El relieve (juntas hundidas, canales de la teja) solo inclina la normal: le da la luz según la hora.
 * `px` es lo que ocupa un píxel: las juntas y el relieve se van apagando a lo lejos, antes de que
 * parpadeen.
 */
export const TEJA_T = 101, CHAPA = 102, HORMIGON = 103, ASFALTO = 104, TIERRA = 105, BALDOSA = 106, LOSAS = 107, TABLAS = 108, LISO = 109;

/**
 * Ruido ya calculado: una textura de 256 × 256 con un valor al azar en cada punto, que se repite.
 * Con `f * f * (3 - 2f)` en las coordenadas, una sola lectura da la misma mancha suave que antes
 * salía de cuatro números al azar por píxel: era lo más caro de todo el sombreado (un 25 %).
 */
const N = 256, RUIDO = { value: null as DataTexture | null };
function texturaRuido() {
  if (RUIDO.value) return RUIDO;
  const px = new Uint8Array(N * N);
  let s = 20261223;
  for (let k = 0; k < px.length; k++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; px[k] = s >>> 24; }
  const t = new DataTexture(px, N, N, RedFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping; t.minFilter = t.magFilter = LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
  RUIDO.value = t;
  return RUIDO;
}
const RUIDO_GLSL = (n: string) => `
uniform sampler2D uRuido;
float ${n}(vec2 p) { vec2 i = floor(p), f = p - i; return textureLod(uRuido, (i + f * f * (3. - 2. * f) + 0.5) / ${N}., 0.).r; }
`;

const GLSL = /* glsl */ `
varying vec4 vAsp;
vec2 gRel = vec2(0.); // pendiente del relieve a lo largo de u y de v
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
${RUIDO_GLSL('ruido')}// Colores en lineal
const vec3 PIEDRA = vec3(0.55, 0.42, 0.24);
const vec3 LLAGA = vec3(0.36, 0.30, 0.22);
const vec3 POLVO = vec3(0.36, 0.28, 0.19);
const vec3 JUNTA = vec3(0.53, 0.47, 0.37);
const vec3 MORTERO = vec3(0.60, 0.49, 0.345);

// Canto redondeado de una pieza de w metros: d a cada borde → pendiente (+ al empezar, − al acabar)
float canto(float f, float w, float b) { return (1. - smoothstep(0., b, f * w)) - (1. - smoothstep(0., b, (1. - f) * w)); }
// Junta de g metros (medio ancho) entre piezas de w, suavizada al tamaño del píxel
float junta(float f, float w, float g, float px) { return 1. - smoothstep(g, g + px, min(f, 1. - f) * w); }

vec3 suelos(vec3 c, float tipo, float u, float v, float L, float px) {
  float cerca = 1. - smoothstep(0.02, 0.09, px);
  vec2 p = vec2(u, v);
  if (tipo == 101.) { // teja árabe: canales que bajan desde la cumbrera, en hiladas solapadas
    float k = 1. - smoothstep(0.05, 0.15, px);
    float col = floor(u / 0.23), fu = fract(u / 0.23);
    float vv = v + h21(vec2(col, 1.)) * 0.05, fila = floor(vv / 0.36), fv = fract(vv / 0.36);
    float t = h21(vec2(col, fila));
    c *= mix(1., 0.8 + 0.4 * t, 1. - smoothstep(0.12, 0.35, px));
    c = mix(c, c * vec3(1.05, 1.08, 0.85) + 0.02, step(0.88, t) * 0.6); // alguna con liquen
    c *= 0.86 + 0.28 * ruido(p * 0.7);
    c *= 1. - k * (0.42 * (1. - smoothstep(0.05, 0.3, abs(fu - 0.5) < 0.5 ? min(fu, 1. - fu) : 0.)) + 0.25 * (1. - smoothstep(0.02, 0.12, fv)));
    c *= 1. + 0.12 * k; // compensa lo que oscurecen las canales: de cerca y de lejos, el mismo tono
    gRel.x = -0.75 * k * cos(fu * 3.14159);
    if (v < 0.17) { gRel = vec2(0., (0.08 - v) * 5. * k); c = mix(c, c * (0.9 + 0.3 * h21(vec2(floor(u / 0.4), 4.))), k); c *= 1. - 0.4 * k * junta(fract(u / 0.4), 0.4, 0.01, px); } // caballete
  } else if (tipo == 109.) { // arena, césped o pintura: solo manchas, sin relieve (son suelos grandes y tiene que salir barato)
    c *= 0.9 + 0.2 * ruido(p * 1.3);
  } else if (tipo == 102.) { // chapa de las naves: greca y algo de óxido
    float k = 1. - smoothstep(0.05, 0.16, px), fu = fract(u / 0.25);
    gRel.x = 0.6 * k * (smoothstep(0.1, 0.16, fu) - smoothstep(0.24, 0.3, fu) - smoothstep(0.6, 0.66, fu) + smoothstep(0.74, 0.8, fu));
    c *= 0.93 + 0.12 * ruido(vec2(u * 1.6, v * 0.25));
  } else if (tipo == 103.) { // hormigón: losas de unos 4,5 m con su junta, manchas y arena en los bordes
    float w = 4.5, fu = fract(u / w), losa = floor(u / w), lado = L > 3. ? step(0., v) : 0.;
    c *= 0.95 + 0.1 * h21(vec2(losa, lado + 2.));
    float n = ruido(p * 0.45), m = ruido(p * 2.3 + 7.);
    c *= 0.87 + 0.16 * n + 0.1 * m;
    c *= 1. + cerca * (h21(floor(p * 90.)) - 0.5) * 0.09;
    float j = junta(fu, w, 0.012, px);
    if (L > 3.) j = max(j, 0.8 * (1. - smoothstep(0.008, 0.008 + px, abs(v)))); // junta central en las anchas
    c *= 1. - 0.34 * j * (1. - smoothstep(0.03, 0.2, px));
    float borde = smoothstep(L - 0.75, L, abs(v) + (m - 0.5) * 0.7);
    c = mix(c, POLVO * (0.85 + 0.3 * m), borde * 0.5);
  } else if (tipo == 104.) { // asfalto: árido, rodadas y parches
    c *= 0.86 + 0.2 * ruido(p * 0.5) + 0.08 * ruido(p * 3.);
    c *= 1. + cerca * (h21(floor(p * 70.)) - 0.5) * 0.3;
    c *= 1. + 0.07 * exp(-pow((abs(v) - L * 0.5) * 2.2, 2.));
    c = mix(c, POLVO, 0.45 * smoothstep(L - 0.4, L, abs(v) + (ruido(p * 2.) - 0.5) * 0.4));
  } else if (tipo == 105.) { // camino: rodadas claras, algo de hierba en medio y borde comido
    float m = ruido(p * 1.7), n = ruido(p * 5.);
    if (abs(v) > L * (0.8 + 0.2 * m)) discard;
    c *= 0.82 + 0.2 * m + 0.14 * n;
    c *= 1. + cerca * (h21(floor(p * 40.)) - 0.5) * 0.18;
    float roda = exp(-pow((abs(v) - 0.72) * 3., 2.));
    c *= 1. + 0.12 * roda;
    if (L > 1.2) c = mix(c, vec3(0.2, 0.22, 0.08) * (0.7 + 0.6 * n), 0.55 * smoothstep(0.35, 0.1, abs(v) + (m - 0.4) * 0.5));
  } else if (tipo == 106.) { // baldosa de acera de 20 cm
    vec2 q = p / 0.2, f = fract(q);
    c *= 0.93 + 0.14 * h21(floor(q)) * cerca + 0.07 * (1. - cerca);
    c *= 0.9 + 0.18 * ruido(p * 1.3);
    float j = max(junta(f.x, 0.2, 0.004, px), junta(f.y, 0.2, 0.004, px));
    c *= 1. - 0.32 * j * cerca;
  } else if (tipo == 108.) { // tablas de 14 cm, a testa cada 2,4 m y sin casar unas con otras
    float w = 0.14, col = floor(v / w), uu = u / 2.4 + h21(vec2(col, 3.)), t = h21(vec2(col, floor(uu)));
    c *= mix(1., 0.8 + 0.4 * t, 1. - smoothstep(0.08, 0.25, px));
    c *= 1. + cerca * (ruido(vec2(u * 2.5 + t * 40., v * 60.)) - 0.5) * 0.28; // la veta
    float j = max(junta(fract(v / w), w, 0.003, px), junta(fract(uu), 2.4, 0.002, px));
    c *= 1. - 0.5 * j * (1. - smoothstep(0.02, 0.09, px));
  } else if (tipo == 107.) { // losas de piedra: el despiece ya va en la geometría; aquí, el grano
    // trozos irregulares de dos a cinco palmos con la junta clara
    float k = 1. - smoothstep(0.05, 0.16, px);
    vec3 lejos = mix(c * 0.93, JUNTA, 0.2);
    if (k > 0.) {
      vec2 q = p / 0.44, n = floor(q), f = q - n, id = n;
      float d1 = 9., d2 = 9.;
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        vec2 g = vec2(float(i), float(j)), o = g + 0.12 + 0.76 * vec2(h21(n + g), h21(n + g + 57.)) - f;
        float d = length(o);
        if (d < d1) { d2 = d1; d1 = d; id = n + g; } else if (d < d2) d2 = d;
      }
      float t = h21(id + 11.), borde = (d2 - d1) * 0.22 + (ruido(p * 16.) - 0.5) * 0.012; // metros a la junta
      vec3 s = c * (0.74 + 0.4 * t) * (0.9 + 0.2 * ruido(p * 9.));
      s = mix(s, vec3(0.36, 0.29, 0.2) * (0.8 + 0.4 * t), step(0.86, h21(id + 23.)) * 0.75); // alguna más tostada
      c = mix(lejos, mix(JUNTA * (0.9 + 0.2 * ruido(p * 5.)), s, smoothstep(0.012, 0.02 + px, borde)), k);
    } else c = lejos;
    c *= 0.9 + 0.2 * ruido(p * 0.6);
  }
  return c;
}

vec3 aparejo(vec3 c, vec4 a) {
  float tipo = floor(a.z + 0.5), u = a.x, v = a.y, L = a.w;
  float px = max(length(vec2(dFdx(u), dFdy(u))), length(vec2(dFdx(v), dFdy(v))));
  if (tipo > 100.) return suelos(c, tipo, u, v, L, px);
  float k = 1. - smoothstep(0.02, 0.1, px); // juntas y relieve
  float esq = floor(tipo / 10.); tipo -= esq * 10.;
  if (esq > 0.5) {
    float fila = floor(v / 0.34), fv = fract(v / 0.34);
    float w = mod(fila, 2.) < 1. ? 0.5 : 0.28;
    bool ini = mod(esq, 2.) > 0.5, fin = esq > 1.5;
    float d = min(ini ? u : 1e3, fin ? L - u : 1e3);
    if (d < w) {
      vec3 s = PIEDRA * (0.86 + 0.22 * h21(vec2(fila, step(L * 0.5, u)))) * (0.92 + 0.16 * ruido(vec2(u, v) * 9.));
      s *= 1. - 0.3 * max(junta(fv, 0.34, 0.008, px), 1. - smoothstep(0.01, 0.01 + px, w - d));
      gRel.y = 0.5 * k * canto(fv, 0.34, 0.03);
      return s;
    }
  }
  vec2 p = vec2(u, v);
  if (tipo == 1.) { // sillar
    float fila = floor(v / 0.31), t0 = h21(vec2(fila, 3.)), w = 0.42 + 0.4 * t0, uu = u + t0 * 2.;
    float col = floor(uu / w), t = h21(vec2(fila, col)), fu = fract(uu / w), fv = fract(v / 0.31);
    c *= 0.84 + 0.26 * t;
    c = mix(c, c * vec3(1.04, 0.95, 0.82), 0.7 * h21(vec2(col, fila + 17.))); // unas más tostadas que otras
    c *= 0.88 + 0.14 * ruido(p * 5.) + 0.1 * ruido(p * 19. + 3.) * k + 0.05 * (1. - k);
    float j = max(junta(fu, w, 0.006, px), junta(fv, 0.31, 0.006, px));
    c *= 1. - 0.34 * j * (1. - smoothstep(0.04, 0.2, px));
    if (k > 0.) gRel = 0.55 * k * vec2(canto(fu, w, 0.028), canto(fv, 0.31, 0.028)) + k * 0.22 * (vec2(ruido(p * 11.), ruido(p * 11. + 31.)) - 0.5); // picado de la piedra
  } else if (tipo == 2.) { // mampostería: hiladas torcidas de piedras de todos los tamaños
    vec2 q = p + (vec2(ruido(p * 4.2), ruido(p * 4.2 + 19.)) - 0.5) * vec2(0.12, 0.075);
    float fila = floor(q.y / 0.21), t0 = h21(vec2(fila, 7.)), w = 0.2 + 0.26 * t0, uu = q.x + t0 * 3.;
    float col = floor(uu / w), t = h21(vec2(fila, col)), fu = fract(uu / w), fv = fract(q.y / 0.21);
    c *= 0.74 + 0.44 * t;
    c = mix(c, c * vec3(0.92, 0.95, 1.02), 0.8 * h21(vec2(col, fila + 5.))); // alguna gris entre las doradas
    c *= 0.93 + 0.14 * ruido(p * 13.) * k + 0.07 * (1. - k);
    float j = max(junta(fu, w, 0.013, px + 0.008), junta(fv, 0.21, 0.013, px + 0.008));
    c = mix(c, LLAGA * (0.9 + 0.2 * t0), 0.62 * j * (1. - smoothstep(0.03, 0.16, px)));
    gRel = 0.6 * k * vec2(canto(fu, w, 0.04), canto(fv, 0.21, 0.04));
  } else if (tipo == 7.) { // mampostería de casa: piedras casi rectas, hiladas finas entre las gruesas y mortero claro
    float y = v + (ruido(vec2(u * 0.9, v * 0.6)) - 0.5) * 0.07, H = 0.66, base = floor(y / H), fy = y - base * H;
    vec2 tr = fy < 0.25 ? vec2(0., 0.25) : fy < 0.35 ? vec2(0.25, 0.1) : vec2(0.35, 0.31); // dónde empieza y cuánto mide la hilada
    float fila = base * 3. + tr.x * 7., t0 = h21(vec2(fila, 13.)), w = tr.y < 0.15 ? 0.24 + 0.2 * t0 : 0.3 + 0.24 * t0;
    float uu = u + t0 * 3. + (ruido(p * 2.3 + 40.) - 0.5) * 0.12, col = floor(uu / w), t = h21(vec2(fila, col));
    float fu = fract(uu / w), fv = (fy - tr.x) / tr.y;
    // esquinas redondeadas y canto comido
    vec2 b = vec2(min(fu, 1. - fu) * w, min(fv, 1. - fv) * tr.y);
    float r = 0.035, borde = r - length(max(r - b, 0.)) + (ruido(p * 17.) - 0.5) * 0.02;
    borde = min(borde, min(b.x, b.y));
    vec3 s = c * (0.76 + 0.3 * t) * (0.86 + 0.16 * ruido(p * 8.) + 0.12 * ruido(p * 27.));
    s = mix(s, s * vec3(1.05, 0.93, 0.78), 0.8 * h21(vec2(col, fila + 5.)));
    float piedra = smoothstep(0.012, 0.018 + px, borde);
    c = mix(mix(s, MORTERO, 0.22), mix(MORTERO * (0.92 + 0.14 * ruido(p * 6.)), s, piedra), 1. - smoothstep(0.03, 0.14, px));
    if (k > 0.) gRel = 0.35 * k * piedra * (vec2(ruido(p * 13.), ruido(p * 13. + 31.)) - 0.5); // piedra picada, junta casi a ras
    gRel.y += 0.25 * k * canto(fv, tr.y, 0.03);
  } else if (tipo == 3.) { // revoco: manchas grandes, chorretones y el grano de la llana
    float n = ruido(p * 0.8) * 0.6 + ruido(p * 3.3) * 0.4;
    c *= 0.9 + 0.11 * n + 0.05 * ruido(vec2(u * 2.6, v * 0.22));
    if (k > 0.) gRel = k * 0.06 * (vec2(ruido(p * 16.), ruido(p * 16. + 31.)) - 0.5);
  } else if (tipo == 8.) { // encalado gordo sobre la piedra: bultos y rebabas de la cal, con mugre abajo
    vec2 q = p * vec2(11., 15.) + (vec2(ruido(p * 4.), ruido(p * 4. + 23.)) - 0.5) * 1.6;
    float n = ruido(q), n2 = ruido(q * 2.3 + 9.);
    c *= 0.8 + 0.13 * ruido(p * 0.9) + 0.12 * mix(0.5, n, k) + 0.07 * mix(0.5, n2, k);
    c = mix(c, POLVO, 0.3 * (1. - smoothstep(0.1, 1.1, v + ruido(p * 2.) * 0.5)));
    if (k > 0.) gRel = k * 0.38 * vec2(ruido(q + vec2(0.35, 0.)) - n, ruido(q + vec2(0., 0.35)) - n) * 2.;
  } else if (tipo == 4.) { // ladrillo
    float cerca = 1. - smoothstep(0.012, 0.05, px);
    float fila = floor(v / 0.075), uu = u + mod(fila, 2.) * 0.13, fu = fract(uu / 0.26), fv = fract(v / 0.075);
    c *= mix(0.97, 0.84 + 0.28 * h21(vec2(fila, floor(uu / 0.26))), cerca);
    c *= 0.94 + 0.12 * ruido(p * 1.2);
    c = mix(c, vec3(0.55, 0.5, 0.45), mix(0.13, 0.7 * max(junta(fu, 0.26, 0.005, px), junta(fv, 0.075, 0.005, px)), cerca));
    gRel = 0.4 * cerca * vec2(canto(fu, 0.26, 0.012), canto(fv, 0.075, 0.012));
  } else if (tipo == 6.) { // piedras grandes encaladas con las juntas pintadas de gris oscuro, torcidas
    float fila = floor(v / 0.46), t0 = h21(vec2(fila, 11.)), w = 0.6 + 0.35 * t0;
    float uu = u + t0 * 2. + (fract(v / 0.46) - 0.5) * (h21(vec2(fila, 5.)) - 0.5) * 0.5;
    float col = floor(uu / w), t = h21(vec2(fila, col));
    c *= 0.95 + 0.07 * t;
    float fu = fract(uu / w), fv = fract(v / 0.46 + (fract(u * 0.9) - 0.5) * (t - 0.5) * 0.12);
    c = mix(c, vec3(0.12), max(junta(fu, w, 0.016, px), junta(fv, 0.46, 0.012, px)));
  } else if (tipo == 5.) { // bloque
    float fila = floor(v / 0.2), uu = u + mod(fila, 2.) * 0.2, fu = fract(uu / 0.4), fv = fract(v / 0.2);
    c *= 0.93 + 0.1 * h21(vec2(fila, floor(uu / 0.4))) * k + 0.05 * (1. - k);
    c *= 1. - 0.2 * k * max(junta(fu, 0.4, 0.005, px), junta(fv, 0.2, 0.005, px));
    gRel = 0.3 * k * vec2(canto(fu, 0.4, 0.015), canto(fv, 0.2, 0.015));
  }
  return c;
}
`;

/** Inclina la normal según el relieve: T a lo largo de u, B hacia arriba por la pared o el faldón. */
const RELIEVE = /* glsl */ `
if (gRel.x != 0. || gRel.y != 0.) {
  vec3 arriba = normalize(viewMatrix[1].xyz);
  vec3 T = cross(arriba, normal);
  float lt = length(T);
  if (lt > 0.05) {
    T /= lt;
    vec3 B = cross(normal, T);
    // el sentido de T, el mismo en que crece u
    T *= sign(dot(T, dFdx(vViewPosition)) * dFdx(vAsp.x) + dot(T, dFdy(vViewPosition)) * dFdy(vAsp.x)) * -1.;
    normal = normalize(normal - T * gRel.x - B * gRel.y * (vAsp.z > 100. ? -1. : 1.));
  }
}
`;

/** Añade el aparejo a un material estándar con colores por vértice (se encadena con lo que tenga). */
export function conAparejo<M extends Material>(m: M): M {
  const antes = m.onBeforeCompile.bind(m), clave = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => {
    antes(s, r);
    s.uniforms.uRuido = texturaRuido();
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aspecto;\nvarying vec4 vAsp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAsp = aspecto;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + GLSL)
      .replace('#include <color_fragment>', '#include <color_fragment>\nif (vAsp.z > 0.5) diffuseColor.rgb = aparejo(diffuseColor.rgb, vAsp);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + RELIEVE);
  };
  m.customProgramCacheKey = () => clave + '+aparejo';
  return m;
}

export function materialMuros() {
  return conAparejo(new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, metalness: 0, side: DoubleSide }));
}

/**
 * Terreno: manchas y grano sobre el color de cada cara, que de cerca eran triángulos lisos. En lo
 * verde, matas de hierba; en lo pardo, tierra con piedrecillas. Va por la posición en el mundo.
 */
export function conTerreno<M extends Material>(m: M): M {
  const antes = m.onBeforeCompile.bind(m), clave = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => {
    antes(s, r);
    s.uniforms.uRuido = texturaRuido();
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
float hT(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
${RUIDO_GLSL('rT')}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  float lejosT = length(vViewPosition);
  if (lejosT < 260.) {
    vec2 q = (transpose(mat3(viewMatrix)) * (-vViewPosition) + cameraPosition).xz;
    vec3 c0 = diffuseColor.rgb;
    float verde = smoothstep(0., 0.05, c0.g - c0.r);
    float a = rT(q * 0.33), b = rT(q * 1.7 + 5.);
    vec3 c1 = c0 * (0.8 + 0.22 * a + 0.2 * b);
    if (lejosT < 45.) {
      float n = rT(q * mix(vec2(9.), vec2(16., 7.), verde)), g = hT(floor(q * 34.));
      float cT = 1. - smoothstep(18., 45., lejosT);
      c1 *= 1. + cT * ((n - 0.5) * mix(0.2, 0.55, verde) + (g - 0.5) * 0.12);
      c1 = mix(c1, vec3(0.42, 0.36, 0.28), cT * (1. - verde) * 0.5 * smoothstep(0.8, 0.88, rT(q * 15. + 40.))); // piedrecillas
    }
    // en los cortes del terreno asoma la arenisca, a estratos
    vec3 q3 = transpose(mat3(viewMatrix)) * (-vViewPosition) + cameraPosition;
    float corte = smoothstep(0.93, 0.86, abs(normalize(cross(dFdx(q3), dFdy(q3))).y));
    if (corte > 0.) {
      float e = rT(vec2(q3.y * 2.6 + a * 1.5, (q.x + q.y) * 0.12)), g2 = rT(q * 3.1 + q3.y * 4.);
      vec3 roca = mix(vec3(0.4, 0.27, 0.115), vec3(0.62, 0.45, 0.22), e) * (0.75 + 0.45 * g2);
      c1 = mix(c1, roca, corte * smoothstep(0.3, 0.52, a * 0.55 + b * 0.45) * 0.9);
    }
    // en la tierra crecen corros de hierba
    c1 = mix(c1, vec3(0.17, 0.2, 0.07) * (0.7 + 0.6 * b), (1. - verde) * 0.45 * smoothstep(0.62, 0.8, a * 0.7 + b * 0.3));
    diffuseColor.rgb = mix(c1, c0, smoothstep(140., 260., lejosT));
  }
}`);
  };
  m.customProgramCacheKey = () => clave + '+terreno';
  return m;
}
