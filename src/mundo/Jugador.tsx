import { AMBIENTE } from './hora';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { type DirectionalLight, Vector3 } from 'three';
import { alturaSuelo, dentro, type Datos } from '../datos';
import { ANDAR_JOY, TACTIL, URL_, aplicarGiro, entrada, getUi, setUi } from '../entrada';
import type { Paredes } from './colision';

/** Segundos andando sin mirar con el otro dedo para que el joystick empiece a girar la vista. */
const SIN_MIRAR = 12;
const OJOS = 1.65, RADIO = 0.35, ANDAR = 4.5, CORRER = 8.5, RAPIDO = 18, VUELO = 85;

/** Por defecto se empieza en la calle más cercana al centro, mirando a lo largo de ella. */
function inicio(d: Datos) {
  if (d.inicio) return { x: d.inicio[0], z: d.inicio[1], yaw: (-(d.inicio[2] ?? 0) * Math.PI) / 180 };
  let mejor = { x: 0, z: 0, yaw: 0, dist: Infinity };
  for (const c of d.calles) {
    if (c.tipo === 'footway' || c.tipo === 'track' || c.tipo === 'path') continue;
    for (let k = 0; k + 3 < c.p.length; k += 3) {
      const x = c.p[k], z = c.p[k + 2], dist = Math.hypot(x, z);
      if (dist < mejor.dist) mejor = { x, z, yaw: Math.atan2(-(c.p[k + 3] - x), -(c.p[k + 5] - z)), dist };
    }
  }
  return mejor;
}

const EDIFICIO_DE: Record<string, string> = {
  'amenity=place_of_worship': 'iglesia', 'amenity=townhall': 'ayuntamiento', 'amenity=school': 'escuelas', 'tourism=museum': 'museo',
};
function distEdificio(d: Datos, especial: string, x: number, z: number) {
  let m = Infinity;
  for (const e of d.edificios) {
    if (e.especial !== especial) continue;
    const p = e.p;
    for (let k = 0; k < p.length; k += 2) {
      const ax = p[k], az = p[k + 1], bx = p[(k + 2) % p.length], bz = p[(k + 3) % p.length];
      const ux = bx - ax, uz = bz - az, l2 = ux * ux + uz * uz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / l2));
      m = Math.min(m, Math.hypot(x - ax - ux * t, z - az - uz * t));
    }
  }
  return m;
}

/**
 * Lugar donde está uno: un punto de interés a menos de 12 m, la plaza si está dentro, otro punto
 * de interés a menos de 28 m o, si no, la calle por la que va.
 */
function lugar(d: Datos, x: number, z: number): string {
  // Para los sitios que son un edificio (iglesia, ayuntamiento…) cuenta la distancia a sus paredes.
  const poi = (radio: number) => {
    let n = '', dmin = radio;
    for (const p of d.pois) {
      if (p.tipo === 'place=village' || p.tipo === 'place=square') continue;
      const esp = EDIFICIO_DE[p.tipo];
      const r = esp ? distEdificio(d, esp, x, z) : Math.hypot(p.x - x, p.z - z);
      if (r < dmin) { dmin = r; n = p.nombre; }
    }
    return n;
  };
  let mejor = poi(12);
  if (mejor) return mejor;
  for (const z0 of d.zonas) if (z0.nombre && z0.tipo === 'plaza' && dentro(x, z, z0.p)) return z0.nombre;
  mejor = poi(28);
  if (mejor) return mejor;
  let dcalle = Infinity;
  for (const c of d.calles) {
    if (!c.nombre) continue;
    for (let k = 0; k + 3 < c.p.length; k += 3) {
      const ax = c.p[k], az = c.p[k + 2], bx = c.p[k + 3], bz = c.p[k + 5];
      const ux = bx - ax, uz = bz - az, l2 = ux * ux + uz * uz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / l2));
      const r = Math.hypot(x - ax - ux * t, z - az - uz * t);
      if (r < c.ancho / 2 + 2.5 && r < dcalle) { dcalle = r; mejor = c.nombre; }
    }
  }
  return mejor;
}

