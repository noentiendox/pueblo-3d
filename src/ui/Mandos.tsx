import { useEffect, useRef } from 'react';
import { ANDAR_JOY, entrada, girarDedo, setUi, useUi, getUi, ventanaAbierta } from '../entrada';

/**
 * Mandos táctiles: el lado izquierdo de la pantalla es un joystick que aparece donde se apoya el
 * dedo y le sigue si se aleja; el derecho, para mirar arrastrando. Cada dedo va por su pointerId.
 *
 * Se escucha en toda la ventana y no en una capa, para que nada se quede «colgado»:
 * - si el dedo cae en un botón o en una placa y se arrastra, cuenta como andar o mirar (y el botón
 *   no se pulsa); si no se mueve, es un toque normal;
 * - se sueltan los mandos al abrir una ventana, girar el teléfono, cambiar de aplicación o si el
 *   sistema se queda con el gesto; y el primer dedo que toca la pantalla borra lo que hubiera.
 * Vale también en portátiles y tabletas con pantalla táctil, aunque tengan ratón.
 */
const MIRA = 'pueblo-mira';
const R = 56, UMBRAL = 9, MARGEN = 64;
const LIBRES = '.aereo, .mapa:not(.grande), .creditos';
type Dedo = { id: number; x: number; y: number };

