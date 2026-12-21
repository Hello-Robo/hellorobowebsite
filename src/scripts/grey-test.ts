import { Mesh, MeshStandardMaterial, type Object3D } from 'three';

/** The robot's dark parts — the charcoal and near-black of his colour atlas — as a
 * soft-touch matte rubber in a dark grey (his white panels' colour a few tints darker). Live
 * on the site; false brings back the model's own black. Only one dark-part look at a time:
 * this one or the WOOD_TEST experiment (wood-test.ts, off). Used by the hero
 * (hero-scene.ts) and the contact robot (printer-3d.ts) */
export const GREY_TEST = true;

/** Dark: the atlas colours changed, by brightness (linear), as in the wood test: the
 * charcoal is ~0.03, the grey and tan details ~0.3, the white ~0.87. White: the white
 * panels' colour (linear; sRGB 243, 239, 236). Tint: how much of the white the dark parts get
 * (linear): 1 is the same white, 0.72 ≈ 12% darker on screen (sRGB 214, 210, 207), 0.44 a
 * mid-light grey (sRGB 170, 167, 164), 0.3 a mid grey (sRGB 142, 140, 138), 0.14 a dark grey
 * (sRGB 99, 97, 96) */
const GREY = { dark: [0.05, 0.09], white: [0.896, 0.863, 0.838], tint: 0.14 };

/** The rubber. Roughness: near the top, so no hard highlight, only a broad soft one (the
 * panels' lacquer is 0.31). Sheen: soft-touch rubber's velvety glow where the surface turns
 * away from us, lit by the room: how bright (0 turns it off) and how tightly it hugs the
 * edges (higher: a thinner rim) */
const RUBBER = { roughness: 0.9, sheen: 0.55, sheenEdge: 2.2 };

/** Turns the dark parts of the robot (his Chassis_PBR material) into the rubber: the grey,
 * the rubber's roughness and no metal, and its sheen added to the room light it reflects.
 * Any grain an earlier shader change adds to the roughness (the contact robot's) stays. Call
 * it after any other shader changes to the material: it adds to them */
export function greyDarkParts(root: Object3D) {
  root.traverse((part) => {
    if (!(part instanceof Mesh)) return;
    const material = part.material;
    if (!(material instanceof MeshStandardMaterial) || material.name !== 'Chassis_PBR') return;
    if (material.userData.grey) return;
    material.userData.grey = true;
    const before = material.onBeforeCompile;
    const beforeKey = material.customProgramCacheKey;
    const [r, g, b] = GREY.white.map((c) => (c * GREY.tint).toFixed(4));
    const f = (n: number) => n.toFixed(4);
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <map_fragment>', `#include <map_fragment>
float greyMask = 1.0 - smoothstep(${GREY.dark[0].toFixed(3)}, ${GREY.dark[1].toFixed(3)}, dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${r}, ${g}, ${b}), greyMask);`)
        // the map's roughness swapped for the rubber's, keeping any grain added on top of it
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
#ifdef USE_ROUGHNESSMAP
roughnessFactor += (${f(RUBBER.roughness)} - roughness * texelRoughness.g) * greyMask;
#else
roughnessFactor = mix(roughnessFactor, ${f(RUBBER.roughness)}, greyMask);
#endif
roughnessFactor = clamp(roughnessFactor, 0.04, 1.0);
metalnessFactor = mix(metalnessFactor, 0.0, greyMask);`)
        // the sheen: the room light reaching the surface (the studio's surround and sky), turned
        // back towards us more the more the surface faces away, as on velvet or soft-touch rubber
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
{
  float greyRim = pow(1.0 - saturate(dot(geometryNormal, geometryViewDir)), ${f(RUBBER.sheenEdge)});
  reflectedLight.indirectSpecular += (irradiance + iblIrradiance) * RECIPROCAL_PI * greyRim * ${f(RUBBER.sheen)} * greyMask;
}`);
    };
    material.customProgramCacheKey = () => `${beforeKey.call(material)}|grey`;
    material.needsUpdate = true;
  });
}
