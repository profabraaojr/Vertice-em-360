// Sombras com penumbra: nítidas junto do objeto que as projeta e cada vez mais suaves longe dele.
// Também a sombra de contato sob os corpos e a luz de contorno que separa o adversário do fundo escuro.
import * as THREE from 'three';

/*
 * Troca as cinco leituras do three.js por: 4 leituras num disco largo, que contam só o que está a mais de
 * 0,7 m acima do ponto (sombra distante = borda larga), e 9 no disco escolhido. A inclinação da superfície
 * entra na conta para o disco largo não fazer a superfície sombrear a si mesma.
 */
const NAME = 'shadowmap_pars_fragment', chunk = THREE.ShaderChunk[NAME];
const a = chunk.indexOf('bool inFrustum'), b = chunk.indexOf('return mix( 1.0, shadow, shadowIntensity );', a);
const pcf = chunk.indexOf('#if defined( SHADOWMAP_TYPE_PCF )');
if (a > 0 && b > a && chunk.indexOf('sampler2DShadow', pcf) < a) {
  THREE.ShaderChunk[NAME] = `${chunk.slice(0, a)}
			vec3 sdx = dFdx( shadowCoord.xyz ), sdy = dFdy( shadowCoord.xyz );
			float sdet = sdx.x * sdy.y - sdx.y * sdy.x;
			vec2 incl = abs( sdet ) > 1e-12 ? vec2( sdy.y * sdx.z - sdx.y * sdy.z, sdx.x * sdy.z - sdy.x * sdx.z ) / sdet : vec2( 0.0 );
			incl = clamp( incl, vec2( - 1.6 ), vec2( 1.6 ) );
			if ( shadowCoord.x >= 0.0 && shadowCoord.x <= 1.0 && shadowCoord.y >= 0.0 && shadowCoord.y <= 1.0 && shadowCoord.z <= 1.0 ) {
				vec2 raio = shadowRadius / shadowMapSize;
				float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2, longe = 0.0, soma = 0.0;
				for ( int i = 0; i < 4; i ++ ) {
					vec2 o = vogelDiskSample( i, 4, phi ) * raio;
					longe += 1.0 - texture( shadowMap, vec3( shadowCoord.xy + o, shadowCoord.z + dot( o, incl ) - 0.0038 ) );
				}
				raio *= mix( 0.45, 1.0, longe * 0.25 );
				// da borda do disco para o centro: se as quatro de fora concordam, o ponto está todo ao sol ou todo à sombra
				for ( int i = 8; i >= 0; i -- ) {
					if ( i == 4 && ( soma <= 0.0 || soma >= 4.0 ) ) { soma *= 2.25; break; }
					vec2 o = vogelDiskSample( i, 9, phi ) * raio;
					soma += texture( shadowMap, vec3( shadowCoord.xy + o, shadowCoord.z + dot( o, incl ) ) );
				}
				shadow = soma / 9.0;
			}
			${chunk.slice(b)}`;
} else console.warn('Sombras: usando o filtro padrão do three.js.');

// Superfície de costas para o sol não recebe luz dele: dispensa as 13 leituras do mapa de sombras.
const LFB = 'lights_fragment_begin', so = '( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]';
if (THREE.ShaderChunk[LFB].includes(so)) THREE.ShaderChunk[LFB] = THREE.ShaderChunk[LFB].replace(so, so.replace('receiveShadow )', 'receiveShadow && dot( geometryNormal, directLight.direction ) > 0.0 )'))
  // luz que não chega ao ponto (lâmpada fora do alcance, sol encoberto) não passa pelo cálculo do material
  .replaceAll('\t\tRE_Direct( directLight', '\t\tif ( max( directLight.color.r, max( directLight.color.g, directLight.color.b ) ) > 0.0 ) RE_Direct( directLight');

// Largura máxima da borda, em metros, convertida para a resolução em uso.
const BORDA = 0.085;
export function softness(sun) {
  const c = sun.shadow.camera;
  sun.shadow.radius = Math.max(1, (BORDA / (c.right - c.left)) * sun.shadow.mapSize.x);
}

// ---------- sombra de contato ----------
let discGeo = null, discMat = null;
export function contactShadow() {
  if (!discGeo) {
    discGeo = new THREE.PlaneGeometry(1.15, 1.15).rotateX(-Math.PI / 2);
    discMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3,
      vertexShader: 'varying vec2 vC; void main(){ vC = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vC; void main(){ float k = max(0.0, 1.0 - length(vC)); gl_FragColor = vec4(0.0, 0.0, 0.0, 0.5 * k * k * (3.0 - 2.0 * k)); }',
    });
  }
  const m = new THREE.Mesh(discGeo, discMat);
  m.position.y = 0.025; m.renderOrder = 1;
  m.userData.semCalor = true; // não aparece na mira térmica
  return m;
}

// ---------- luz de contorno dos corpos ----------
export const rim = { uContorno: { value: new THREE.Color(0, 0, 0) } };
export function setRim(hex, k) { rim.uContorno.value.set(hex).multiplyScalar(k); }