export function MandosTactiles() {
  const dentro = useUi((u) => u.dentro), tactil = useUi((u) => u.tactil), tapado = useUi((u) => u.nota || u.mapa);
  const aro = useRef<HTMLDivElement>(null), pomo = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let joy: Dedo | null = null, mira: Dedo | null = null, mirado = 0;
    try { entrada.miraSolo = localStorage.getItem(MIRA) === '1'; } catch { /* privado */ }
    const espera = new Map<number, { x: number; y: number; izq: boolean }>(); // dedos sobre un botón, por si arrastran
    const pinta = (dx = 0, dy = 0) => {
      const a = aro.current, p = pomo.current;
      if (!a || !p) return;
      a.classList.toggle('fantasma', !joy);
      if (joy) { a.style.left = `${joy.x}px`; a.style.top = `${joy.y}px`; } else { a.style.left = a.style.top = ''; }
      a.classList.toggle('corre', !!joy && Math.hypot(entrada.joyX, entrada.joyY) > ANDAR_JOY);
      p.style.transform = joy ? `translate(${dx}px, ${dy}px)` : '';
    };
    const soltar = () => {
      joy = mira = null; espera.clear();
      entrada.joyX = entrada.joyY = 0; entrada.mirando = false;
      pinta();
    };
    const coger = (id: number, x: number, y: number, izq: boolean) => {
      if (izq && !joy) {
        // cerca del borde el aro se mete hacia dentro, para que quepa entero
        joy = { id, x: Math.max(MARGEN, x), y: Math.min(innerHeight - MARGEN, Math.max(MARGEN, y)) };
        arrastra(x, y);
      } else if (!mira) { mira = { id, x, y }; entrada.mirando = true; }
    };
    const arrastra = (x: number, y: number) => {
      if (!joy) return;
      let dx = x - joy.x, dy = y - joy.y;
      const l = Math.hypot(dx, dy);
      if (l > R) { // el aro sigue al dedo: al cambiar de sentido responde al momento
        joy.x += dx * (1 - R / l); joy.y += dy * (1 - R / l);
        dx *= R / l; dy *= R / l;
      }
      const q = Math.min(1, l / R), v = q < 0.12 ? 0 : (q - 0.12) / 0.88; // zona muerta: el dedo nunca está del todo quieto
      entrada.joyX = l ? (dx / Math.min(l, R)) * v : 0; entrada.joyY = l ? (dy / Math.min(l, R)) * v : 0;
      pinta(dx, dy);
    };
    const abajo = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') { setUi({ tactil: false }); return; }
      setUi({ tactil: true });
      if (e.isPrimary) soltar(); // no hay ningún otro dedo puesto: lo que quedara, fuera
      if (!getUi().dentro || ventanaAbierta() || getUi().mapa) return;
      const t = e.target as Element, izq = e.clientX < innerWidth * 0.46;
      if (t.closest?.(LIBRES)) { espera.set(e.pointerId, { x: e.clientX, y: e.clientY, izq }); return; }
      if (t.tagName !== 'CANVAS' && !t.closest?.('.tactil')) return;
      e.preventDefault(); // sin ratón emulado, ni lupa, ni selección
      coger(e.pointerId, e.clientX, e.clientY, izq);
    };
    const mueve = (e: PointerEvent) => {
      const q = espera.get(e.pointerId);
      if (q && Math.hypot(e.clientX - q.x, e.clientY - q.y) > UMBRAL) {
        espera.delete(e.pointerId);
        coger(e.pointerId, q.x, q.y, q.izq);
        // el botón de debajo no se pulsa al levantar el dedo
        const no = (c: Event) => { c.stopPropagation(); c.preventDefault(); };
        addEventListener('click', no, { capture: true, once: true });
        const fin = (f: PointerEvent) => { if (f.pointerId !== e.pointerId) return; removeEventListener('pointerup', fin); removeEventListener('pointercancel', fin); setTimeout(() => removeEventListener('click', no, { capture: true }), 60); };
        addEventListener('pointerup', fin); addEventListener('pointercancel', fin);
      }
      if (joy?.id === e.pointerId) arrastra(e.clientX, e.clientY);
      else if (mira?.id === e.pointerId) {
        girarDedo(e.clientX - mira.x, e.clientY - mira.y);
        // ya sabe mirar con el otro dedo: fuera la ayuda de un solo pulgar
        if (!entrada.miraSolo && (mirado += Math.hypot(e.clientX - mira.x, e.clientY - mira.y)) > 60) {
          entrada.miraSolo = true;
          try { localStorage.setItem(MIRA, '1'); } catch { /* privado */ }
        }
        mira.x = e.clientX; mira.y = e.clientY;
      }
    };
    const arriba = (e: PointerEvent) => {
      espera.delete(e.pointerId);
      if (joy?.id === e.pointerId) { joy = null; entrada.joyX = entrada.joyY = 0; pinta(); }
      if (mira?.id === e.pointerId) { mira = null; entrada.mirando = false; }
    };
    const oculta = () => { if (document.hidden) soltar(); };
    const no = (e: Event) => e.preventDefault(); // Safari hace zoom con dos dedos aunque se le pida que no
    addEventListener('pointerdown', abajo, true); // antes que nadie: los botones cortan el suyo
    addEventListener('pointermove', mueve);
    addEventListener('pointerup', arriba); addEventListener('pointercancel', arriba);
    addEventListener('blur', soltar); addEventListener('orientationchange', soltar); addEventListener('soltar-mandos', soltar);
    document.addEventListener('visibilitychange', oculta);
    document.addEventListener('gesturestart', no); document.addEventListener('contextmenu', no);
    return () => {
      removeEventListener('pointerdown', abajo, true); removeEventListener('pointermove', mueve);
      removeEventListener('pointerup', arriba); removeEventListener('pointercancel', arriba);
      removeEventListener('blur', soltar); removeEventListener('orientationchange', soltar); removeEventListener('soltar-mandos', soltar);
      document.removeEventListener('visibilitychange', oculta);
      document.removeEventListener('gesturestart', no); document.removeEventListener('contextmenu', no);
    };
  }, []);
  useEffect(() => { if (tapado || !dentro) dispatchEvent(new Event('soltar-mandos')); }, [tapado, dentro]);

  // «Atrás» (botón o gesto desde el borde, fácil de hacer sin querer al andar): cierra lo que haya
  // abierto o vuelve a la portada, en vez de salirse de la web
  useEffect(() => {
    if (!tactil || !dentro) return;
    if (!history.state?.paseo) history.pushState({ paseo: true }, '');
    const atras = () => {
      const u = getUi();
      if (u.nota || u.mapa) { setUi({ nota: false, mapa: false }); history.pushState({ paseo: true }, ''); }
      else setUi({ dentro: false });
    };
    addEventListener('popstate', atras);
    return () => removeEventListener('popstate', atras);
  }, [tactil, dentro]);

  if (!dentro || !tactil) return null;
  return (
    <div className="tactil" style={tapado ? { display: 'none' } : undefined}>
      <div className="joy fantasma" ref={aro}><div className="pomo" ref={pomo} /></div>
    </div>
  );
}
