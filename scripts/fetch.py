import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(RAIZ, 'data', 'raw')
UA = 'pueblo3d/0.1'

CONFIG = json.load(open(os.path.join(RAIZ, 'config.json'), encoding='utf-8'))
S, N, W, E = (CONFIG['casco'][k] for k in ('sur', 'norte', 'oeste', 'este'))
MS, MN, MW, ME = (CONFIG['entorno'][k] for k in ('sur', 'norte', 'oeste', 'este'))

OVERPASS = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
]


def pedir(url, datos=None, intentos=4, espera=5, timeout=180):
    ultimo = None
    for i in range(intentos):
        try:
            req = urllib.request.Request(url, data=datos, headers={'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except Exception as ex:
            ultimo = ex
            print(f'  fallo ({ex}); reintento en {espera * (i + 1)} s', file=sys.stderr)
            time.sleep(espera * (i + 1))
    raise RuntimeError(f'No se pudo descargar {url[:120]}…: {ultimo}')


def guardar(nombre, contenido):
    ruta = os.path.join(RAW, nombre)
    with open(ruta, 'wb') as f:
        f.write(contenido)
    print(f'  → {nombre} ({len(contenido) / 1024:.0f} KB)')


def hace_falta(nombre, force):
    if not force and os.path.exists(os.path.join(RAW, nombre)):
        print(f'{nombre}: ya existe, no se descarga')
        return False
    print(f'{nombre}: descargando…')
    return True


def catastro(tipo, nombre, force, nx=2, ny=2, servicio='BU'):
    if not hace_falta(nombre, force):
        return
    miembros = {}
    for j in range(ny):
        for i in range(nx):
            s = S + (N - S) * j / ny
            n = S + (N - S) * (j + 1) / ny
            w = W + (E - W) * i / nx
            e = W + (E - W) * (i + 1) / nx
            url = (f'https://ovc.catastro.meh.es/INSPIRE/wfs{servicio}.aspx?service=WFS&version=2.0.0'
                   f'&request=GetFeature&typeNames={servicio}:{tipo}&srsName=EPSG::4326'
                   f'&bbox={s:.5f},{w:.5f},{n:.5f},{e:.5f}')
            txt = pedir(url).decode('iso-8859-1')
            if 'ExceptionReport' in txt[:2000]:
                raise RuntimeError(f'Catastro devolvió una excepción:\n{txt[:1000]}')
            trozos = re.findall(r'<gml:featureMember>.*?</gml:featureMember>|<member>.*?</member>', txt, re.S)
            for t in trozos:
                gid = re.search(r'gml:id="([^"]+)"', t).group(1)
                miembros[gid] = t
            print(f'  tesela {i},{j}: {len(trozos)} elementos')
    raiz = 'gml:FeatureCollection' if '<gml:FeatureCollection' in txt else 'FeatureCollection'
    cab = txt[:txt.find('>', txt.find('<' + raiz)) + 1]
    gml = cab + '\n' + '\n'.join(miembros.values()) + f'\n</{raiz}>\n'
    print(f'  {len(miembros)} elementos únicos')
    guardar(nombre, gml.encode('iso-8859-1'))


def mdt(cobertura, bbox, nombre, force):
    if not hace_falta(nombre, force):
        return
    s, n, w, e = bbox
    url = ('https://servicios.idee.es/wcs-inspire/mdt?SERVICE=WCS&REQUEST=GetCoverage&VERSION=2.0.1'
           f'&COVERAGEID={cobertura}&SUBSET=Lat({s},{n})&SUBSET=Long({w},{e})&FORMAT=ArcGrid')
    txt = pedir(url).decode('ascii', 'replace')
    i = txt.find('ncols')
    if i < 0:
        raise RuntimeError(f'El WCS no devolvió una rejilla ArcGrid: {txt[:300]!r}')
    txt = txt[i:]
    j = txt.find('--wcs')
    if j >= 0:
        txt = txt[:j]
    guardar(nombre, txt.strip().encode() + b'\n')


def ortofoto(nombre, force, ancho=2800):
    if not hace_falta(nombre, force):
        return
    import math
    lat0 = (S + N) / 2
    alto = round(ancho * (N - S) * 110574 / ((E - W) * 111320 * math.cos(math.radians(lat0))))
    url = ('https://www.ign.es/wms-inspire/pnoa-ma?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap'
           '&LAYERS=OI.OrthoimageCoverage&STYLES=&CRS=EPSG:4326'
           f'&BBOX={S},{W},{N},{E}&WIDTH={ancho}&HEIGHT={alto}&FORMAT=image/jpeg')
    datos = pedir(url, timeout=300)
    if not datos.startswith(b'\xff\xd8'):
        raise RuntimeError(f'El WMS no devolvió un JPEG: {datos[:300]!r}')
    guardar(nombre, datos)


def osm(nombre, force):
    if not hace_falta(nombre, force):
        return
    bb = f'{S},{W},{N},{E}'
    q = f"""[out:json][timeout:120];
(
  way["highway"]({bb});
  nwr["landuse"]({bb});
  nwr["natural"]({bb});
  nwr["leisure"]({bb});
  way["waterway"]({bb});
  nwr["amenity"]({bb});
  nwr["place"]({bb});
  nwr["tourism"]({bb});
  nwr["historic"]({bb});
  nwr["building"]({bb});
);
out geom;"""
    datos = urllib.parse.urlencode({'data': q}).encode()
    ultimo = None
    for ronda in range(3):
        for srv in OVERPASS:
            try:
                print(f'  Overpass: {srv}')
                r = pedir(srv, datos, intentos=1, timeout=200)
                j = json.loads(r)
                if not j.get('elements'):
                    raise RuntimeError('respuesta vacía')
                guardar(nombre, r)
                return
            except Exception as ex:
                ultimo = ex
        print('  Los servidores de OpenStreetMap están ocupados; se vuelve a probar en un momento')
        time.sleep(15 * (ronda + 1))
    raise RuntimeError(f'Los servidores de OpenStreetMap no responden ahora mismo. Prueba dentro de un rato con «npm run datos»: lo demás ya está bajado. ({ultimo})')


def main():
    os.makedirs(RAW, exist_ok=True)
    zona, marca = [S, N, W, E, MS, MN, MW, ME], os.path.join(RAW, 'zona.json')
    # si se cambia de pueblo, lo descargado del anterior ya no vale (la marca se pone al empezar: vale para seguir)
    antes = [os.path.join(RAW, n) for n in os.listdir(RAW) if os.path.isfile(os.path.join(RAW, n))]
    if antes and not (os.path.exists(marca) and json.load(open(marca)) == zona):
        print('La zona ha cambiado: se descarga todo otra vez')
        for ruta in antes:
            os.remove(ruta)
    json.dump(zona, open(marca, 'w'))
    force = '--force' in sys.argv
    catastro('BuildingPart', 'catastro_partes.gml', force)
    catastro('Building', 'catastro_edificios.gml', force)
    catastro('CadastralParcel', 'catastro_parcelas.gml', force, 5, 5, servicio='CP')
    mdt('Elevacion4258_5', (S, N, W, E), 'mdt5.asc', force)
    mdt('Elevacion4258_25', (MS, MN, MW, ME), 'mdt25.asc', force)
    ortofoto('orto.jpg', force)
    osm('osm.json', force)
    print('Listo.')


if __name__ == '__main__':
    main()
