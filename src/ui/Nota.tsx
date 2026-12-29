import { useEffect, useRef, useState } from 'react';
import { TACTIL, abrirNota, captura, entrada, getUi, setUi, useUi, capturarRaton } from '../entrada';

/** Notas guardadas (para los pines del 3D); se recargan al guardar una. */
type Pin = { n: number; x: number; z: number };
let pines: Pin[] = [];
const oyentes = new Set<() => void>();
export function usePines(): Pin[] {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((k) => k + 1); oyentes.add(f); return () => { oyentes.delete(f); }; }, []);
  return pines;
}
export async function cargarPines() {
  try {
    const r = await fetch('/__notas');
    if (r.ok) { pines = (await r.json()).map((q: Pin) => ({ n: q.n, x: q.x, z: q.z })); oyentes.forEach((f) => f()); }
  } catch { /* fuera del servidor de desarrollo no hay notas */ }
}

/**
 * Ventana para dejar una corrección desde dentro del juego (tecla N o botón «Nota»): guarda el
 * texto con la posición, hacia dónde se mira, la casa a la que se apunta y una captura, en
 * notas/notas.json (servidor de desarrollo). Luego se le pasan a la IA, que las lee y las va haciendo.
 */
export function Nota() {
  const abierta = useUi((u) => u.nota), dentro = useUi((u) => u.dentro), aviso = useUi((u) => u.avisoNota);
  const [texto, setTexto] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [foto, setFoto] = useState<{ imagen: string; mira: Record<string, unknown> } | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { cargarPines(); }, []);
  useEffect(() => {
    if (!abierta) return;
    setFoto(captura.hacer?.() ?? null); // la captura, antes de que tape nada la ventana
    setTimeout(() => area.current?.focus(), 30);
  }, [abierta]);
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setUi({ avisoNota: '' }), 2500);
    return () => clearTimeout(t);
  }, [aviso]);

  const volver = () => {
    setUi({ nota: false });
    capturarRaton();
  };
  const guardar = async () => {
    if (!texto.trim() || guardando) return;
    setGuardando(true);
    const nota = {
      texto: texto.trim(),
      fecha: new Date().toISOString(),
      lugar: getUi().lugar,
      x: +entrada.x.toFixed(1), z: +entrada.z.toFixed(1),
      rumbo: Math.round(((-entrada.yaw * 180) / Math.PI % 360 + 360) % 360), // 0 = norte, 90 = este
      inclinacion: Math.round((entrada.pitch * 180) / Math.PI),
      aereo: entrada.aereo,
      ...(foto?.mira ?? {}),
      imagen: foto?.imagen,
    };
    try {
      const r = await fetch('/__notas', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(nota) });
      if (!r.ok) throw new Error(await r.text());
      const { n } = await r.json();
      setUi({ avisoNota: `Nota ${n} guardada` });
      setTexto('');
      cargarPines();
      volver();
    } catch {
      // sin servidor de desarrollo: se queda en el navegador
      const guardadas = JSON.parse(localStorage.getItem('notas') ?? '[]');
      guardadas.push({ ...nota, imagen: undefined });
      localStorage.setItem('notas', JSON.stringify(guardadas));
      setUi({ avisoNota: 'Sin servidor: nota guardada en el navegador' });
      setTexto('');
      volver();
    } finally {
      setGuardando(false);
    }
  };

  return (
    <>
      {dentro && !abierta && (
        <button className="aereo nota-boton" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); abrirNota(); }}>
          Nota{TACTIL ? '' : ' (N)'}
        </button>
      )}
      {aviso && <div className="aviso-nota">{aviso}</div>}
      {dentro && !abierta && <div className="mira" />}
      {abierta && (
        <div className="nota-fondo" onPointerDown={(e) => e.stopPropagation()}>
          <div className="nota-caja">
            <h2>Nota de corrección</h2>
            <p className="nota-donde">{getUi().lugar || 'Sin nombre'} · x {entrada.x.toFixed(0)}, z {entrada.z.toFixed(0)}
              {foto?.mira.edificio ? ` · mirando a ${String(foto.mira.edificio)}` : ''}</p>
            {foto && <img src={foto.imagen} alt="Lo que se ve" />}
            <textarea ref={area} value={texto} onChange={(e) => setTexto(e.target.value)} rows={4}
              placeholder="Qué está mal y cómo es en realidad (lo que tienes en el centro de la pantalla queda apuntado)"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) guardar();
                if (e.key === 'Escape') volver();
              }} />
            <div className="nota-botones">
              <button onClick={volver}>Cancelar</button>
              <button className="principal" disabled={!texto.trim() || guardando} onClick={guardar}>Guardar{TACTIL ? '' : ' (⌘↵)'}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
