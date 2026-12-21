import * as THREE from 'three';

/** The hero's light (trying out): two sources instead of the earlier four.
 * Top: the main light, from overhead and a little in front, at 60% of the earlier key's
 * strength (1.35), so his cap and shoulders catch it and the faces below fall off to grey.
 * Side: a soft light from our right (his left), dim and broad — a big softbox in the
 * reflections and a gentle directional for the shading — so that side reads a little
 * lighter without a hard highlight. The studio's grey surround and a faint sky keep the
 * shadow side a readable grey, not black. The old setup (warm key high on our right, cool
 * rim behind on the left, side strips, a front fill card) is in git before this change */
const LIGHT = { exposure: 0.92, environment: 0.5, top: 1.35 * 0.6, side: 0.6, sky: 0.1 };

/** Lights a robot scene this way. `toCamera`: the direction from the robot towards the camera
 * (the hero faces his camera, +z; the contact robot is seen from behind), so the top light
 * leans a little towards the viewer and the soft light sits on the viewer's right whichever
 * way the robot is seen. Returns the lights (the contact robot's top light casts his shadow) */
export function lightRobotStudio(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  toCamera = new THREE.Vector3(0, 0, 1),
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
  // ×π: three r155+ uses physical light units
  const top = new THREE.DirectionalLight(0xfff6ec, LIGHT.top * Math.PI);
  top.position.copy(at(0, 3, 0.7));
  const side = new THREE.DirectionalLight(0xf6f8ff, LIGHT.side * Math.PI);
  side.position.copy(at(3, 0.5, 1.4));
  scene.add(top, side, new THREE.HemisphereLight(0xf4f6ff, 0x5a544f, LIGHT.sky * Math.PI));
  return { top, side };
}

/** The reflections on his lacquer, matching the two lights: a grey cyc, lighter overhead and
 * dark towards the floor, a big softbox overhead (the top light, at the same 60%) and a
 * broad, dim one on our right (the soft side light). Big and dim is what makes a light soft:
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
          'varying vec3 vDir; void main(){ gl_FragColor = vec4(mix(vec3(0.14, 0.135, 0.13), vec3(0.5, 0.5, 0.51), smoothstep(-0.6, 0.8, vDir.y)), 1.0); }',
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
  box(3, 4.5, 3.5, 0xf6f8ff, at(4.2, 0.8, 1.8)); // soft side light, our right: big and dim
  return env;
}
