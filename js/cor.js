// Correção de cor de cada mapa: contraste, temperatura e saturação, aplicadas dentro do próprio desenho das
// superfícies. Não há passada extra de tela inteira, que custaria caro no celular.
import * as THREE from 'three';

/*
 * contraste: curva em S que preserva o preto e o fundo das sombras, onde o adversário se esconde ·
 * sat: saturação a mais ou a menos · claridade: ganho nas sombras e meios-tons ·
 * sombra/luz: desvio de cor (vermelho, verde, azul) nas partes escuras e nas claras. Tudo zero = imagem original.
 */
const GRADES = {
  city: { contraste: 1.0, sat: 0.06, claridade: 0.12, sombra: [-0.12, 0, 0.12], luz: [0.07, 0.015, -0.1] },
  range: { contraste: 0.8, sat: 0.05, claridade: 0.07, sombra: [-0.09, 0, 0.09], luz: [0.05, 0.01, -0.07] },
  jungle: { contraste: 0.9, sat: 0.03, claridade: 0.42, sombra: [-0.08, 0.01, 0.07], luz: [0.07, 0.02, -0.08] },
  ruins: { contraste: 1.0, sat: -0.05, claridade: 0.24, sombra: [-0.13, 0, 0.2], luz: [0.01, 0.01, 0] },
  night: { contraste: 0.3, sat: 0.06, claridade: 0.4, sombra: [-0.1, 0, 0.09], luz: [0.12, 0.01, -0.12] },
};

export const GRADE_GLSL = `
#ifndef PIVO
  #define PIVO 0.44 // acima disto clareia, abaixo escurece; o céu usa um valor maior para não lavar
#endif
uniform vec3 uCorA, uCorS, uCorL; // contraste, saturação, claridade; desvio das sombras; desvio das luzes
vec3 corrigir( vec3 c ) {
  float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ), q = sqrt( clamp( l, 0.0, 1.0 ) ), v = 1.0 - q;
  float r = 1.0 + v * ( uCorA.x * 4.0 * q * ( q - PIVO ) + uCorA.z * v );
  c *= r * r * ( 1.0 + mix( uCorS, uCorL, smoothstep( 0.12, 0.8, q ) ) );
  return max( vec3( 0.0 ), mix( vec3( dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ) ), c, 1.0 + uCorA.y ) );
}
`;
const C = THREE.ShaderChunk, F = 'gl_FragColor.rgb = toneMapping( gl_FragColor.rgb );';
if (C.tonemapping_fragment.includes(F)) {
  C.tonemapping_pars_fragment += GRADE_GLSL;
  C.tonemapping_fragment = C.tonemapping_fragment.replace(F, 'gl_FragColor.rgb = corrigir( toneMapping( gl_FragColor.rgb ) );');
} else console.warn('Correção de cor: trecho do three.js não encontrado; imagem original.');

// O céu tem o próprio desenho e usa estes valores diretamente (js/ceu.js).
export const gradeUniforms = { uCorA: { value: new THREE.Vector3() }, uCorS: { value: new THREE.Vector3() }, uCorL: { value: new THREE.Vector3() } };
let version = 1, active = '';

// Mapa em uso, ou vazio para a imagem original (visão noturna e térmica têm imagem própria).
export function setGrade(theme) {
  if (theme === active) return;
  active = theme; version++;
  const g = GRADES[theme], u = gradeUniforms;
  if (g) { u.uCorA.value.set(g.contraste, g.sat, g.claridade); u.uCorS.value.set(...g.sombra); u.uCorL.value.set(...g.luz); } else for (const k in u) u[k].value.set(0, 0, 0);
}

// Os valores ficam guardados em cada programa da placa de vídeo: só são reenviados quando mudam ou surge um programa novo.
export function applyGrade(renderer) {
  const gl = renderer.getContext();
  for (const p of renderer.info.programs) {
    if (p.corVersion === version || (p.isReady && !p.isReady())) continue;
    p.corVersion = version;
    p.corLoc ??= Object.keys(gradeUniforms).map((k) => gl.getUniformLocation(p.program, k));
    if (!p.corLoc[0]) continue;
    renderer.state.useProgram(p.program);
    Object.values(gradeUniforms).forEach((u, i) => gl.uniform3f(p.corLoc[i], u.value.x, u.value.y, u.value.z));
  }
}
