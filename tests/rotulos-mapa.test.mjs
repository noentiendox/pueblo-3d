import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import test from 'node:test';

// Con el visor arrancado y Playwright disponible (localmente o mediante NODE_PATH):
// node --test tests/rotulos-mapa.test.mjs
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const url = new URL(process.env.MAPA_URL ?? 'http://127.0.0.1:4173/');
url.searchParams.set('perf', '');
const nombres = ['Cueva de la Argolla', 'Antigua Iglesia de San Miguel'];

test('los rótulos del plano de Pedraza caben en escritorio y móvil', async t => {
  const hardware = process.env.PW_GL === 'hardware';
  const browser = await chromium.launch(hardware
    ? { channel: 'chromium', args: ['--use-gl=angle', '--use-angle=gl-egl'] }
    : {});
  t.after(() => browser.close());

  for (const [perfil, opciones] of [
    ['escritorio', { viewport: { width: 1366, height: 850 } }],
    ['movil', devices['iPhone 13']],
  ]) {
    await t.test(perfil, async t => {
      const page = await browser.newPage(opciones);
      t.after(() => page.close());
      const errores = [];
      page.on('pageerror', error => errores.push(error.message));
      await page.addInitScript(nombres => {
        window.rotulosMapa = {};
        const strokeText = CanvasRenderingContext2D.prototype.strokeText;
        CanvasRenderingContext2D.prototype.strokeText = function (texto, x, y, maxWidth) {
          if (nombres.includes(texto) && this.canvas.closest('.mapa.grande')) {
            const mitad = Math.min(this.measureText(texto).width, maxWidth ?? Infinity) / 2;
            window.rotulosMapa[texto] = [x - mitad, x + mitad, this.canvas.clientWidth];
          }
          return strokeText.apply(this, arguments);
        };
      }, nombres);

      const datos = page.waitForResponse(res => new URL(res.url()).pathname === '/data/pueblo.json');
      await page.goto(url.href);
      const escena = await datos.then(res => res.json());
      assert.equal(escena.origen.nombre, 'Pedraza');
      await page.waitForFunction(() => window.__perf?.triangulos > 0);
      await page.getByRole('button', { name: 'Entrar al pueblo', exact: true }).click();
      if (perfil === 'movil') await page.locator('.mapa').tap();
      else await page.keyboard.press('m');
      await page.waitForFunction(nombres => nombres.every(n => window.rotulosMapa[n]), nombres);
      if (process.env.CAPTURAS_DIR) {
        await page.waitForTimeout(450); // Deja que se desvanezca el resaltado táctil.
        await page.screenshot({ path: join(process.env.CAPTURAS_DIR, `${perfil}.png`), scale: 'css' });
      }

      const rotulos = await page.evaluate(() => window.rotulosMapa);
      for (const [nombre, [izquierda, derecha, ancho]] of Object.entries(rotulos)) {
        const margenContorno = 1.5;
        assert.ok(izquierda >= margenContorno && derecha <= ancho - margenContorno,
          `${nombre} se recorta: ${izquierda.toFixed(1)}–${derecha.toFixed(1)} px en un plano de ${ancho} px`);
      }
      assert.deepEqual(errores, []);
    });
  }
});
