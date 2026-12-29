// Apoio dos testes: abre o jogo num navegador e avança a simulação quadro a quadro,
// sem desenhar. Requer o Playwright instalado na máquina (não é dependência do jogo).
const { chromium, devices } = require('playwright');
const { spawn } = require('child_process');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const PORT = Number(process.env.PORTA || 8137);

async function abrir({ viewport = { width: 960, height: 540 }, device = null, query = '', storage = null, passarAbertura = true } = {}) {
  const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 900));
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const context = await browser.newContext(device ? devices[device] : { viewport });
  if (storage !== null) await context.addInitScript((s) => { if (!sessionStorage.getItem('x')) { localStorage.setItem('vertice.settings.v1', s); sessionStorage.setItem('x', '1'); } }, storage);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message + ' | ' + (e.stack || '').split('\n')[1]));
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_TUNNEL|ERR_PROXY|Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 200)); });
  await page.goto(`http://127.0.0.1:${PORT}/${query}`);
  await page.waitForFunction(() => window.__vertice && document.querySelector('#loading').classList.contains('done'), null, { timeout: 180000 });
  if (passarAbertura) {
    await page.evaluate(() => { document.querySelector('#intro-ok').click(); document.querySelector('#age-ok').click(); __vertice.noLock = true; });
  }
  await page.evaluate(instalar, Number(process.env.SEMENTE || 0));
  return {
    page, context, browser, errors,
    async fechar() { await browser.close(); srv.kill(); },
  };
}

// Roda dentro da página: controla o laço do jogo.
function instalar(semente) {
  const app = window.__vertice;
  app.renderer.setAnimationLoop(null);
  const T = window.T = {
    app,
    get g() { return app.game; },
    // avança s segundos de jogo; antes de cada quadro chama fn (retornar true interrompe)
    run(s, fn, dt = 1 / 60) {
      const g = app.game, inp = app.input;
      let t = 0;
      while (t < s) {
        if (fn && fn(t)) break;
        g.inputBlocked = false;
        g.update(dt);
        inp.endFrame();
        t += dt;
        if (!g.active) break;
      }
      return t;
    },
    start(cfg) {
      app.startMatch({ map: 'ferrugem', mode: 'ffa', bots: 0, difficulty: 'soldado', botsShoot: true, timeLimit: 30, scoreLimit: 999, rounds: 3, seed: semente, ...cfg }); // SEMENTE=0: planta fixa
      app.input.locked = true;
    },
    release() { const i = app.input; i.keys.clear(); i.mouse.left = i.mouse.right = i.mouse.leftPressed = i.mouse.rightPressed = false; },
    press(k) { app.input.pressed.add(k); app.input.keys.add(k); },
    look(x, y, z) {
      const p = app.game.player, dx = x - p.pos.x, dy = y - (p.pos.y + p.eyeHeight()), dz = z - p.pos.z;
      p.yaw = Math.atan2(-dx, -dz); p.pitch = Math.atan2(dy, Math.hypot(dx, dz)); p.recoilPitch = p.recoilYaw = 0;
    },
  };
}

module.exports = { abrir };
