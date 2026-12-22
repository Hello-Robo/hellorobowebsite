import * as THREE from 'three';
import { isDesktop } from './media-query';

/** The robot's light: a photographer's studio.
 * Key: the main light, a big softbox overhead, to our right and a little in front (his left,
 * so his head's shadow falls across his shoulders). It alone casts shadows.
 * Fill: a dim, broad light, low on our left: it opens up the undersides, the shadow side and
 * the orange in it more than the tops, where the key's shadows lie. Half a sphere of light
 * rather than a lamp, so it leaves no glint on the visor's texts.
 * Rim: a cool light low behind him on our left, that draws the shadow side's edge
 * (nearly straight behind, so its glint in the visor stays at the very end, off the texts).
 * Environment: the surround (studioEnvironment), on his panels: almost nothing, or it fills
 * the shadows in; glass: the same in his visor, where it's the reflections.
 * Powers: shares of a lit white; at: to our right, up (the fill's: from him) and towards us (metres) */
const LIGHT = {
  exposure: 0.92,
  environment: 0.06,
  glass: 0.5,
  key: { power: 1.65, color: 0xfff4e8, at: [1.2, 3.3, 1.2] },
  fill: { power: 0.29, color: 0xf6f5fb, at: [-1.6, -0.4, 2.4] },
  rim: { power: 0.55, color: 0xe6eeff, at: [-1.4, 0.85, -3] },
} as const;

/** The shadows. Size: the softbox's, as seen from him (its width over its distance): the
 * wider, the faster a shadow softens away from what casts it. Reach: how far apart (metres)
 * the caster and the shadow can be and still soften more. Taps: samples per pixel, to find
 * the caster and then for the shadow's soft edge, at its widest (fewer on phones). Depth: near and far, metres */
const SHADOW = { size: 0.34, reach: 0.14, taps: [48, 160], phoneTaps: [24, 96], depth: [1.5, 6] };

/** Soft shadows as a big light casts them (PCSS): sharp where things touch, softer the
 * further the shadow falls from what casts it. three's own are equally sharp everywhere. In
 * place of three's PCFShadowMap filter, the type lightRobotStudio sets. radius (the light's
 * shadow.radius): the blur, as a share of the map, per unit of depth between the two.
 *
 * Every pixel takes nearly the same pattern of samples. Turning it at random per pixel, the
 * usual way to get by with few, leaves the soft edges speckled; with no turn at all, wide
 * edges show steps. Many samples and a slight turn keep them smooth, and only the edges pay
 * for them all: what's fully lit or fully shaded stops after the search for the caster */
const taps = isDesktop() ? SHADOW.taps : SHADOW.phoneTaps;
const SOFT_SHADOW = /* glsl */ `#if defined( SHADOWMAP_TYPE_PCF )
      float reach = shadowRadius * ${(SHADOW.reach / (SHADOW.depth[1] - SHADOW.depth[0])).toFixed(5)};
      // the further out a sample, the nearer the light something must be to count as in the way
      // (a 45° cone): a tilted or curved surface doesn't shade itself
      float lean = ${SHADOW.size.toFixed(4)} / shadowRadius;
      // what's in the way, and how far off on average. The outer samples count for less, so
      // the average, and with it the blur, changes smoothly from pixel to pixel
      float blockers = 0.0, found = 0.0, all = 0.0;
      for ( int i = 0; i < ${taps[0]}; i ++ ) {
        float share = ( float( i ) + 0.5 ) / ${taps[0]}.0;
        float r = sqrt( share ) * reach;
        float a = float( i ) * 2.3999632;
        vec2 offset = r * vec2( cos( a ), sin( a ) );
        float d = unpackRGBAToDepth( texture2D( shadowMap, shadowCoord.xy + offset ) );
        float weight = 1.02 - share;
        float hit = weight * step( d, shadowCoord.z - r * lean );
        blockers += d * hit;
        found += hit;
        all += weight;
      }
      if ( found > all * 0.9999 ) {
        shadow = 0.0;
      } else if ( found > 0.0 ) {
        float blur = clamp( shadowRadius * ( shadowCoord.z - blockers / found ), 2.0 / shadowMapSize.x, reach );
        float turn = 0.15 * fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
        // the narrower the edge, the fewer it takes
        float count = floor( mix( ${(taps[1] / 5).toFixed(1)}, ${taps[1]}.0, blur / reach ) );
        shadow = 0.0;
        for ( int i = 0; i < ${taps[1]}; i ++ ) {
          if ( float( i ) >= count ) break;
          float r = sqrt( ( float( i ) + 0.5 ) / count ) * blur;
          float a = float( i ) * 2.3999632 + turn;
          vec2 offset = r * vec2( cos( a ), sin( a ) );
          shadow += texture2DCompare( shadowMap, shadowCoord.xy + offset, shadowCoord.z - r * lean );
        }
        shadow /= count;
      }
    #elif defined( SHADOWMAP_TYPE_PCF_THREE )`;
THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment
  .replace('#if defined( SHADOWMAP_TYPE_PCF )', SOFT_SHADOW);

/** Lights a robot scene this way. `toCamera`: the direction from the robot towards the camera
 * (the hero faces his camera, +z; the contact robot is seen from behind), so the key is on the
 * viewer's right whichever way the robot is seen. `aim` and `half`: the middle and half the
 * size (metres) of what the shadows cover. Meshes still have to be told to cast and receive
 * (standInStudio). Returns the key */
export function lightRobotStudio(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  { toCamera = new THREE.Vector3(0, 0, 1), aim = new THREE.Vector3(0, 0.8, 0), half = 0.65 } = {},
) {
  const back = toCamera.clone().setY(0).normalize();
  const right = new THREE.Vector3(0, 1, 0).cross(back); // the viewer's right
  /** a point `r` to the viewer's right, `y` up and `b` towards the viewer */
  const at = (r: number, y: number, b: number) => right.clone().multiplyScalar(r).addScaledVector(back, b).setY(y);
  renderer.toneMappingExposure = LIGHT.exposure;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(studioEnvironment(at), 0.04).texture;
  scene.environmentIntensity = LIGHT.environment;
  pmrem.dispose();
  const [key] = [LIGHT.key, LIGHT.rim].map((l) => {
    const light = new THREE.DirectionalLight(l.color, l.power * Math.PI); // ×π: physical light units
    light.position.copy(at(l.at[0], l.at[1] - 0.8, l.at[2])).add(aim); // the heights are for the hero, aimed at 0.8 m
    light.target.position.copy(aim);
    scene.add(light, light.target);
    return light;
  });
  const fill = new THREE.HemisphereLight(LIGHT.fill.color, 0x000000, LIGHT.fill.power * Math.PI);
  fill.position.copy(at(LIGHT.fill.at[0], LIGHT.fill.at[1], LIGHT.fill.at[2])); // the direction it comes from
  scene.add(fill);

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  key.castShadow = true;
  const [near, far] = SHADOW.depth;
  Object.assign(key.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near, far });
  key.shadow.mapSize.setScalar(isDesktop() ? 2048 : 1024);
  key.shadow.radius = (SHADOW.size * (far - near)) / (2 * half);
  key.shadow.bias = -0.0003;
  key.shadow.normalBias = isDesktop() ? 0.003 : 0.007; // more on phones: their map is coarser, and he would shade himself in blotches
  return key;
}

/** Readies the robot for the studio: his meshes cast the key's shadows and take them, and his
 * glass (his visor, the companion's) reflects the softboxes at its own strength. The scene's
 * is lower: on his matte panels the same boxes would only fill the shadows in */
export function standInStudio(robot: THREE.Object3D, scene: THREE.Scene) {
  robot.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    part.castShadow = part.receiveShadow = true;
    const m = part.material;
    // both sides cast. three's default, the back ones only, puts a plate's shadow at its inner
    // face: where that nearly touches the part behind it, the two flicker in and out of shadow
    for (const each of [m].flat()) each.shadowSide = THREE.DoubleSide;
    if (!(m instanceof THREE.MeshStandardMaterial) || !GLASS.includes(m.name)) return;
    m.envMap = scene.environment;
    m.envMapIntensity = LIGHT.glass;
  });
}
const GLASS = ['Visor_Runtime', 'Companion_Lens'];

/** The reflections in his glass: a dark grey cyc, a little lighter overhead than at the
 * floor, a big softbox overhead and a broad, dim one on our right. Big and dim is what makes a light soft:
 * long, gentle highlights instead of a hot spot */
function studioEnvironment(at: (r: number, y: number, b: number) => THREE.Vector3) {
  const env = new THREE.Scene();
  env.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(10, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        vertexShader:
          'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader:
          'varying vec3 vDir; void main(){ gl_FragColor = vec4(mix(vec3(0.07, 0.068, 0.066), vec3(0.2, 0.2, 0.206), smoothstep(-0.6, 0.8, vDir.y)), 1.0); }',
      }),
    ),
  );
  const box = (w: number, h: number, power: number, color: number, where: THREE.Vector3) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }),
    );
    m.position.copy(where);
    m.lookAt(0, 0, 0);
    env.add(m);
  };
  box(3.5, 3.5, 9 * 0.6, 0xfff6ec, at(0, 4.5, 1)); // top softbox, overhead and a little in front
  box(3, 4.5, 3.5, 0xf6f8ff, at(4.2, 0.8, 1.8)); // the one on our right: big and dim
  return env;
}
