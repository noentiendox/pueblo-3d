import { Color, Vector3 } from 'three';

/**
 * Hora del día en el pueblo: la posición del sol sale de la hora real (o de la que se pida) y de
 * ella los colores del cielo, la niebla y las luces. Todo se calcula en el navegador.
 *
 * - `?hora=20.5`: fija la hora (hora del pueblo, la de hoy).
 * - `?ciclo=90`: pasa un día entero en 90 s, para ver el ciclo (empieza en la hora pedida o en la de ahora).
 * - En desarrollo, `[` y `]` atrasan y adelantan media hora.
 */

let LAT = 40, LON = -4;
/** Dónde está el pueblo (public/data/pueblo.json, `origen`). */
export function situar(lat: number, lon: number) { LAT = lat; LON = lon; actualizarAmbiente(); }
const RAD = Math.PI / 180;
const URL_ = new URLSearchParams(globalThis.location?.search ?? "");

/** Elevación y acimut (desde el norte) en el pueblo de un astro de ascensión recta `ra` y
 *  declinación `dec`, `d` días después de J2000. */
function horizontales(d: number, ra: number, dec: number) {
  const gmst = (((18.697374558 + 24.06570982441908 * d) % 24) + 24) % 24;
  const H = (gmst * 15 + LON) * RAD - ra;
  const la = LAT * RAD;
  const el = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(la) - Math.sin(la) * Math.cos(H));
  return { el, az };
}
const oblicuidad = (d: number) => (23.439 - 0.00000036 * d) * RAD;
function ecuatoriales(l: number, b: number, e: number) {
  return {
    ra: Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l)),
    dec: Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l)),
  };
}
function solEcuatorial(d: number) {
  const g = (357.529 + 0.98560028 * d) * RAD;
  const L = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  return ecuatoriales(L, 0, oblicuidad(d));
}

/** Posición del sol (elevación y acimut desde el norte, en radianes) para un instante. Fórmulas
 *  simplificadas del almanaque (error de unas décimas de grado, de sobra para esto). */
export function posicionSol(t: number) {
  const d = t / 86400000 - 10957.5; // días desde J2000
  const { ra, dec } = solEcuatorial(d);
  return horizontales(d, ra, dec);
}

/** Posición de la luna y qué fracción de ella está iluminada (0 nueva, 1 llena). Fórmulas
 *  simplificadas (error de menos de un grado: no se nota en el cielo). */
export function posicionLuna(t: number) {
  const d = t / 86400000 - 10957.5;
  const L = (218.316 + 13.176396 * d) * RAD, M = (134.963 + 13.064993 * d) * RAD, F = (93.272 + 13.22935 * d) * RAD;
  const { ra, dec } = ecuatoriales(L + 6.289 * RAD * Math.sin(M), 5.128 * RAD * Math.sin(F), oblicuidad(d));
  const dist = 385001 - 20905 * Math.cos(M), s = solEcuatorial(d), dSol = 149598000;
  const phi = Math.acos(Math.sin(s.dec) * Math.sin(dec) + Math.cos(s.dec) * Math.cos(dec) * Math.cos(s.ra - ra));
  const inc = Math.atan2(dSol * Math.sin(phi), dist - dSol * Math.cos(phi));
  return { ...horizontales(d, ra, dec), fraccion: (1 + Math.cos(inc)) / 2 };
}

/** Dirección hacia un astro en los ejes del mundo (x este, y arriba, z sur). */
function direccion(el: number, az: number, v: Vector3) {
  return v.set(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az));
}

/** Hora del pueblo (en horas, con decimales) de un instante. */
const FORMATO = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' });
export function horaLocal(t: number) {
  const p = FORMATO.formatToParts(new Date(t));
  const n = (k: string) => Number(p.find((x) => x.type === k)?.value ?? 0);
  return n('hour') + n('minute') / 60 + n('second') / 3600;
}

// --- El reloj del juego: el real, o uno desplazado / acelerado -------------------------------
const inicio = Date.now();
let desfase = 0; // ms que se suman a la hora real
const fija = URL_.get('hora');
const hayFija = fija !== null && fija !== '' && !Number.isNaN(Number(fija));
if (hayFija) desfase = (Number(fija) - horaLocal(inicio)) * 3600000;
const ciclo = Number(URL_.get('ciclo')) || 0; // segundos que dura un día entero

/** Instante (ms) que se está viendo en el pueblo: el real, salvo ?hora o ?ciclo. */
export function ahora() {
  const real = Date.now();
  if (hayFija && !ciclo) return inicio + desfase; // hora fija: no avanza
  if (ciclo) return inicio + desfase + ((real - inicio) * 86400) / ciclo;
  return real + desfase;
}

