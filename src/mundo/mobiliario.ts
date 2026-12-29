import { banco, coche, columna, contenedor, porteria } from './objetos';
import { farolForja } from './instalaciones';
import { GERANIOS, ramo, tiesto } from './vegetacion';
import { azar, type Datos } from '../datos';
import { Malla, matiz } from './malla';
import { Pared } from './pared';
import { bola, poste, prisma, type Suelo } from './piezas';
import type { Segmento } from './edificios';

/**
 * Mobiliario puesto a mano: `scripts/mobiliario.json` es una lista de { t: tipo, x, z, r }, donde r es el rumbo
 * hacia el que mira (grados, 0 = norte, 90 = este). Sin r, mira a la calle más cercana. Los tipos son los `case` de abajo.
 */

const FORJA = '#1f1d1b', MADERA = '#7a5a3c', TIERRA = '#b0603c', HOJA = '#56783a', GRIS = '#8f969a';

/** Tipos que, en la calle, sustituyen a los que `urbano.ts` pone solos. */
export const FAROLAS = new Set(['farola_pared', 'farola_pie', 'farola_pie_muro', 'farola_jardin']);

export function mallaMobiliario(d: Datos, suelo: Suelo) {
  const m = new Malla(), segmentos: Segmento[] = [];
  const tramos: [number, number, number, number][] = [];
  for (const c of d.calles) for (let k = 0; k + 3 < c.p.length; k += 3) tramos.push([c.p[k], c.p[k + 2], c.p[k + 3], c.p[k + 5]]);
  /** Rumbo (grados) desde el punto hacia la calle más cercana. */
  const haciaCalle = (x: number, z: number) => {
    let md = Infinity, bx = x, bz = z + 1;
    for (const [ax, az, cx, cz] of tramos) {
      const ex = cx - ax, ez = cz - az, l2 = ex * ex + ez * ez || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2)), px = ax + ex * t, pz = az + ez * t;
      const dd = Math.hypot(px - x, pz - z);
      if (dd < md) { md = dd; bx = px; bz = pz; }
    }
    return md < 0.3 ? 0 : (Math.atan2(bx - x, -(bz - z)) * 180) / Math.PI;
  };
  /** Pared local de la pieza: s a lo largo (centrada en 0), d hacia donde mira, origen detrás. */
  const marco = (x: number, z: number, r: number, atras: number) => {
    const a = (r * Math.PI) / 180, nx = Math.sin(a), nz = -Math.cos(a);
    return new Pared(x - nx * atras, z - nz * atras, -nz, nx, 1);
  };
  const choca = (P: Pared, s0: number, s1: number, d0: number, d1: number) => {
    const c = [P.en(s0, 0, d0), P.en(s1, 0, d0), P.en(s1, 0, d1), P.en(s0, 0, d1)];
    for (let k = 0; k < 4; k++) segmentos.push([c[k][0], c[k][2], c[(k + 1) % 4][0], c[(k + 1) % 4][2]]);
  };
  const planta = (x: number, y: number, z: number, r: number, k: number) => {
    const q = azar(k + 3), flor = q < 0.4 ? GERANIOS : q < 0.5 ? ['#e8c43a', '#f0e2b0'] : q < 0.58 ? ['#f2eef0', '#c98ad0'] : [];
    ramo(m, x, y, z, r * 1.3, matiz(HOJA, azar(k), 0.08).getStyle(), flor, r > 0.3 ? 11 : 6);
  };

  (d.mobiliario ?? []).forEach((p, i) => {
    const r = p.r ?? haciaCalle(p.x, p.z), g = suelo(p.x, p.z);
    switch (p.t) {
      case 'farola_pared': { // farol de brazo de forja, como los que se ponen solos
        farolForja(m, marco(p.x, p.z, r, 0), 0, g + 3.7);
        break;
      }
      case 'farola_pie':
      case 'farola_pie_muro': { // báculo gris de carretera con brazo hacia la calle
        const P = marco(p.x, p.z, r, 0), alto = p.t === 'farola_pie' ? 7 : 6;
        poste(m, p.x, p.z, g - 0.3, g + alto, 0.14, GRIS);
        P.caja(m, -0.04, 0.04, g + alto - 0.1, g + alto, 0, 1.4, GRIS);
        P.caja(m, -0.16, 0.16, g + alto - 0.16, g + alto - 0.02, 1.1, 1.75, '#6d7478');
        P.caja(m, -0.12, 0.12, g + alto - 0.2, g + alto - 0.16, 1.15, 1.7, '#f3ecd2');
        segmentos.push([p.x - 0.1, p.z, p.x + 0.1, p.z], [p.x, p.z - 0.1, p.x, p.z + 0.1]);
        break;
      }
      case 'senal_20': // señales redondas sujetas a la pared: límite de 20 y prohibido camiones
      case 'senal_camiones': {
        const P = marco(p.x, p.z, r, 0), y = g + 2.55;
        const disco = (rr: number, d: number, c: string) => { for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2, b = ((k + 1) / 16) * Math.PI * 2; m.tri(P.en(0, y, d), P.en(Math.cos(a) * rr, y + Math.sin(a) * rr, d), P.en(Math.cos(b) * rr, y + Math.sin(b) * rr, d), c, [P.nx, 0, P.nz]); } };
        disco(0.31, -0.01, '#8b8d8f'); disco(0.31, 0.01, '#c0282b'); disco(0.235, 0.018, '#f3f1ea');
        const N = '#1c1c1e', q = (a: number, b: number, c: number, d: number) => P.plano(m, -b, -a, y + c, y + d, 0.026, N); // de izquierda a derecha
        if (p.t === 'senal_20') {
          for (const [a, b, c, d] of [[-0.14, -0.02, 0.07, 0.1], [-0.05, -0.02, 0, 0.1], [-0.14, -0.02, -0.015, 0.015], [-0.14, -0.11, -0.1, 0], [-0.14, -0.02, -0.1, -0.07],
            [0.02, 0.05, -0.1, 0.1], [0.11, 0.14, -0.1, 0.1], [0.02, 0.14, 0.07, 0.1], [0.02, 0.14, -0.1, -0.07]]) q(a, b, c, d);
        } else for (const [a, b, c, d] of [[-0.15, 0.04, -0.04, 0.09], [0.06, 0.15, -0.04, 0.05], [-0.12, -0.06, -0.08, -0.04], [0.07, 0.13, -0.08, -0.04]]) q(a, b, c, d);
        break;
      }
      case 'banco': { // listones de madera sobre patas de forja
        const P = marco(p.x, p.z, r, 0.45), y = g;
        const [bx, , bz] = P.en(0, 0, 0.38);
        banco(m, bx, bz, y, P.ux, P.uz, -P.nx, -P.nz, 1.65);
        choca(P, -0.8, 0.8, 0, 0.5);
        break;
      }
      case 'marquesina_bus': { // parada de autobús: marco verde, cristal con franjas y tejadillo curvo
        const P = marco(p.x, p.z, r, 0.8), W = 3.0, F = 1.5, VERDE = '#1f5a46', CRISTAL = '#cfe0e2';
        for (const [s, dd] of [[-W / 2, 0], [W / 2 - 0.08, 0], [-W / 2, F - 0.08], [W / 2 - 0.08, F - 0.08]]) P.caja(m, s, s + 0.08, g, g + 2.4, dd, dd + 0.08, VERDE);
        P.caja(m, -W / 2, W / 2, g + 0.15, g + 2.3, 0.02, 0.05, CRISTAL); // trasera
        for (const s of [-W / 2 + 0.02, W / 2 - 0.05]) P.caja(m, s, s + 0.03, g + 0.15, g + 2.3, 0.08, F - 0.1, CRISTAL);
        for (const h of [1.1, 1.6]) P.caja(m, -W / 2, W / 2, g + h, g + h + 0.06, 0.05, 0.06, '#f4f4f0'); // franjas
        const n = 6; // tejadillo curvo, de atrás hacia delante
        for (let k = 0; k < n; k++) {
          const a0 = (k / n) * Math.PI * 0.5, a1 = ((k + 1) / n) * Math.PI * 0.5, R = F + 0.2;
          const q = (s: number, a: number) => P.en(s, g + 2.4 + Math.cos(a) * 0.25 - 0.25 * (1 - Math.cos(a)), -0.1 + Math.sin(a) * R);
          m.quad(q(-W / 2 - 0.1, a0), q(W / 2 + 0.1, a0), q(W / 2 + 0.1, a1), q(-W / 2 - 0.1, a1), '#6a4a3c', [P.nx * Math.sin(a1), Math.cos(a1), P.nz * Math.sin(a1)]);
        }
        P.caja(m, -0.9, 0.9, g + 0.45, g + 0.5, 0.15, 0.5, '#2e6b4f'); // banco
        P.caja(m, -0.05, 0.05, g, g + 0.45, 0.2, 0.45, VERDE);
        segmentos.push([...(P.en(-W / 2, 0, 0).filter((_, j) => j !== 1) as [number, number]), ...(P.en(W / 2, 0, 0).filter((_, j) => j !== 1) as [number, number])]);
        for (const s of [-W / 2, W / 2]) segmentos.push([...(P.en(s, 0, 0).filter((_, j) => j !== 1) as [number, number]), ...(P.en(s, 0, F).filter((_, j) => j !== 1) as [number, number])]);
        break;
      }
      case 'papelera': { // cubo negro en su poste
        poste(m, p.x, p.z, g, g + 1.0, 0.06, FORJA);
        prisma(m, p.x, p.z, 1, 0, 0.36, 0.36, g + 0.35, g + 0.95, '#2b2f2c');
        prisma(m, p.x, p.z, 1, 0, 0.4, 0.4, g + 0.93, g + 0.98, '#3a3f3b');
        segmentos.push([p.x - 0.2, p.z, p.x + 0.2, p.z]);
        break;
      }
      case 'maceta':
      case 'maceta_grande':
      case 'maceta_arbusto':
      case 'maceton_arbusto': {
        const t = { maceta: [0.16, 0.28, 0.2], maceta_grande: [0.28, 0.5, 0.32], maceta_arbusto: [0.26, 0.42, 0.42], maceton_arbusto: [0.38, 0.6, 0.42] }[p.t]!;
        const [a, h, hoja] = t, col = matiz(TIERRA, azar(i), 0.06).getStyle();
        tiesto(m, p.x, g, p.z, a * 1.08, h, col);
        planta(p.x, g + h * 0.93, p.z, hoja, i);
        if (a > 0.2) segmentos.push([p.x - a, p.z, p.x + a, p.z], [p.x, p.z - a, p.x, p.z + a]);
        break;
      }
      case 'tinaja': { // tinaja de barro
        bola(m, p.x, g + 0.35, p.z, 0.35, '#a65a38');
        prisma(m, p.x, p.z, 1, 0, 0.3, 0.3, g + 0.6, g + 0.75, '#9a5234');
        segmentos.push([p.x - 0.3, p.z, p.x + 0.3, p.z], [p.x, p.z - 0.3, p.x, p.z + 0.3]);
        break;
      }
      case 'jardinera_piedra':
      case 'jardinera_baja':
      case 'jardinera_madera': {
        const [w, f, h, col] = ({ jardinera_piedra: [1.3, 0.55, 0.45, '#c9b48c'], jardinera_baja: [1.5, 0.7, 0.32, '#b98a66'], jardinera_madera: [1.2, 0.7, 0.6, '#8a6646'] } as const)[p.t];
        const P = marco(p.x, p.z, r, f / 2);
        P.caja(m, -w / 2, w / 2, g - 0.1, g + h, 0, f, col);
        P.caja(m, -w / 2 + 0.06, w / 2 - 0.06, g + h, g + h + 0.02, 0.06, f - 0.06, '#5b4a3a');
        for (let k = 0; k < 6; k++) { // dos filas al tresbolillo, que tapen la tierra
          const [x, , z] = P.en(-w / 2 + 0.17 + (k * (w - 0.34)) / 5, 0, f * (k % 2 ? 0.34 : 0.66));
          planta(x, g + h, z, 0.17 + azar(i * 3 + k) * 0.07, i * 7 + k);
        }
        choca(P, -w / 2, w / 2, 0, f);
        break;
      }
      case 'bolardo': {
        poste(m, p.x, p.z, g, g + 0.8, 0.12, FORJA);
        bola(m, p.x, g + 0.85, p.z, 0.08, FORJA);
        segmentos.push([p.x - 0.08, p.z, p.x + 0.08, p.z]);
        break;
      }
      case 'piedra': { // bloque de arenisca que cierra el borde del camino
        const a = azar(i) * Math.PI;
        prisma(m, p.x, p.z, Math.cos(a), Math.sin(a), 0.9, 0.6, g - 0.1, g + 0.5, matiz('#c2a47a', azar(i + 2), 0.06).getStyle());
        segmentos.push([p.x - 0.4, p.z, p.x + 0.4, p.z], [p.x, p.z - 0.3, p.x, p.z + 0.3]);
        break;
      }
      case 'coche': {
        const a = (r * Math.PI) / 180, ux = Math.sin(a), uz = -Math.cos(a);
        coche(m, p.x, p.z, g, ux, uz, ['#c9ccce', '#8e1f22', '#2d4a6e', '#e9e8e4', '#3a3c3f'][Math.floor(azar(i) * 5)]);
        const c = [[2, 0.85], [2, -0.85], [-2, -0.85], [-2, 0.85]].map(([s, t]) => [p.x + ux * s - uz * t, p.z + uz * s + ux * t]);
        c.forEach((q, k) => { const w = c[(k + 1) % 4]; segmentos.push([q[0], q[1], w[0], w[1]]); });
        break;
      }
      case 'porteria': { // de fútbol sala; r: hacia el campo
        const a = (r * Math.PI) / 180;
        porteria(m, p.x, p.z, g, -Math.sin(a), Math.cos(a), 3, 2, 1, segmentos);
        break;
      }
      case 'contenedor_azul': {
        const a = (r * Math.PI) / 180, ux = Math.cos(a), uz = Math.sin(a);
        contenedor(m, p.x, p.z, g, ux, uz, '#2a5d9a');
        segmentos.push([p.x - ux * 0.65, p.z - uz * 0.65, p.x + ux * 0.65, p.z + uz * 0.65]);
        break;
      }
      case 'iglu_verde': { // el del vidrio: campana de seis caras con dos bocas
        const n = 8, pf: [number, number][] = [[0.62, 0], [0.66, 0.7], [0.52, 1.25], [0.2, 1.55], [0, 1.58]];
        for (let k = 0; k < n; k++) for (let j = 0; j + 1 < pf.length; j++) {
          const a = (k / n) * Math.PI * 2, b = ((k + 1) / n) * Math.PI * 2, q = (t: number, [rr, h]: [number, number]): [number, number, number] => [p.x + Math.cos(t) * rr, g + h, p.z + Math.sin(t) * rr];
          m.quad(q(a, pf[j]), q(b, pf[j]), q(b, pf[j + 1]), q(a, pf[j + 1]), j === 1 ? '#4f9e45' : '#469140', [Math.cos((a + b) / 2), j > 1 ? 1 : 0.05, Math.sin((a + b) / 2)]);
        }
        segmentos.push([p.x - 0.6, p.z, p.x + 0.6, p.z], [p.x, p.z - 0.6, p.x, p.z + 0.6]);
        break;
      }
      case 'farola_jardin': { // farol fernandino sobre poste negro
        columna(m, p.x, p.z, g, 3.2);
        farolForja(m, marco(p.x, p.z, r, 0.6), 0, g + 3.4, false);
        segmentos.push([p.x - 0.12, p.z, p.x + 0.12, p.z], [p.x, p.z - 0.12, p.x, p.z + 0.12]);
        break;
      }
      case 'caseta_contenedores': { // cubrecontenedores de madera con tejadillo, abierto a la calle
        const P = marco(p.x, p.z, r, 0.9), W = 3.4, F = 1.7;
        P.caja(m, -W / 2, W / 2, g, g + 1.5, 0, 0.08, MADERA); // trasera
        for (const s of [-W / 2, W / 2 - 0.08]) P.caja(m, s, s + 0.08, g, g + 1.5, 0, F, MADERA); // costados
        for (let s = -W / 2; s <= W / 2; s += 0.16) P.plano(m, s, s + 0.02, g, g + 1.5, 0.09, '#5e4430');
        for (const [s, dd] of [[-W / 2, F], [W / 2 - 0.1, F], [-W / 2, 0], [W / 2 - 0.1, 0]]) P.caja(m, s, s + 0.1, g, g + 2.3, dd - 0.1, dd, '#6a4c34');
        const y0 = g + 2.35, y1 = g + 2.05;
        m.quad(P.en(-W / 2 - 0.2, y0, -0.2), P.en(W / 2 + 0.2, y0, -0.2), P.en(W / 2 + 0.2, y1, F + 0.3), P.en(-W / 2 - 0.2, y1, F + 0.3), '#9a7350', [P.nx * 0.3, 1, P.nz * 0.3]);
        for (const [s, col] of [[-0.8, '#2f6a3c'], [0.8, '#6e7377']] as const) {
          const [x, , z] = P.en(s, 0, 0.75);
          prisma(m, x, z, P.ux, P.uz, 1.3, 1.0, g, g + 1.2, col);
        }
        choca(P, -W / 2, W / 2, 0, F);
        break;
      }
    }
  });
  return { malla: m, segmentos };
}
