# Pueblo 3D

por noentiendox

Un pueblo de verdad en 3D para pasear desde el navegador, en el ordenador o en el móvil. Sale todo de datos
abiertos (Catastro, IGN y OpenStreetMap): no hay modelos ni texturas, lo dibuja el código. Tiene día y noche según
la hora real, farolas, sombras, árboles, tejas, piedra y hierba.

El ejemplo es Pedraza (Segovia), pero la gracia es que pongas el tuyo.

## Verlo

Necesitas [Node](https://nodejs.org) 22 (o 20.19 en adelante).

```sh
git clone https://github.com/noentiendox/pueblo-3d
cd pueblo-3d
npm install
npm run dev
```

Abre la dirección que sale en la terminal.

| | |
|---|---|
| Ordenador | WASD o flechas para andar, ratón para mirar, Mayús para correr |
| Móvil | un dedo a la izquierda anda, otro a la derecha mira |
| V · R · M | vista aérea · ir rápido · plano |

## Poner tu pueblo

Necesitas también [Python](https://www.python.org/downloads/) 3.9 o más. Y ya está, una línea:

```sh
npm run pueblo "Candelario, Salamanca"
npm run dev
```

Busca el pueblo, descarga los datos (de 5 a 10 minutos, según lo ocupados que estén los servidores) y lo monta. Si se
corta, `npm run datos` sigue por donde iba. No hace falta ninguna clave, ni registrarse, ni una IA.

Si se queda corto, pon los metros hacia cada lado: `npm run pueblo "Candelario, Salamanca" 500`. Lo demás se cambia
en `config.json`, y luego `npm run datos`:

| | |
|---|---|
| `nombre`, `sitio` | lo que pone en la portada |
| `piedra` | cuántas casas son de piedra, de 0 a 1; el resto, enfoscadas |
| `inicio` | opcional, dónde empiezas: `[x, z, rumbo]` |
| `casco`, `entorno` | los recuadros del pueblo y del horizonte, en grados |

No funciona en Navarra ni en el País Vasco, que tienen su propio catastro. En Canarias no lo he probado.

## Que se parezca de verdad

Con lo anterior tienes las calles, las casas y el relieve en su sitio, pero las fachadas son inventadas: ningún dato
abierto dice de qué color es la puerta de tu vecina. Eso se hace a mano, y es donde ayuda una IA de las que trabajan
en la carpeta del proyecto (Claude Code, Codex, Cursor…). Yo lo hago así:

1. Paseo por el pueblo con `npm run dev` y, cuando veo algo mal, pulso **N** y escribo qué es: «esta casa es blanca,
   con la puerta verde y dos balcones». Se guarda con una captura y la casa a la que miraba.
2. Le digo a la IA: **«lee las notas y hazlas»**. En [AGENTS.md](AGENTS.md) tiene explicado cómo va todo.
3. Recargo, miro y vuelta a empezar.

Un par de consejos: ve calle a calle, no todo de golpe. Pásale fotos tuyas de las fachadas, que acierta mucho más que
si se lo cuentas. Y cuando diga que ya está, mira tú.

`npm run fachadas` baja además las fotos de fachada que tiene el Catastro, para que la IA las mire. Se quedan en tu
ordenador, no las subas.

## Publicarlo

`npm run build` deja la web en `dist/`. Es una carpeta de ficheros sueltos: vale cualquier sitio (Cloudflare Pages,
Netlify, GitHub Pages…). Las notas solo existen en tu ordenador, no se publican.

## Licencias

El código es © 2026 noentiendox, con licencia [PolyForm Noncommercial 1.0.0](LICENSE.md): puedes usarlo y cambiarlo
sin fines comerciales; para lo demás, pregunta. Los datos de `public/data/` siguen siendo de quien son, y hay que
citarlos (los créditos ya salen abajo a la derecha, no los quites):

- Edificios y parcelas: © Dirección General del Catastro.
- Relieve y ortofoto: © Instituto Geográfico Nacional, CC BY 4.0.
- Calles y nombres: © colaboradores de OpenStreetMap, ODbL.
