import { useSyncExternalStore } from 'react';

/** Parámetros de la dirección para depurar: ?go, ?pos=x,z[,altura], ?yaw=grados, ?pitch=grados. */
export const URL_ = new URLSearchParams(location.search);

export const TACTIL = typeof matchMedia === 'function' && matchMedia('(hover: none) and (pointer: coarse)').matches;

/** Estado de los mandos, compartido entre la interfaz (HTML) y el bucle 3D. */
export const entrada = {
  yaw: 0, pitch: 0,
  teclas: new Set<string>(),
  /** Joystick táctil: −1…1 en cada eje (y negativo = adelante). */
  joyX: 0, joyY: 0,
  /** Hay un dedo mirando: el joystick solo gira la vista cuando no lo hay. */
  mirando: false,
  /** Ayuda para quien solo usa un pulgar (0–1): el joystick, hacia los lados, también gira la vista.
   *  Sale sola si se lleva un rato andando sin mirar con el otro dedo, y se quita para siempre en
   *  cuanto se mira con él: quien se maneja con los dos la nota nunca. */
  ayuda: 0, miraSolo: false,
  /** Giro del dedo sin aplicar todavía: el bucle 3D lo reparte en unos fotogramas y queda suave. */
  giroX: 0, giroY: 0,
  /** Vista desde el aire (tecla V o botón): sube la cámara y se vuela sin chocar. */
  aereo: false,
  /** Modo rápido (tecla R o botón): se anda a 18 m/s, para revisar el pueblo. */
  rapido: false,
  /** Posición actual del jugador, para el minimapa. */
  x: 0, z: 0,
};

/** Estado de la interfaz: si se está paseando, dónde está uno y si los datos han cargado. */
type Ui = { dentro: boolean; lugar: string; cargado: boolean; error: string | null; aereo: boolean; mapa: boolean; rapido: boolean;
  /** Ventana de nota abierta (tecla N): se escribe una corrección desde donde se está. */
  nota: boolean; avisoNota: string;
  /** Ratón capturado (escritorio): si no lo está, un clic lo captura para mirar. */
  raton: boolean;
  /** Se está usando el dedo (también en portátiles y tabletas con ratón). */
  tactil: boolean;
  /** Cuánto lleva montado el pueblo (0–1), y si el teléfono ha tirado los gráficos y no han vuelto. */
  avance: number; perdido: boolean };
let ui: Ui = { dentro: URL_.has('go'), lugar: '', cargado: false, error: null, aereo: false, mapa: false, rapido: false, nota: false, avisoNota: '', raton: false, tactil: TACTIL, avance: 0, perdido: false };
const oyentes = new Set<() => void>();
export const getUi = () => ui;
export function setUi(p: Partial<Ui>) {
  const n = { ...ui, ...p };
  if ((Object.keys(p) as (keyof Ui)[]).every((k) => n[k] === ui[k])) return;
  ui = n;
  oyentes.forEach((f) => f());
}
export function useUi<T>(sel: (u: Ui) => T): T {
  return useSyncExternalStore((f) => { oyentes.add(f); return () => oyentes.delete(f); }, () => sel(ui));
}

if (import.meta.env.DEV) Object.assign(window, { __mandos: { entrada, getUi, setUi } }); // para las pruebas

const MOVIMIENTO = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight']);
addEventListener('keydown', (e) => {
  // Escribiendo una nota, las teclas son para el texto
  const t = e.target as HTMLElement | null;
  if (ui.nota || t?.tagName === 'TEXTAREA' || t?.tagName === 'INPUT') return;
  // las notas solo existen con el servidor de desarrollo (guardan en notas/notas.json)
  if (import.meta.env.DEV && e.code === 'KeyN' && !e.repeat && ui.dentro) { abrirNota(); e.preventDefault(); return; }
  if (MOVIMIENTO.has(e.code)) { entrada.teclas.add(e.code); e.preventDefault(); }
  if (e.code === 'KeyV' && !e.repeat) alternarAereo();
  if (e.code === 'KeyM' && !e.repeat) setUi({ mapa: !ui.mapa });
  if (e.code === 'KeyR' && !e.repeat) alternarRapido();
});
/**
 * Captura el ratón para mirar. Chrome lo rechaza si se pide justo después de soltarlo (al volver
 * del menú o al cerrar una ventana): el error se ignora y el siguiente clic lo vuelve a intentar.
 */
export function capturarRaton() {
  if (ui.tactil || document.pointerLockElement) return;
  const c = document.querySelector('canvas');
  try {
    const r = c?.requestPointerLock() as Promise<void> | undefined;
    r?.catch?.(() => {});
  } catch { /* navegadores antiguos */ }
}
/** Hay una ventana abierta (la de la nota): el ratón se suelta a propósito y no se sale al menú. */
export const ventanaAbierta = () => ui.nota;
/** Abre la nota: suelta el ratón y para al jugador (las teclas pulsadas se olvidan). */
export function abrirNota() {
  entrada.teclas.clear(); entrada.joyX = 0; entrada.joyY = 0;
  setUi({ nota: true });
  if (document.pointerLockElement) document.exitPointerLock();
}
/** Lo que el 3D aporta a la nota (lo pone Mundo): captura y a qué se está mirando. */
export const captura: { hacer: null | (() => { imagen: string; mira: Record<string, unknown> }) } = { hacer: null };

export function alternarRapido() {
  entrada.rapido = !entrada.rapido;
  setUi({ rapido: entrada.rapido });
}
export function alternarAereo() {
  entrada.aereo = !entrada.aereo;
  if (entrada.aereo) entrada.pitch = Math.min(entrada.pitch, -0.55);
  else entrada.pitch = Math.max(entrada.pitch, -0.2);
  setUi({ aereo: entrada.aereo });
}
addEventListener('keyup', (e) => entrada.teclas.delete(e.code));
addEventListener('blur', () => entrada.teclas.clear());

export const SENS_RATON = 0.0022, SENS_DEDO = 0.0072;
/** A partir de aquí (recorrido del joystick, de 0 a 1) se pasa de andar a correr. */
export const ANDAR_JOY = 0.8;
export function girar(dx: number, dy: number, sens: number) {
  entrada.yaw -= dx * sens;
  entrada.pitch = Math.max(-1.35, Math.min(1.35, entrada.pitch - dy * sens));
}
/** Giro con el dedo: se apunta y lo aplica el bucle 3D (aplicarGiro). En vertical se mueve algo menos. */
export function girarDedo(dx: number, dy: number) { entrada.giroX += dx; entrada.giroY += dy * 0.75; }
export function aplicarGiro(dt: number) {
  if (Math.abs(entrada.giroX) + Math.abs(entrada.giroY) < 0.01) return;
  const k = 1 - Math.exp(-dt * 32), dx = entrada.giroX * k, dy = entrada.giroY * k;
  entrada.giroX -= dx; entrada.giroY -= dy;
  girar(dx, dy, SENS_DEDO);
}