/** Primera persona: anda sobre el terreno, choca con las paredes y lleva el sol (y su sombra) consigo. */
export function Jugador({ datos, paredes, libre, sol }: {
  datos: Datos; paredes: Paredes; libre: (x: number, z: number) => [number, number];
  sol: React.RefObject<DirectionalLight | null>;
}) {
  const { camera } = useThree();
  const pos = useRef({ x: 0, z: 0, y: 0, vuelo: 0, v: 0 });
  const aterrizar = useRef(false), sinMirar = useRef(0);
  const reloj = useRef(0);
  const ultima = useRef({ x: 1e9, y: 0, z: 0, d: new Vector3(), t: 0 }); // el último mapa de sombras
  const limites = useMemo(() => {
    const c = datos.casco;
    // el casco y 150 m más alrededor
    return { x0: c.x0 - 150, x1: c.x0 + (c.nx - 1) * c.paso + 150, z0: c.z0 - 150, z1: c.z0 + (c.nz - 1) * c.paso + 150 };
  }, [datos]);

  useEffect(() => {
    let p = URL_.get('pos')?.split(',').map(Number);
    // ?ver=REF (pruebas): delante de la pared que sale en la foto del Catastro de esa parcela
    const ver = URL_.get('ver') ? frenteDe(datos, URL_.get('ver')!, libre) : null;
    if (ver) p = [ver.x, ver.z];
    const INICIO = inicio(datos);
    const [x, z] = libre(p?.[0] ?? INICIO.x, p?.[1] ?? INICIO.z);
    pos.current = { x, z, y: alturaSuelo(datos, x, z) + OJOS + (p?.[2] ?? 0), vuelo: p?.[2] ?? 0, v: p?.[2] ?? 0 };
    entrada.yaw = ver ? Math.atan2(-(ver.mx - x), -(ver.mz - z)) : URL_.has('yaw') ? (Number(URL_.get('yaw')) * Math.PI) / 180 : p ? 0 : INICIO.yaw;
    entrada.pitch = URL_.has('pitch') ? (Number(URL_.get('pitch')) * Math.PI) / 180 : 0;
    camera.rotation.order = 'YXZ';
    if (URL_.has('go')) Object.assign(window, { __jugador: pos.current });   // para las pruebas automáticas
  }, [datos, libre, camera]);

  useFrame((_, dtReal) => {
    const dt = Math.min(dtReal, 0.05);
    const p = pos.current, t = entrada.teclas;
    aplicarGiro(dt);
    if (getUi().dentro) {
      let fwd = (t.has('KeyW') || t.has('ArrowUp') ? 1 : 0) - (t.has('KeyS') || t.has('ArrowDown') ? 1 : 0);
      let lado = (t.has('KeyD') || t.has('ArrowRight') ? 1 : 0) - (t.has('KeyA') || t.has('ArrowLeft') ? 1 : 0);
      // Joystick: un dedo mueve y el otro mira. Cuanto más lejos, más deprisa, y al final se corre.
      // A quien solo usa un pulgar se le ayuda: hacia los lados también gira la vista (entrada.ayuda)
      const joy = Math.hypot(entrada.joyX, entrada.joyY), j = joy > 0 ? Math.min(1, joy / ANDAR_JOY) / joy : 0;
      if (joy > 0.2 && !entrada.miraSolo) sinMirar.current += dt;
      const ay = !entrada.miraSolo && sinMirar.current > SIN_MIRAR ? 1 : 0;
      entrada.ayuda += (ay - entrada.ayuda) * Math.min(1, dt * 1.5); // entra y sale poco a poco
      const giro = entrada.mirando ? 0 : entrada.ayuda * entrada.joyX * Math.abs(entrada.joyX);
      entrada.yaw -= giro * 1.7 * dt;
      fwd -= entrada.joyY * j; lado += entrada.joyX * j * (entrada.mirando ? 1 : 1 - 0.45 * entrada.ayuda);
      const n = Math.hypot(fwd, lado);
      if (n > 1) { fwd /= n; lado /= n; }
      const prisa = t.has('ShiftLeft') || t.has('ShiftRight') || joy > ANDAR_JOY + 0.1;
      // Modo rápido (R o botón): para recorrer el pueblo deprisa; con Mayús, más aún
      const v = (entrada.rapido ? RAPIDO * (prisa ? 1.6 : 1) : prisa ? CORRER : ANDAR) * (entrada.aereo ? 5 : 1);
      if (n > 0.01) {
        const s = Math.sin(entrada.yaw), c = Math.cos(entrada.yaw);
        const dx = (-s * fwd + c * lado) * v * dt, dz = (-c * fwd - s * lado) * v * dt;
        if (entrada.aereo) { p.x += dx; p.z += dz; }
        else {
          // a pasos de 0,2 m como mucho, para no atravesar tapias corriendo
          const k = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.2));
          for (let i = 0; i < k; i++) [p.x, p.z] = paredes.mover(p.x, p.z, dx / k, dz / k, RADIO);
        }
        p.x = Math.max(limites.x0, Math.min(limites.x1, p.x));
        p.z = Math.max(limites.z0, Math.min(limites.z1, p.z));
      }
    }
    // Al bajar del aire, si se ha quedado encima de una casa, se baja a la calle más cercana.
    const vueloObj = entrada.aereo ? VUELO : (URL_.has('pos') ? p.vuelo : 0);
    if (!entrada.aereo && aterrizar.current) { [p.x, p.z] = libre(p.x, p.z); aterrizar.current = false; }
    if (entrada.aereo) aterrizar.current = true;
    p.v += (vueloObj - p.v) * Math.min(1, dt * 2.5);
    entrada.x = p.x; entrada.z = p.z;
    // La altura sigue al suelo con un poco de suavizado, para no notar las aristas de las facetas.
    const objetivo = alturaSuelo(datos, p.x, p.z) + OJOS + p.v;
    p.y += (objetivo - p.y) * Math.min(1, dt * (p.v > 2 ? 30 : 12));
    // Solo en desarrollo: cámara puesta desde fuera (window.__toma) para grabar vídeos fotograma a fotograma.
    // {x, z, h} = posición y altura sobre los ojos; {tx, tz, th} = punto al que mira (th sobre el suelo).
    const T = import.meta.env.DEV ? (window as unknown as { __toma?: Record<string, number> }).__toma : undefined;
    if (T) {
      p.x = T.x; p.z = T.z; p.y = alturaSuelo(datos, T.x, T.z) + OJOS + (T.h ?? 0);
      entrada.x = p.x; entrada.z = p.z;
      const ty = T.ty ?? alturaSuelo(datos, T.tx, T.tz) + (T.th ?? 0); // ty: altura absoluta (la del "punto" de una nota)
      entrada.yaw = Math.atan2(-(T.tx - T.x), -(T.tz - T.z));
      entrada.pitch = Math.atan2(ty - p.y, Math.hypot(T.tx - T.x, T.tz - T.z));
    }
    camera.position.set(p.x, p.y, p.z);
    camera.rotation.set(entrada.pitch, entrada.yaw, 0);

    // Sol (o luna, de noche): en su dirección según la hora (hora.ts), desplazado con el jugador;
    // la sombra cubre ±70 m a su alrededor (52 en móvil).
    const l = sol.current;
    if (l) {
      const K = TACTIL ? 8 : 4, gx = Math.round(p.x / K) * K, gz = Math.round(p.z / K) * K, gy = Math.round(p.y), D = AMBIENTE.dirLuz;
      l.position.set(gx + D.x * 220, gy + D.y * 220, gz + D.z * 220);
      l.target.position.set(gx, gy, gz);
      l.target.updateMatrixWorld();
      // El pueblo está quieto: el mapa de sombras solo se rehace al cambiar de casilla, al moverse el
      // sol o cada pocos segundos (por lo que se carga luego), no en cada fotograma.
      const u = ultima.current, ahora = performance.now();
      l.shadow.autoUpdate = false;
      if (gx !== u.x || gz !== u.z || Math.abs(gy - u.y) > 3 || D.dot(u.d) < 0.999997 || ahora - u.t > (TACTIL ? 15000 : 4000)) {
        l.shadow.needsUpdate = true;
        u.x = gx; u.y = gy; u.z = gz; u.d.copy(D); u.t = ahora;
      }
    }

    reloj.current += dt;
    if (reloj.current > 0.4) { reloj.current = 0; setUi({ lugar: lugar(datos, p.x, p.z) }); }
  });
  return null;
}

