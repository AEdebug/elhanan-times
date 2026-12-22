// A sheet of newspaper. One vertex shader bends it four ways:
//   uFold    1 = folded in half (bottom half tucked under), 0 = open
//   uCurl    0..1 page turn around the left edge
//   uCrumple 0..1 crushed into a ball
//   uCrease  the fold line that stays after unfolding
// uFlat blends from lamp-lit shading to the page's own colours, so that in
// the reading pose the sheet matches the flat HTML page laid over it.
import * as THREE from 'three';

export const PAGE_W = 0.42;
export const PAGE_H = 0.588;   // 1100 × 1540 page, 1 : 1.4

let sharedGeometry = null;
function geometry() {
  if (!sharedGeometry) {
    sharedGeometry = new THREE.PlaneGeometry(PAGE_W, PAGE_H, 80, 112);
    sharedGeometry.translate(PAGE_W / 2, PAGE_H / 2, 0);   // origin at the bottom-left corner
  }
  return sharedGeometry;
}

const DEFORM = /* glsl */`
uniform float uFold;
uniform float uCurl;
uniform float uCurlZ;
uniform float uCurlLead;
uniform float uCrumple;
uniform float uCrease;
uniform float uSeed;
uniform vec2 uSize;

float pHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float pNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(pHash(i), pHash(i + vec3(1,0,0)), f.x), mix(pHash(i + vec3(0,1,0)), pHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(pHash(i + vec3(0,0,1)), pHash(i + vec3(1,0,1)), f.x), mix(pHash(i + vec3(0,1,1)), pHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
// Integral of (cos, sin)(a + b t) for t in [0, s]: a strip whose angle changes linearly along it.
vec2 bentStrip(float s, float a, float b) {
  if (abs(b) < 1e-4) return vec2(s * cos(a), s * sin(a));
  return vec2((sin(a + b * s) - sin(a)) / b, (cos(a) - cos(a + b * s)) / b);
}

vec3 deform(vec2 q0) {
  float W = uSize.x, H = uSize.y;
  vec2 q = vec2(q0.x, q0.y * H / ${PAGE_H.toFixed(4)});   // the grid is 1 : 1.4; stretch it to this sheet
  vec3 p = vec3(q, 0.0);
  float dy = q.y - H * 0.5;
  p.z += uCrease * 0.0009 * exp(-dy * dy / 0.000012);

  if (q.y < H * 0.5 && uFold > 0.0) {
    float d = H * 0.5 - q.y;
    float a = 3.14159265 * uFold;
    float b = -1.1 * sin(3.14159265 * uFold) / (H * 0.5);
    vec2 s = bentStrip(d, a, b);
    p.y = H * 0.5 - s.x;
    p.z = -s.y - 0.0022 * uFold * smoothstep(0.0, 0.012, d);
  }

  if (uCurl > 0.0) {
    float lead = sin(3.14159265 * uCurl);
    float a = 3.14159265 * uCurl + uCurlLead * lead * (0.5 - q.y / H);
    float b = -2.6 * lead / W;
    vec2 s = bentStrip(q.x, a, b);
    p.x = s.x;
    p.z += s.y * uCurlZ + 0.003 * lead;
  }

  if (uCrumple > 0.0) {
    vec2 uv = q / uSize;
    float th = uv.x * 6.2831853, ph = 0.15 + uv.y * 2.84;
    vec3 dir = vec3(sin(ph) * cos(th), cos(ph), sin(ph) * sin(th));
    float n = pNoise(vec3(uv * 6.0, uSeed)) * 0.6 + pNoise(vec3(uv * 15.0, uSeed + 3.0)) * 0.4;
    vec3 ball = vec3(W * 0.5, H * 0.5, 0.06) + dir * 0.052 * (0.7 + 0.6 * n);
    float k = smoothstep(0.0, 0.85, uCrumple);
    vec3 nq = vec3(q * 34.0, uSeed);
    vec3 wr = (vec3(pNoise(nq), pNoise(nq + 7.1), pNoise(nq + 13.7)) - 0.5) * 0.028 * sin(3.14159265 * min(uCrumple * 1.5, 1.0));
    p = mix(p, ball, k) + wr * (1.0 - 0.6 * k);
  }
  return p;
}
`;

function injectVertex(vs, withNormal) {
  vs = vs.replace('#include <common>', `#include <common>\n${DEFORM}\nvarying vec2 vQ;`);
  if (withNormal) {
    vs = vs.replace('#include <beginnormal_vertex>', `
      vec3 dP0 = deform(position.xy);
      vec3 dPx = deform(position.xy + vec2(0.0015, 0.0));
      vec3 dPy = deform(position.xy + vec2(0.0, 0.0015));
      vec3 objectNormal = normalize(cross(dPx - dP0, dPy - dP0));
      #ifdef USE_TANGENT
        vec3 objectTangent = vec3(tangent.xyz);
      #endif`);
  }
  return vs.replace('#include <begin_vertex>', 'vec3 transformed = deform(position.xy);\nvQ = vec2(position.x, position.y * uSize.y / ' + PAGE_H.toFixed(4) + ');');
}

