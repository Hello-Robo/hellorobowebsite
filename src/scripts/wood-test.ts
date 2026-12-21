import { CanvasTexture, Mesh, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, type Object3D } from 'three';

/** TEST, not for production: the robot's dark parts — the charcoal and near-black of his
 * colour atlas — as a light Japanese wood (hinoki: pale cream, a fine, straight grain, a
 * satin finish). Off: false. Used by the hero (hero-scene.ts) and the contact robot
 * (printer-3d.ts) */
export const WOOD_TEST = false;

/** The wood. Tile: metres of wood one picture covers (its grain lines ~4 mm apart). Its
 * colours are warm and a little deeper than the raw wood: the tone mapping pales light
 * colours towards grey. Dark: the atlas colours turned to wood, by brightness (linear): the
 * charcoal is ~0.03, the grey and tan details ~0.3, the orange ~0.32, the white ~0.87.
 * Roughness: a satin oil finish */
const WOOD = { tile: 0.24, dark: [0.05, 0.09], roughness: 0.55 };

let texture: CanvasTexture | null = null;
/** A tileable picture of the wood, made here: straight grain running up the picture, each
 * line a thin, warmer latewood band fading back into the pale earlywood, the lines wavering
 * a little and some fainter than others, with fine fibre streaks */
function woodTexture() {
  if (texture) return texture;
  const size = 1024;
  const rings = 56; // whole, so the picture tiles across
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(size, size);
  const hash = (n: number) => {
    const s = Math.sin(n * 127.1) * 43758.5453;
    return s - Math.floor(s);
  };
  const early = [232, 203, 156]; // pale wood, cream
  const late = [184, 136, 80]; // its latewood lines, warmer and deeper
  const ringAmount = Array.from({ length: rings }, (_, k) => 0.35 + 0.65 * hash(k + 1));
  const tau = Math.PI * 2;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    // the lines waver along their length, in whole periods so the picture tiles up and down
    const warp = 0.012 * Math.sin(tau * v + 1.3) + 0.006 * Math.sin(tau * 3 * v + 0.4);
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const r = (u + warp + 0.004 * Math.sin(tau * 2 * v + u * 40)) * rings;
      const k = ((Math.floor(r) % rings) + rings) % rings;
      const f = r - Math.floor(r);
      const line = Math.exp(-(((f - 0.18) / 0.06) ** 2)); // the latewood line
      const swell = Math.max(0, (f - 0.45) / 0.55) ** 2 * 0.35; // earlywood darkening towards it
      const fibre = (hash(Math.floor(u * size * 3) + 0.5) - 0.5) * 0.06; // streaks along the grain
      const grain = Math.min(1, Math.max(0, (line * 0.95 + swell) * ringAmount[k] + fibre));
      const speck = (hash(x * 3.1 + y * 7.7) - 0.5) * 6; // a touch of noise
      const i = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) image.data[i + c] = early[c] + (late[c] - early[c]) * grain + speck;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

/** Turns the dark parts of the robot (his Chassis_PBR material) to wood. Mapped in the
 * model's own space from three sides (triplanar), not through the atlas, so the grain runs
 * the same way across every part and stays put on the head as it turns: up the parts seen
 * from the front and sides, front to back across their tops. Call it after any other
 * shader changes to the material: it adds to them */
export function woodDarkParts(root: Object3D) {
  root.traverse((part) => {
    if (!(part instanceof Mesh)) return;
    const material = part.material;
    if (!(material instanceof MeshStandardMaterial) || material.name !== 'Chassis_PBR') return;
    if (material.userData.wood) return;
    material.userData.wood = true;
    const before = material.onBeforeCompile;
    const beforeKey = material.customProgramCacheKey;
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer);
      shader.uniforms.woodMap = { value: woodTexture() };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWoodPos;\nvarying vec3 vWoodNormal;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWoodPos = position;\nvWoodNormal = normal;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
uniform sampler2D woodMap;
varying vec3 vWoodPos;
varying vec3 vWoodNormal;
vec3 woodColor(vec3 p, vec3 n) {
  vec3 w = pow(abs(normalize(n)), vec3(4.0));
  w /= w.x + w.y + w.z;
  p /= ${WOOD.tile.toFixed(4)};
  return texture2D(woodMap, p.zy).rgb * w.x + texture2D(woodMap, p.xz).rgb * w.y + texture2D(woodMap, p.xy).rgb * w.z;
}`)
        .replace('#include <map_fragment>', `#include <map_fragment>
float woodMask = 1.0 - smoothstep(${WOOD.dark[0].toFixed(3)}, ${WOOD.dark[1].toFixed(3)}, dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)));
diffuseColor.rgb = mix(diffuseColor.rgb, woodColor(vWoodPos, vWoodNormal), woodMask);`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
metalnessFactor = mix(metalnessFactor, 0.0, woodMask);
roughnessFactor = mix(roughnessFactor, ${WOOD.roughness.toFixed(3)}, woodMask);`);
    };
    material.customProgramCacheKey = () => `${beforeKey.call(material)}|wood`;
    material.needsUpdate = true;
  });
}
