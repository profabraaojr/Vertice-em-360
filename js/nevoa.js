// Neblina volumétrica: uma grade de pontos à frente da câmera guarda quanta névoa e quanta luz há no ar.
// O sol é consultado no mapa de sombras, então os feixes só existem onde a luz passa: copas, portas e janelas.
// Todas as superfícies leem o resultado no trecho de névoa do three.js; não há passada extra de tela inteira.
import * as THREE from 'three';
import { noiseTexture } from './fumaca.js';

// Por qualidade: pontos na tela (largura x altura equivalentes) e camadas em profundidade.
const GRADE = { media: [2300, 24], alta: [5200, 32], ultra: [9200, 40] };
const LAMPADAS = 6, COLUNAS = 8;

// O resultado é uma folha só, com as camadas lado a lado. O objeto da textura nunca muda: os materiais guardam a referência.
const folha = (nome) => {
  const t = new THREE.WebGLRenderTarget(COLUNAS, 1, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  t.texture.name = nome;
  return t;
};
const pronta = folha('nevoa');
// sem estas marcas, o three.js tentaria copiar a textura para cada material
Object.defineProperty(pronta.texture, 'isTexture', { value: false });
// uNevoaK: 1/largura e 1/altura da tela, alcance em metros (0 = desligada), camadas · uNevoaT: colunas, linhas e folga de meio ponto na borda de cada camada
const K = new Float32Array(4), TAM = new Float32Array([1, 1, 0, 0]);
export const nevoaUniforms = { uNevoa: { value: pronta.texture }, uNevoaK: { value: K }, uNevoaT: { value: TAM } };

export const NEVOA_GLSL = `
#ifndef NEVOA_AR
#define NEVOA_AR
uniform sampler2D uNevoa; uniform vec4 uNevoaK, uNevoaT;
vec4 camadaNevoa( vec2 u, float i ) { return texture2D( uNevoa, ( vec2( mod( i, uNevoaT.x ), floor( i / uNevoaT.x ) ) + u ) / uNevoaT.xy ); }
// luz acumulada no ar (rgb) e o que ainda passa do fundo (a), até a profundidade z
vec4 nevoaAte( float z ) {
  vec2 u = clamp( gl_FragCoord.xy * uNevoaK.xy, uNevoaT.zw, 1.0 - uNevoaT.zw );
  float s = sqrt( clamp( z / uNevoaK.z, 0.0, 1.0 ) ) * uNevoaK.w - 1.0, i = floor( s );
  vec4 a = i < 0.0 ? vec4( 0.0, 0.0, 0.0, 1.0 ) : camadaNevoa( u, i );
  return mix( a, camadaNevoa( u, min( i + 1.0, uNevoaK.w - 1.0 ) ), s - i );
}
#endif
`;
const C = THREE.ShaderChunk, F = 'gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );';
if (C.fog_fragment.includes(F)) {
  C.fog_pars_fragment = C.fog_pars_fragment.replace('uniform vec3 fogColor;', `uniform vec3 fogColor;\n${NEVOA_GLSL}`);
  C.fog_fragment = C.fog_fragment.replace(F, `${F}
	if ( uNevoaK.z > 0.0 ) { vec4 ar = nevoaAte( vFogDepth ); gl_FragColor.rgb = gl_FragColor.rgb * ar.a + ar.rgb; }`);
  Object.assign(THREE.UniformsLib.fog, nevoaUniforms);
  for (const s of Object.values(THREE.ShaderLib)) if (s.uniforms.fogColor) Object.assign(s.uniforms, nevoaUniforms);
} else console.warn('Neblina: trecho do three.js não encontrado; névoa simples.');

// Planta das áreas cobertas: 4 pontos por célula do mapa.
function plantaCoberta(rects, half) {
  const n = half * 4, d = new Uint8Array(n * n), p = (v) => Math.max(0, Math.min(n, Math.round((v + half) * 2)));
  for (const [x0, z0, x1, z1] of rects) for (let j = p(z0); j < p(z1); j++) d.fill(255, j * n + p(x0), j * n + p(x1));
  const t = new THREE.DataTexture(d, n, n, THREE.RedFormat);
  t.unpackAlignment = 1; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

const TELA = 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }';
// ponto da folha -> posição dentro da camada (0 a 1) e número da camada
const LUGAR = `uniform vec4 uGrade; uniform float uCamadas; // colunas, linhas, largura e altura de uma camada
  vec3 lugar() { vec2 t = floor(gl_FragCoord.xy / uGrade.zw); return vec3(gl_FragCoord.xy / uGrade.zw - t, t.y * uGrade.x + t.x); }`;

// Quanta névoa há em cada ponto e que cor a luz lhe dá.
const AR = `precision highp sampler2DShadow;
  ${LUGAR}
  uniform sampler2DShadow uSombra; uniform mat4 uSombraM, uVista, uAntesV, uAntesP;
  uniform sampler2D uCoberto, uRuido, uAntes; uniform vec4 uCamadaT;
  uniform vec3 uOlho, uTg, uSol, uCorAr, uCorSol, uCorPo, uCorPoSol, uCorLamp, uDesvio, uJit; uniform vec4 uAr, uLamp[${LAMPADAS}]; uniform float uLado, uCone, uPo, uGuarda, uMedia;
  float sombra(vec3 p) {
    vec3 c = (uSombraM * vec4(p, 1.0)).xyz;
    vec2 b = abs(c.xy - 0.5) * 2.0;
    return mix(texture(uSombra, vec3(c.xy, min(c.z, 1.0) - 0.0006)), uMedia, smoothstep(0.86, 1.0, max(b.x, b.y)));
  }
  void main() {
    vec3 l = lugar();
    float k = (l.z + uJit.z) / uCamadas, z = uTg.z * k * k;
    vec2 u = l.xy + (uJit.xy - 0.5) / uGrade.zw;
    vec3 v = vec3((u * 2.0 - 1.0) * uTg.xy, -1.0), dir = normalize(v * mat3(uVista)), p = uOlho + (v * z) * mat3(uVista);
    float dentro = texture2D(uCoberto, p.xz / (2.0 * uLado) + 0.5).r * (1.0 - smoothstep(4.9, 5.2, p.y));
    if (dentro == 0.0 && uAr.x + uAr.y == 0.0) { gl_FragColor = vec4(0.0); return; } // rua de mapa sem névoa
    // bancos de neblina que andam com o vento, mais densos junto ao chão
    float n = texture2D(uRuido, (p.xz + uDesvio.xz) * 0.021 + p.y * 0.03).r * 0.65 + texture2D(uRuido, (p.xz + uDesvio.xz * 1.6) * 0.067 - p.y * 0.05).r * 0.35;
    float fora = (uAr.x * exp(-max(p.y, 0.0) / 5.0) + uAr.y * exp(-max(p.y, 0.0) / uAr.z)) * (0.25 + 1.5 * smoothstep(0.25, 0.8, n));
    float po = uPo * (0.7 + 0.6 * texture2D(uRuido, p.xz * 0.11 + p.y * 0.09 + uDesvio.xz * 0.02).r);
    float sigma = mix(fora, po, dentro);
    float passo = uTg.z * (2.0 * k) / uCamadas; // espessura desta camada
    float sol = (sombra(p) + sombra(p + dir * passo * 0.33) + sombra(p - dir * passo * 0.33)) / 3.0;
    float g = uAr.w, fase = (1.0 - g) * (1.0 - g) / pow(1.0 + g * g - 2.0 * g * dot(dir, uSol), 1.5); // 1 de frente para o sol
    vec3 cor = mix(uCorAr, uCorSol, sol * (0.3 + 0.7 * fase)), corPo = uCorPo + uCorPoSol * sol * (0.55 + 0.45 * fase);
    float perto = 0.0;
    if (dentro > 0.0) for (int i = 0; i < ${LAMPADAS}; i++) { vec3 d = uLamp[i].xyz - p; float q = dot(d, d); float b = uLamp[i].w * max(0.0, 1.0 - q / 36.0) * mix(1.0 / (1.0 + q * 0.5), smoothstep(0.66, 0.9, d.y / sqrt(q + 0.01)) / (1.0 + q * 0.09), uCone); perto += b; corPo += uCorLamp * b; }
    // no feixe o ar aparece mais do que na sombra: é o contraste que desenha o raio de luz
    sigma *= mix(0.4 + 1.4 * sol, 0.2 + 1.6 * sol + (0.9 + 1.7 * uCone) * min(perto, 1.0), dentro);
    corPo /= max(1.0, max(corPo.r, max(corPo.g, corPo.b))); // forte demais: limita sem mudar o tom
    vec4 agora = vec4(mix(cor, corPo, dentro), sigma);
    // mistura com o quadro anterior, no mesmo ponto do mundo: some o serrilhado da grade
    vec4 a = uAntesV * vec4(p, 1.0); vec4 q = uAntesP * a; vec2 s = q.xy / q.w * 0.5 + 0.5;
    float ka = sqrt(max(-a.z, 0.0) / uTg.z) * uCamadas - uJit.z;
    if (uGuarda > 0.0 && a.z < 0.0 && all(greaterThan(s, vec2(0.0))) && all(lessThan(s, vec2(1.0))) && ka < uCamadas - 0.5) {
      s = clamp(s, 0.5 / uGrade.zw, 1.0 - 0.5 / uGrade.zw);
      float i = clamp(floor(ka + 0.5), 0.0, uCamadas - 1.0);
      agora = mix(agora, texture2D(uAntes, (vec2(mod(i, uGrade.x), floor(i / uGrade.x)) + s) / uGrade.xy), uGuarda);
    }
    gl_FragColor = agora;
  }`;

// Soma, da câmera até cada camada, a luz espalhada e a que se perde. Em duas etapas: dentro de cada linha da folha
// (8 camadas) e depois entre as linhas, o que lê metade dos pontos de uma soma direta.
const SOMA = `${LUGAR}
  uniform sampler2D uFonte; uniform vec3 uTg;
  void main() {
    vec3 l = lugar(); ivec2 c = ivec2(l.xy * uGrade.zw), g = ivec2(uGrade.zw); int col = int(uGrade.x), fim = int(l.z + 0.5);
    #ifdef LINHAS
    vec4 r = texelFetch(uFonte, ivec2(gl_FragCoord.xy), 0); int lin = fim / col;
    vec3 luz = vec3(0.0); float passa = 1.0;
    for (int i = 0; i < lin; i++) { vec4 a = texelFetch(uFonte, c + g * ivec2(col - 1, i), 0); luz += passa * a.rgb; passa *= a.a; }
    gl_FragColor = vec4(luz + passa * r.rgb, passa * r.a);
    #else
    vec3 luz = vec3(0.0); float passa = 1.0, inclina = length(vec3((l.xy * 2.0 - 1.0) * uTg.xy, 1.0));
    for (int i = fim - fim % col; i <= fim; i++) {
      vec4 a = texelFetch(uFonte, c + g * ivec2(i % col, i / col), 0);
      float t = exp(-a.a * uTg.z * float(2 * i + 1) / (uCamadas * uCamadas) * inclina);
      luz += passa * (1.0 - t) * a.rgb; passa *= t;
    }
    gl_FragColor = vec4(luz, passa);
    #endif
  }`;

// Grãos de poeira que só brilham dentro do feixe de sol ou perto da lâmpada.
function graos(u, n) {
  const g = new THREE.BufferGeometry(), a = new Float32Array(n * 3), b = new Float32Array(n);
  for (let i = 0; i < n * 3; i++) a[i] = Math.random();
  for (let i = 0; i < n; i++) b[i] = Math.random();
  g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.setAttribute('aS', new THREE.BufferAttribute(b, 1));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, uniforms: { ...u, uTempo: { value: 0 }, uAltPx: { value: 500 } },
    vertexShader: `precision highp sampler2DShadow;
      attribute float aS; uniform sampler2DShadow uSombra; uniform mat4 uSombraM; uniform sampler2D uCoberto; uniform float uLado, uTempo, uAltPx; uniform vec3 uCorPoSol, uCorLamp; uniform vec4 uLamp[${LAMPADAS}];
      varying vec3 vCor;
      void main() {
        vec3 d = vec3(sin(uTempo * 0.21 + aS * 40.0), -uTempo * 0.05 * (0.4 + aS), cos(uTempo * 0.17 + aS * 70.0)) * vec3(0.5, 1.0, 0.5);
        vec3 q = vec3(position.x * 9.0, position.y * 3.8, position.z * 9.0) + d;
        vec3 p = vec3(mod(q.x - cameraPosition.x, 9.0) - 4.5 + cameraPosition.x, mod(q.y, 3.8) + 0.2, mod(q.z - cameraPosition.z, 9.0) - 4.5 + cameraPosition.z);
        vec4 v = viewMatrix * vec4(p, 1.0); float dist = length(v.xyz);
        vec3 s = (uSombraM * vec4(p, 1.0)).xyz;
        vec3 cor = uCorPoSol * 1.6 * texture(uSombra, vec3(s.xy, s.z - 0.0006));
        for (int i = 0; i < ${LAMPADAS}; i++) { vec3 e = uLamp[i].xyz - p; cor += uCorLamp * uLamp[i].w * 0.5 / (1.0 + dot(e, e)); }
        vCor = cor * smoothstep(0.35, 1.0, dist) * (1.0 - smoothstep(3.0, 4.5, dist)) * (0.35 + 0.65 * abs(sin(uTempo * (0.5 + aS) + aS * 90.0)));
        float px = uAltPx * 0.0085 * (0.6 + aS * 0.8) / max(-v.z, 0.1);
        gl_PointSize = max(px, 1.5); vCor *= min(1.0, px * px / 2.25);
        gl_Position = projectionMatrix * v;
        if (texture2D(uCoberto, p.xz / (2.0 * uLado) + 0.5).r < 0.6 || max(vCor.r, vCor.b) < 0.02) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: 'varying vec3 vCor; void main() { float r = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vCor * smoothstep(0.5, 0.1, r), 1.0); }',
  }));
  m.frustumCulled = false; m.renderOrder = 6; m.userData.semCalor = true; m.name = 'graos';
  return m;
}

const cor = (c) => { const v = new THREE.Color(); v.set(c); v.getRGB(v, THREE.SRGBColorSpace); return new THREE.Vector3(v.r, v.g, v.b); }; // cor como aparece na tela
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

/*
 * n (tema do mapa): alcance (m) · ar: névoa por igual · chao, altura: névoa rasteira e a altura em que ela cede · foco: 0 a 1, quanto o
 * feixe se concentra contra o sol · po: poeira nas áreas cobertas · corAr/corSol, corPo/corPoSol, corLamp: na sombra e na luz · cone: 1 = luminária que ilumina para baixo, 0 = halo em volta.
 * d: { n, sun, sunDir, rects: [[x0,z0,x1,z1]], half, lampadas: [{x,y,z}] }
 */
export function montaNevoa(d) {
  const { n, sun } = d, coberto = plantaCoberta(d.rects, d.half), ruido = noiseTexture();
  const lamp = Array.from({ length: LAMPADAS }, () => new THREE.Vector4());
  const comum = {
    uSombra: { value: null }, uSombraM: { value: sun.shadow.matrix }, uCoberto: { value: coberto }, uLado: { value: d.half }, uLamp: { value: lamp },
    uCorPoSol: { value: cor(n.corPoSol) }, uCorLamp: { value: cor(n.corLamp).multiplyScalar(n.lamp ?? 1) }, uGrade: { value: new THREE.Vector4(COLUNAS, 1, 1, 1) }, uCamadas: { value: 1 }, uTg: { value: new THREE.Vector3(1, 1, n.alcance) },
  };
  const u = {
    ...comum, uVista: { value: new THREE.Matrix4() }, uAntesV: { value: new THREE.Matrix4() }, uAntesP: { value: new THREE.Matrix4() }, uRuido: { value: ruido }, uAntes: { value: null }, uOlho: { value: new THREE.Vector3() },
    uSol: { value: d.sunDir.clone().normalize() }, uCorAr: { value: cor(n.corAr) }, uCorSol: { value: cor(n.corSol) }, uCorPo: { value: cor(n.corPo) }, uDesvio: { value: new THREE.Vector3() }, uJit: { value: new THREE.Vector3(0.5, 0.5, 0.5) },
    uAr: { value: new THREE.Vector4(n.ar || 0, n.chao || 0, n.altura || 1, n.foco ?? 0.6) }, uPo: { value: n.po || 0 }, uCone: { value: n.cone || 0 }, uGuarda: { value: 0 }, uMedia: { value: n.media ?? 0.5 },
  };
  const passada = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: TELA, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
  const mAr = passada(AR, u), soma = () => passada(SOMA, { uFonte: { value: null }, uTg: comum.uTg, uGrade: comum.uGrade, uCamadas: comum.uCamadas }), mSoma = soma(), mLinhas = soma(), parcial = folha('soma');
  mLinhas.defines = { LINHAS: 1 };
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const quadro = new THREE.Mesh(g, mAr), cena = new THREE.Scene(), olho = new THREE.Camera(), px = new THREE.Vector2();
  quadro.frustumCulled = false; cena.add(quadro);
  let pares = [folha('ar'), folha('ar')], i = 0, chave = '';
  const grupo = new THREE.Group(), po = n.po ? graos(comum, 420) : null;
  grupo.name = 'nevoa';
  if (po) grupo.add(po);
  const nevoa = {
    grupo, u, pares, get ligada() { return K[2] > 0; },
    tick(dt, r, camera, vento, qualidade, desliga) {
      const mapa = sun.shadow.map;
      if (desliga || !GRADE[qualidade] || !sun.castShadow || !mapa || !mapa.depthTexture || !(r.extensions.has('EXT_color_buffer_float') || r.extensions.has('EXT_color_buffer_half_float'))) { K[2] = 0; if (po) po.visible = false; u.uGuarda.value = 0; return; }
      const [pontos, camadas] = GRADE[qualidade], w = Math.max(16, Math.round(Math.sqrt(pontos * camera.aspect))), h = Math.max(16, Math.round(pontos / w)), linhas = Math.ceil(camadas / COLUNAS);
      if (chave !== `${w} ${h} ${camadas}`) {
        chave = `${w} ${h} ${camadas}`;
        for (const t of [...pares, parcial, pronta]) t.setSize(w * COLUNAS, h * linhas);
        comum.uGrade.value.set(COLUNAS, linhas, w, h); comum.uCamadas.value = camadas;
        TAM.set([COLUNAS, linhas, 0.5 / w, 0.5 / h]);
        u.uGuarda.value = 0;
      } else u.uGuarda.value = Math.exp(-dt * 6);
      i = (i + 1) % 16;
      u.uJit.value.set(halton(i + 1, 2), halton(i + 1, 3), halton(i + 1, 5));
      u.uDesvio.value.x -= vento.x * dt * 0.35; u.uDesvio.value.z -= vento.z * dt * 0.35;
      camera.updateMatrixWorld();
      const e = camera.projectionMatrix.elements, antes = u.uVista.value;
      u.uAntesV.value.copy(antes); antes.copy(camera.matrixWorldInverse);
      if (Math.hypot(u.uOlho.value.x - camera.position.x, u.uOlho.value.y - camera.position.y, u.uOlho.value.z - camera.position.z) > 3) u.uGuarda.value = 0; // corte de câmera
      u.uOlho.value.setFromMatrixPosition(camera.matrixWorld);
      comum.uTg.value.set(1 / e[0], 1 / e[5], n.alcance);
      comum.uSombra.value = mapa.depthTexture;
      const L = d.lampadas.map((l) => [l, u.uOlho.value.distanceToSquared(l)]).sort((a, b) => a[1] - b[1]);
      lamp.forEach((v, k) => { const l = L[k] && L[k][0]; if (l) v.set(l.x, l.y, l.z, 1); else v.set(0, -99, 0, 0); });
      pares.reverse();
      u.uAntes.value = pares[1].texture;
      quadro.material = mAr; r.setRenderTarget(pares[0]); r.render(cena, olho);
      mSoma.uniforms.uFonte.value = pares[0].texture;
      quadro.material = mSoma; r.setRenderTarget(parcial); r.render(cena, olho);
      mLinhas.uniforms.uFonte.value = parcial.texture;
      quadro.material = mLinhas; r.setRenderTarget(pronta); r.render(cena, olho);
      r.setRenderTarget(null);
      u.uAntesP.value.copy(camera.projectionMatrix);
      r.getDrawingBufferSize(px);
      K[0] = 1 / px.x; K[1] = 1 / px.y; K[2] = n.alcance; K[3] = camadas;
      if (po) { po.visible = true; po.material.uniforms.uTempo.value = (po.material.uniforms.uTempo.value + dt) % 3600; po.material.uniforms.uAltPx.value = px.y * e[5]; }
    },
    dispose() { K[2] = 0; pares.forEach((t) => t.dispose()); pronta.dispose(); coberto.dispose(); ruido.dispose(); g.dispose(); mAr.dispose(); mSoma.dispose(); mLinhas.dispose(); parcial.dispose(); },
  };
  return nevoa;
}