function injectFragment(fs) {
  fs = fs.replace('#include <common>', `#include <common>
uniform sampler2D uLive0; uniform vec4 uLiveRect0; uniform float uLiveOn0;
uniform sampler2D uLive1; uniform vec4 uLiveRect1; uniform float uLiveOn1;
uniform float uCrease; uniform vec2 uSize; uniform float uCrumple; uniform float uFlat; uniform float uNight;
varying vec2 vQ;
vec3 gTexel;
float gHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 nightInk(vec3 c) {
  // Day page (light paper, dark ink) to night page (dark paper, glowing ink).
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return mix(vec3(0.95, 0.80, 0.55), vec3(0.0075, 0.0065, 0.0048), smoothstep(0.02, 0.85, l));
}`);
  fs = fs.replace('#include <map_fragment>', `
#ifdef USE_MAP
  vec4 texel;
  bool live = false;
  if (gl_FrontFacing) {
    texel = texture2D(map, vMapUv);
    vec2 l0 = (vMapUv - uLiveRect0.xy) / (uLiveRect0.zw - uLiveRect0.xy);
    vec2 l1 = (vMapUv - uLiveRect1.xy) / (uLiveRect1.zw - uLiveRect1.xy);
    if (uLiveOn0 > 0.5 && l0.x > 0.0 && l0.x < 1.0 && l0.y > 0.0 && l0.y < 1.0) { texel = texture2D(uLive0, l0); live = true; }
    if (uLiveOn1 > 0.5 && l1.x > 0.0 && l1.x < 1.0 && l1.y > 0.0 && l1.y < 1.0) { texel = texture2D(uLive1, l1); live = true; }
    if (uNight > 0.5 && !live) texel.rgb = nightInk(texel.rgb);
  } else {
    vec4 through = texture2D(map, vec2(1.0 - vMapUv.x, vMapUv.y));
    vec3 back = uNight > 0.5 ? vec3(0.009, 0.008, 0.006) : vec3(0.76, 0.72, 0.62);
    texel = vec4(mix(back, through.rgb, 0.1), 1.0);
  }
  float dy = vQ.y - uSize.y * 0.5;
  float crease = uCrease * (0.11 * exp(-dy * dy / 0.0000022) - 0.04 * exp(-(dy + 0.0024) * (dy + 0.0024) / 0.000004));
  float grain = (gHash(floor(vQ * 2600.0)) - 0.5) * 0.04;
  texel.rgb *= (1.0 - crease) * (1.0 + grain * (1.0 - 0.7 * uFlat));
  gTexel = texel.rgb;
  diffuseColor *= texel;
#endif`);
  // In the reading pose the sheet shows the page's own colours, shaded only by
  // how much it turns away from the viewer, so it matches the HTML page.
  fs = fs.replace('#include <tonemapping_fragment>', `#include <tonemapping_fragment>
  #ifdef USE_MAP
    float facing = clamp(normal.z, 0.0, 1.0);
    vec3 flatCol = gTexel * mix(0.5, 1.0, facing * facing);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, flatCol, uFlat);
  #endif`);
  return fs;
}

export class Paper {
  constructor(map, height = PAGE_H) {
    this.uniforms = {
      uFold: { value: 1 },
      uCurl: { value: 0 },
      uCurlZ: { value: 0.32 },
      uCurlLead: { value: 0.75 },
      uCrumple: { value: 0 },
      uCrease: { value: 1 },
      uSeed: { value: Math.random() * 20 },
      uSize: { value: new THREE.Vector2(PAGE_W, PAGE_H) },
      uFlat: { value: 0 },
      uNight: { value: 0 },
      uLive0: { value: null }, uLiveRect0: { value: new THREE.Vector4() }, uLiveOn0: { value: 0 },
      uLive1: { value: null }, uLiveRect1: { value: new THREE.Vector4() }, uLiveOn1: { value: 0 },
    };
    const u = this.uniforms;
    this.material = new THREE.MeshStandardMaterial({ map, roughness: 0.93, metalness: 0, side: THREE.DoubleSide });
    this.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, u);
      shader.vertexShader = injectVertex(shader.vertexShader, true);
      shader.fragmentShader = injectFragment(shader.fragmentShader);
    };
    this.material.customProgramCacheKey = () => 'paper-v2';

    this.depthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
    this.depthMaterial.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, u);
      shader.vertexShader = injectVertex(shader.vertexShader, false);
    };
    this.depthMaterial.customProgramCacheKey = () => 'paper-depth-v2';

    this.mesh = new THREE.Mesh(geometry(), this.material);
    this.mesh.customDepthMaterial = this.depthMaterial;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.group = new THREE.Group();
    this.group.add(this.mesh);
    this.pageId = null;
    this.setHeight(height);
  }

  /** Sheet height in metres (phones use a taller sheet). */
  setHeight(h) {
    this.uniforms.uSize.value.set(PAGE_W, h);
    this.mesh.position.set(-PAGE_W / 2, -h / 2, 0);   // group origin = page centre
  }

  /** Show a page: its photographed texture plus up to two live canvases. */
  setPage(page) {
    this.pageId = page.id;
    this.material.map = page.texture;
    for (let i = 0; i < 2; i++) {
      const slot = page.live[i];
      this.uniforms[`uLiveOn${i}`].value = slot ? 1 : 0;
      if (slot) {
        this.uniforms[`uLive${i}`].value = slot.texture;
        this.uniforms[`uLiveRect${i}`].value.copy(slot.rect);
      }
    }
  }

  dispose() {
    this.material.dispose();
    this.depthMaterial.dispose();
  }
}
