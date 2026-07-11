import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

/**
 * @file insight-flow-scene.ts
 *
 * The imperative Three.js engine behind the Insight Flow sequence. It is kept
 * completely free of React so the pinned GSAP ScrollTrigger can drive it with
 * frame-perfect precision through a single scalar — `setProgress(0..1)` — with
 * zero React re-renders. Per the workspace WebGL-isolation rule, every `three`
 * import lives in this module; the React layer only ever touches the tiny
 * public surface: {@link InsightFlowScene.setProgress},
 * {@link InsightFlowScene.setPointer}, {@link InsightFlowScene.resize},
 * {@link InsightFlowScene.dispose}.
 *
 * @sequence
 *   Ingest   → hundreds of geometric fragments spiral into a tightening vortex.
 *   Analyze  → a cylindrical Xai machine rises; the vortex funnels into its
 *              intake; internal rings spin and the core glow intensifies.
 *   Generate → a rolling cyan particle sea rises in the lower frame and the
 *              module dissolves into it, as the React layer floats the DOM
 *              dashboard up over the surface.
 */

// ─── Tunables ─────────────────────────────────────────────────────────────────

const FRAGMENT_COUNT = 1000;
/** Hard cap on device pixel ratio — bloom is fill-rate bound; 1.5 is plenty. */
const MAX_DPR = 1.5;

/** Icy particle palette — cold deep blue, digital cyan, hot near-white core. */
const COL_DEEP = new THREE.Color('#0b2a44'); // scattered / cold
const COL_ACCENT = new THREE.Color('#38bdf8'); // digital cyan
const COL_LIGHT = new THREE.Color('#a5f3ff'); // hot core

/**
 * Flow-wave sea (Generate finale). A rolling `THREE.Points` surface — ported
 * from the standalone {@link '@/components/webgl/flow-wave/flow-wave-background'}
 * but **recoloured to this section's cyan/blue palette** and folded into this
 * single engine (a second full-screen WebGL context would saturate integrated
 * GPUs, and two opaque canvases could not composite). The dashboard DOM floats
 * over it in the lower frame; the machine dissolves as the sea rises.
 */
const WAVE_SPHERE_SEGMENTS = 160; // sphere widthSegments (reshaped into a sheet)
const WAVE_SPHERE_RINGS = 420; // sphere heightSegments

// ─── Small helpers ────────────────────────────────────────────────────────────

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Normalised, clamped sub-range of a master progress value. */
const seg = (p: number, a: number, b: number): number => clamp01((p - a) / (b - a));
/** Smoothstep easing. */
const smooth = (t: number): number => t * t * (3 - 2 * t);

// ─── Fragment field shaders ───────────────────────────────────────────────────

