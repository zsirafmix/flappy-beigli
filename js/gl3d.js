// Flappy Beigli 3D renderer: a small hand-written WebGL1 engine.
// No external libraries. Gameplay stays in the 2D plane (z = 0); this
// module only renders: cinematic side camera with perspective depth,
// moonlight + warm village light, fog, aurora, low-poly Christmas village,
// tube-mesh snake, 3D obstacles/food, 3D snow and particles.
// If WebGL is unavailable or the context is lost, `active` goes false and
// the game falls back to the Canvas 2D renderer — never a blank screen.
import { CONFIG, FOODS } from './config.js';
import {
  m4Identity, m4Mul, m4Perspective, m4LookAt, m4TRS, m4Basis,
  Geo, primBox, primSphere, primCone, primCylinder, primTorus, primDisc,
  primPlane, primStar, primWing, tubeGeometry, col4, mixCol, rng3,
  spiralTexture, brickTexture, woodTexture, stripesTexture, giftTexture,
  glowTexture, buildObstacleModel, buildFoodModel, buildEnvironment,
  ENV_SEGMENTS,
} from './models3d.js';

// Precision rule (ANGLE/SwiftShader strictness): the vertex stage defaults
// to highp float, the fragment stage declares mediump. Any uniform or
// varying declared in BOTH stages must carry the SAME precision qualifier
// in both, or ANGLE refuses to link ("Precisions of uniform 'uTime'
// differ between VERTEX and FRAGMENT shaders" — seen live in v1.5.1,
// which silently dropped the renderer to the simplified shader).
// Shared uniforms/varyings are therefore explicitly mediump in both
// stages; vertex-only matrices/positions stay highp for accuracy.
const LIT_VERT = `
attribute vec3 aPos;
attribute vec3 aNormal;
attribute vec4 aColor;
attribute vec2 aUv;
uniform highp mat4 uMVP;
uniform highp mat4 uModel;
uniform mediump float uTime;
uniform mediump float uWave;
varying mediump vec4 vColor;
varying mediump vec2 vUv;
varying mediump vec3 vNormal;
varying mediump vec3 vWorld;
void main() {
  vec3 p = aPos;
  if (uWave > 0.0) {
    p.y += sin(p.x * 0.008 + uTime * 1.15) * uWave * aUv.y;
    p.x += sin(p.y * 0.02 + uTime * 0.7) * uWave * 0.35 * aUv.y;
  }
  vec4 world = uModel * vec4(p, 1.0);
  vWorld = world.xyz;
  vNormal = normalize(mat3(uModel[0].xyz, uModel[1].xyz, uModel[2].xyz) * aNormal);
  vColor = aColor;
  vUv = aUv;
  gl_Position = uMVP * vec4(p, 1.0);
}`;

const LIT_FRAG = `
precision mediump float;
uniform sampler2D uTex;
uniform vec3 uColor;
uniform float uTexMix;
uniform float uAlpha;
uniform vec3 uEmissiveColor;
uniform float uEmissive;
uniform float uSpec;
uniform float uShininess;
uniform float uSky;
uniform float uSparkle;
uniform mediump float uTime;
uniform vec3 uCamPos;
uniform vec3 uLightDir;
uniform vec3 uWarmPos;
uniform vec3 uWarmColor;
uniform vec3 uFogColor;
uniform float uFogDensity;
varying mediump vec4 vColor;
varying mediump vec2 vUv;
varying mediump vec3 vNormal;
varying mediump vec3 vWorld;
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
void main() {
  vec4 base = vColor;
  if (uTexMix > 0.0) {
    vec4 tex = texture2D(uTex, vUv);
    // Texture alpha MUST modulate the result: the glow sprite is white
    // rgb with a radial alpha gradient, so ignoring tex.a (as before)
    // rendered moon/food/invincibility glows as opaque white squares.
    // All other textures are fully opaque, so this is a no-op for them.
    base = mix(base, vec4(tex.rgb, base.a * tex.a), uTexMix);
  }
  base.rgb *= uColor;
  vec3 n = normalize(vNormal);
  vec3 viewDir = normalize(uCamPos - vWorld);
  vec3 col;
  if (uSky > 0.5) {
    float h = clamp(normalize(vWorld - uCamPos).y, -0.25, 1.0);
    // Twilight sky (v1.8.0): noticeably lighter than the v1.6 navy so the
    // green snake pops, far below the old washed-out white horizon.
    vec3 horizon = vec3(0.24, 0.42, 0.62);
    vec3 mid = vec3(0.13, 0.26, 0.48);
    vec3 top = vec3(0.05, 0.12, 0.28);
    col = mix(horizon, mid, smoothstep(-0.08, 0.34, h));
    col = mix(col, top, smoothstep(0.30, 0.95, h));
    col += vec3(1.0, 0.62, 0.34) * pow(max(0.0, 1.0 - abs(h + 0.02) * 4.0), 3.0) * 0.08;
  } else {
    float diff = max(dot(n, uLightDir), 0.0);
    vec3 hemi = mix(vec3(0.16, 0.22, 0.34), vec3(0.34, 0.44, 0.60), n.y * 0.5 + 0.5);
    vec3 warmVec = uWarmPos - vWorld;
    float warmDist = length(warmVec);
    float warm = max(dot(n, warmVec / max(warmDist, 1.0)), 0.0) *
      26000.0 / (26000.0 + warmDist * warmDist);
    vec3 halfVec = normalize(uLightDir + viewDir);
    float spec = pow(max(dot(n, halfVec), 0.0), uShininess) * uSpec;
    float rim = pow(1.0 - max(dot(n, viewDir), 0.0), 3.0) * 0.20;
    col = base.rgb * (hemi + vec3(0.62, 0.70, 0.88) * diff * 0.62 +
      uWarmColor * warm * 0.45) +
      vec3(0.85, 0.92, 1.0) * spec + vec3(1.0, 0.78, 0.45) * rim * base.rgb; // warm rim: separates snake/obstacles from blue bg
    col += uEmissiveColor * uEmissive;
    if (uSparkle > 0.5) {
      vec2 cell = floor(vWorld.xz * 0.55);
      float h = hash12(cell);
      float glint = step(0.965, h) *
        (0.5 + 0.5 * sin(uTime * 3.0 + h * 80.0));
      col += vec3(1.0) * glint * 0.35;
    }
    // Soft tone clamp: highlights roll off instead of clipping to white.
    col *= 1.0 / (1.0 + max(col.r, max(col.g, col.b)) * 0.22);
    float fogDist = length(uCamPos - vWorld);
    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * fogDist * fogDist);
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));
  }
  float alpha = base.a * uAlpha;
  if (alpha < 0.012) discard;
  gl_FragColor = vec4(col, alpha);
}`;

const POINT_VERT = `
attribute vec3 aPos;
attribute vec4 aColor;
attribute float aSize;
uniform highp mat4 uMVP;
uniform mediump float uTime;
uniform mediump float uPixelRatio;
uniform mediump float uTwinkle;
varying mediump vec4 vColor;
void main() {
  vec4 mv = uMVP * vec4(aPos, 1.0);
  float tw = 1.0;
  if (uTwinkle > 0.5) tw = 0.72 + 0.28 * sin(uTime * 3.4 + aColor.a * 47.0);
  // In twinkle mode aColor.a encodes the twinkle phase, so alpha comes
  // from tw; otherwise aColor.a is the real per-point alpha (snow,
  // particles, smoke fade) and must reach the fragment stage.
  vColor = vec4(aColor.rgb, uTwinkle > 0.5 ? tw : aColor.a);
  float size = aSize * uPixelRatio * (620.0 / max(60.0, -mv.z));
  gl_PointSize = clamp(size, 1.0, 18.0 * uPixelRatio);
  gl_Position = mv;
}`;

const POINT_FRAG = `
precision mediump float;
uniform mediump float uAlpha;
varying mediump vec4 vColor;
void main() {
  vec2 d = gl_PointCoord - vec2(0.5);
  float fall = smoothstep(0.5, 0.08, length(d));
  float alpha = fall * vColor.a * uAlpha;
  if (alpha < 0.012) discard;
  gl_FragColor = vec4(vColor.rgb, alpha);
}`;