/** Punto de la calle delante de la pared fotografiada de la parcela `ref` (para comparar con la foto). */
function frenteDe(d: Datos, ref: string, libre: (x: number, z: number) => [number, number]) {
  const e = d.edificios.find((q) => q.id.startsWith(ref) && q.fachada?.frente);
  if (!e) return null;
  const [x0, z0, x1, z1] = e.fachada!.frente!;
  const L = Math.hypot(x1 - x0, z1 - z0), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
  let area = 0;
  for (let k = 0, n = e.p.length / 2, l = n - 1; k < n; l = k++) area += e.p[2 * l] * e.p[2 * k + 1] - e.p[2 * k] * e.p[2 * l + 1];
  // ¿la pared va en el sentido del anillo? normal (dz, -dx) hacia fuera si el área es positiva
  let sentido = 1;
  for (let k = 0, n = e.p.length / 2; k < n; k++) {
    const a = k, b = (k + 1) % n;
    if (Math.hypot(e.p[2 * a] - x1, e.p[2 * a + 1] - z1) < 0.3 && Math.hypot(e.p[2 * b] - x0, e.p[2 * b + 1] - z0) < 0.3) sentido = -1;
  }
  const s = (area > 0 ? 1 : -1) * sentido;
  const nx = ((z1 - z0) / L) * s, nz = (-(x1 - x0) / L) * s;
  let r = 1;
  for (; r < 12; r += 0.5) {
    const [lx, lz] = libre(mx + nx * r, mz + nz * r);
    if (Math.hypot(lx - mx - nx * r, lz - mz - nz * r) > 0.05) break;
  }
  r = Math.max(1, r - 0.8);
  return { x: mx + nx * r, z: mz + nz * r, mx, mz };
}