const FRAG_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uMix;          // scatter -> vortex   [0..1]
  uniform float uSpin;         // vortex angular speed
  uniform float uRadiusTop;    // vortex mouth radius
  uniform float uRadiusBot;    // vortex throat radius
  uniform float uHeight;       // vortex vertical extent
  uniform float uBaseY;        // vortex throat world-Y (== machine intake)
  uniform float uAbsorb;       // throat suck-in + fade  [0..1]
  uniform float uFieldFade;    // global field opacity   [0..1]
  uniform float uSize;

  attribute vec3  aScatter;    // idle drift home
  attribute vec4  aHelix;      // x: angle offset  y: height norm  z: radius jitter  w: seed
  attribute float aType;       // 0 dot · 1 square · 2 cross · 3 dash
  attribute float aSizeMul;

  varying float vType;
  varying float vAlpha;
  varying float vHeat;

  void main() {
    float seed = aHelix.w;

    // Staggered ingestion: high-seed fragments are pulled in slightly later,
    // so the field appears to *accelerate* into the funnel rather than snap.
    float local = clamp(uMix * 1.55 - seed * 0.55, 0.0, 1.0);
    float e = local * local * (3.0 - 2.0 * local);

    // Idle drift (latent energy) while still scattered.
    vec3 idle = aScatter;
    idle.x += sin(uTime * 0.5 + seed * 40.0) * 0.35;
    idle.y += cos(uTime * 0.4 + seed * 27.0) * 0.35;
    idle.z += sin(uTime * 0.45 + seed * 12.0) * 0.35;

    // Helical vortex target. Radius tapers from mouth (top) to throat (bottom);
    // uAbsorb both narrows the throat further and drags the lowest turns down
    // into the intake.
    float h = aHelix.y;
    float radius = mix(uRadiusBot, uRadiusTop, h) * (0.55 + 0.45 * aHelix.z);
    radius *= (1.0 - uAbsorb * (1.0 - h) * 0.8);
    float ang = aHelix.x + h * 18.0 + uTime * uSpin * (0.7 + 0.5 * seed);
    float y = uBaseY + h * uHeight - uAbsorb * (1.0 - h) * 1.5;
    vec3 vortex = vec3(cos(ang) * radius, y, sin(ang) * radius);

    vec3 pos = mix(idle, vortex, e);

    // Heat rises toward the throat and with ingestion progress.
    vHeat = e * (0.35 + 0.65 * (1.0 - h));
    vType = aType;

    float absorbFade = 1.0 - uAbsorb * smoothstep(0.0, 0.28, 1.0 - h);
    vAlpha = mix(0.28, 1.0, e) * absorbFade * uFieldFade;

    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    gl_PointSize = uSize * aSizeMul * (150.0 / -mv.z);
    gl_PointSize = clamp(gl_PointSize, 1.5, 26.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAG_FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uColDeep;
  uniform vec3 uColAccent;
  uniform vec3 uColLight;

  varying float vType;
  varying float vAlpha;
  varying float vHeat;

  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float a;

    if (vType < 0.5) {                     // soft dot
      a = smoothstep(0.5, 0.02, length(c));
    } else if (vType < 1.5) {              // hollow square
      float m = max(abs(c.x), abs(c.y));
      a = smoothstep(0.5, 0.44, m) - smoothstep(0.36, 0.28, m);
    } else if (vType < 2.5) {              // plus / cross
      float hbar = step(abs(c.y), 0.09) * step(abs(c.x), 0.46);
      float vbar = step(abs(c.x), 0.09) * step(abs(c.y), 0.46);
      a = clamp(hbar + vbar, 0.0, 1.0);
    } else {                               // short dash (line segment)
      a = step(abs(c.y), 0.07) * step(abs(c.x), 0.47);
    }

    if (a <= 0.001) discard;

    vec3 col = mix(uColDeep, uColAccent, clamp(vHeat * 1.6, 0.0, 1.0));
    col = mix(col, uColLight, smoothstep(0.6, 1.0, vHeat));
    gl_FragColor = vec4(col, a * vAlpha);
  }
`;

// ─── Grid backdrop shader (the "technical" environment) ───────────────────────

const GRID_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

const GRID_FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uBg;
  uniform vec3 uLine;
  uniform float uCells;
  varying vec2 vUv;
  void main() {
    // Crisp 1px lines regardless of distance via screen-space derivatives.
    vec2 g = abs(fract(vUv * uCells - 0.5) - 0.5) / fwidth(vUv * uCells);
    float line = 1.0 - min(min(g.x, g.y), 1.0);
    // Radial vignette darkening the corners; grid fades out toward the edges.
    float r = length(vUv - 0.5) * 1.35;
    float vig = smoothstep(1.0, 0.15, r);
    vec3 col = mix(uBg * 0.55, uBg, vig);
    col += uLine * line * 0.06 * smoothstep(1.05, 0.3, r);
    gl_FragColor = vec4(col, 1.0);
  }
`;

// ─── Flow-wave sea shaders (ported + recoloured from FlowWaveBackground) ──────

/** 3D Simplex noise, injected into the wave vertex shader (Ashima / Gustavson). */
const SNOISE = /* glsl */ `
vec4 permute(vec4 x){return mod(((x*34.0)+1.0)*x, 289.0);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159 - 0.85373472095314 * r;}
float snoise(vec3 v){
  const vec2 C = vec2(1.0/6.0, 1.0/3.0); const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy)); vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz); vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy); vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + 1.0 * C.xxx; vec3 x2 = x0 - i2 + 2.0 * C.xxx; vec3 x3 = x0 - 1.0 + 3.0 * C.xxx;
  i = mod(i, 289.0);
  vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 1.0/7.0; vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z *ns.z);
  vec4 x_ = floor(j * ns.z); vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ *ns.x + ns.yyyy; vec4 y = y_ *ns.x + ns.yyyy; vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy); vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0)*2.0 + 1.0; vec4 s1 = floor(b1)*2.0 + 1.0; vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw*sh.xxyy; vec4 a1 = b1.xzyw + s1.xzyw*sh.zzww;
  vec3 p0 = vec3(a0.xy,h.x); vec3 p1 = vec3(a0.zw,h.y); vec3 p2 = vec3(a1.xy,h.z); vec3 p3 = vec3(a1.zw,h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0,p0), dot(p1,p1), dot(p2, p2), dot(p3,p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.5 - vec4(dot(x0,x0), dot(x1,x1), dot(x2,x2), dot(x3,x3)), 0.0); m = m * m;
  return 42.0 * dot(m*m, vec4(dot(p0,x0), dot(p1,x1), dot(p2,x2), dot(p3,x3)));
}
`;

const WAVE_VERT = /* glsl */ `
  uniform float uTime; uniform float uStream; uniform float uSize;
  uniform float uWaveHeight; uniform float uFlow; uniform float uScale;
  uniform vec3 uColLow; uniform vec3 uColHigh;
  uniform vec3 uCursor; uniform float uRepelRadius; uniform float uRepelStrength; uniform float uActivity;
  varying vec3 vColor;
  ${SNOISE}
  void main() {
    // Sphere verts are remapped into a wide, shallow x·z sheet; two octaves of
    // Simplex noise raise rolling hills in y. uStream slides the sampled field
    // toward the camera so the sea appears to flow forward under the dashboard.
    vec3 wp = vec3(position.x * 13.0, 0.0, position.z * 25.0);
    wp.x += position.y * 6.0;
    float zc = wp.z + uStream;
    float wn = snoise(vec3(wp.x * 0.08, zc * 0.08, uTime * 0.15 * uFlow)) * 2.0;
    wn += snoise(vec3(wp.x * 0.16, zc * 0.16, uTime * 0.3 * uFlow)) * 0.8;
    wp.y += wn * uWaveHeight;

    vec4 modelPosition = modelMatrix * vec4(wp * uScale, 1.0);

    // Cursor parts the surface: nearby verts are pushed radially away from the
    // pointer's projected world position, scaled by recent pointer activity.
    vec3 toP = modelPosition.xyz - uCursor;
    float cd = length(toP);
    float fall = smoothstep(uRepelRadius, 0.0, cd);
    modelPosition.xyz += normalize(toP + vec3(0.0001)) * fall * uRepelStrength * uActivity;

    vec4 mvPosition = viewMatrix * modelPosition;

    float colMix = smoothstep(-3.0, 3.0, position.y + position.x * 0.5);
    vColor = mix(uColLow, uColHigh, clamp(colMix, 0.0, 1.0));

    gl_PointSize = uSize * (10.0 / -mvPosition.z);
    gl_PointSize = max(gl_PointSize, 1.5);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const WAVE_FRAG = /* glsl */ `
  precision highp float;
  uniform float uOpacity; uniform float uBrightness; uniform float uAppear;
  varying vec3 vColor;
  void main() {
    vec2 xy = gl_PointCoord - 0.5;
    float ll = length(xy);
    if (ll > 0.5) discard;
    float a = smoothstep(0.5, 0.1, ll);
    gl_FragColor = vec4(vColor * uBrightness, a * uOpacity * uAppear);
  }
`;

// ─── Types ────────────────────────────────────────────────────────────────────

interface MachineParts {
  group: THREE.Group;
  /** The two side arcs, held in their own sub-group so they can rotate slowly
   *  and independently of the module's scroll-driven spin. */
  arcsGroup: THREE.Group;
  /** Pulsing internal energy column (aliased as `core` for the shared glow ramp). */
  core: THREE.Mesh;
  coreLight: THREE.PointLight;
  logoMat: THREE.MeshBasicMaterial;
  /** Emissive materials whose intensity ramps with the analyze phase. */
  trimMats: THREE.MeshStandardMaterial[];
  hitMeshes: THREE.Object3D[];
  /** Opaque/tinted body materials + their base opacity, faded out together as
   *  the flow-wave sea takes over the finale. */
  bodyFades: { mat: THREE.Material; base: number }[];
}

// ─── Engine ───────────────────────────────────────────────────────────────────

/**
 * Self-contained render engine. Instantiate with a mounted `<canvas>`, call
 * {@link start}, then feed it scroll via {@link setProgress} and cursor via
 * {@link setPointer}. Everything animates off those two inputs plus an internal
 * clock (for ambient rotation / pulses that must live even when scroll is idle).
 */
export class InsightFlowScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private readonly clock = new THREE.Clock();

  private readonly fragMat: THREE.ShaderMaterial;
  private readonly machine: MachineParts;
  private readonly flowMat: THREE.ShaderMaterial;
  private readonly raycaster = new THREE.Raycaster();

  /** Ever-advancing scroll of the wave field (forward flow), ticked in frame(). */
  private flowStream = 0;
  /** Previous frame's elapsed time, for a spike-clamped per-frame delta. */
  private lastFrameT = 0;
  /** 1 → machine fully present, 0 → fully dissolved into the sea (drives fades). */
  private machineFade = 1;
  /** Sea reveal gate from setProgress; gates the pointer-repel effect below. */
  private waveAppear = 0;
  /** Damped pointer-activity ramp (1 while recently moved, decays when idle). */
  private pointerActivity = 0;
  private lastPointerMoveT = 0;
  private readonly seaPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 9); // world y = -9
  private readonly seaTarget = new THREE.Vector3();

  private progress = 0;
  private pointer = { x: 0, y: 0 }; // NDC-ish [-1..1]
  private hover = 0;
  private raf = 0;
  private disposed = false;
  private active = true;
  private inView = true;

  constructor(canvas: HTMLCanvasElement) {
    // ── Renderer ──────────────────────────────────────────────────────────
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_DPR));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.setClearColor(0x050913, 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    // Deep blue-black environment. The grid backdrop lives *in* the 3D scene
    // (see buildGrid) rather than in the DOM, because the bloom composer writes
    // an opaque frame — a DOM grid behind the canvas would be hidden.
    this.scene.background = new THREE.Color(0x050913);
    this.scene.fog = new THREE.FogExp2(0x050913, 0.01);

    // ── Camera ────────────────────────────────────────────────────────────
    this.camera = new THREE.PerspectiveCamera(
      42,
      window.innerWidth / window.innerHeight,
      0.1,
      200,
    );
    this.camera.position.set(0, 4, 26);
    this.updateFrameFactor();

    // ── Lighting ──────────────────────────────────────────────────────────
    // Three-point-ish rig tuned to make the matte-white module read as a
    // premium, well-modelled product: a bright key for the front gradient, a
    // cool fill to lift the shadow side, and a back rim for a crisp edge.
    this.scene.add(new THREE.AmbientLight(0x3a4658, 0.55));
    const key = new THREE.DirectionalLight(0xffffff, 1.15);
    key.position.set(6, 10, 10);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xbcd8ff, 0.5);
    fill.position.set(-7, 3, 6);
    this.scene.add(fill);
    const rim = new THREE.DirectionalLight(0xa5d8ff, 0.85);
    rim.position.set(-4, 7, -8);
    this.scene.add(rim);

    // ── Build content ─────────────────────────────────────────────────────
    this.buildGrid();
    this.fragMat = this.buildFragments();
    this.machine = this.buildMachine();
    this.flowMat = this.buildFlowWave();

    // ── Postprocessing (bloom makes the additive field + emissive core sing) ─
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.5, // strength
      0.5, // radius
      0.42, // threshold — high enough that the lit white body doesn't bloom,
      //        while the hot particle cores + thread still do
    );
    this.composer.addPass(this.bloom);
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_DPR));
    this.composer.setSize(window.innerWidth, window.innerHeight);

    this.setProgress(0);
  }

  // ── Grid backdrop ──────────────────────────────────────────────────────────

  /**
   * The deep blue-black technical grid that fills the environment behind the
   * scene. Parented to the camera (drawn first, depth-test off) so it always
   * fills the frame like a screen-fixed backdrop — echoing the Hero's DOM grid,
   * but rendered *inside* the (opaque) WebGL frame where it can't be hidden.
   */
  private buildGrid(): void {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uBg: { value: new THREE.Color(0x050913) },
        uLine: { value: new THREE.Color(0x9cc2f0) },
        uCells: { value: 34 },
      },
      vertexShader: GRID_VERT,
      fragmentShader: GRID_FRAG,
      depthWrite: false,
      depthTest: false,
      fog: false,
    });
    const grid = new THREE.Mesh(new THREE.PlaneGeometry(52, 52), mat);
    grid.position.set(0, 0, -45);
    grid.renderOrder = -1;
    this.camera.add(grid);
    this.scene.add(this.camera);
  }

  // ── Fragment field ───────────────────────────────────────────────────────

  private buildFragments(): THREE.ShaderMaterial {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(FRAGMENT_COUNT * 3);
    const scatter = new Float32Array(FRAGMENT_COUNT * 3);
    const helix = new Float32Array(FRAGMENT_COUNT * 4);
    const type = new Float32Array(FRAGMENT_COUNT);
    const sizeMul = new Float32Array(FRAGMENT_COUNT);

    for (let i = 0; i < FRAGMENT_COUNT; i++) {
      const sx = (Math.random() * 2 - 1) * 15;
      const sy = (Math.random() * 2 - 1) * 9 + 3;
      const sz = (Math.random() * 2 - 1) * 8 - 1;
      positions[i * 3] = sx;
      positions[i * 3 + 1] = sy;
      positions[i * 3 + 2] = sz;
      scatter[i * 3] = sx;
      scatter[i * 3 + 1] = sy;
      scatter[i * 3 + 2] = sz;

      helix[i * 4] = Math.random() * Math.PI * 2; // angle offset
      helix[i * 4 + 1] = Math.pow(Math.random(), 0.85); // height norm (denser low)
      helix[i * 4 + 2] = Math.random(); // radius jitter
      helix[i * 4 + 3] = Math.random(); // seed

      // Weighted glyph mix: mostly dots, some squares/crosses/dashes.
      const r = Math.random();
      const t = r < 0.55 ? 0 : r < 0.72 ? 1 : r < 0.87 ? 2 : 3;
      type[i] = t;
      sizeMul[i] = t === 0 ? 0.6 + Math.random() * 0.7 : 0.9 + Math.random() * 0.9;
    }

    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aScatter', new THREE.BufferAttribute(scatter, 3));
    geo.setAttribute('aHelix', new THREE.BufferAttribute(helix, 4));
    geo.setAttribute('aType', new THREE.BufferAttribute(type, 1));
    geo.setAttribute('aSizeMul', new THREE.BufferAttribute(sizeMul, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uMix: { value: 0 },
        uSpin: { value: 0.4 },
        uRadiusTop: { value: 7 },
        uRadiusBot: { value: 1.1 },
        uHeight: { value: 11 },
        uBaseY: { value: 0.5 },
        uAbsorb: { value: 0 },
        uFieldFade: { value: 1 },
        uSize: { value: 1.15 },
        uColDeep: { value: COL_DEEP },
        uColAccent: { value: COL_ACCENT },
        uColLight: { value: COL_LIGHT },
      },
      vertexShader: FRAG_VERT,
      fragmentShader: FRAG_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    this.scene.add(points);
    return mat;
  }

  // ── Flow-wave sea ──────────────────────────────────────────────────────────

  /**
   * The rolling particle sea the dashboard floats on in the Generate finale.
   * A single reshaped `THREE.Points` sheet (see {@link WAVE_VERT}) laid flat and
   * low in the frame (world-Y ≈ -9), receding from just under the camera toward
   * a horizon behind the module. Hidden (uAppear 0) until scroll drives it up in
   * {@link setProgress}; its forward flow + swell animate off the clock in
   * {@link frame} so the surface stays alive while the reader rests at the end.
   */
  private buildFlowWave(): THREE.ShaderMaterial {
    const geo = new THREE.SphereGeometry(4.2, WAVE_SPHERE_SEGMENTS, WAVE_SPHERE_RINGS);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uStream: { value: 0 },
        uAppear: { value: 0 }, // finale reveal gate [0..1]
        uColLow: { value: COL_DEEP.clone() }, // deep blue troughs
        uColHigh: { value: COL_ACCENT.clone() }, // digital-cyan crests
        uOpacity: { value: 0.5 },
        uSize: { value: 5.5 },
        uBrightness: { value: 0.1 },
        uWaveHeight: { value: 3.0 },
        uFlow: { value: 1.0 },
        uScale: { value: 0.42 }, // shrinks the sheet to a framed sea
        uCursor: { value: new THREE.Vector3(0, -9999, 0) }, // parked off-surface until active
        uRepelRadius: { value: 7.0 },
        uRepelStrength: { value: 0.9 },
        uActivity: { value: 0 },
      },
      vertexShader: WAVE_VERT,
      fragmentShader: WAVE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const sea = new THREE.Points(geo, mat);
    sea.frustumCulled = false;
    sea.position.set(0, -9, 0); // low in the frame, below the dashboard
    this.scene.add(sea);
    return mat;
  }

  // ── Machine ──────────────────────────────────────────────────────────────

  /**
   * The Xai Pipeline processor: a vertically-oriented **hexagonal prism**
   * (~1.5:1 height-to-width) built from a brushed-titanium frame around a
   * frosted-glass chamber. Local origin sits at the top intake plane (world-Y
   * 0 when risen); the body hangs down to the bottom outlet.
   *
   * @composition
   *   • hex glass chamber — faint cyan tint, softly glowing edges;
   *   • titanium frame — top/bottom caps + six corner struts;
   *   • intake aperture (top, aligned to the vortex) + outlet (bottom, aligned
   *     to the thread + dashboard);
   *   • a luminous vertical energy column inside, pulsing ~1 cycle / 3 s;
   *   • the "Xai / PIPELINE" wordmark etched inside the glass, blue-white bloom;
   *   • two independent side arcs that rotate slowly to suggest an active field.
   *
   * @glass Real `transmission` glass triggered heavy transmission passes that
   * wedged the target's integrated GPU earlier in this project, so the chamber
   * is a cheap *faked* frosted glass (low-opacity tinted `MeshStandardMaterial`
   * + additive edge glow + the visible internal column) — visually equivalent
   * here because the chamber's job is to reveal the internal energy, not to
   * refract a busy background.
   */
  private buildMachine(): MachineParts {
    const group = new THREE.Group();
    group.position.y = -22; // parked below the viewport until it rises

    // Hexagonal prism proportions: across-flats ≈ R·√3 ≈ 4.07, height 6.0 → ~1.5:1.
    const R = 2.35; // hex vertex radius
    const H = 6.0; // body height
    const HEX = Math.PI / 6; // rotate so a flat face points at the camera (+Z)
    const bodyCenterY = -H / 2;

    // ── Materials ──────────────────────────────────────────────────────────
    const titanium = new THREE.MeshStandardMaterial({
      color: 0xeef2f7, // premium matte-white/silver for high visibility
      metalness: 0.5, // lower metalness for a matte finish that catches diffuse light
      roughness: 0.91,
      // Transparent (still depth-writing at full opacity, so it looks identical
      // during the sequence) purely so the finale can dissolve the body to 0.
      transparent: true,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x8fd4f2, // faint cyan tint
      transparent: true,
      opacity: 0.16,
      roughness: 0.3,
      metalness: 0,
      emissive: new THREE.Color('#0c3a52'),
      emissiveIntensity: 0.3,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const edgeMat = new THREE.LineBasicMaterial({
      color: 0x6fd8ff,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    // Emissive materials the analyze-phase ramp breathes (glass tint + edges are
    // typed as Standard; the line material is handled separately in frame()).
    const trimMats: THREE.MeshStandardMaterial[] = [glassMat];

    // ── Frosted-glass chamber + glowing edges ───────────────────────────────
    const glassGeo = new THREE.CylinderGeometry(R, R, H * 0.95, 6, 1, true);
    const glass = new THREE.Mesh(glassGeo, glassMat);
    glass.rotation.y = HEX;
    glass.position.y = bodyCenterY;
    group.add(glass);

    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(glassGeo), edgeMat);
    edges.rotation.y = HEX;
    edges.position.y = bodyCenterY;
    group.add(edges);

    // ── Titanium frame: caps + six corner struts ────────────────────────────
    const capTop = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.08, R * 1.05, 0.5, 6), titanium);
    capTop.rotation.y = HEX;
    capTop.position.y = -0.1;
    group.add(capTop);

    const capBottom = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.02, R * 1.08, 0.5, 6), titanium);
    capBottom.rotation.y = HEX;
    capBottom.position.y = -H + 0.1;
    group.add(capBottom);

    // for (let i = 0; i < 6; i++) {
    //   if (i === 0 || i === 5) continue;
    //   const a = HEX + (i / 6) * Math.PI * 2;
    //   const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, H, 10), titanium);
    //   strut.position.set(Math.sin(a) * R, bodyCenterY, Math.cos(a) * R);
    //   group.add(strut);
    // }

    // ── Intake aperture (top, aligned to vortex) + outlet (bottom) ──────────
    const intake = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.12, 14, 40), titanium);
    intake.rotation.x = Math.PI / 2;
    intake.position.y = 0.14;
    group.add(intake);

    const outlet = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.09, 14, 36), titanium);
    outlet.rotation.x = Math.PI / 2;
    outlet.position.y = -H - 0.14;
    group.add(outlet);

    // ── Internal energy column (intake → outlet), pulsing (see frame) ───────
    // Thin and cyan (not near-white) so it reads as a soft internal current
    // behind the wordmark rather than a blown-out white bar.
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, H * 0.9, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#5ec8f5'),
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    core.position.y = bodyCenterY;
    group.add(core);

    // Cyan emissive fill from the core — one of the three key lights.
    const coreLight = new THREE.PointLight(0x38bdf8, 0.0, 10);
    coreLight.position.y = bodyCenterY;
    group.add(coreLight);

    // Local highlight lights to make the metallic frame and arcs stand out beautifully
    const localKeyLight = new THREE.PointLight(0xffffff, 5.0, 10);
    localKeyLight.position.set(4, bodyCenterY + 1.5, 5);
    group.add(localKeyLight);

    const localFillLight = new THREE.PointLight(0xbcd8ff, 5.0, 10);
    localFillLight.position.set(-4, bodyCenterY - 1.5, 4);
    group.add(localFillLight);

    const localRimLight = new THREE.PointLight(0xa5d8ff, 5.0, 10);
    localRimLight.position.set(-2, bodyCenterY + 1, -5);
    group.add(localRimLight);

    // ── "Xai / PIPELINE" wordmark, etched inside the glass (blue-white bloom) ─
    const logoMat = this.buildLogoMaterial();
    const logo = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), logoMat);
    logo.position.set(0, bodyCenterY, R * 0.42); // inside the chamber, toward the front
    group.add(logo);

    // ── Two independent side arcs (slow-rotating "active field") ────────────
    const arcsGroup = new THREE.Group();
    arcsGroup.position.y = bodyCenterY;
    const arcMat = new THREE.MeshStandardMaterial({
      color: 0xbac4ff, // matte silver to stand out against dark background
      metalness: 0.0,
      roughness: 0.8,
    });
    for (const side of [-1, 1] as const) {
      const arc = new THREE.Mesh(new THREE.TorusGeometry(R + 1.0, 0.07, 8, 60, 2.1), arcMat);
      // Rotate each partial torus so it forms a vertical bracket bulging outward.
      arc.rotation.z = side === -1 ? Math.PI - 1.05 : -1.05;
      arcsGroup.add(arc);
    }
    // group.add(arcsGroup);

    this.scene.add(group);

    return {
      group,
      arcsGroup,
      core,
      coreLight,
      logoMat,
      trimMats,
      hitMeshes: [glass, capTop, capBottom],
      bodyFades: [
        { mat: titanium, base: 1.0 },
        { mat: glassMat, base: 0.16 },
        { mat: edgeMat, base: 0.5 },
      ],
    };
  }

  private buildLogoMaterial(): THREE.MeshBasicMaterial {
    const W = 1024;
    const H = 512;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, W, H);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Blue-white wordmark that reads as etched inside the glass and blooms.
      ctx.fillStyle = '#93c5fd'; // sky blue, less bright than #eaf6ff
      ctx.shadowColor = 'rgba(120,200,255,0.4)'; // lower shadow opacity
      ctx.shadowBlur = 30; // lower blur
      ctx.font = '700 320px Inter, system-ui, sans-serif';
      ctx.fillText('Xai', W / 2, 230);

      // "PIPELINE", manually letter-spaced and centered (avoids relying on
      // the newer, not-yet-universally-typed `letterSpacing` canvas API).
      ctx.shadowBlur = 16; // lower blur
      ctx.font = '600 82px Inter, system-ui, sans-serif';
      ctx.fillStyle = '#60a5fa'; // dimmer blue than #bfe4ff
      const label = 'PIPELINE';
      const spacing = 26;
      let totalWidth = 0;
      for (const ch of label) totalWidth += ctx.measureText(ch).width + spacing;
      totalWidth -= spacing;
      ctx.textAlign = 'left';
      let cx = W / 2 - totalWidth / 2;
      const labelY = 430;
      for (const ch of label) {
        ctx.fillText(ch, cx, labelY);
        cx += ctx.measureText(ch).width + spacing;
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    // Additive so the wordmark reads as light etched *inside* the glass, glowing
    // out through the chamber rather than printed on a surface.
    return new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
  }

  // ── Public API ─────────────────────────────────────────────────────────────

  /** Feed normalised scroll progress [0..1]. Cheap; safe to call every frame. */
  setProgress(p: number): void {
    this.progress = clamp01(p);
    this.updateActive();
    const u = this.fragMat.uniforms;

    // ── Story sub-progresses (each a clamped, normalised slice of scroll) ──
    const sIngest = seg(p, 0.0, 0.3); //     scattered fragments spiral into the tornado
    const sTighten = seg(p, 0.08, 0.34); //  the vortex organises + tightens
    const sMachineIn = smooth(seg(p, 0.02, 0.3)); // module rises into receiving position
    const sFunnel = seg(p, 0.28, 0.46); //   the throat draws the field into the intake
    const sConsume = seg(p, 0.1, 0.5); //   …until the field is fully swallowed
    const sSpin = seg(p, 0.1, 0.66); //     a full 360° screen-space spin of the module
    const sAnalyze = seg(p, 0.3, 0.68); //   internal glow/activity through funnel + spin
    const sWaveIn = seg(p, 0.7, 0.9); //    the particle sea rises as the dashboard prints
    const sMachineFade = smooth(seg(p, 0.72, 0.88)); // module dissolves into the sea
    const machineFade = 1 - sMachineFade;
    this.machineFade = machineFade;

    // Fragments → vortex → funnel → consumed.
    u.uMix.value = sIngest;
    u.uSpin.value = lerp(0.3, 0.6, sTighten);
    u.uRadiusTop.value = lerp(7, 3.2, sTighten) * (1 - 0.55 * sFunnel);
    u.uRadiusBot.value = lerp(1.4, 0.3, Math.max(sTighten, sFunnel));
    u.uHeight.value = lerp(11, 3.6, sFunnel);
    u.uAbsorb.value = sFunnel;
    u.uFieldFade.value = 1 - sConsume;

    // The flow-wave sea reveals through the finale, its swell growing as it
    // rises (mirrors the standalone FlowWaveBackground's scroll-driven swell).
    this.waveAppear = sWaveIn;
    this.flowMat.uniforms.uAppear.value = sWaveIn;
    this.flowMat.uniforms.uWaveHeight.value = 3.0 * (1 + sWaveIn);

    // Module: rise into place to receive the data, hold as the dashboard prints,
    // then dissolve into the rising sea (opacity fade, not an exit).
    this.machine.group.position.y = lerp(-22, 0, sMachineIn);
    this.machine.group.visible = sMachineIn > 0.001 && machineFade > 0.001;
    for (const f of this.machine.bodyFades) {
      f.mat.opacity = f.base * machineFade;
    }

    // Half-turn (180°) screen-space spin: the module starts with its logo
    // facing away (rotation π) and sweeps a single half-rotation to bring the
    // "Xai" wordmark square to the camera (rotation 2π ≡ 0) as the spin ends.
    this.machineSpinY = Math.PI + smooth(sSpin) * Math.PI;

    // Analyze-phase internal life. The energy column's pulse + brightness are
    // driven entirely in frame() (so they animate even when scroll is idle);
    // here we only ramp the glass edge/tint emissive and reveal the wordmark.
    for (const m of this.machine.trimMats) {
      m.emissiveIntensity = lerp(0.35, 1.6, sAnalyze);
    }
    this.machine.logoMat.opacity =
      lerp(0, 0.8, sMachineIn) * lerp(0.6, 1, sAnalyze) * machineFade;

    // Camera: high & wide over the tornado, then settles at the module so its
    // 360° spin reads as a clean screen-space rotation, and holds there through
    // the hand-off (the module ascends out of a stationary frame).
    const settle = smooth(seg(p, 0.12, 0.48));
    let camBaseY = lerp(4.5, -0.6, settle);
    let camBaseZ = lerp(26, 18.5, settle); // keeps the tall hex prism fully in frame
    let lookY = lerp(5.5, -2.9, settle); // centred on the taller module

    // Finale dive: as the module dissolves, ease the camera down and back so
    // the wide, rolling sea reads clearly around/behind the rising dashboard.
    const seaDive = smooth(sWaveIn);
    camBaseY = lerp(camBaseY, -1.4, seaDive);
    camBaseZ = lerp(camBaseZ, 15.0, seaDive);
    lookY = lerp(lookY, -7.5, seaDive);

    this.camBaseY = camBaseY;
    this.camBaseZ = camBaseZ;
    this.lookY = lookY;
  }

  private camBaseY = 4.5;
  private camBaseZ = 26;
  private lookY = 5.5;
  private machineSpinY = 0;
  private cursorTiltY = 0;
  private cursorTiltX = 0;
  /** Aspect-aware camera pull-back so the wide module fits narrow viewports. */
  private frameFactor = 1;

  private updateFrameFactor(): void {
    const aspect = window.innerWidth / window.innerHeight;
    // Portrait / narrow viewports can't fit the ~6-unit-wide module at the
    // desktop distance, so ease the camera further back as aspect drops below 1.
    this.frameFactor = aspect >= 1 ? 1 : 1 + (1 - aspect) * 1.1;
  }

  /** Feed cursor position in NDC-ish space [-1..1] for parallax + hover. */
  setPointer(x: number, y: number): void {
    this.pointer.x = x;
    this.pointer.y = y;
    this.lastPointerMoveT = performance.now();
  }

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio, MAX_DPR);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.updateFrameFactor();
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
    this.bloom.setSize(w, h);
  }

  /**
   * Report whether the section is on-screen. The React layer drives this off an
   * `IntersectionObserver` so the (expensive) bloom pipeline never runs while
   * the section is off-screen — critical on integrated GPUs, where two live
   * full-screen WebGL contexts (Hero + Insight Flow) rendering at once will
   * saturate or crash the GPU process. The rAF keeps ticking cheaply; only the
   * heavy composite is skipped.
   */
  setInView(inView: boolean): void {
    this.inView = inView;
    this.updateActive();
  }

  /**
   * The scene draws whenever the section is on-screen. It keeps rendering
   * through the finale (no progress cutoff) because the dashboard floats on the
   * live flow-wave sea — freezing the last frame would stall the surface under
   * the reader. This is affordable: by the finale the fragment storm has been
   * consumed and the machine has dissolved, so the end frame (sea + bloom only)
   * is the *lightest* of the sequence, not the heaviest.
   */
  private updateActive(): void {
    this.active = this.inView;
  }

  start(): void {
    const loop = (): void => {
      if (this.disposed) return;
      this.raf = requestAnimationFrame(loop);
      if (this.active) this.frame();
    };
    loop();
  }

  private frame(): void {
    const t = this.clock.getElapsedTime();
    // Derive dt from elapsed time (getElapsedTime already consumes the clock's
    // delta, so a second getDelta() here would read ~0). Clamped against spikes.
    const dt = Math.min(0.05, t - this.lastFrameT);
    this.lastFrameT = t;
    this.fragMat.uniforms.uTime.value = t;

    // Flow-wave sea: keep the surface flowing forward + swelling off the clock,
    // so it stays alive while the reader rests on the finished dashboard.
    this.flowMat.uniforms.uTime.value = t;
    this.flowStream += dt * 8.0;
    this.flowMat.uniforms.uStream.value = this.flowStream;

    // Cursor parallax on the camera (position never re-renders React).
    const px = this.pointer.x;
    const py = this.pointer.y;

    // Sea repel: only worth raycasting once the sea has started revealing.
    // Damped idle decay (matches the standalone FlowWaveBackground) so the
    // parted surface settles back once the pointer stops moving.
    if (this.waveAppear > 0.001) {
      const idleS = (performance.now() - this.lastPointerMoveT) / 1000;
      const activityTarget = idleS < 3 ? 1 : 0;
      this.pointerActivity += (activityTarget - this.pointerActivity) * 0.06;

      this.raycaster.setFromCamera(new THREE.Vector2(px, py), this.camera);
      if (this.raycaster.ray.intersectPlane(this.seaPlane, this.seaTarget)) {
        (this.flowMat.uniforms.uCursor.value as THREE.Vector3).lerp(this.seaTarget, 0.15);
      }
      this.flowMat.uniforms.uActivity.value = this.pointerActivity * this.waveAppear;
    }
    this.camera.position.x += (px * 2.2 - this.camera.position.x) * 0.05;
    this.camera.position.y +=
      (this.camBaseY + py * 1.2 - this.camera.position.y) * 0.05;
    this.camera.position.z +=
      (this.camBaseZ * this.frameFactor - this.camera.position.z) * 0.05;
    this.camera.lookAt(px * 0.8, this.lookY, 0);

    // Machine ambient life: pulsing internal energy column, slowly rotating
    // side arcs, and a slight cursor-parallax tilt.
    if (this.machine.group.visible) {
      const analyze = seg(this.progress, 0.3, 0.68);
      const fade = this.machineFade; // dissolves the module into the sea at the end

      // Energy column: gentle pulse at ~1 cycle every 3 s (2π/3 rad/s).
      const colPulse = 0.5 + 0.5 * Math.sin(t * (Math.PI * 2) / 3);
      const colMat = this.machine.core.material as THREE.MeshBasicMaterial;
      colMat.opacity = lerp(0.18, 0.42, analyze) * (0.6 + 0.4 * colPulse) * fade;
      this.machine.core.scale.y = 1 + 0.03 * colPulse;
      this.machine.coreLight.intensity =
        lerp(0.3, 2.4, analyze) * (0.75 + 0.25 * colPulse) * fade;

      // Side arcs float independently: cancel the module's scroll spin and add a
      // very slow rotation of their own to suggest a live field.
      this.machine.arcsGroup.rotation.y = -this.machineSpinY + t * 0.12;

      // Scroll-driven 180° spin, plus a subtle cursor-parallax tilt layered on
      // top (kept small so the deliberate spin stays the dominant motion).
      this.cursorTiltY += (px * 0.16 - this.cursorTiltY) * 0.05;
      this.cursorTiltX += (-py * 0.06 - this.cursorTiltX) * 0.05;
      this.machine.group.rotation.y = this.machineSpinY + this.cursorTiltY * 0.5;
      this.machine.group.rotation.x = this.cursorTiltX;

      // Hover highlight via raycast against the machine body.
      this.raycaster.setFromCamera(new THREE.Vector2(px, py), this.camera);
      const hit = this.raycaster.intersectObjects(this.machine.hitMeshes, false);
      const target = hit.length > 0 ? 1 : 0;
      this.hover += (target - this.hover) * 0.08;
      const boost = 1 + this.hover * 0.6;
      for (const m of this.machine.trimMats) {
        m.emissiveIntensity = lerp(0.35, 1.9, analyze) * boost * fade;
      }
    }

    this.composer.render();
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.scene.traverse((obj) => {
      const mesh = obj as Partial<THREE.Mesh> & { material?: unknown };
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material;
      if (Array.isArray(mat)) {
        mat.forEach((m) => (m as THREE.Material).dispose());
      } else if (mat) {
        (mat as THREE.Material).dispose();
      }
    });
    this.composer.dispose();
    this.renderer.dispose();
  }
}