// Simplified lit fragment shader: fallback if the full shader fails to
// compile/link on a strict driver (SwiftShader/ANGLE, old mobile GPUs).
// Same uniforms/varyings so the rest of the renderer is unchanged.
const LIT_FRAG_SIMPLE = `
precision mediump float;
uniform sampler2D uTex;
uniform vec3 uColor;
uniform float uTexMix;
uniform float uAlpha;
uniform vec3 uEmissiveColor;
uniform float uEmissive;
uniform float uSky;
uniform vec3 uCamPos;
uniform vec3 uLightDir;
uniform vec3 uFogColor;
uniform float uFogDensity;
varying mediump vec4 vColor;
varying mediump vec2 vUv;
varying mediump vec3 vNormal;
varying mediump vec3 vWorld;
void main() {
  vec4 base = vColor;
  if (uTexMix > 0.0) {
    vec4 tex = texture2D(uTex, vUv);
    // Same texture-alpha rule as the full shader: glow sprites must fade
    // out at the edges even on the simplified fallback path (no white
    // squares ever).
    base = mix(base, vec4(tex.rgb, base.a * tex.a), uTexMix);
  }
  base.rgb *= uColor;
  vec3 col;
  if (uSky > 0.5) {
    float h = clamp(normalize(vWorld - uCamPos).y, -0.25, 1.0);
    col = mix(vec3(0.24, 0.42, 0.62), vec3(0.05, 0.12, 0.28),
      smoothstep(-0.08, 0.9, h));
  } else {
    vec3 n = normalize(vNormal);
    float diff = max(dot(n, uLightDir), 0.0);
    vec3 hemi = mix(vec3(0.18, 0.24, 0.36), vec3(0.36, 0.46, 0.62), n.y * 0.5 + 0.5);
    col = base.rgb * (hemi + vec3(0.62, 0.70, 0.88) * diff * 0.60);
    col += uEmissiveColor * uEmissive;
    // Soft tone clamp: highlights roll off instead of clipping to white.
    col *= 1.0 / (1.0 + max(col.r, max(col.g, col.b)) * 0.22);
    float fogDist = length(uCamPos - vWorld);
    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * fogDist * fogDist);
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));
  }
  float alpha = base.a * uAlpha;
  if (alpha < 0.012) discard;
  gl_FragColor = vec4(col, alpha);
}`;

// uTime is mediump in both stages (see precision note above). On true
// fp16 mediump hardware a raw seconds counter loses phase precision
// after a few minutes, so wrap it at 40*pi: every sin(uTime*k) in the
// shaders (k = 0.7, 1.15, 3.0, 3.4) is periodic with that period.
const TIME_WRAP = 40 * Math.PI;

export const DEBUG_3D = typeof window !== 'undefined' && window.location
  ? new URLSearchParams(window.location.search).has('debug3d') : false;
export function log3d(...args) {
  if (typeof console !== 'undefined') console.info('[FlappyBeigli3D]', ...args);
}
export function warn3d(...args) {
  if (typeof console !== 'undefined') console.warn('[FlappyBeigli3D]', ...args);
}

function parseCssColor(css) {
  if (!css) return [1, 1, 1, 1];
  if (css[0] === '#') return col4(css);
  const m = css.match(/rgba?\(([^)]+)\)/);
  if (m) {
    const p = m[1].split(',').map((s) => parseFloat(s));
    return [p[0] / 255, p[1] / 255, p[2] / 255, p.length > 3 ? p[3] : 1];
  }
  return [1, 1, 1, 1];
}