/** Adelanta o atrasa la hora del pueblo (las teclas de desarrollo). */
export function moverHora(horas: number) { desfase += horas * 3600000; }

// --- Colores según la altura del sol --------------------------------------------------------
type Paleta = {
  cenit: string; medio: string; horizonte: string; resplandor: string; // cielo
  sol: string; solI: number; // luz directa (sol o luna)
  hemiCielo: string; hemiSuelo: string; hemiI: number; // luz de ambiente
  noche: number; // 0 de día, 1 de noche: farolas, ventanas, estrellas
  nubeLuz: string; nubeSombra: string; // nubes: el lado que da al sol y la panza
};
/** Paletas por elevación del sol (grados), de la noche cerrada al pleno día. */
const PALETAS: [number, Paleta][] = [
  [-18, { nubeLuz: '#1b2335', nubeSombra: '#0d1322', cenit: '#0a1222', medio: '#142038', horizonte: '#1f2b45', resplandor: '#000000', sol: '#9fb4e0', solI: 0.42, hemiCielo: '#7088b8', hemiSuelo: '#2a2830', hemiI: 0.42, noche: 1 }],
  [-9, { nubeLuz: '#3a3450', nubeSombra: '#1a1f33', cenit: '#121d36', medio: '#25345a', horizonte: '#3d4468', resplandor: '#2a1c2c', sol: '#9fb4e0', solI: 0.32, hemiCielo: '#7a8cc0', hemiSuelo: '#2e2b33', hemiI: 0.45, noche: 0.95 }],
  [-4, { nubeLuz: '#d07a68', nubeSombra: '#43395a', cenit: '#24345e', medio: '#5a5e86', horizonte: '#b07a6c', resplandor: '#c0563a', sol: '#c08a78', solI: 0.1, hemiCielo: '#8e94c0', hemiSuelo: '#4a3c38', hemiI: 0.55, noche: 0.65 }],
  [0, { nubeLuz: '#ffa070', nubeSombra: '#6c5674', cenit: '#3d5a92', medio: '#8f8fa8', horizonte: '#e59a6a', resplandor: '#f07a3a', sol: '#ff9a55', solI: 0.6, hemiCielo: '#b4b4cc', hemiSuelo: '#6e5442', hemiI: 0.7, noche: 0.25 }],
  [5, { nubeLuz: '#ffd3a4', nubeSombra: '#9e8fa4', cenit: '#4a72b4', medio: '#b3aeb4', horizonte: '#efb684', resplandor: '#f39a52', sol: '#ffc48c', solI: 2.0, hemiCielo: '#cdd2de', hemiSuelo: '#937659', hemiI: 1.25, noche: 0 }],
  [14, { nubeLuz: '#fff3e2', nubeSombra: '#b7bfcc', cenit: '#5a88c8', medio: '#a9c0db', horizonte: '#e6d4bc', resplandor: '#f2c08a', sol: '#fff0d8', solI: 3.1, hemiCielo: '#dbe5f3', hemiSuelo: '#b0987a', hemiI: 1.5, noche: 0 }],
  [30, { nubeLuz: '#ffffff', nubeSombra: '#c5cfdc', cenit: '#5f8fcf', medio: '#a9c3df', horizonte: '#e6d8c0', resplandor: '#f5ddb0', sol: '#fff7e8', solI: 3.3, hemiCielo: '#dfe9f7', hemiSuelo: '#b8a080', hemiI: 1.6, noche: 0 }],
];

const A = new Color(), B = new Color();
const mezclar = (a: string, b: string, t: number, out: Color) => out.copy(A.set(a)).lerp(B.set(b), t);

/** Estado del cielo que leen el cielo, la niebla, las luces y las farolas en cada fotograma. */
export const AMBIENTE = {
  t: 0, hora: 12, elSol: 0.5,
  dirSol: new Vector3(0, 1, 0), // hacia el sol
  dirLuz: new Vector3(-0.55, 0.73, 0.41), // hacia la luz directa que da sombra (sol o luna)
  dirLuna: new Vector3(0, 1, 0),
  cenit: new Color(), medio: new Color(), horizonte: new Color(), resplandor: new Color(),
  sol: new Color(), solI: 2.7, hemiCielo: new Color(), hemiSuelo: new Color(), hemiI: 1.05,
  noche: 0, discoSol: 1, luna: 0,
  fraccionLuna: 1, // parte iluminada de la luna (fase)
  nubeLuz: new Color(), nubeSombra: new Color(),
  nubes: 0.4, // cuánto cielo tapan las nubes hoy (0–1)
  ventanas: 0, // fracción de ventanas con luz
};

