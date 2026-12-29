// Lanza los scripts de Python: busca el intérprete y, la primera vez, instala Pillow en .venv (dentro del proyecto).
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'

const raiz = path.resolve(import.meta.dirname, '..'), win = process.platform === 'win32'
const venv = path.join(raiz, '.venv', win ? 'Scripts/python.exe' : 'bin/python')
const env = { ...process.env, PYTHONUTF8: '1', PYTHONDONTWRITEBYTECODE: '1' }
const va = (cmd, args, stdio = 'ignore') => spawnSync(cmd, args, { cwd: raiz, stdio, env }).status === 0
const acaba = (texto) => { console.error(`\n${texto}`); process.exit(1) }

function python() {
  if (existsSync(venv) && va(venv, ['-c', 'import PIL'])) return venv
  const base = ['python3', 'python', 'py'].find((p) => va(p, ['-c', 'import sys; sys.exit(sys.version_info < (3, 9))']))
  if (!base) acaba('Hace falta Python 3.9 o más nuevo: https://www.python.org/downloads/')
  if (va(base, ['-c', 'import PIL'])) return base
  console.log('Instalando Pillow en .venv (solo la primera vez)…')
  if (!va(base, ['-m', 'venv', '.venv'], 'inherit') || !va(venv, ['-m', 'pip', 'install', '-q', 'Pillow'], 'inherit'))
    acaba('No se ha podido instalar Pillow. Prueba a mano: python3 -m pip install Pillow')
  return venv
}

const [orden, ...resto] = process.argv.slice(2), py = python()
const pasos = { pueblo: [['pueblo.py', ...resto], ['fetch.py'], ['build.py']], datos: [['fetch.py', ...resto], ['build.py']], fachadas: [['fachadas.py'], ['build.py']] }[orden]
if (!pasos) acaba('Órdenes: pueblo, datos, fachadas')
for (const [s, ...a] of pasos) if (!va(py, [path.join('scripts', s), ...a], 'inherit')) acaba(`Se ha parado en ${s}. Mira el mensaje de arriba; volver a lanzarlo sigue por donde iba.`)
if (orden !== 'fachadas') console.log('\nHecho. Ahora: npm run dev')
