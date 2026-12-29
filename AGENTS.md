# Guía para la IA

Un pueblo en 3D (Vite, React Three Fiber, Three.js) generado con datos abiertos. Quien te habla seguramente conoce el
pueblo mejor que ningún dato: hazle caso, y si algo no está claro pregunta antes de inventar.

## Cómo va

`config.json` → `scripts/fetch.py` descarga a `data/raw/` → `scripts/build.py` genera `public/data/` → `src/` lo dibuja.

- No edites `public/data/`: se regenera. Lo que esté mal se corrige en los ficheros de la tabla de abajo y luego
  `npm run datos`, que no vuelve a descargar nada.
- Ejes en metros: x este, y arriba, **z sur**. Rumbos en grados: 0 norte, 90 este.
- Cada casa tiene su referencia catastral. `1234567AB1234C_part2` es el trozo 2 de la parcela `1234567AB1234C`.

## «Lee las notas y hazlas»

Están en `notas/notas.json` y su captura en `notas/img/`. Cada una trae `texto`, dónde estaba (`x`, `z`, `rumbo`), la
casa a la que miraba (`edificio`) y el punto exacto (`punto`). Mira la captura antes de tocar nada. No borres las
notas sin permiso: di cuáles están hechas y cuáles no.

## Dónde se corrige cada cosa

Estos ficheros no existen al principio; créalos en `scripts/`.

| Qué | Fichero | Ejemplo |
|---|---|---|
| Fachada de una casa | `fachadas.json` | ver abajo |
| Un trozo distinto del resto de su casa | `calle.json` | igual, con el id completo del trozo |
| Tapias y vallas | `cerramientos.json` | `[{"en": [12, 30], "tipo": "encalada", "alto": 2}, {"en": [40, 8], "quitar": true}]` |
| Bancos, farolas, macetas… | `mobiliario.json` | `[{"t": "banco", "x": 10, "z": 5, "r": 90}]` |
| Lo que las fuentes traen mal | `retoques.json` | `{"quitar": ["…_part1"], "plantas": {"…_part2": 3}, "arboles": [[x, z, radio, tipo]], "sin_arboles": [[x0, x1, z0, z1]], "sitios": [["Bar", "amenity=bar", x, z]]}` |

Los tipos de tapia están en `src/mundo/tapias.ts`, los de mobiliario en `src/mundo/mobiliario.ts` y los de árbol en
`src/mundo/Arboles.tsx`. Si pones algún `banco`, los automáticos se quitan.

### Fachadas

```json
{
  "1234567AB1234C": {
    "m": "r", "c": "#efe4cc", "k": "#4e5a3e", "kp": "#2f6b3a", "z": 1, "zc": "#b0553c",
    "en": [12.5, -30.2],
    "h": "R P G/B V B/v v v"
  }
}
```

- `m` material: `r` revoco, `m` mampostería, `s` sillar, `l` ladrillo, `b` bloque, `x` piedra abajo y revoco arriba.
- `c` color del muro, `k` de las ventanas, `kp` de la puerta, `kg` del portón, `z` y `zc` zócalo y su color.
- `en`: un punto pegado a la pared que describes (vale el `punto` de la nota, solo x y z). Sin él se usa la foto del
  Catastro, si está descargada; si no hay ninguna de las dos, `h` no se aplica.
- `h`: los huecos, tal como se ven de frente. Plantas de abajo arriba separadas por `/`; en cada una, de izquierda a
  derecha: `P` puerta, `A` portal en arco, `G` portón, `V` ventana, `R` ventana con reja, `B` balcón, `M` mirador,
  `v` ventanuco, `T` galería, `O` portón abierto (se puede entrar), `_` nada. Con `@30` va al 30 % de la pared y con
  `:1.2` mide 1,2 m de ancho: `P@20 G@70:3`.
- El resto de campos (recercados, aleros, chimeneas…) están comentados en `src/datos.ts`, tipo `Fachada`.

Lo que no cabe en estos ficheros (una fuente, un arco, la ermita) se modela en un módulo nuevo de `src/mundo/`, con
`Malla` y las piezas de `piezas.ts`, `objetos.ts` y `pared.ts`, y se añade en `montarPueblo` (`Mundo.tsx`).

## Reglas

- **Fluidez primero**: tiene que ir bien en un móvil. Nada de luces de Three (usa `luces.ts`), ni texturas, ni
  transparencias grandes. Junta la geometría en una sola malla. Con `?perf`, `window.__perf` da fps y triángulos.
- **Parecido real**: contrasta con fotos, pero solo para mirar. No metas en el repositorio fotos ni imágenes de otros.
- **Es un sitio donde vive gente**: nada de nombres de vecinos, matrículas ni qué casa es de quién.
- Los créditos de Catastro, IGN y OpenStreetMap no se quitan.

## Comprobar

`npx tsc -b` y mirar el resultado en el navegador, de día y de noche. Ayudas en la dirección: `?go` entra directo,
`?pos=x,z`, `?yaw=grados` (positivo gira a la izquierda), `?pitch=grados`, `?hora=22`, `?ciclo=60` (un día en un minuto).