/** Recalcula AMBIENTE para el instante del pueblo. Barato: se puede llamar en cada fotograma. */
export function actualizarAmbiente() {
  const a = AMBIENTE, t = ahora();
  a.t = t; a.hora = horaLocal(t);
  const { el, az } = posicionSol(t);
  a.elSol = el;
  direccion(el, az, a.dirSol);
  const luna = posicionLuna(t);
  direccion(luna.el, luna.az, a.dirLuna);
  a.fraccionLuna = luna.fraccion;
  // cuánto alumbra la luna: según su fase y su altura (bajo el horizonte, nada)
  const lunaLuz = luna.fraccion * Math.min(1, Math.max(0, (luna.el / RAD + 2) / 12));
  const g = el / RAD;
  let i = 0;
  while (i < PALETAS.length - 2 && g > PALETAS[i + 1][0]) i++;
  const [g0, p] = PALETAS[i], [g1, q] = PALETAS[i + 1];
  const f = Math.min(1, Math.max(0, (g - g0) / (g1 - g0)));
  mezclar(p.cenit, q.cenit, f, a.cenit);
  mezclar(p.medio, q.medio, f, a.medio);
  mezclar(p.horizonte, q.horizonte, f, a.horizonte);
  mezclar(p.resplandor, q.resplandor, f, a.resplandor);
  mezclar(p.sol, q.sol, f, a.sol);
  mezclar(p.hemiCielo, q.hemiCielo, f, a.hemiCielo);
  mezclar(p.hemiSuelo, q.hemiSuelo, f, a.hemiSuelo);
  mezclar(p.nubeLuz, q.nubeLuz, f, a.nubeLuz);
  mezclar(p.nubeSombra, q.nubeSombra, f, a.nubeSombra);
  a.solI = p.solI + (q.solI - p.solI) * f;
  a.hemiI = p.hemiI + (q.hemiI - p.hemiI) * f;
  a.noche = p.noche + (q.noche - p.noche) * f;
  // la luz directa es el sol mientras está arriba y la luna cuando ya ha caído (cambio en el
  // momento en que ambas son más flojas, a −3°). De noche, cuánta luz da depende de la luna: sin
  // ella queda un poco (para seguir viendo el pueblo) y con luna llena alta, algo más
  const lunar = Math.min(1, Math.max(0, (-g - 3) / 6)); // 0 con el sol arriba, 1 de noche
  a.solI *= 1 - lunar * (0.55 - 0.55 * lunaLuz);
  a.hemiI *= 1 - lunar * (0.15 - 0.15 * lunaLuz);
  a.dirLuz.copy(g > -3 ? a.dirSol : luna.el > 0 ? a.dirLuna : a.dirLuz.set(0.25, 1, 0.15));
  if (a.dirLuz.y < 0.06) a.dirLuz.y = 0.06; // la sombra rasante no da sombras infinitas
  a.dirLuz.normalize();
  a.discoSol = Math.min(1, Math.max(0, (g + 1.5) / 2));
  // la luna se ve de día también (más tenue), y solo si está sobre el horizonte
  a.luna = luna.el > -0.01 ? 0.35 + 0.65 * Math.min(1, Math.max(0, (-g - 2) / 6)) : 0;
  a.nubes = nubesDelDia(t);
  a.ventanas = ventanasEncendidas(a.hora);
}

/** Nubes de cada día: unas más y otras menos (de casi despejado a medio cubierto), siempre las
 *  mismas para el mismo día. No es el tiempo real. */
function nubesDelDia(t: number) {
  const dia = Math.floor((t + 3600000) / 86400000);
  const x = Math.sin(dia * 12.9898) * 43758.5453;
  return 0.15 + 0.45 * (x - Math.floor(x));
}

/** Qué fracción de las ventanas tiene luz a cada hora (de 0 a 0,4): muchas al anochecer y a la
 *  hora de cenar, pocas de madrugada y algunas al levantarse. */
function ventanasEncendidas(h: number) {
  const P: [number, number][] = [[0, 0.16], [1.5, 0.06], [4, 0.03], [6.5, 0.12], [8.5, 0.18], [12, 0.18], [17, 0.3], [21, 0.4], [23, 0.28], [24, 0.16]];
  let i = 0;
  while (i < P.length - 2 && h > P[i + 1][0]) i++;
  const [h0, v0] = P[i], [h1, v1] = P[i + 1];
  return v0 + ((v1 - v0) * Math.min(1, Math.max(0, h - h0))) / (h1 - h0);
}
actualizarAmbiente();

// Solo en desarrollo: para las pruebas automáticas (mover la hora sin recargar).
if (import.meta.env?.DEV && typeof window !== 'undefined') Object.assign(window, { __hora: { moverHora, ahora, horaLocal }, __ambiente: AMBIENTE });
