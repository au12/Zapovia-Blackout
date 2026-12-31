/** Surfaces of the people at Medium and High: skin that lets light through, wet eyes, cloth with a weave, hair made of strands. */
import * as THREE from 'three';

const chunk = THREE.ShaderChunk;
/** normal maps here carry x and y; the third channel is ours (skin: oil, cloth: height of the thread) */
const NORMAL = chunk.normal_fragment_maps.replace('vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;', `
  vec4 fxT = texture2D(normalMap, vNormalMapUv); vec3 mapN = vec3(fxT.xy * 2. - 1., 0.); float fxB = fxT.z;
  #ifdef FX_PORES
    vec3 fxP = texture2D(uPores, vNormalMapUv * 34.).xyz, fxQ = texture2D(uPores, vNormalMapUv.yx * 11.).xyz; mapN.xy += ((fxP.xy * 2. - 1.) * .55 + (fxQ.xy * 2. - 1.) * .3) * uPoreK;
    roughnessFactor = clamp(mix(.62, .33, fxB) + (.5 - fxP.z) * .22, .2, 1.); diffuseColor.rgb *= mix(.9, 1.03, fxP.z);
  #endif
  #ifdef FX_WEAVE
    diffuseColor.rgb *= mix(1. - uWeave, 1. + uWeave * .35, fxB);
  #endif
  mapN.z = sqrt(max(0.05, 1. - dot(mapN.xy, mapN.xy)));`);
/** light wraps around skin, red furthest: the look of blood under it */
const WRAP = chunk.lights_physical_pars_fragment.replace(/float dotNL = saturate\( dot\( geometryNormal, directLight\.direction \) \);\s*vec3 irradiance = dotNL \* directLight\.color;/, `
  float fxN = dot(geometryNormal, directLight.direction), dotNL = saturate(fxN); vec3 fxW = FX_WRAP;
  vec3 irradiance = saturate((vec3(fxN) + fxW) / (1. + fxW)); irradiance = irradiance * irradiance * .35 + irradiance * .65; irradiance *= directLight.color;
  float fxBack = pow(saturate(dot(geometryViewDir, -normalize(directLight.direction + geometryNormal * .35))), 3.) * uThin; irradiance += fxBack * directLight.color * FX_THIN;`);

export interface Eyes { /** yaw and pitch of each eye, rad, left then right */ gaze: { value: THREE.Vector2[] }; center: { value: THREE.Vector3 }; pupil: { value: number } }
interface Shader { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string }
/** `defs` go into the text, not into material.defines: a cloned material forgets those */
const hook = (m: THREE.Material, id: string, f: (s: Shader) => void, defs = '') => { m.onBeforeCompile = ((s: Shader) => { f(s); s.fragmentShader = defs + s.fragmentShader; }) as never; m.customProgramCacheKey = () => `people:${id}`; return m; };

