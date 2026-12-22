import { Color, Mesh, MeshStandardMaterial, type Object3D } from 'three';

/** The companion's eye: the small robot on the edge of his backpack has an LED screen behind the
 * whole of his square visor, lit from here as the robot's visor is (hero-visor.ts): a ring and a pupil in the
 * site's orange, on a coarse grid of LEDs. It glances about, rests, and blinks.
 *
 * The visor's UVs (scripts/robot-model.mjs, laid out as the designer's round lens was): its
 * middle (0.5, 0.5), u to the right and v down as seen from the front, 0–1 over the square. It's drawn in the shader, with no texture: the grid stays sharp */

/** Leds: across the visor (odd: one in the very middle). Dot: an LED's half-width in its cell
 * (0.5 touches its neighbours). Ring: the iris, from and to; pupil: its radius (1 = the
 * visor's sides). Look: how far a glance goes, and the ring's share of it */
const EYE = { leds: 15, dot: 0.4, ring: [0.56, 0.76], pupil: 0.25, look: 0.24, follow: 0.45 };
/** Brightness, as the visor's (HDR): a lit LED, the glow in the glass, the unlit grid */
const LIGHT = { led: 3.6, glow: 0.12, off: 0.05 };
const LED_COLOR = new Color(0xff6b03); // the site's orange (linear)
const LED_OFF = new Color(0x8a7a70).multiplyScalar(LIGHT.off);
/** Seconds: between glances, how fast one is (higher: snappier), between blinks, a blink */
const TIMING = { glance: [0.9, 3.4], snap: 14, blink: [2.2, 6.5], shut: 0.17 };

const f = (n: number) => n.toFixed(4);
const EYE_GLSL = /* glsl */ `
uniform vec2 eyeLook;
uniform float eyeOpen; // 1 open, 0 shut: a line
uniform vec3 eyeColor, eyeOff;
// how lit the eye is at p (the visor: -1 to 1 each way); soft: its edges' width
float eyeShape(vec2 p, float soft) {
  vec2 lid = vec2(1.0, max(eyeOpen, 0.12));
  vec2 q = (p - eyeLook * ${f(EYE.follow)}) / lid;
  float d = length(q);
  float ring = smoothstep(${f(EYE.ring[0])} - soft, ${f(EYE.ring[0])} + soft, d) * (1.0 - smoothstep(${f(EYE.ring[1])} - soft, ${f(EYE.ring[1])} + soft, d));
  float pupil = 1.0 - smoothstep(${f(EYE.pupil)} - soft, ${f(EYE.pupil)} + soft, length((p - eyeLook) / lid));
  return max(ring, pupil);
}
vec3 eyeLeds(vec2 uv) {
  float n = ${f(EYE.leds)};
  vec2 cell = uv * n;
  vec2 centre = floor(cell) + 0.5;
  float lit = step(0.5, eyeShape(centre / n * 2.0 - 1.0, 0.04));
  float d = length(cell - centre);
  float fw = length(fwidth(cell));
  float edge = 0.35 * fw;
  // too small on screen to tell the LEDs apart: their average, so they don't shimmer
  float far = smoothstep(0.64, 0.88, fw);
  float shape = mix(1.0 - smoothstep(${f(EYE.dot)} - edge, ${f(EYE.dot)} + edge, d), 3.1416 * ${f(EYE.dot * EYE.dot)}, far);
  float glow = eyeShape(uv * 2.0 - 1.0, 0.3);
  return eyeColor * (lit * shape * ${f(LIGHT.led)} + glow * ${f(LIGHT.glow)}) + eyeOff * shape * (1.0 - lit);
}`;

const between = ([a, b]: number[]) => a + Math.random() * (b - a);

/** Lights the companion's eye, if the model has him. Still: it looks ahead, open. Returns the
 * frame update (seconds since the last) */
export function mountCompanionEye(root: Object3D, still: boolean) {
  const lens = root.getObjectByName('CompanionLens');
  if (!(lens instanceof Mesh) || !(lens.material instanceof MeshStandardMaterial)) return;
  const material = lens.material;
  const uniforms = {
    eyeLook: { value: [0, 0] },
    eyeOpen: { value: 1 },
    eyeColor: { value: LED_COLOR },
    eyeOff: { value: LED_OFF },
  };
  material.defines = { ...material.defines, USE_UV: '' }; // hands the shader vUv
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <emissivemap_pars_fragment>', `#include <emissivemap_pars_fragment>\n${EYE_GLSL}`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += eyeLeds( vUv );');
  };
  material.customProgramCacheKey = () => 'companion-eye';
  material.needsUpdate = true;

  const look = uniforms.eyeLook.value;
  let to = [0, 0];
  let glanceIn = between(TIMING.glance);
  let blinkIn = between(TIMING.blink);
  return (dt: number) => {
    if (still) return;
    if ((glanceIn -= dt) < 0) {
      glanceIn = between(TIMING.glance);
      // a third of the time straight ahead, else anywhere, less up and down than across
      const angle = Math.random() * Math.PI * 2;
      const far = Math.random() < 0.35 ? 0 : EYE.look * between([0.5, 1]);
      to = [Math.cos(angle) * far, Math.sin(angle) * far * 0.6];
    }
    const k = 1 - Math.exp(-dt * TIMING.snap);
    look[0] += (to[0] - look[0]) * k;
    look[1] += (to[1] - look[1]) * k;
    if ((blinkIn -= dt) < -TIMING.shut) blinkIn = Math.random() < 0.2 ? 0.1 : between(TIMING.blink); // now and then twice
    uniforms.eyeOpen.value = blinkIn < 0 ? Math.abs(1 + (2 * blinkIn) / TIMING.shut) : 1;
  };
}
