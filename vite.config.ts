import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import path from 'node:path'
import { defineConfig, type Plugin } from 'vite'

/**
 * Notas desde dentro del juego (solo en desarrollo): POST /__notas guarda cada nota en
 * notas/notas.json y su captura en notas/img/; GET /__notas las devuelve (para los pines).
 * La carpeta no se sube: es la lista de cosas por corregir.
 */
function notas(): Plugin {
  const dir = path.resolve(import.meta.dirname, 'notas'), json = path.join(dir, 'notas.json')
  const leer = () => (fs.existsSync(json) ? JSON.parse(fs.readFileSync(json, 'utf8')) : [])
  return {
    name: 'notas',
    configureServer(server) {
      server.middlewares.use('/__notas', (req, res) => {
        if (req.method === 'GET') {
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify(leer()))
          return
        }
        if (req.method !== 'POST') { res.statusCode = 405; res.end(); return }
        let cuerpo = ''
        req.on('data', (c) => { cuerpo += c })
        req.on('end', () => {
          try {
            const { imagen, ...nota } = JSON.parse(cuerpo)
            fs.mkdirSync(path.join(dir, 'img'), { recursive: true })
            const lista = leer()
            const n = (lista.at(-1)?.n ?? 0) + 1
            if (typeof imagen === 'string' && imagen.startsWith('data:image/jpeg;base64,')) {
              fs.writeFileSync(path.join(dir, 'img', `${n}.jpg`), Buffer.from(imagen.split(',')[1], 'base64'))
              nota.imagen = `notas/img/${n}.jpg`
            }
            lista.push({ n, ...nota })
            fs.writeFileSync(json, JSON.stringify(lista, null, 1) + '\n')
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ n }))
          } catch (e) {
            res.statusCode = 400
            res.end(String(e))
          }
        })
      })
    },
  }
}

/** El nombre del pueblo (config.json) en la portada de index.html. */
function nombre(): Plugin {
  return { name: 'nombre', transformIndexHtml: (html) => {
    const c = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, 'config.json'), 'utf8'))
    return html.replaceAll('%NOMBRE%', c.nombre).replaceAll('%SITIO%', c.sitio ?? '')
  } }
}

// base relativa: la web funciona igual servida en la raíz o en una subcarpeta.
export default defineConfig({
  base: './',
  plugins: [react(), nombre(), notas()],
  // Three y React van aparte: no cambian de una versión a otra y quien vuelve ya los tiene guardados
  build: { chunkSizeWarningLimit: 1500, rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'motor', test: /node_modules/ }] } } } },
})
