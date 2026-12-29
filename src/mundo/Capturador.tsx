import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { Raycaster, Vector2 } from 'three';
import { dentro, type Datos } from '../datos';
import { captura } from '../entrada';

/**
 * Para las notas (tecla N): saca una captura de lo que se ve y averigua a qué se está mirando
 * (el punto del centro de la pantalla y la casa que hay ahí o la más cercana a ese punto).
 */
export function Capturador({ datos }: { datos: Datos }) {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    captura.hacer = () => {
      gl.render(scene, camera);
      const imagen = gl.domElement.toDataURL('image/jpeg', 0.75);
      const ray = new Raycaster();
      ray.far = 400;
      ray.setFromCamera(new Vector2(0, 0), camera);
      const hit = ray.intersectObjects(scene.children, true).find((h) => h.distance > 0.3 && h.distance < 400 && (h.object as { isMesh?: boolean }).isMesh);
      const mira: Record<string, unknown> = {};
      if (hit) {
        const { x, y, z } = hit.point;
        mira.punto = [+x.toFixed(1), +y.toFixed(1), +z.toFixed(1)];
        mira.distancia = +hit.distance.toFixed(1);
        // casa: la que contiene el punto o la de pared más cercana (a menos de 3 m)
        let mejor = { id: '', d: 3 };
        for (const e of datos.edificios) {
          if (dentro(x, z, e.p)) { mejor = { id: e.id, d: 0 }; break; }
          for (let k = 0; k < e.p.length; k += 2) {
            const ax = e.p[k], az = e.p[k + 1], bx = e.p[(k + 2) % e.p.length], bz = e.p[(k + 3) % e.p.length];
            const l2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1, u = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l2));
            const d = Math.hypot(ax + (bx - ax) * u - x, az + (bz - az) * u - z);
            if (d < mejor.d) mejor = { id: e.id, d };
          }
        }
        if (mejor.id) mira.edificio = mejor.id;
      }
      return { imagen, mira };
    };
    return () => { captura.hacer = null; };
  }, [gl, scene, camera, datos]);
  return null;
}


/** Pines de las notas ya guardadas: un poste rojo con su número encima, para ver dónde se anotó. */
export function PinesNotas({ notas, suelo }: { notas: { n: number; x: number; z: number }[]; suelo: (x: number, z: number) => number }) {
  return (
    <>
      {notas.map((p) => {
        const y = suelo(p.x, p.z);
        return (
          <group key={p.n} position={[p.x, y, p.z]}>
            <mesh position={[0, 1.4, 0]}>
              <cylinderGeometry args={[0.04, 0.04, 2.8, 5]} />
              <meshBasicMaterial color="#c8202a" />
            </mesh>
            <mesh position={[0, 2.95, 0]}>
              <sphereGeometry args={[0.22, 8, 6]} />
              <meshBasicMaterial color="#e0303a" />
            </mesh>
          </group>
        );
      })}
    </>
  );
}
