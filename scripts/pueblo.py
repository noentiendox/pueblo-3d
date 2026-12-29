"""Busca un pueblo por su nombre en OpenStreetMap y deja config.json listo.

    npm run pueblo "Candelario, Salamanca"        (casco de 700 x 700 m)
    npm run pueblo "Candelario, Salamanca" 500    (500 m hacia cada lado)
"""
import json
import math
import os
import sys
import urllib.parse
import urllib.request

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RUTA = os.path.join(RAIZ, 'config.json')
FORAL = ('Navarra', 'Álava', 'Araba', 'Bizkaia', 'Vizcaya', 'Gipuzkoa', 'Guipúzcoa', 'Euskadi', 'País Vasco')


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    nombre, radio = sys.argv[1], float(sys.argv[2]) if len(sys.argv) > 2 else 350
    if not 100 <= radio <= 1000:
        sys.exit('El tercer dato son los metros hacia cada lado: entre 100 y 1000.')
    url = 'https://nominatim.openstreetmap.org/search?' + urllib.parse.urlencode(
        {'q': nombre, 'format': 'jsonv2', 'countrycodes': 'es', 'addressdetails': 1, 'accept-language': 'es', 'limit': 5})
    with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'pueblo3d/2.0'}), timeout=30) as r:
        sitios = json.load(r)
    if not sitios:
        sys.exit(f'No encuentro «{nombre}». Prueba con la provincia: "Pueblo, Provincia".')
    # mejor el punto del núcleo (place) que el contorno del municipio, cuyo centro cae en el campo
    s = next((q for q in sitios if q.get('category') == 'place'), sitios[0])
    print(f"Encontrado: {s['display_name']}")
    if any(f in s['display_name'] for f in FORAL):
        sys.exit('Navarra y el País Vasco tienen su propio catastro y este proyecto no lo lee.')
    lat, lon = float(s['lat']), float(s['lon'])
    metros = 111320 * math.cos(math.radians(lat))
    caja = lambda m: {'sur': round(lat - m / 111000, 5), 'norte': round(lat + m / 111000, 5),
                      'oeste': round(lon - m / metros, 5), 'este': round(lon + m / metros, 5)}
    dire = s.get('address', {})
    conf = {'nombre': s.get('name') or nombre.split(',')[0], 'sitio': dire.get('province') or dire.get('state') or '',
            'piedra': 0.35, 'casco': caja(radio), 'entorno': caja(4000)}
    with open(RUTA, 'w', encoding='utf-8') as f:
        json.dump(conf, f, ensure_ascii=False, indent=2)
        f.write('\n')
    print(f'config.json listo: {2 * radio:.0f} x {2 * radio:.0f} m alrededor de {lat:.4f}, {lon:.4f}')


if __name__ == '__main__':
    main()
