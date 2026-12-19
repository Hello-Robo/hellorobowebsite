import * as THREE from 'three';

export function lightRobotStudio(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  renderer.toneMappingExposure = 1.05;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(studioEnvironment(), 0.02).texture;
  pmrem.dispose();
  const key = new THREE.DirectionalLight(0xffffff, 1.6 * Math.PI);
  key.position.set(1.2, 2.0, 2.2);
  const rim = new THREE.DirectionalLight(0xffd9c4, 1.7 * Math.PI);
  rim.position.set(-1.6, 1.4, -1.8);
  scene.add(key, rim, new THREE.HemisphereLight(0xffffff, 0x8a8580, 0.35 * Math.PI));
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
