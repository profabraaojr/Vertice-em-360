// Céu: sol ou lua no mesmo lado da luz do mapa, nuvens que variam e andam, e nada de tela lisa ou erro de desenho.
const { abrir } = require('./lib.cjs');
(async () => {
  const s = await abrir({ viewport: { width: 480, height: 270 } });
  let falhas = 0;
  for (const map of ['ferrugem', 'noite', 'selva', 'ruinas', 'estande']) {
    const r = await s.page.evaluate(async (map) => {
      T.start({ map, mode: map === 'estande' ? 'range' : 'ffa', bots: 0 });
      await new Promise((ok) => setTimeout(ok, 1200));
      const a = T.app, gl = a.renderer.getContext(), W = 96, H = 54, dome = a.map.skyDome, u = dome.material.uniforms;
      // só o céu: uma cena vazia com a mesma cúpula
      const pai = dome.parent, cena = new a.scene.constructor(); cena.add(dome); dome.onBeforeRender = () => {};
      const cam = a.camera.clone(); cam.fov = 60; cam.aspect = 480 / 270; cam.updateProjectionMatrix();
      const ler = (dir) => {
        cam.position.set(0, 1.6, 0); cam.lookAt(dir.x, 1.6 + dir.y, dir.z); cam.updateMatrixWorld(true);
        a.renderer.setRenderTarget(null); a.renderer.render(cena, cam);
        const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(4), v = [];
        for (let j = 0; j < H; j += 3) for (let i = 0; i < W; i += 3) { gl.readPixels(Math.floor((i + 0.5) * w / W), Math.floor((j + 0.5) * h / H), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); v.push((px[0] + px[1] + px[2]) / 3); }
        gl.readPixels(w >> 1, h >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        return { v, centro: (px[0] + px[1] + px[2]) / 3 };
      };
      const luz = a.map.sun.position.clone().sub(a.map.sun.target.position).normalize();
      const sol = ler(luz), med = sol.v.reduce((x, y) => x + y) / sol.v.length;
      const lado = { x: -luz.x, y: 0.5, z: -luz.z };
      u.uT.value = 40; const a1 = ler(lado).v; u.uT.value = 100; const a2 = ler(lado).v;
      const m = a1.reduce((x, y) => x + y) / a1.length, desvio = Math.sqrt(a1.reduce((x, y) => x + (y - m) ** 2, 0) / a1.length);
      const andou = a1.reduce((x, y, i) => x + Math.abs(y - a2[i]), 0) / a1.length;
      pai.add(dome);
      return { astro: +sol.centro.toFixed(0), emVolta: +med.toFixed(0), desvio: +desvio.toFixed(1), andou: +andou.toFixed(1), errosGL: gl.getError() };
    }, map);
    const ok = r.astro > r.emVolta + 20 && r.astro > 150 && r.desvio > 4 && r.andou > 1.5 && r.errosGL === 0;
    if (!ok) falhas++;
    console.log(ok ? 'ok   ' : 'FALHA', map, JSON.stringify(r));
  }
  console.log('erros', s.errors.length, s.errors.slice(0, 5)); console.log('falhas', falhas);
  await s.fechar(); process.exit(falhas || s.errors.length ? 1 : 0);
})();