export class GlRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.active = false;
    this.lost = false;
    this.cssW = 960; this.cssH = 540;
    this.quality = 1;
    this.fov = 0.72;
    this.camY = 0; this.camX = 0;
    this.stats = { drawCalls: 0, triangles: 0 };
    this._colorCache = new Map();
    this._smoke = [];
    this._smokeTimer = 0;
    this.diagnostics = {
      mode: '2D', reason: 'not-initialised', vendor: '', renderer: '',
      shaderError: '', contextAttrs: '', uint32: false, simpleShader: false,
      glError: 0,
    };
    // Progressive context-creation chain. A single getContext('webgl', attrs)
    // returning null (e.g. antialias/powerPreference rejected by a software
    // rasterizer such as SwiftShader, or a major-performance-caveat policy)
    // must not silently kill 3D: retry with progressively plainer attributes.
    // failIfMajorPerformanceCaveat stays false so SwiftShader still counts.
    const attempts = [
      ['webgl', {
        alpha: false, antialias: true, depth: true, stencil: false,
        powerPreference: 'high-performance', failIfMajorPerformanceCaveat: false,
      }],
      ['webgl', {
        alpha: false, antialias: false, depth: true, stencil: false,
        failIfMajorPerformanceCaveat: false,
      }],
      ['webgl', { failIfMajorPerformanceCaveat: false }],
      ['experimental-webgl', { failIfMajorPerformanceCaveat: false }],
    ];
    let gl = null;
    const failures = [];
    for (const [kind, attrs] of attempts) {
      try {
        gl = canvas.getContext(kind, attrs);
      } catch (err) {
        failures.push(`${kind} ${JSON.stringify(attrs)} threw: ${err && err.message || err}`);
        continue;
      }
      if (gl) {
        this.diagnostics.contextAttrs = `${kind} ${JSON.stringify(attrs)}`;
        break;
      }
      failures.push(`${kind} ${JSON.stringify(attrs)} -> null`);
    }
    if (!gl) {
      this.diagnostics.reason = `WebGL context creation failed (${failures.join('; ')})`;
      warn3d('falling back to 2D:', this.diagnostics.reason);
      this._publishDiagnostics();
      return;
    }
    this.gl = gl;
    try {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      if (ext) {
        this.diagnostics.vendor = String(gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) || '');
        this.diagnostics.renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
      }
    } catch { /* diagnostics only */ }
    // Uint32 indices need this extension in WebGL1; without it _uploadGeo
    // expands big geometries to non-indexed triangle soup instead.
    try { this.uint32Ext = gl.getExtension('OES_element_index_uint'); }
    catch { this.uint32Ext = null; }
    this.diagnostics.uint32 = !!this.uint32Ext;
    log3d('context created:', this.diagnostics.contextAttrs,
      '| vendor:', this.diagnostics.vendor || '(hidden)',
      '| renderer:', this.diagnostics.renderer || '(hidden)',
      '| OES_element_index_uint:', this.diagnostics.uint32);
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true; this.active = false;
      this.diagnostics.mode = '2D';
      this.diagnostics.reason = 'WebGL context lost';
      warn3d('context lost, falling back to 2D until restored');
      this._publishDiagnostics();
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false;
      this.init();
    });
    this.init();
  }

  _publishDiagnostics() {
    if (typeof window !== 'undefined') window.__flappyBeigli3D = this.diagnostics;
  }

  init() {
    const gl = this.gl;
    if (!gl) { this.active = false; return; }
    try {
      const litAttribs = ['aPos', 'aNormal', 'aColor', 'aUv'];
      const litUniforms = ['uMVP', 'uModel', 'uTime', 'uWave', 'uTex', 'uColor', 'uTexMix',
        'uAlpha', 'uEmissiveColor', 'uEmissive', 'uSpec', 'uShininess',
        'uSky', 'uSparkle', 'uCamPos', 'uLightDir', 'uWarmPos',
        'uWarmColor', 'uFogColor', 'uFogDensity'];
      try {
        this.lit = this._program(LIT_VERT, LIT_FRAG, litAttribs, litUniforms);
        this.diagnostics.simpleShader = false;
        this.diagnostics.shaderError = '';
      } catch (err) {
        // Strict driver rejected the full fragment shader: keep 3D alive
        // with the simplified shader instead of dropping to 2D.
        this.diagnostics.shaderError = String(err && err.message || err);
        warn3d('full lit shader failed, trying simplified shader:',
          this.diagnostics.shaderError);
        this.lit = this._program(LIT_VERT, LIT_FRAG_SIMPLE, litAttribs, litUniforms);
        this.diagnostics.simpleShader = true;
      }
      this.points = this._program(POINT_VERT, POINT_FRAG,
        ['aPos', 'aColor', 'aSize'],
        ['uMVP', 'uTime', 'uPixelRatio', 'uTwinkle', 'uAlpha']);
      if (!this.lit || !this.points) {
        this.active = false;
        this.diagnostics.mode = '2D';
        this.diagnostics.reason = 'shader program creation returned null';
        warn3d('falling back to 2D:', this.diagnostics.reason);
        this._publishDiagnostics();
        return;
      }
      this._buildPrims();
      this._buildTextures();
      this.env = this._uploadModelSet(buildEnvironment());
      this.foodModels = new Map();
      this.obstacleCache = new Map();
      this._buildSky();
      this._buildSnow();
      this._buildDynamic();
      this.active = true;
      this._firstFrameChecked = false;
      this.diagnostics.mode = '3D';
      this.diagnostics.reason = this.diagnostics.simpleShader
        ? '3D active (simplified shader)' : '3D active';
      log3d(this.diagnostics.reason,
        '| renderer:', this.diagnostics.renderer || '(hidden)');
      this._publishDiagnostics();
    } catch (err) {
      this.active = false;
      this.initError = String(err && err.message || err);
      this.diagnostics.mode = '2D';
      this.diagnostics.reason = `init failed: ${this.initError}`;
      if (/shader|program/.test(this.initError)) {
        this.diagnostics.shaderError = this.initError;
      }
      warn3d('falling back to 2D:', this.diagnostics.reason);
      this._publishDiagnostics();
    }
  }

  _shader(type, src) {
    const gl = this.gl;
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error(`shader compile: ${log}`);
    }
    return sh;
  }
  _program(vs, fs, attribs, uniforms) {
    const gl = this.gl;
    const prog = gl.createProgram();
    gl.attachShader(prog, this._shader(gl.VERTEX_SHADER, vs));
    gl.attachShader(prog, this._shader(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(`program link: ${gl.getProgramInfoLog(prog)}`);
    }
    const out = { prog, attrib: {}, uniform: {} };
    for (const a of attribs) out.attrib[a] = gl.getAttribLocation(prog, a);
    for (const u of uniforms) out.uniform[u] = gl.getUniformLocation(prog, u);
    return out;
  }

  _buffer(data, usage) {
    const gl = this.gl;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, usage || gl.STATIC_DRAW);
    return buf;
  }
  _indexBuffer(data) {
    const gl = this.gl;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return buf;
  }
  _uploadGeo(geo) {
    // WebGL1 + Uint32 indices without OES_element_index_uint silently
    // breaks drawElements (INVALID_OPERATION, nothing drawn). Expand such
    // geometries to non-indexed triangle soup so they render everywhere.
    if (geo.idx instanceof Uint32Array && !this.uint32Ext) {
      const n = geo.idx.length;
      const expand = (src, size) => {
        const out = new Float32Array(n * size);
        for (let i = 0; i < n; i++) {
          const v = geo.idx[i] * size;
          for (let k = 0; k < size; k++) out[i * size + k] = src[v + k];
        }
        return out;
      };
      warn3d('Uint32 geometry without OES_element_index_uint:',
        'expanded to non-indexed soup,', n, 'vertices');
      return {
        pos: this._buffer(expand(geo.pos, 3)), nor: this._buffer(expand(geo.nor, 3)),
        col: this._buffer(expand(geo.col, 4)), uv: this._buffer(expand(geo.uv, 2)),
        idx: null, count: n, indexType: this.gl.UNSIGNED_SHORT, nonIndexed: true,
      };
    }
    return {
      pos: this._buffer(geo.pos), nor: this._buffer(geo.nor),
      col: this._buffer(geo.col), uv: this._buffer(geo.uv),
      idx: this._indexBuffer(geo.idx), count: geo.idx.length,
      indexType: geo.idx instanceof Uint32Array ? this.gl.UNSIGNED_INT : this.gl.UNSIGNED_SHORT,
    };
  }
  _uploadModel(parts) {
    return parts.map((p) => ({ buffers: this._uploadGeo(p.geo), mat: p.mat || {} }));
  }
  _uploadModelSet(env) {
    const out = {};
    for (const [k, v] of Object.entries(env)) {
      out[k] = Array.isArray(v) && v.length && v[0] && v[0].geo ? this._uploadModel(v) : v;
    }
    return out;
  }
  _disposeModel(parts) {
    const gl = this.gl;
    for (const p of parts || []) {
      for (const k of ['pos', 'nor', 'col', 'uv', 'idx']) {
        if (p.buffers[k]) gl.deleteBuffer(p.buffers[k]);
      }
    }
  }

  _buildPrims() {
    const defs = {
      box: primBox(1, 1, 1),
      sphere: primSphere(1, 16, 12),
      sphereLow: primSphere(1, 10, 8),
      cone: primCone(1, 1, 14),
      cylinder: primCylinder(1, 1, 1, 16),
      torus: primTorus(1, 0.28, 20, 10),
      torusThin: primTorus(1, 0.13, 20, 8),
      disc: primDisc(1, 24),
      plane: primPlane(1, 1),
      star: primStar(1, 0.36, 0.48),
      wing: primWing(1, 0.46),
    };
    this.prims = {};
    for (const [name, prim] of Object.entries(defs)) {
      const geo = new Geo();
      geo.add(prim, m4Identity(), '#ffffff');
      this.prims[name] = this._uploadGeo(geo.build());
    }
  }

  _texture(canvasTex) {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    if (canvasTex) {
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvasTex);
      gl.generateMipmap(gl.TEXTURE_2D);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA,
        gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
    }
    return tex;
  }
  _buildTextures() {
    this.textures = new Map();
    const put = (key, canvasTex) => this.textures.set(key, this._texture(canvasTex));
    for (const [type, def] of Object.entries(FOODS)) {
      if (def.filling) put(`spiral:${type}`, spiralTexture(def.filling, def.color));
    }
    put('spiral:roll', spiralTexture(FOODS.roll.filling, FOODS.roll.color));
    put('brick', brickTexture());
    put('wood', woodTexture());
    put('cane', stripesTexture('#ffffff', '#d62828'));
    put('label', stripesTexture('#fff8e6', '#ef476f'));
    put('glow', glowTexture());
    for (const [base, dot] of [['#c9184a', '#ffd60a'], ['#4361ee', '#ffffff'],
      ['#2a9d8f', '#ffe29a'], ['#7b2cbf', '#ffd6ff']]) {
      put(`gift:${base}:${dot}`, giftTexture(base, dot));
    }
  }

  _buildSky() {
    // Sky dome (drawn inside-out, gradient in shader), stars, aurora ribbons.
    const dome = new Geo();
    dome.add(primSphere(1, 24, 14), m4Identity(), '#ffffff');
    this.skyDome = this._uploadGeo(dome.build());
    const rnd = rng3(424242);
    const starPts = [];
    for (let i = 0; i < 420; i++) {
      const az = (rnd() - 0.5) * 2.4, el = Math.pow(rnd(), 1.4) * 1.25 + 0.04;
      const R = 2600;
      starPts.push([
        Math.sin(az) * Math.cos(el) * R,
        Math.sin(el) * R * 0.72,
        -Math.cos(az) * Math.cos(el) * R,
        rnd() < 0.12 ? '#ffe9a8' : '#dcecff', 3 + rnd() * 4.5,
      ]);
    }
    this.starPoints = starPts;
    // Aurora: 3 translucent ribbons high in the sky, waved in the shader.
    this.aurora = [];
    const auroraCols = [[0.33, 1, 0.75], [0.45, 0.65, 1], [0.72, 0.45, 1]];
    for (let band = 0; band < 3; band++) {
      const geo = new Geo();
      const segs = 42, width = 5200, baseY = 620 + band * 190, height = 300 - band * 46;
      for (let i = 0; i < segs; i++) {
        const x0 = -width / 2 + (i / segs) * width;
        const x1 = -width / 2 + ((i + 1) / segs) * width;
        const dip = (x) => Math.sin(x * 0.0011 + band * 1.7) * 90;
        const c = auroraCols[band];
        const aTop = 0.0, aBot = 0.20 - band * 0.04;
        const quad = (p, uv, alpha) => ({ p, uv, col: [c[0], c[1], c[2], alpha] });
        const v = [
          quad([x0, baseY + dip(x0), -1500 - band * 160], [i / segs, 0], aBot),
          quad([x1, baseY + dip(x1), -1500 - band * 160], [(i + 1) / segs, 0], aBot),
          quad([x1, baseY + height + dip(x1), -1500 - band * 160], [(i + 1) / segs, 1], aTop),
          quad([x0, baseY + height + dip(x0), -1500 - band * 160], [i / segs, 1], aTop),
        ];
        const base = geo.vertexCount;
        for (const vert of v) {
          geo.pos.push(vert.p[0], vert.p[1], vert.p[2]);
          geo.nor.push(0, 0, 1);
          geo.col.push(vert.col[0], vert.col[1], vert.col[2], vert.col[3]);
          geo.uv.push(vert.uv[0], vert.uv[1]);
        }
        geo.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
      this.aurora.push(this._uploadGeo(geo.build()));
    }
    // Ground plane with gentle drifts away from the gameplay lane.
    const ground = new Geo();
    const gx = 2600, gz0 = -1250, gz1 = 520, nx = 40, nz = 18;
    const grnd = rng3(1123);
    const bumps = Array.from({ length: 26 }, () => [grnd(), grnd(), 0.5 + grnd()]);
    for (let j = 0; j <= nz; j++) {
      for (let i = 0; i <= nx; i++) {
        const x = -gx / 2 + (i / nx) * gx;
        const z = gz0 + (j / nz) * (gz1 - gz0);
        let y = 0;
        const lane = Math.min(1, Math.max(0, (Math.abs(z) - 70) / 260));
        for (const [bx, bz, bs] of bumps) {
          const dx = x / gx + 0.5 - bx, dz = (z - gz0) / (gz1 - gz0) - bz;
          y += Math.exp(-(dx * dx + dz * dz) * 90) * 26 * bs * lane;
        }
        if (z > 190) y += (z - 190) * 0.045; // foreground rise toward camera
        ground.pos.push(x, y, z);
        ground.nor.push(0, 1, 0);
        const shadeMix = 0.5 + Math.sin(x * 0.006 + z * 0.01) * 0.16;
        const c = mixCol('#7d9fc2', '#aecbe4', shadeMix);
        ground.col.push(c[0], c[1], c[2], 1);
        ground.uv.push(i / nx * 8, j / nz * 4);
      }
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + nx + 1;
      ground.idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    this.ground = this._uploadGeo(ground.build());
  }

  _buildSnow() {
    const count = (CONFIG.graphics3d && CONFIG.graphics3d.snowCount) || 650;
    this.snowFlakes = [];
    const rnd = rng3(98765);
    for (let i = 0; i < count; i++) {
      this.snowFlakes.push({
        x: rnd(), y: rnd(), z: -560 + rnd() * 560,
        v: 34 + rnd() * 62, ph: rnd() * Math.PI * 2,
        size: 2.0 + rnd() * 3.2,
      });
    }
  }
  _buildDynamic() {
    const gl = this.gl;
    // Snake tube: max 40 rings x 13 verts.
    this.tubeMaxRings = 42; this.tubeRadial = 12;
    const tubeVerts = this.tubeMaxRings * (this.tubeRadial + 1) + 1;
    this.tubeBuffers = {
      pos: this._buffer(new Float32Array(tubeVerts * 3), gl.DYNAMIC_DRAW),
      nor: this._buffer(new Float32Array(tubeVerts * 3), gl.DYNAMIC_DRAW),
      col: this._buffer(new Float32Array(tubeVerts * 4), gl.DYNAMIC_DRAW),
      uv: this._buffer(new Float32Array(tubeVerts * 2), gl.DYNAMIC_DRAW),
      idx: null, count: 0, indexType: gl.UNSIGNED_SHORT,
    };
    // Points: max 1400 (particles + snow + lights drawn in batches).
    this.pointMax = 1500;
    this.pointBuffers = {
      pos: this._buffer(new Float32Array(this.pointMax * 3), gl.DYNAMIC_DRAW),
      col: this._buffer(new Float32Array(this.pointMax * 4), gl.DYNAMIC_DRAW),
      size: this._buffer(new Float32Array(this.pointMax), gl.DYNAMIC_DRAW),
    };
  }

  resize(cssW, cssH, quality = 1) {
    this.cssW = cssW; this.cssH = cssH; this.quality = quality;
    if (!this.gl || !this.active) return;
    const maxPr = (CONFIG.graphics3d && CONFIG.graphics3d.maxPixelRatio) || 2;
    let pr = Math.min(window.devicePixelRatio || 1, maxPr);
    if (quality < 0.55) pr *= 0.62; else if (quality < 0.85) pr *= 0.8;
    this.pixelRatio = pr;
    const w = Math.max(2, Math.round(cssW * pr));
    const h = Math.max(2, Math.round(cssH * pr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w; this.canvas.height = h;
    }
    this.gl.viewport(0, 0, w, h);
  }

  // ------------------------------------------------------------- drawing
  _bindLit(buffers) {
    const gl = this.gl, A = this.lit.attrib;
    const bind = (loc, buf, size) => {
      if (loc < 0) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    };
    bind(A.aPos, buffers.pos, 3);
    bind(A.aNormal, buffers.nor, 3);
    bind(A.aColor, buffers.col, 4);
    bind(A.aUv, buffers.uv, 2);
    if (buffers.idx) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers.idx);
  }
  _drawBuffers(buffers, model, mat = {}) {
    const gl = this.gl, U = this.lit.uniform;
    const mvp = m4Mul(this.viewProj, model);
    gl.uniformMatrix4fv(U.uMVP, false, mvp);
    gl.uniformMatrix4fv(U.uModel, false, model);
    const color = mat.color ? col4(mat.color) : [1, 1, 1, 1];
    gl.uniform3f(U.uColor, color[0], color[1], color[2]);
    const tex = mat.tex ? this.textures.get(mat.tex) : null;
    gl.uniform1f(U.uTexMix, tex ? (mat.texMix ?? 1) : 0);
    if (tex) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(U.uTex, 0); }
    gl.uniform1f(U.uAlpha, (mat.alpha ?? 1) * (this.alphaMul ?? 1));
    const emis = mat.emissiveColor ? col4(mat.emissiveColor) : [1, 1, 1];
    gl.uniform3f(U.uEmissiveColor, emis[0], emis[1], emis[2]);
    gl.uniform1f(U.uEmissive, mat.emissive ?? 0);
    gl.uniform1f(U.uSpec, mat.spec ?? 0.22);
    gl.uniform1f(U.uShininess, mat.shininess ?? 26);
    gl.uniform1f(U.uSky, mat.sky ? 1 : 0);
    gl.uniform1f(U.uSparkle, mat.sparkle ? 1 : 0);
    gl.uniform1f(U.uWave, mat.wave ?? 0);
    const transparent = (mat.alpha ?? 1) * (this.alphaMul ?? 1) < 1 || mat.additive;
    if (transparent) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, mat.additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
      if (mat.depthWrite === false || mat.additive) gl.depthMask(false);
    }
    if (mat.doubleSide) gl.disable(gl.CULL_FACE);
    this._bindLit(buffers);
    if (buffers.nonIndexed) gl.drawArrays(gl.TRIANGLES, 0, buffers.count);
    else gl.drawElements(gl.TRIANGLES, buffers.count, buffers.indexType, 0);
    this.stats.drawCalls++; this.stats.triangles += buffers.count / 3;
    if (mat.doubleSide) gl.enable(gl.CULL_FACE);
    if (transparent) { gl.disable(gl.BLEND); gl.depthMask(true); }
  }
  _drawModel(parts, model, alphaMul = 1) {
    const prev = this.alphaMul;
    this.alphaMul = alphaMul;
    // Opaque parts first, transparent last.
    const sorted = [...parts].sort((a, b) =>
      ((a.mat.alpha ?? 1) < 1 || a.mat.additive ? 1 : 0) -
      ((b.mat.alpha ?? 1) < 1 || b.mat.additive ? 1 : 0));
    for (const p of sorted) this._drawBuffers(p.buffers, model, p.mat);
    this.alphaMul = prev;
  }
  _prim(name, matrix, color, mat = {}) {
    this._drawBuffers(this.prims[name], matrix, { ...mat, color });
  }
  _points(list, model, { alpha = 1, twinkle = false, additive = false } = {}) {
    // list: [x, y, z, colorHexOrRgba, size]
    const gl = this.gl;
    const n = Math.min(list.length, this.pointMax);
    if (!n) return;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 4), size = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const p = list[i];
      pos[i * 3] = p[0]; pos[i * 3 + 1] = p[1]; pos[i * 3 + 2] = p[2];
      let c = p[3];
      if (typeof c === 'string') {
        c = this._colorCache.get(c);
        if (!c) { c = parseCssColor(p[3]); this._colorCache.set(p[3], c); }
      }
      col[i * 4] = c[0]; col[i * 4 + 1] = c[1]; col[i * 4 + 2] = c[2];
      col[i * 4 + 3] = twinkle ? (i % 13) / 13 : (c[3] ?? 1);
      size[i] = p[4] || 6;
    }
    gl.useProgram(this.points.prog);
    const A = this.points.attrib, U = this.points.uniform;
    const upload = (loc, buf, data, sz) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
      if (loc >= 0) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, sz, gl.FLOAT, false, 0, 0); }
    };
    upload(A.aPos, this.pointBuffers.pos, pos, 3);
    upload(A.aColor, this.pointBuffers.col, col, 4);
    upload(A.aSize, this.pointBuffers.size, size, 1);
    gl.uniformMatrix4fv(U.uMVP, false, m4Mul(this.viewProj, model || m4Identity()));
    gl.uniform1f(U.uTime, (this.time || 0) % TIME_WRAP);
    gl.uniform1f(U.uPixelRatio, this.pixelRatio || 1);
    gl.uniform1f(U.uTwinkle, twinkle ? 1 : 0);
    gl.uniform1f(U.uAlpha, alpha);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.drawArrays(gl.POINTS, 0, n);
    this.stats.drawCalls++;
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.useProgram(this.lit.prog);
  }
  _glow(x, y, z, scale, color, alpha) {
    const m = m4Basis(this.camRight, this.camUp, [0, 0, 1], [x, y, z], scale);
    this._drawBuffers(this.prims.plane, m, {
      tex: 'glow', color, alpha, additive: true, depthWrite: false,
      // Tint the emissive term too, otherwise the default white emissive
      // washes the glow colour out toward a white blob.
      emissive: 0.55, emissiveColor: color, doubleSide: true,
    });
  }

  _segmentCopies(segmentLen, scroll, factor, z = 0) {
    // Only copies that can be visible at this depth (perspective widens
    // the visible span for far layers, narrows it for the foreground).
    const W = this.worldW || 960;
    const dist = this.camDist || 750;
    const visibleW = W * Math.max(0.3, (dist - z) / dist);
    const lo = W / 2 - visibleW / 2 - 90;
    const hi = W / 2 + visibleW / 2 + 90;
    let first = -((scroll * factor) % segmentLen);
    while (first + segmentLen < lo) first += segmentLen;
    while (first > lo) first -= segmentLen;
    const copies = [];
    for (let x = first; x < hi; x += segmentLen) copies.push(x);
    return copies;
  }

  render(scene) {
    if (!this.active || !this.gl) return false;
    const gl = this.gl;
    const { W, H, GROUND, scroll, time, quality, snake } = scene;
    this.time = time;
    this.stats = { drawCalls: 0, triangles: 0 };
    this.resize(this.cssW, this.cssH, quality);
    const groundY = H - GROUND;
    const Y = (y) => groundY - y; // gameplay y (down) -> world Y (up)
    const portrait = W < H * 1.2;
    const reduced = scene.reducedMotion;

    // ---- camera: slight cinematic angle, gentle follow + bob, FOV kick
    const baseFov = portrait ? 0.86 : 0.70;
    const kick = reduced ? 0 : Math.min(0.10,
      Math.max(0, (scene.speed - 200) / 2600) + (snake.vy < -540 ? 0.055 : 0));
    this.fov += (baseFov + kick - this.fov) * 0.06;
    const visibleH = H * 1.05;
    const dist = (visibleH / 2) / Math.tan(this.fov / 2);
    this.camDist = dist; this.worldW = W;
    const centerY = groundY / 2 + 14;
    const followY = (Y(snake.headY) - centerY) * 0.075;
    const bob = reduced ? 0 : Math.sin(time * 0.9) * 3.2;
    const shakeAmp = scene.shake > 0 ? scene.shake * 20 : 0;
    const shX = (Math.random() * 2 - 1) * shakeAmp;
    const shY = (Math.random() * 2 - 1) * shakeAmp;
    const camX = W / 2 - W * 0.055 + shX;
    const camY = centerY + H * 0.045 + followY + bob + shY;
    const eye = [camX, camY, dist];
    const look = [W / 2 + W * 0.012 + shX * 0.6, centerY + followY * 0.55 + shY * 0.6, 0];
    const aspect = this.canvas.width / Math.max(1, this.canvas.height);
    const proj = m4Perspective(this.fov, aspect, 8, 5200);
    const view = m4LookAt(eye, look, [0, 1, 0]);
    this.viewProj = m4Mul(proj, view);
    // Camera basis for billboards.
    const fwd = [look[0] - eye[0], look[1] - eye[1], look[2] - eye[2]];
    const fl = Math.hypot(...fwd) || 1;
    const f = [fwd[0] / fl, fwd[1] / fl, fwd[2] / fl];
    const right = [f[2] * 0 - f[1] * 0, 0, 0]; // placeholder, computed below
    const r = [ -f[2], 0, f[0] ];
    const rl = Math.hypot(r[0], r[1], r[2]) || 1;
    this.camRight = [r[0] / rl, 0, r[2] / rl];
    this.camUp = [
      this.camRight[1] * f[2] - this.camRight[2] * f[1],
      this.camRight[2] * f[0] - this.camRight[0] * f[2],
      this.camRight[0] * f[1] - this.camRight[1] * f[0],
    ];
    void right;

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.clearColor(0.08, 0.16, 0.32, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.lit.prog);
    const U = this.lit.uniform;
    gl.uniform1f(U.uTime, time % TIME_WRAP);
    gl.uniform3f(U.uCamPos, eye[0], eye[1], eye[2]);
    gl.uniform3f(U.uLightDir, 0.42, 0.78, 0.46);
    gl.uniform3f(U.uWarmPos, W * 0.72, 70, 190);
    gl.uniform3f(U.uWarmColor, 1.0, 0.62, 0.30);
    gl.uniform3f(U.uFogColor, 0.18, 0.32, 0.50);
    gl.uniform1f(U.uFogDensity, 0.00013); // lighter fog colour, less of it: no white wash

    // ---- sky, stars, aurora, moon
    gl.depthMask(false);
    this._drawBuffers(this.skyDome,
      m4TRS(eye[0], eye[1] - 120, eye[2] - 300, 0, 0, 0, 3000),
      { sky: true, doubleSide: true });
    gl.depthMask(true);
    this._points(this.starPoints, m4TRS(W / 2, 60, 0), { twinkle: true, additive: true, alpha: 0.80 });
    if (quality > 0.5) {
      for (const band of this.aurora) {
        this._drawBuffers(band, m4TRS(W / 2, 0, 0),
          { additive: true, depthWrite: false, doubleSide: true, emissive: 0.35, wave: reduced ? 6 : 34 });
      }
    }
    const moonX = W * 0.84 - (scroll * 0.012 % 60), moonY = groundY + H * 0.30;
    this._glow(moonX, moonY, -1350, 240, '#f3e5b8', 0.28);
    this._prim('sphere', m4TRS(moonX, moonY, -1350, 0, 0.4, 0, 92),
      '#f3e5b8', { emissive: 0.62, emissiveColor: '#f3e5b8' });
    for (const [dx, dy, r] of [[-26, 18, 15], [30, -8, 19], [6, 42, 11], [-40, -30, 12]]) {
      this._prim('sphereLow', m4TRS(moonX + dx, moonY + dy, -1272, 0, 0, 0, r, r, r * 0.3),
        '#d8c491', { emissive: 0.40, emissiveColor: '#d8c491' });
    }

    // ---- parallax environment
    const layer = (model, segLen, factor, z, yBase = 0, alpha = 1) => {
      for (const x of this._segmentCopies(segLen, scroll, factor, z)) {
        this._drawModel(model, m4TRS(x, yBase, z), alpha);
      }
    };
    layer(this.env.mountains, ENV_SEGMENTS.mountains, 0.10, -760, -6);
    layer(this.env.forest, ENV_SEGMENTS.forest, 0.26, -470, -4);
    layer(this.env.village, ENV_SEGMENTS.village, 0.48, -285, -2);
    if (quality > 0.45 && this.env.villageLights) {
      for (const x of this._segmentCopies(ENV_SEGMENTS.village, scroll, 0.48, -285)) {
        this._points(this.env.villageLights, m4TRS(x, -2, -285),
          { twinkle: true, additive: true, alpha: 0.55 });
      }
    }

    // ---- ground + drifts
    this._drawBuffers(this.ground, m4TRS(W / 2, 0, 0), { sparkle: quality > 0.5, spec: 0.05 });
    layer(this.env.drifts, ENV_SEGMENTS.drifts, 1.0, 0, 0);
    if (quality > 0.5 && this.env.driftSparkles) {
      for (const x of this._segmentCopies(ENV_SEGMENTS.drifts, scroll, 1.0, 0)) {
        this._points(this.env.driftSparkles, m4TRS(x, 0, 0),
          { twinkle: true, additive: true, alpha: 0.40 });
      }
    }

    // ---- obstacles (honest silhouettes in the gameplay plane)
    this._pruneObstacleCache(scene.obstacles);
    for (const o of scene.obstacles) {
      if (o.x < -220 || o.x > W + 220) continue;
      const models = this._obstacleModels(o);
      const cx = o.x + o.width / 2;
      const alpha = o.smashed ? 0.45 : 1;
      // Top: model extends +Y from gap edge. Bottom: rotate PI about X.
      this._drawModel(models.top, m4TRS(cx, Y(o.gapTop), 0), alpha);
      this._drawModel(models.bottom,
        m4TRS(cx, Y(o.gapBottom), 0, Math.PI, 0, 0), alpha);
      // Soft shadow where the bottom obstacle meets the snow.
      if (quality > 0.45) {
        this._prim('disc', m4TRS(cx, 1.6, 6, -Math.PI / 2, 0, 0, o.width * 0.72, o.width * 0.30, 1),
          '#28456e', { alpha: 0.30, depthWrite: false });
      }
      if (o.bottomType === 'chimney' || o.topType === 'chimney') {
        this._maybeSmoke(cx, Y(o.bottomType === 'chimney' ? o.gapBottom : o.gapTop), scene);
      }
    }

    // ---- food
    for (const f of scene.foods) {
      if (f.x < -110 || f.x > W + 110) continue;
      const fy = Y(f.bobY);
      const model = this._foodModel(f.type, f.def);
      const spin = Math.sin(f.phase * 0.7) * 0.5;
      const bobS = 1 + Math.sin(f.phase * 2) * (f.type === 'heart' ? 0.09 : 0.035); // heartbeat pulse
      if (f.type === 'golden' || f.type === 'star' || f.type === 'heart') {
        const pulse = 0.8 + 0.2 * Math.sin(time * 5 + f.phase);
        this._glow(f.x, fy, -14, f.r * 3.4 * pulse,
          f.type === 'heart' ? '#ff5d7e' : f.type === 'golden' ? '#ffd94d' : '#ffe95e',
          f.type === 'heart' ? 0.40 : 0.45);
      }
      if (quality > 0.45) {
        const alt = Math.max(0.1, 1 - fy / (H * 0.9));
        this._prim('disc', m4TRS(f.x, 1.4, 4, -Math.PI / 2, 0, 0, f.r * 1.05, f.r * 0.42, 1),
          '#28456e', { alpha: 0.26 * alt, depthWrite: false });
      }
      const rotY = f.type === 'roll' ? spin * 0.5 : spin;
      const rotZ = Math.sin(f.phase) * 0.10;
      this._drawModel(model,
        m4TRS(f.x, fy, 0, 0, rotY, rotZ, f.r * bobS, f.r / bobS, f.r));
      if (f.type === 'burnt' || f.type === 'tea') this._maybeSmoke(f.x, fy + f.r, scene, f.type === 'tea');
      if (f.type === 'soda') this._sodaBubbles(f, fy, time);
    }

    // ---- snake
    this._drawSnake(scene, Y, groundY);

    // ---- foreground depth (drifts low, boughs high; center stays clear)
    layer(this.env.foregroundDrifts, ENV_SEGMENTS.foreground, 1.55, 190,
      portrait ? -34 : 6);
    layer(this.env.foregroundBoughs, ENV_SEGMENTS.foreground, 1.55, 190,
      groundY + H * (portrait ? 0.38 : 0.26));

    // ---- particles, smoke, snow
    this._drawParticles(scene, Y);
    this._drawSmoke(scene);
    this._drawSnow(scene, W, groundY);
    if (!this._firstFrameChecked) {
      this._firstFrameChecked = true;
      const err = gl.getError();
      this.diagnostics.glError = err;
      if (err) warn3d('GL error on first frame:', err);
      else log3d('first 3D frame rendered OK, drawCalls:', this.stats.drawCalls);
      this._publishDiagnostics();
    }
    return true;
  }

  _obstacleModels(o) {
    let entry = this.obstacleCache.get(o);
    const topH = Math.max(50, o.gapTop + 30);
    const botH = Math.max(50, (CONFIG.world.height - CONFIG.world.groundHeight) - o.gapBottom + 30);
    if (!entry || Math.abs(entry.topH - topH) > 24 || Math.abs(entry.botH - botH) > 24 ||
        Math.abs(entry.width - o.width) > 2) {
      if (entry) { this._disposeModel(entry.top); this._disposeModel(entry.bottom); }
      entry = {
        topH, botH, width: o.width,
        top: this._uploadModel(buildObstacleModel(o.topType, o.width, topH, o.seed)),
        bottom: this._uploadModel(buildObstacleModel(o.bottomType, o.width, botH, o.seed + 7)),
      };
      this.obstacleCache.set(o, entry);
    }
    return entry;
  }
  _pruneObstacleCache(current) {
    if (!this.obstacleCache || this.obstacleCache.size <= current.length + 2) return;
    const keep = new Set(current);
    for (const [o, entry] of this.obstacleCache) {
      if (!keep.has(o)) {
        this._disposeModel(entry.top); this._disposeModel(entry.bottom);
        this.obstacleCache.delete(o);
      }
    }
  }
  _foodModel(type, def) {
    if (!this.foodModels.has(type)) {
      this.foodModels.set(type, this._uploadModel(buildFoodModel(type, def)));
    }
    return this.foodModels.get(type);
  }

  _maybeSmoke(x, y, scene, steam = false) {
    if (scene.quality < 0.5 || scene.state === 'paused') return;
    if (Math.random() < scene.dt * 7) {
      this._smoke.push({
        x: x + (Math.random() - 0.5) * 14, y, z: (Math.random() - 0.5) * 16,
        vx: -14 - Math.random() * 18, vy: 34 + Math.random() * 30,
        life: 0, ttl: 1.6 + Math.random(), size: steam ? 9 : 13,
        steam,
      });
      if (this._smoke.length > 130) this._smoke.shift();
    }
  }
  _drawSmoke(scene) {
    const dt = scene.state === 'paused' ? 0 : scene.dt;
    const list = [];
    for (let i = this._smoke.length - 1; i >= 0; i--) {
      const s = this._smoke[i];
      s.life += dt;
      if (s.life >= s.ttl) { this._smoke.splice(i, 1); continue; }
      s.x += (s.vx - scene.speed * 0.35) * dt;
      s.y += s.vy * dt;
      const k = s.life / s.ttl;
      list.push([s.x, s.y, s.z,
        s.steam ? [0.85, 0.92, 1, (1 - k) * 0.30] : [0.55, 0.60, 0.70, (1 - k) * 0.30],
        s.size * (1 + k * 1.7)]);
    }
    if (list.length) this._points(list, m4Identity(), { alpha: 1 });
  }
  _sodaBubbles(f, fy, time) {
    const list = [];
    for (let i = 0; i < 7; i++) {
      const t = (time * 0.55 + i * 0.17 + f.phase * 0.1) % 1;
      list.push([f.x + Math.sin(i * 7.3) * f.r * 0.34,
        fy - f.r * 0.8 + t * f.r * 1.15, f.r * 0.30,
        [1, 1, 1, 0.85], 4.5]);
    }
    this._points(list, m4Identity(), { additive: true });
  }

  _drawSnake(scene, Y, groundY) {
    const snake = scene.snake;
    const alpha = scene.blinking ? 0.38 : 1;
    const r = snake.radius;
    const headX = snake.headX, headY = Y(snake.headY);
    // Ground shadow
    if (scene.quality > 0.45) {
      const alt = Math.max(0.10, 1 - headY / (groundY * 1.15));
      this._prim('disc',
        m4TRS(headX - r * 1.7, 1.8, 8, -Math.PI / 2, 0, 0,
          r * (2.7 + snake.massFactor * 0.55) * (0.65 + alt * 0.45), r * 0.85, 1),
        '#1d3a5f', { alpha: 0.34 * alt, depthWrite: false });
    }
    if (scene.invincible) {
      const pulse = 0.8 + 0.2 * Math.sin(scene.time * 9);
      this._glow(headX, headY, -16, r * 5.5 * pulse, '#ffe95e', 0.5);
    }
    // Tube body from Verlet points.
    const pts = snake.points.map((p) => ({ x: p.x, y: Y(p.y) }));
    const radii = snake.bodyRadii();
    const body = snake.character.body, belly = snake.character.belly;
    const geo = tubeGeometry(pts, radii, this.tubeRadial, (t, ang, nx, ny, nz, ring) => {
      const bellyMix = Math.max(0, Math.min(1, (-ny - 0.05) * 1.9));
      let c = mixCol(body, belly, bellyMix * 0.92);
      const stripe = 0.5 + 0.5 * Math.sin(ring * 2.4);
      const shadeF = 0.90 + stripe * 0.10 + Math.max(0, nz) * 0.06;
      return [c[0] * shadeF, c[1] * shadeF, c[2] * shadeF, 1];
    });
    const gl = this.gl;
    const up = (buf, data) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
    };
    up(this.tubeBuffers.pos, geo.pos);
    up(this.tubeBuffers.nor, geo.nor);
    up(this.tubeBuffers.col, geo.col);
    up(this.tubeBuffers.uv, geo.uv);
    this.tubeBuffers.idx = this._indexBuffer(geo.idx);
    this.tubeBuffers.count = geo.idx.length;
    const prevAlpha = this.alphaMul;
    this.alphaMul = alpha;
    this._drawBuffers(this.tubeBuffers, m4Identity(),
      { spec: 0.55, shininess: 34, alpha: alpha < 1 ? 0.99 : 1 });
    this.alphaMul = prevAlpha;
    gl.deleteBuffer(this.tubeBuffers.idx);
    this.tubeBuffers.idx = null;

    const tilt = Math.max(-0.45, Math.min(0.65, -snake.vy / 900)) +
      (snake.tumble > 0 ? Math.sin(scene.time * 22) * 0.7 : 0);
    const wingBase = pts[Math.min(2, pts.length - 1)];
    // Far + near wings (flap around the body axis, faster when heavy).
    for (const side of [-1, 1]) {
      const flap = Math.sin(snake.wingPhase + (side < 0 ? 0.5 : 0));
      const wingLen = r * (side < 0 ? 2.5 : 3.0);
      const m = m4Mul(
        m4TRS(wingBase.x - r * 0.1, wingBase.y + r * 0.52, side * r * 0.55),
        m4Mul(m4TRS(0, 0, 0, side * (0.55 + flap * 0.85), side * 0.35, -0.45 - flap * 0.30),
          m4TRS(0, 0, 0, 0, 0, 0, wingLen, wingLen, 1)));
      for (let layerI = 0; layerI < 3; layerI++) {
        const lm = m4Mul(m, m4TRS(layerI * r * 0.16, -layerI * r * 0.10, side * layerI * 2.2,
          0, 0, -layerI * 0.13, 1 - layerI * 0.16, 1 - layerI * 0.10, 1));
        this._prim('wing', lm, layerI === 2 ? '#ffffff' : layerI === 1 ? '#eef7ff' : '#d7e8f5',
          { doubleSide: true, alpha: alpha < 1 ? alpha : 0.96, spec: 0.3 });
      }
    }
    // Tail star bauble
    const tail = pts[pts.length - 1];
    this._prim('star', m4TRS(tail.x - radii[radii.length - 1] * 1.1, tail.y, 0,
      0, scene.time * 2.2, scene.time * 1.4, r * 0.34),
      '#ffb703', { emissive: 0.45, alpha });
    // Scarf tail (tube of spheres) behind the neck.
    if (snake.character.accessory === 'scarf') {
      const neck = pts[Math.min(1, pts.length - 1)];
      for (let i = 0; i < 5; i++) {
        const sx = neck.x - r * (0.4 + i * 0.52);
        const sy = neck.y - r * 0.45 + Math.sin(scene.time * 7 - i * 1.15) * r * 0.20 - i * r * 0.08;
        this._prim('sphereLow', m4TRS(sx, sy, -2, 0, 0, 0, r * 0.30, r * 0.22, r * 0.26),
          i % 2 ? '#ffb703' : '#e08e00', { alpha });
      }
    }
    this._drawHead(scene, headX, headY, r, tilt, alpha);
  }

  _drawHead(scene, hx, hy, r, tilt, alpha) {
    const snake = scene.snake, c = snake.character;
    const head = (prim, lx, ly, lz, rx, ry, rz, sx, sy, sz, color, mat = {}) => {
      const m = m4Mul(m4TRS(hx, hy, 0, 0, 0, tilt),
        m4TRS(lx, ly, lz, rx, ry, rz, sx, sy, sz));
      this._prim(prim, m, color, { alpha, ...mat });
    };
    const hr = r * 1.10;
    // Skull + snout + cheeks
    head('sphere', 0, 0, 0, 0, 0, 0, hr * 1.10, hr, hr * 0.94, c.body, { spec: 0.6, shininess: 38 });
    head('sphere', hr * 0.72, -hr * 0.34, hr * 0.10, 0, 0, 0, hr * 0.58, hr * 0.42, hr * 0.50, c.belly, { spec: 0.4 });
    const blush = snake.expression === 'stuffed' ? 0.8 : snake.massFactor > 2.4 ? 0.6 : 0.38;
    head('sphereLow', hr * 0.34, -hr * 0.30, hr * 0.82, 0, 0.4, 0, hr * 0.30, hr * 0.19, hr * 0.10,
      '#ff6e8c', { alpha: alpha * blush, depthWrite: false });
    // Nostrils
    for (const dz of [0.16, 0.42]) {
      head('sphereLow', hr * 1.16, -hr * 0.16, hr * dz, 0, 0, 0, hr * 0.055, hr * 0.075, hr * 0.05, '#46301e');
    }
    // Mouth + tongue + fang
    const open = Math.max(snake.mouthOpen, snake.expression === 'stuffed' ? 0.35 : 0);
    if (open > 0.10) {
      head('sphere', hr * 0.92, -hr * 0.52, hr * 0.22, 0, 0, 0,
        hr * 0.30, hr * (0.10 + open * 0.30), hr * 0.26, '#7c2d3e');
      head('sphere', hr * 1.0, -hr * (0.60 + open * 0.12), hr * 0.26, 0, 0, -0.3,
        hr * 0.22, hr * 0.09, hr * 0.16, '#ff7b9c');
      head('cone', hr * 0.76, -hr * 0.50, hr * 0.34, 0, 0, Math.PI, hr * 0.07, hr * 0.20, hr * 0.07, '#ffffff');
    } else {
      const smile = snake.expression === 'dizzy' ? 0.4 : 1;
      head('torusThin', hr * 0.84, -hr * 0.44, hr * 0.34, 0, 0.35, Math.PI + (1 - smile) * 0.5,
        hr * 0.24 * smile, hr * 0.24 * smile, hr * 0.24 * smile, '#5d2a35');
      // Tongue flick
      const flick = scene.time % 3.7;
      if (snake.expression === 'happy' && flick < 0.32) {
        const ext = Math.sin((flick / 0.32) * Math.PI) * hr * 0.55;
        head('cylinder', hr * 1.18 + ext / 2, -hr * 0.50, hr * 0.22, 0, 0, Math.PI / 2,
          hr * 0.045, ext + hr * 0.1, hr * 0.045, '#ff5d7e');
        for (const s of [-1, 1]) {
          head('cylinder', hr * 1.18 + ext + hr * 0.08, -hr * 0.50 + s * hr * 0.06, hr * 0.22,
            0, 0, Math.PI / 2 + s * 0.55, hr * 0.03, hr * 0.18, hr * 0.03, '#ff5d7e');
        }
      }
    }
    // Eyes (bulge with mass, blink, dizzy X, brows)
    const bulge = 1 + Math.min(0.45, (snake.massFactor - 1) * 0.09) +
      (snake.expression === 'desperate' ? 0.18 : 0);
    const blinkPhase = scene.time % 3.4;
    const blink = blinkPhase < 0.13 ? Math.sin((blinkPhase / 0.13) * Math.PI) : 0;
    const lid = snake.expression === 'stuffed' ? 0.45 : blink;
    const eyeDefs = [
      { x: hr * 0.16, y: hr * 0.44, z: hr * 0.72, s: 1 },
      { x: hr * 0.68, y: hr * 0.38, z: hr * 0.62, s: 0.84 },
    ];
    for (const e of eyeDefs) {
      const er = hr * 0.35 * e.s * bulge;
      const squashY = 1 - lid * 0.82;
      head('sphere', e.x, e.y, e.z, 0, 0, 0, er, er * squashY, er * 0.82, '#ffffff',
        { spec: 0.9, shininess: 60 });
      if (snake.expression === 'dizzy') {
        for (const s of [-1, 1]) {
          head('box', e.x, e.y, e.z + er * 0.80, 0, 0, s * Math.PI / 4,
            er * 1.15, er * 0.20, er * 0.12, '#1d2430');
        }
      } else if (lid < 0.75) {
        const lookY = Math.max(-1, Math.min(1, -snake.vy / 520)) * er * 0.30;
        head('sphere', e.x + er * 0.30, e.y + lookY, e.z + er * 0.62, 0, 0, 0,
          er * 0.52, er * 0.52 * squashY, er * 0.40, '#241a12', { spec: 1, shininess: 70 });
        head('sphereLow', e.x + er * 0.48, e.y + lookY + er * 0.24, e.z + er * 0.94, 0, 0, 0,
          er * 0.17, er * 0.17, er * 0.10, '#ffffff', { emissive: 0.9 });
      }
      // Brow
      const browTilt = snake.expression === 'desperate' ? 0.55
        : snake.expression === 'dizzy' ? -0.35 : 0.12;
      head('box', e.x, e.y + er * 1.30, e.z + er * 0.42, 0, 0, browTilt,
        er * 1.5, er * 0.24, er * 0.20, '#28402c');
    }
    // Accessories
    const kind = c.accessory;
    if (kind === 'santa' || kind === 'scarf') {
      const lag = snake.hatLag;
      head('torus', -hr * 0.16, hr * 0.86, 0, Math.PI / 2 - 0.22, 0, 0,
        hr * 0.88, hr * 0.88, hr * 0.88, '#ffffff', { spec: 0.25 });
      head('cone', -hr * 0.10 + lag * hr * 0.3, hr * 1.42, 0, 0, 0, -0.42 + lag * 0.55,
        hr * 0.82, hr * 1.25, hr * 0.82, '#d62828', { spec: 0.4 });
      const tipX = hr * (0.52 + lag * 0.85), tipY = hr * (1.86 - Math.abs(lag) * 0.35);
      head('sphere', tipX, tipY, 0, 0, 0, 0, hr * 0.30, hr * 0.30, hr * 0.30, '#ffffff');
      if (kind === 'scarf') {
        head('torus', -hr * 0.55, -hr * 0.72, 0, Math.PI / 2.3, 0.3, 0,
          hr * 0.78, hr * 0.78, hr * 0.78, '#ffb703');
      }
    } else if (kind === 'earmuffs') {
      head('torus', 0, hr * 0.22, 0, 0, 0.25, 0, hr * 1.06, hr * 1.06, hr * 1.06, '#4361ee');
      for (const s of [-1, 1]) {
        head('sphere', s * hr * 0.92, hr * 0.05, s > 0 ? hr * 0.34 : -hr * 0.2, 0, 0, 0,
          hr * 0.40, hr * 0.44, hr * 0.30, '#f77f00', { spec: 0.35 });
      }
    } else if (kind === 'crown') {
      const lag = snake.hatLag;
      head('cylinder', -hr * 0.05, hr * 1.02, 0, 0, 0, -0.10 + lag * 0.2,
        hr * 0.72, hr * 0.52, hr * 0.72, '#ffd60a', { spec: 0.95, shininess: 55, emissive: 0.18 });
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.4;
        head('cone', -hr * 0.05 + Math.cos(a) * hr * 0.62, hr * 1.48, Math.sin(a) * hr * 0.62,
          0, 0, -0.10 + lag * 0.2, hr * 0.17, hr * 0.46, hr * 0.17, '#ffe95e',
          { spec: 0.95, shininess: 55, emissive: 0.22 });
      }
      const gems = ['#ef476f', '#4cc9f0', '#80ed99'];
      gems.forEach((g, i) => {
        const a = 0.7 + i * 0.75;
        head('sphereLow', -hr * 0.05 + Math.cos(a) * hr * 0.70, hr * 1.02, Math.sin(a) * hr * 0.70 + hr * 0.18,
          0, 0, 0, hr * 0.13, hr * 0.13, hr * 0.13, g, { emissive: 0.5, spec: 1 });
      });
      const tw = 0.5 + 0.5 * Math.sin(scene.time * 5.2);
      head('star', hr * 0.62, hr * 1.62, hr * 0.3, 0, scene.time * 2, 0,
        hr * (0.12 + tw * 0.10), hr * (0.12 + tw * 0.10), hr * 0.12, '#fffbe8', { emissive: 1 });
    }
  }

  _drawParticles(scene, Y) {
    const list = [];
    for (const p of scene.particles.pool) {
      if (!p.alive) continue;
      const k = p.life / p.ttl;
      const c = parseCssColor(p.color);
      const z = Math.sin(p.rot * 3.1) * 26;
      const size = p.shape === 'streak' ? 5 : Math.max(3, p.size * 2.1);
      list.push([p.x, Y(p.y), z,
        [c[0], c[1], c[2], (p.shape === 'puff' ? (1 - k) * 0.5 : 1 - k * k) * (c[3] ?? 1)],
        size]);
    }
    if (list.length) this._points(list, m4Identity(), { alpha: 1 });
  }

  _drawSnow(scene, W, groundY) {
    const dt = scene.state === 'paused' ? 0 : scene.dt;
    const total = this.snowFlakes.length;
    const count = Math.floor(total * (scene.quality < 0.55 ? 0.35 : scene.quality < 0.85 ? 0.65 : 1));
    const spanX = W + 420, spanY = groundY + 260;
    const wind = Math.sin(scene.time * 0.35) * 26;
    const list = [];
    for (let i = 0; i < count; i++) {
      const f = this.snowFlakes[i];
      f.y -= (f.v * dt) / spanY;
      f.x -= ((scene.speed * 0.55 + wind) * dt) / spanX;
      if (f.y < 0) { f.y += 1; f.x = Math.random(); }
      if (f.x < 0) f.x += 1;
      const sway = Math.sin(scene.time * 1.6 + f.ph) * 12;
      list.push([-210 + f.x * spanX + sway, -30 + f.y * spanY, f.z,
        [1, 1, 1, 0.28 + (f.z + 560) / 560 * 0.30], f.size]);
    }
    if (list.length) this._points(list, m4Identity(), { alpha: 0.80 });
  }
}
