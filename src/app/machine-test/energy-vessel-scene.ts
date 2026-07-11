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
 * public surface: {@link EnergyVesselScene.setProgress},
 * {@link EnergyVesselScene.setPointer}, {@link EnergyVesselScene.resize},
 * {@link EnergyVesselScene.dispose}.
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

// ─── Vessel Fresnel rim-glow shader ────────────────────────────────────────────

/**
 * A thin, slightly-larger duplicate shell rendered with this shader sits on
 * top of the solid volume and only lights up at grazing angles — the classic
 * cheap Fresnel trick — so the vessel's *edges* read brighter than its faces
 * ("energy vessel", not "glass object").
 */
const FRESNEL_VERT = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;
  void main() {
    vNormal = normalize(normalMatrix * normal);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vViewDir = normalize(-mvPosition.xyz);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const FRESNEL_FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uColor;
  uniform float uIntensity;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  void main() {
    float fresnel = pow(1.0 - max(dot(normalize(vNormal), normalize(vViewDir)), 0.0), 2.5);
    gl_FragColor = vec4(uColor * fresnel * uIntensity, fresnel);
  }
`;

// ─── Vessel base-dissolve particle shader ──────────────────────────────────────

/**
 * A small twinkling point cloud scattered around the column's base, tying it
 * directly to the fragment field above rather than letting it float as an
 * independent layer — the column visually terminates *into* particles rather
 * than a hard geometric edge.
 */
const BASE_PARTICLE_VERT = /* glsl */ `
  attribute float aSeed;
  uniform float uTime;
  varying float vTwinkle;
  void main() {
    vTwinkle = 0.5 + 0.5 * sin(uTime * 2.0 + aSeed * 10.0);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = (3.5 + vTwinkle * 2.5) * (120.0 / -mv.z);
    gl_PointSize = clamp(gl_PointSize, 1.0, 12.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const BASE_PARTICLE_FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uColor;
  varying float vTwinkle;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float a = smoothstep(0.5, 0.05, length(c));
    if (a <= 0.001) discard;
    gl_FragColor = vec4(uColor, a * (0.35 + 0.5 * vTwinkle));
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
export class EnergyVesselScene {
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
  /** Twinkling particles at the vessel's base — ties it to the fragment field. */
  private vesselBaseParticles: THREE.ShaderMaterial | null = null;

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
        uOpacity: { value: 0.3 },
        uSize: { value: 5.5 },
        uBrightness: { value: 0.55 },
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
   * The "energy vessel" variant: a tall, faceted, glowing column floating in
   * space — an abstract AI processing core, not a physical container.
   *
   * @revision-2 (material/geometry correction)
   * The first pass tapered to a point at both ends (a `LatheGeometry`
   * bipyramid) with a low-opacity shell and a bright additive wireframe on
   * top — at a glance that read as a hollow, unstyled "gemstone" wireframe
   * rather than a lit energy vessel. This revision:
   *   • swaps the tapered bipyramid for a flat-capped faceted **column**
   *     (`CylinderGeometry`, no point at either end) — an unambiguous vessel
   *     silhouette, not a gem;
   *   • replaces the low-opacity flat shell with a solid emissive/transmissive
   *     `MeshPhysicalMaterial` volume, so it reads as *lit from within*;
   *   • demotes the wireframe to a faint 18%-opacity overlay *on top of* that
   *     solid volume (a hint of circuitry, not the only visible geometry);
   *   • adds a dedicated additive Fresnel shell so the edges glow visibly
   *     brighter than the faces;
   *   • replaces the bottom tip-glow sprite with a small twinkling particle
   *     cluster at the base, tying the column directly into the fragment
   *     field above it rather than floating as an independent layer;
   *   • shortens/recenters the column to match the camera framing this
   *     project's `setProgress()` was originally tuned for, fixing the
   *     top-of-frame cropping.
   *
   * @drop-in-compatibility
   * `setProgress()`/`frame()` below are **shared, unedited**, across every
   * machine variant tried in this project — they only ever touch the generic
   * `MachineParts` surface (group transform, `core`/`coreLight` pulse,
   * `trimMats` emissive ramp, `hitMeshes` for hover, `bodyFades` for the
   * dissolve-into-sea finale). This design still has no side arcs and no
   * wordmark, so `arcsGroup`/`logoMat` remain inert, sceneless placeholders
   * that exist purely so those shared methods have something safe to touch.
   *
   * @performance
   * `MeshPhysicalMaterial`'s `transmission` triggers an extra transmission
   * render pass — there is exactly **one** transmissive object in this scene
   * (this shell), which keeps the cost bounded, unlike the multi-object
   * transmission setups that caused GPU trouble earlier in this project.
   */
  private buildMachine(): MachineParts {
    const group = new THREE.Group();
    group.position.y = -22; // parked below the viewport until it rises

    // Shorter and recentred to match this project's tuned camera path (the
    // earlier, taller vessel poked above the top of frame at several scroll
    // depths — this span mirrors the original hex-prism module's proven
    // framing almost exactly).
    const VESSEL_H = 5.6;
    const VESSEL_R = 1.45;
    const FACETS = 8; // octagonal column — visibly faceted, reads as a vessel
    const topY = -0.2;
    const bottomY = topY - VESSEL_H;
    const bodyCenterY = (topY + bottomY) / 2;

    // A flat-capped faceted column — NOT tapered to a point at either end,
    // so the silhouette reads as a vessel, not a gem/diamond.
    const shellGeo = new THREE.CylinderGeometry(VESSEL_R, VESSEL_R, VESSEL_H, FACETS);
    shellGeo.translate(0, bodyCenterY, 0);

    // ── Materials ──────────────────────────────────────────────────────────
    // Solid, glowing volume — replaces the earlier hollow/low-opacity shell.
    // `emissiveIntensity` is deliberately modest here: the shared analyze-phase
    // ramp in setProgress()/frame() drives it dynamically (0.35 → ~1.9), so
    // this is just its resting baseline, not the final look.
    const shellMat = new THREE.MeshPhysicalMaterial({
      color: 0x0a2a30,
      emissive: new THREE.Color('#4fd8e8'),
      emissiveIntensity: 0.6,
      transmission: 0.85,
      thickness: 1.5,
      roughness: 0.15,
      metalness: 0,
      transparent: true,
      opacity: 0.9,
      flatShading: true,
      side: THREE.DoubleSide,
    });
    // The analyze-phase glow ramp (see setProgress/frame) breathes this.
    const trimMats: THREE.MeshStandardMaterial[] = [shellMat];

    const shell = new THREE.Mesh(shellGeo, shellMat);
    group.add(shell);

    // Faint wireframe overlay — a *hint* of the faceted/circuitry look,
    // sitting on top of the solid glowing volume rather than replacing it.
    const edgeMat = new THREE.LineBasicMaterial({
      color: 0x4fd8e8,
      transparent: true,
      opacity: 0.18,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(shellGeo, 1), edgeMat);
    group.add(edges);

    // Fresnel rim-glow shell: a slightly larger duplicate that only lights up
    // at grazing angles, so the vessel's *edges* read brighter than its faces.
    const fresnelMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color('#4fd8e8') },
        uIntensity: { value: 1.4 },
      },
      vertexShader: FRESNEL_VERT,
      fragmentShader: FRESNEL_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const fresnelShell = new THREE.Mesh(shellGeo, fresnelMat);
    fresnelShell.scale.setScalar(1.035);
    group.add(fresnelShell);

    // ── Internal energy column — "lit from within by data itself" ──────────
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.09, VESSEL_H * 0.82, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#bdf3ff'),
        transparent: true,
        opacity: 0.3,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    core.position.y = bodyCenterY;
    group.add(core);

    const coreLight = new THREE.PointLight(0x4fd8e8, 0.0, 10);
    coreLight.position.y = bodyCenterY;
    group.add(coreLight);

    // ── Top cap glow — a soft camera-facing sprite so the flat top doesn't
    // read as a hard mechanical disc. ───────────────────────────────────────
    const glowTex = this.buildGlowTexture();
    const glowMatTop = new THREE.SpriteMaterial({
      map: glowTex,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const topGlow = new THREE.Sprite(glowMatTop);
    topGlow.scale.set(1.4, 1.4, 1);
    topGlow.position.set(0, topY, 0);
    group.add(topGlow);

    // ── Base dissolve — a twinkling particle cluster where the column meets
    // the fragment field, so it reads as connected to that layer rather than
    // floating independently with a hard geometric edge. ────────────────────
    const BASE_PARTICLE_COUNT = 140;
    const basePositions = new Float32Array(BASE_PARTICLE_COUNT * 3);
    const baseSeeds = new Float32Array(BASE_PARTICLE_COUNT);
    for (let i = 0; i < BASE_PARTICLE_COUNT; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * VESSEL_R * 1.15;
      basePositions[i * 3] = Math.cos(a) * r;
      basePositions[i * 3 + 1] = bottomY + Math.random() * 1.6 - 0.3;
      basePositions[i * 3 + 2] = Math.sin(a) * r;
      baseSeeds[i] = Math.random() * Math.PI * 2;
    }
    const baseGeo = new THREE.BufferGeometry();
    baseGeo.setAttribute('position', new THREE.BufferAttribute(basePositions, 3));
    baseGeo.setAttribute('aSeed', new THREE.BufferAttribute(baseSeeds, 1));
    const baseParticleMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color('#8fe9ff') },
      },
      vertexShader: BASE_PARTICLE_VERT,
      fragmentShader: BASE_PARTICLE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const baseParticles = new THREE.Points(baseGeo, baseParticleMat);
    baseParticles.frustumCulled = false;
    group.add(baseParticles);
    this.vesselBaseParticles = baseParticleMat;

    // Local highlight lights — mirrors the previous machine's rig so the
    // faceted surface reads with the same premium, well-lit quality.
    const localKeyLight = new THREE.PointLight(0xffffff, 3.0, 10);
    localKeyLight.position.set(4, bodyCenterY + 1.5, 5);
    group.add(localKeyLight);
    const localFillLight = new THREE.PointLight(0xbcd8ff, 3.0, 10);
    localFillLight.position.set(-4, bodyCenterY - 1.5, 4);
    group.add(localFillLight);
    const localRimLight = new THREE.PointLight(0xa5d8ff, 3.0, 10);
    localRimLight.position.set(-2, bodyCenterY + 1, -5);
    group.add(localRimLight);

    // Inert placeholders — see @drop-in-compatibility above. Neither is added
    // to the scene graph in any visible way; both exist only so the shared
    // `setProgress()`/`frame()` have something safe to reference.
    const arcsGroup = new THREE.Group();
    const logoMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0 });

    this.scene.add(group);

    return {
      group,
      arcsGroup,
      core,
      coreLight,
      logoMat,
      trimMats,
      hitMeshes: [shell],
      bodyFades: [
        { mat: shellMat, base: 0.9 },
        { mat: edgeMat, base: 0.18 },
        { mat: glowMatTop, base: 0.75 },
      ],
    };
  }

  /** A small radial-gradient texture for the camera-facing tip-glow sprites. */
  private buildGlowTexture(): THREE.CanvasTexture {
    const size = 128;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    if (ctx) {
      const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      g.addColorStop(0, 'rgba(210,250,255,0.95)');
      g.addColorStop(0.4, 'rgba(79,216,232,0.45)');
      g.addColorStop(1, 'rgba(79,216,232,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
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
    // This test route exists purely to inspect the new machine design, so —
    // unlike production — it never fully dissolves into the wave finale.
    // Floored at 0.85 rather than removing the fade outright, so the analyze-
    // phase glow ramp (which multiplies by `fade`) still reads as alive.
    const sMachineFade = smooth(seg(p, 0.72, 0.88)); // module dims slightly late in the scroll
    const machineFade = Math.max(0.85, 1 - sMachineFade);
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
    if (this.vesselBaseParticles) this.vesselBaseParticles.uniforms.uTime.value = t;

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
