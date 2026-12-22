# Pueblo 3D

por noentiendox

Demo de un pueblo en 3D para pasear desde el navegador, generado entero a partir de datos abiertos:
Catastro, IGN y OpenStreetMap. No lleva modelos 3D ni texturas: casas, tejados, fachadas, calles,
relieve y árboles salen del código.

El ejemplo es Pedraza (Segovia). Se puede generar cualquier otro pueblo de España cambiando `config.json`.

## Stack

| Parte | Tecnología |
|---|---|
| Datos | Python (librería estándar + Pillow) |
| Web | TypeScript, GLSL, Three.js, React Three Fiber, React, Vite |

## Arrancar

Hace falta Node 20 o más.

```sh
npm install
npm run dev
```

Controles: WASD o flechas para andar, ratón para mirar, Mayús para correr, V para la vista aérea,
R para ir rápido y M para el plano. En el móvil, joystick a la izquierda y arrastrar a la derecha.

## Otro pueblo

1. Edita `config.json`: nombre, recuadro del casco (`casco`, unos 700 × 700 m) y del horizonte
   (`entorno`, unos 8 × 8 km), en grados.
2. `npm run datos` (hace falta Python 3 con Pillow). Descarga a `data/raw/` y genera `public/data/`.
3. `npm run dev`.

Opcional: `python3 scripts/fachadas.py` baja las fotos de fachada del Catastro para orientar las fachadas.

## Estructura

```
config.json          zona a generar
scripts/fetch.py     descarga Catastro (WFS INSPIRE), MDT y ortofoto del IGN, y OpenStreetMap
scripts/build.py     cruza las fuentes y genera public/data/pueblo.json y terreno.bin
src/datos.ts         carga de los datos y altura del suelo
src/mundo/           escena: terreno, edificios, calles, tapias, árboles, mobiliario, jugador
src/ui/              plano
```

Ejes: x hacia el este, y hacia arriba, z hacia el sur, en metros. El origen es el centro de la zona.

## Fuentes y licencias

| Fuente | Qué aporta | Licencia |
|---|---|---|
| Catastro (INSPIRE) | Planta y plantas de cada edificio, parcelas | Uso libre citando a la D.G. del Catastro |
| IGN MDT 5 m y 25 m | Relieve | CC BY 4.0 · © IGN |
| IGN PNOA | Color de tejados y suelo, árboles | CC BY 4.0 · © IGN |
| OpenStreetMap | Calles, nombres, usos del suelo | ODbL · © colaboradores de OpenStreetMap |

El código es © 2026 noentiendox, con licencia [PolyForm Noncommercial 1.0.0](LICENSE.md): se puede usar, estudiar y modificar
sin fines comerciales; para cualquier uso comercial hace falta permiso. Los datos de `public/data/` derivan de
esas fuentes y mantienen sus licencias.
