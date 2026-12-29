import { useEffect, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { TONO } from './mundo/tono';
import { cargarDatos, type Datos } from './datos';
import { SENS_RATON, TACTIL, capturarRaton, getUi, girar, setUi, useUi, ventanaAbierta } from './entrada';
import { Mundo, montarPueblo, type Pueblo } from './mundo/Mundo';
import { MandosTactiles } from './ui/Mandos';
import { Mapa } from './ui/Mapa';
import { Nota } from './ui/Nota';
import config from '../config.json';

export default function App() {
  const [datos, setDatos] = useState<Datos | null>(null), [pueblo, setPueblo] = useState<Pueblo | null>(null);
  useEffect(() => {
    // `cargado` se pone al dibujarse los primeros fotogramas (Arranque, en Mundo.tsx): antes el botón
    // se podía tocar con el teléfono todavía montando el pueblo, y no respondía
    cargarDatos().then(async (d) => {
      const p = await montarPueblo(d, (avance) => setUi({ avance }));
      setDatos(d); setPueblo(p);
    }).catch((e) => setUi({ error: String(e) }));
  }, []);
  return (
    <>
      {datos && pueblo && (
        <Canvas shadows frameloop="never" dpr={[1, TACTIL ? 1.5 : 2]} camera={{ fov: TACTIL ? 72 : 68, near: 0.1, far: 9000 }}
          gl={{ antialias: true, powerPreference: 'high-performance', toneMapping: TONO }}>
          <Mundo datos={datos} pueblo={pueblo} />
        </Canvas>
      )}
      <MandosTactiles />
      {!TACTIL && <RatonEscritorio />}
      <Rotulo />
      {datos && <Mapa datos={datos} />}
      {datos && <Creditos texto={datos.attribution.texto} />}
      {datos && import.meta.env.DEV && <Nota />}
      <Entrada />
      <Perdido />
    </>
  );
}

/** Pantalla de entrada: título, cómo se anda y botón. Vuelve a salir al soltar el ratón (Esc). */
function Entrada() {
  const avance = useUi((u) => u.avance), [quiere, setQuiere] = useState(() => '__quiere' in window); // ha tocado antes de tiempo: se entra solo al acabar
  const dentro = useUi((u) => u.dentro), cargado = useUi((u) => u.cargado), error = useUi((u) => u.error);
  if (dentro) return null;
  const entrar = () => {
    if (error) return;
    if (!cargado) { setQuiere(true); return; }
    if (!getUi().tactil) capturarRaton();
    else document.documentElement.requestFullscreen?.().catch(() => {});
    setUi({ dentro: true });
  };
  if (quiere && cargado) queueMicrotask(() => { setQuiere(false); entrar(); });
  return (
    <div className="entrada" onClick={() => entrar()}>
      <div className="tarjeta">
        <h1>{config.nombre}</h1>
        <p className="sub">{config.sitio}</p>
        <p>Recorre el pueblo en 3D, calle a calle.</p>
        <button className={quiere && !cargado ? 'cargando' : ''} aria-busy={quiere && !cargado} style={{ '--avance': `${Math.round(avance * 100)}%` } as React.CSSProperties}>
          {error ? 'No se han podido cargar los datos' : quiere && !cargado ? 'Entrando…' : 'Entrar al pueblo'}
        </button>
        <p className="nota">Hecho con datos abiertos del Catastro, el IGN y OpenStreetMap. Detalles aproximados.</p>
      </div>
    </div>
  );
}

/**
 * Escritorio: el ratón mira con el puntero capturado. Si se suelta con Esc, vuelve la entrada
 * (salvo con una ventana abierta, que lo suelta a propósito). Estando dentro sin el ratón
 * capturado (el navegador lo rechazó, un enlace ?go, se cerró una ventana), un clic lo captura.
 */
function RatonEscritorio() {
  const dentro = useUi((u) => u.dentro), raton = useUi((u) => u.raton), ventana = useUi((u) => u.nota || u.tactil);
  useEffect(() => {
    const mover = (e: MouseEvent) => { if (document.pointerLockElement) girar(e.movementX, e.movementY, SENS_RATON); };
    const cambio = () => {
      const capturado = !!document.pointerLockElement;
      setUi({ raton: capturado });
      if (!capturado && !ventanaAbierta()) setUi({ dentro: false });
    };
    const clic = (e: MouseEvent) => {
      if ((e.target as Element | null)?.tagName === 'CANVAS' && getUi().dentro && !ventanaAbierta()) capturarRaton();
    };
    addEventListener('mousemove', mover);
    addEventListener('mousedown', clic);
    document.addEventListener('pointerlockchange', cambio);
    return () => { removeEventListener('mousemove', mover); removeEventListener('mousedown', clic); document.removeEventListener('pointerlockchange', cambio); };
  }, []);
  if (!dentro || raton || ventana) return null;
  return <div className="aviso-raton">Haz clic para mirar con el ratón</div>;
}

/** El teléfono ha tirado los gráficos (le faltaba memoria, o venía de otra aplicación) y no vuelven solos. */
function Perdido() {
  const perdido = useUi((u) => u.perdido);
  if (!perdido) return null;
  return (
    <div className="entrada" onClick={() => location.reload()}>
      <div className="tarjeta"><p>El teléfono ha parado los gráficos para ahorrar memoria.</p><button>Volver al pueblo</button></div>
    </div>
  );
}

function Rotulo() {
  const lugar = useUi((u) => u.lugar), dentro = useUi((u) => u.dentro);
  if (!dentro || !lugar) return null;
  return <div className="rotulo">{lugar}</div>;
}

/** Créditos obligatorios (Catastro, IGN CC BY 4.0, OSM ODbL): siempre a la vista, abreviados. */
function Creditos({ texto }: { texto: string }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <div className={`creditos${abierto ? ' abierto' : ''}`} onClick={(e) => { e.stopPropagation(); setAbierto(!abierto); }}>
      {abierto ? texto : '© Catastro · IGN (CC BY 4.0) · OpenStreetMap (ODbL)'}
    </div>
  );
}