export function skinMaterial(map: THREE.Texture, normalMap: THREE.Texture, pores: THREE.Texture, high: boolean): THREE.Material {
  const m = new THREE.MeshPhysicalMaterial({ map, normalMap, color: 0xe6dcd6, roughness: 0.55, vertexColors: true, specularIntensity: 0.5, ior: 1.4 }); m.normalScale.setScalar(0.62);
  return hook(m, 'skin', (s) => {
    s.uniforms.uPores = { value: pores }; s.uniforms.uPoreK = { value: high ? 0.55 : 0.35 }; s.uniforms.uThin = { value: 0.06 };
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uPores; uniform float uPoreK, uThin;').replace('#include <normal_fragment_maps>', NORMAL).replace('#include <lights_physical_pars_fragment>', WRAP);
  }, '#define FX_PORES\n#define FX_THIN vec3(.9,.16,.06)\n#define FX_WRAP vec3(.32,.11,.06)\n');
}
export interface Cloth { color: number; rough: number; map?: THREE.Texture | null; weave: THREE.Texture; repeat: number; depth: number; bump?: number; sheen?: number; side?: THREE.Side }
export function clothMaterial(o: Cloth): THREE.Material {
  const t = o.weave.clone(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.setScalar(o.repeat); t.needsUpdate = true;
  const m = new THREE.MeshPhysicalMaterial({ color: o.color, roughness: o.rough, map: o.map ?? null, normalMap: t, vertexColors: true, side: o.side ?? THREE.FrontSide }); m.normalScale.setScalar(o.bump ?? 0.8);
  if (o.sheen) { m.sheen = o.sheen; m.sheenRoughness = 0.6; m.sheenColor.setHex(o.color).lerp(new THREE.Color(1, 1, 1), 0.2); }
  return hook(m, 'cloth', (s) => { s.uniforms.uWeave = { value: o.depth }; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uWeave;').replace('#include <normal_fragment_maps>', NORMAL); }, '#define FX_WEAVE\n');
}
export function hairMaterial(map: THREE.Texture, color: number, cards: boolean): THREE.Material {
  const m = new THREE.MeshPhysicalMaterial({ map, color, roughness: 0.72, alphaTest: cards ? 0.28 : 0.4, side: THREE.DoubleSide, vertexColors: true, specularIntensity: 0.15 }); m.alphaToCoverage = true;
  return hook(m, `hair${cards}`, (s) => { // both sides of a card take light as the head does; hair glows a little against the light
    s.uniforms.uThin = { value: 0.02 };
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uThin;').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal *= faceDirection; { vec3 fxV = normalize(vViewPosition); float fxE = dot(normal, fxV); if (fxE < .2) normal = normalize(normal + fxV * (.2 - fxE)); } /* a card seen from behind its normal would flash white */ nonPerturbedNormal = normal;').replace('#include <lights_physical_pars_fragment>', WRAP).replace('#include <map_fragment>', `#include <map_fragment>\n${cards ? 'diffuseColor.a = clamp(diffuseColor.a * 1.25, 0., 1.);' : ''}`);
  }, '#define FX_THIN vec3(.5,.42,.34)\n#define FX_WRAP vec3(.22,.2,.18)\n');
}
/** The whole eye is computed, so it stays sharp at any distance: veins, limbus, iris fibers, the lid's shadow and a wet clear coat. */
export function eyeMaterial(iris: number, tired: number): { material: THREE.Material; eyes: Eyes } {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.03, specularIntensity: 0.5 }), c = new THREE.Color(iris);
  const eyes: Eyes = { gaze: { value: [new THREE.Vector2(), new THREE.Vector2()] }, center: { value: new THREE.Vector3() }, pupil: { value: 0.17 } };
  hook(m, 'eye', (s) => {
    Object.assign(s.uniforms, { uGaze: eyes.gaze, uEye: eyes.center, uPupil: eyes.pupil, uIris: { value: c }, uTired: { value: tired } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uEye; varying vec3 vEye; varying float vEyeSide;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvEyeSide = position.x > 0. ? 1. : -1.; vEye = position - vec3(uEye.x * vEyeSide, uEye.yz);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
uniform vec2 uGaze[2]; uniform float uPupil, uTired; uniform vec3 uIris; varying vec3 vEye; varying float vEyeSide;
float eh(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
float en(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(eh(i), eh(i+vec2(1.,0.)), f.x), mix(eh(i+vec2(0.,1.)), eh(i+vec2(1.,1.)), f.x), f.y); }`)
      .replace('#include <map_fragment>', `
  vec3 e = normalize(vEye); vec2 gz = vEyeSide > 0. ? uGaze[0] : uGaze[1]; vec3 ax = vec3(sin(gz.x)*cos(gz.y), sin(gz.y), cos(gz.x)*cos(gz.y));
  vec3 er = normalize(cross(vec3(0.,1.,0.), ax)), eu = cross(ax, er); vec2 q = vec2(dot(e, er), dot(e, eu)); float r = acos(clamp(dot(e, ax), -1., 1.)), a = atan(q.y, q.x), R = .47;
  float vein = smoothstep(.055, .0, abs(en(vec2(a*7. + en(vec2(r*9., a*3.))*2.4, r*3.)) - .5)) * smoothstep(R*1.15, 1.25, r);
  vec3 white = mix(vec3(.80,.755,.70), vec3(.72,.42,.36), clamp(smoothstep(.75, 1.5, r)*(.35+.5*uTired) + vein*(.25+.55*uTired), 0., 1.));
  float t = clamp((r/R - uPupil/R) / (1. - uPupil/R), 0., 1.), fib = en(vec2(a*26., t*2.2))*.6 + en(vec2(a*61., t*4.))*.4;
  vec3 ir = uIris * (.55 + .95*fib) * mix(.75, 1.15, smoothstep(.0,.35,t)); ir = mix(ir, uIris*vec3(1.25,.95,.55), smoothstep(.45,.05,t)*.5); ir *= 1. - .8*smoothstep(.72, 1., t);
  ir *= 1. + .55*clamp(dot(q/max(length(q), 1e-3), vec2(0.,-1.)), 0., 1.)*t; /* light caught by the cornea lands on the far side */
  ir = mix(vec3(.006), ir, smoothstep(uPupil - .025, uPupil + .025, r)); vec3 col = mix(ir, white, smoothstep(R - .035, R + .05, r));
  float lid = smoothstep(.5, .05, e.y) * smoothstep(-1., -.35, e.y); col *= mix(.30, 1., lid) * mix(.55, 1., smoothstep(1.35, .75, acos(clamp(e.z, -1., 1.))));
  diffuseColor.rgb = col;`);
  });
  return { material: m, eyes };
}
