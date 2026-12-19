/** Contact robot. The camera travels from a rear three-quarter view to the
 * backpack rollers, where a submitted project brief prints its receipt. */
import {
  ACESFilmicToneMapping,
  Clock,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshStandardMaterial,
  RedFormat,
  RepeatWrapping,
  Vector2,
  MeshDepthMaterial,
  RGBADepthPacking,
  DirectionalLight,
  FrontSide,
  Group,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShadowMaterial,
  SRGBColorSpace,
  WebGLRenderer,
  PCFSoftShadowMap,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { drawReceipt, type ReceiptData } from './receipt';
import { sfx } from './sound';
import { reducedMotion } from './media-query';
import { ROBOT_MODEL } from './robot-model';

// Model coordinates in metres. The backpack faces -Z and the roller gap is at Y = 0.811.
const PAPER_W = 0.081;
const PAPER_X_LEFT = PAPER_W / 2;
const PAPER_L = (PAPER_W * 1584) / 546;
const EXIT = { y: 0.811, z: -0.189 };
const ANGLE_START = Math.PI / 2;
const ANGLE_END = 0.08;
const BEND = 0.018;
const INSIDE = 0.018;
const HELD = 0.004;
const ROWS = 150;
const COLS = 3;
const FEED_SECONDS = 3.2;

// A tiled, mipmapped grain stays attached to the surface during the camera move.
function shellGrain() {
  const size = 128;
  const pixels = new Uint8Array(size * size);
  let seed = 37;
  for (let i = 0; i < pixels.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    pixels[i] = seed >>> 24;
  }
  const texture = new DataTexture(pixels, size, size, RedFormat);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set(22, 22);
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export interface PrinterOptions {
  /** the canvas fills this (it should be positioned) */
  host: HTMLElement;
  className: string;
  block: HTMLElement;
  onLive?: () => void;
  onFail?: () => void;
}

export function mountPrinter(o: PrinterOptions) {
  const canvas = document.createElement('canvas');
  canvas.className = o.className;
  canvas.setAttribute('aria-hidden', 'true');

  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  } catch {
    o.onFail?.();
    return null;
  }
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();
  const key = new DirectionalLight(0xfff6ec, 3.2);
  key.position.set(2.2, 3, -2.6);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = key.shadow.camera.bottom = -0.75;
  key.shadow.camera.right = 0.75;
  key.shadow.camera.top = 1.1;
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 8;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.004;
  key.shadow.radius = 3;
  scene.add(key);
  const rim = new DirectionalLight(0xdfe8ff, 1.3);
  rim.position.set(-2.5, 1.5, 2);
  scene.add(rim);
  const floor = new Mesh(new PlaneGeometry(3, 3), new ShadowMaterial({ opacity: 0.09 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const camera = new PerspectiveCamera(24, 1, 0.01, 100);
  const resolution = new Vector2();
  const gtao = new GTAOPass(scene, camera, 1, 1);
  gtao.output = GTAOPass.OUTPUT.Off;
  gtao.updateGtaoMaterial({ radius: 0.045, thickness: 0.12, distanceExponent: 1.5, samples: 16 });
  let ready = false;
  let zoom = 0;
  let target = 0;
  const frameRobot = () => {
    const t = zoom * zoom * (3 - 2 * zoom);
    const angle = 0.55 - 0.53 * t;
    // Follow the trailing edge just enough to keep the entire receipt in frame.
    const y = 0.50 + (0.31 - 0.105 * fed) * t;
    const z = -0.19 * t;
    // Interpolate distance geometrically for a steady apparent change in size.
    const closeDistance = Math.max(0.36, 0.30 / camera.aspect) + 0.39 * fed * fed;
    const distance = 2.85 * Math.pow(closeDistance / 2.85, t);
    camera.position.set(Math.sin(angle) * distance, y + 0.12 - 0.09 * t, z - Math.cos(angle) * distance);
    camera.lookAt(0, y, z);
  };

  // ── The receipt strip: a grid whose rows each carry a fixed line of the receipt (so the
  // picture stays put on the paper) and move along the paper's path as it feeds
  const path: { y: number; z: number }[] = [];
  const STEP = 0.0008;
  {
    let y = EXIT.y + Math.cos(ANGLE_START) * INSIDE;
    let z = EXIT.z + Math.sin(ANGLE_START) * INSIDE;
    for (let d = 0; d <= INSIDE + PAPER_L + 0.05; d += STEP) {
      path.push({ y, z });
      const out = Math.max(0, d - INSIDE);
      const a = ANGLE_END + (ANGLE_START - ANGLE_END) * Math.exp(-out / BEND);
      y -= Math.cos(a) * STEP;
      z -= Math.sin(a) * STEP;
    }
  }
  const at = (d: number) => {
    const f = Math.max(0, Math.min(path.length - 1.001, d / STEP));
    const i = Math.floor(f);
    const t = f - i;
    return { y: path[i].y + (path[i + 1].y - path[i].y) * t, z: path[i].z + (path[i + 1].z - path[i].z) * t };
  };
  const paperGeo = new BufferGeometry();
  const positions = new Float32Array((ROWS + 1) * (COLS + 1) * 3);
  const uvs = new Float32Array((ROWS + 1) * (COLS + 1) * 2);
  const index: number[] = [];
  for (let r = 0; r <= ROWS; r++) {
    for (let c = 0; c <= COLS; c++) {
      const i = r * (COLS + 1) + c;
      uvs[i * 2] = c / COLS;
      // row 0 (the end that comes out first) is the receipt's bottom: it prints bottom
      // first, so it hangs the right way up and ends with its top (number, name) under the slot
      uvs[i * 2 + 1] = r / ROWS;
      if (r < ROWS && c < COLS) {
        const a = i;
        const b = i + 1;
        const d = i + COLS + 1;
        const e = d + 1;
        index.push(a, d, b, b, d, e);
      }
    }
  }
  paperGeo.setIndex(index);
  paperGeo.setAttribute('position', new BufferAttribute(positions, 3));
  paperGeo.setAttribute('uv', new BufferAttribute(uvs, 2));
  // the grid's triangles face away from the camera: the printed side is their back
  // The printed side: fully matte (Lambert: no sheen, which laid a grey film over the
  // print), and glowing a little with its own picture so the paper stays white and the print
  // stays black wherever the light falls; colours as drawn (no tone mapping)
  const paperFront = new MeshLambertMaterial({ color: 0xffffff, side: BackSide, emissive: 0xffffff, emissiveIntensity: 0.45, toneMapped: false });
  const paperBack = new MeshLambertMaterial({ color: 0xece9e0, side: FrontSide });
  // the paper ends where the receipt's outline does (its torn zigzag edges): everything
  // outside it is cut away, on both sides and in its shadow
  const paperDepth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, alphaTest: 0.5 });
  for (const m of [paperFront, paperBack]) m.alphaTest = 0.5;
  const paper = new Group();
  paper.add(new Mesh(paperGeo, paperFront), new Mesh(paperGeo, paperBack));
  paper.children.forEach((m) => ((m as Mesh).customDepthMaterial = paperDepth));
  paper.children.forEach((m) => {
    m.castShadow = true;
    m.receiveShadow = true;
  });
  paper.visible = false;
  scene.add(paper);
  /** lays the paper out with `fed` (0–1) of the receipt out of the slot */
  const feedTo = (fed: number) => {
    // fully printed, the top stops HELD short of the slot: the receipt stays in the rollers
    const head = fed * (PAPER_L + INSIDE - HELD);
    for (let r = 0; r <= ROWS; r++) {
      const p = at(Math.max(0, head - (r / ROWS) * PAPER_L));
      for (let c = 0; c <= COLS; c++) {
        const i = (r * (COLS + 1) + c) * 3;
        positions[i] = PAPER_X_LEFT - (c / COLS) * PAPER_W;
        positions[i + 1] = p.y;
        positions[i + 2] = p.z;
      }
    }
    paperGeo.attributes.position.needsUpdate = true;
    paperGeo.computeVertexNormals();
    paperGeo.computeBoundingSphere();
  };
  let fed = 0;
  let feedTarget = 0;
  const size = () => {
    const w = o.host.clientWidth || 1;
    const h = o.host.clientHeight || 1;
    renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    renderer.setSize(w, h, false);
    renderer.getDrawingBufferSize(resolution);
    gtao.setSize(Math.ceil(resolution.x / 2), Math.ceil(resolution.y / 2));
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };

  new GLTFLoader().load(
    ROBOT_MODEL,
    ({ scene: model }) => {
      const grain = shellGrain();
      model.traverse((part) => {
        if (part instanceof Mesh) {
          part.castShadow = true;
          part.receiveShadow = true;
          const material = part.material;
          if (material instanceof MeshStandardMaterial && material.name === 'Chassis_PBR') {
            material.bumpMap = grain;
            material.bumpScale = 0.000075;
            material.onBeforeCompile = (shader) => {
              shader.uniforms.contactAO = { value: gtao.pdRenderTarget.texture };
              shader.uniforms.contactResolution = { value: resolution };
              shader.fragmentShader = `
                uniform sampler2D contactAO;
                uniform vec2 contactResolution;
                ${shader.fragmentShader}
              `.replace('#include <roughnessmap_fragment>', `
                #include <roughnessmap_fragment>
                float grain = texture2D(bumpMap, vBumpMapUv).r - 0.5;
                roughnessFactor = clamp(roughnessFactor + grain * 0.14, 0.04, 1.0);
                diffuseColor.rgb *= 1.0 + grain * 0.09;
              `).replace('#include <aomap_fragment>', `
                #include <aomap_fragment>
                float occlusion = texture2D(contactAO, gl_FragCoord.xy / contactResolution).r;
                reflectedLight.indirectDiffuse *= mix(1.0, occlusion, 0.9);
                reflectedLight.indirectSpecular *= mix(1.0, occlusion, 0.65);
              `);
            };
          }
        }
      });
      scene.add(model);
      ready = true;
      o.host.appendChild(canvas);
      size();
      draw(0);
      o.onLive?.();
      run();
    },
    undefined,
    () => {
      renderer.dispose();
      o.onFail?.();
    },
  );

  const clock = new Clock();
  const draw = (dt: number) => {
    const delta = Math.min(Math.abs(target - zoom), dt / 0.95);
    zoom += Math.sign(target - zoom) * delta;
    if (fed !== feedTarget) {
      const duration = feedTarget < fed ? 0.8 : FEED_SECONDS;
      const step = Math.min(Math.abs(feedTarget - fed), dt / duration);
      fed = reducedMotion ? feedTarget : fed + Math.sign(feedTarget - fed) * step;
      feedTo(fed);
      paper.visible = fed > 0;
    }
    frameRobot();
    // Only the normal/depth and AO passes are needed. The chassis samples AO directly.
    // @ts-expect-error With output Off, GTAOPass does not use the composer buffers.
    gtao.render(renderer, null, null);
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
  };

  // ── Draw only while on screen and the tab is visible
  let visible = false;
  let raf = 0;
  const loop = () => {
    raf = 0;
    if (!ready || !visible || document.hidden) return;
    draw(clock.getDelta());
    if (fed !== feedTarget || zoom !== target) raf = requestAnimationFrame(loop);
  };
  const run = () => {
    if (raf || !ready || !visible || document.hidden) return;
    clock.getDelta();
    raf = requestAnimationFrame(loop);
  };
  new IntersectionObserver((entries) => {
    visible = entries.some((e) => e.isIntersecting);
    run();
  }).observe(o.host);
  document.addEventListener('visibilitychange', run);
  new ResizeObserver(() => {
    if (!ready) return;
    size();
    draw(0);
  }).observe(o.host);

  function setReceipt(receipt: HTMLCanvasElement) {
    const old = [paperFront.map, paperFront.alphaMap];
    const map = new CanvasTexture(receipt);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = renderer.capabilities.getMaxAnisotropy();
    // the cut-out: white where the receipt is, black around it (from its transparency)
    const cut = document.createElement('canvas');
    cut.width = receipt.width / 2;
    cut.height = receipt.height / 2;
    const cx = cut.getContext('2d')!;
    cx.drawImage(receipt, 0, 0, cut.width, cut.height);
    cx.globalCompositeOperation = 'source-in';
    cx.fillStyle = '#fff';
    cx.fillRect(0, 0, cut.width, cut.height);
    cx.globalCompositeOperation = 'destination-over';
    cx.fillStyle = '#000';
    cx.fillRect(0, 0, cut.width, cut.height);
    const alpha = new CanvasTexture(cut);
    paperFront.map = map;
    paperFront.emissiveMap = map;
    for (const m of [paperFront, paperBack, paperDepth]) {
      m.alphaMap = alpha;
      m.needsUpdate = true;
    }
    old.forEach((t) => t?.dispose());
  }

  // One draft texture serves every keystroke. Keep the personal details and
  // confirmation number off the paper until the server accepts the submission.
  let draft: Promise<HTMLCanvasElement> | undefined;
  let showingDraft = false;
  let revision = 0;
  const updateFocus = () => {
    const step = o.block.dataset.step;
    target = step === 'start' && !o.block.querySelector('.is-copied') ? 0 : 1;
    if (reducedMotion) zoom = target;
    if (step === 'start') {
      revision++;
      feedTarget = 0;
    } else if (step !== 'done' && step !== 'sent') {
      const current = ++revision;
      const progress = receiptProgress(o.block, step);
      if (showingDraft || !progress) {
        feedTarget = progress;
      } else {
        draft ??= drawReceipt({ name: '', services: [] });
        draft.then((canvas) => {
          if (revision !== current) return;
          setReceipt(canvas);
          showingDraft = true;
          feedTarget = progress;
          run();
        }).catch(() => { draft = undefined; });
      }
    }
    run();
  };
  const observer = new MutationObserver(updateFocus);
  observer.observe(o.block, { attributes: true, attributeFilter: ['data-step'] });
  const copy = o.block.querySelector('[data-copy]');
  if (copy) observer.observe(copy, { attributes: true, attributeFilter: ['class'] });
  o.block.addEventListener('input', updateFocus);
  updateFocus();

  return {
    async print(data: ReceiptData) {
      const current = ++revision;
      const receipt = await drawReceipt(data);
      if (current !== revision) return;
      setReceipt(receipt);
      showingDraft = false;
      feedTarget = 1;
      sfx('print', (1 - fed) * FEED_SECONDS);
      run();
    },
  };
}

// The bottom of the paper comes out first. Reserve the top for the final receipt.
function receiptProgress(block: HTMLElement, step: string | undefined) {
  if (step === 'mission') return 0.53 + 0.025 * block.querySelectorAll('[name=services]:checked').length;
  const input = block.querySelector<HTMLInputElement | HTMLTextAreaElement>('[data-active] .contact__input');
  const length = input?.value.trim().length ?? 0;
  switch (step) {
    case 'name': return length ? 0.19 + Math.min(0.1, length * 0.012) : 0;
    case 'email': return 0.31 + Math.min(0.1, length * 0.006);
    case 'company': return 0.43 + Math.min(0.08, length * 0.01);
    case 'message': return length ? 0.2 + Math.min(0.38, length * 0.006) : 0;
    default: return 0;
  }
}
