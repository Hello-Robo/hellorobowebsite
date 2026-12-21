import * as THREE from 'three';

/** The hero's light. His panels are near-white lacquer, so the tone mapping turns them to
 * paper white wherever light pours in from everywhere at once; this lights them from a few
 * directions instead, so every curve runs from bright to a soft grey and the panel lines and
 * seams show. Key: a warm light high on his left (our right), slightly in front, raking
 * across the panels. Rim: a cool light from behind on the other side, an edge round his
 * outline. Fill: the studio's reflections at about half strength and a faint sky, so the
 * shadow side stays a readable grey, not black */
const LIGHT = { exposure: 0.92, environment: 0.5, key: 1.35, rim: 1.6, sky: 0.1 };

export function lightRobotStudio(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  renderer.toneMappingExposure = LIGHT.exposure;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(studioEnvironment(), 0.02).texture;
  scene.environmentIntensity = LIGHT.environment;
  pmrem.dispose();
  const key = new THREE.DirectionalLight(0xfff0e2, LIGHT.key * Math.PI);
  key.position.set(1.7, 2.3, 1.4);
  const rim = new THREE.DirectionalLight(0xdce6ff, LIGHT.rim * Math.PI);
  rim.position.set(-1.8, 1.3, -1.6);
  scene.add(key, rim, new THREE.HemisphereLight(0xf4f6ff, 0x5a544f, LIGHT.sky * Math.PI));
}

/** The reflections on his lacquer: a photo studio instead of a generic room — a grey cyc,
 * lighter overhead and dark towards the floor, with big softboxes (above-front, two tall
 * strips at the sides, a warm one behind, a low fill card) bright enough (HDR) to give long,
 * clean highlights */
function studioEnvironment() {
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
  const box = (w: number, h: number, power: number, color: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }),
    );
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    env.add(m);
  };
  box(3, 2, 9, 0xffffff, 1.5, 4, 3); // key softbox, above and in front
  box(0.6, 5, 7, 0xffffff, -4, 1, 1.5); // tall strip, left
  box(0.6, 5, 5, 0xffffff, 4, 1, 0.5); // tall strip, right
  box(4, 0.8, 6, 0xffd9c4, 0, 2.5, -4); // warm rim, behind
  box(4, 1.5, 1.5, 0xffffff, 0, -0.5, 4.5); // low fill card, front
  return env;
}
