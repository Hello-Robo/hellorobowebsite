/**
 * Prepares the designer's GLBs for the site: gives the robot a head that turns and seats
 * the companion on the edge of his backpack. Out: public/models/hello-robot-hero.glb.
 *
 *   node scripts/robot-model.mjs <robot.glb> <companion.glb> <out.glb>
 *
 * For a new robot with the same companion, <companion.glb> can be the site's current model: he's
 * then taken from it as he is, already sat down.
 *
 * The delivery is two static nodes, Robot_With_Backpack and Visor. The site's scenes turn an
 * object named `head` whose origin is on the neck's axis, so the two shells of the head (the
 * separate pieces of the body mesh wholly above the neck) move out of the body into a mesh
 * of their own, HeadCaps, hung from `head` with the visor. Only the triangle lists are
 * split: vertices, UVs, materials and textures stay exactly as delivered.
 *
 * The companion comes standing, as one mesh. He's scaled, placed (see SEAT) and sat down (see
 * POSE): his legs swing forward at the hips and his tail lifts, rigidly, so every part keeps
 * its shape. His small round lens gives way to a visor that fills the square recess of his
 * face (GLASS). His textures are flat colours, so they're scaled down: he's a twentieth of the
 * robot's size.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

/** The head's pivot (metres): the bottom of the head, on the neck's axis */
const PIVOT = [0, 0.92698, 0.09505];

/** The companion on top of the backpack, near its back edge, on the robot's left (the viewer's
 * left on Contact), looking out behind the robot, metres and degrees. At: the point under his
 * seat. The top is flat from z -0.05 to -0.155: all of him is on it, feet included. Turn: from
 * straight back towards the robot's left, where Contact's camera is. Scale: of his own 0.94 m.
 * Texture: px */
const SEAT = { at: [0.045, 0.908, -0.141], turn: 12, scale: 0.0575, texture: 1024 };

/** How he sits, in his own metres and degrees. Legs: swung forward about the hips' axis (y, z)
 * until they lie flat, splayed a little, and raised to his underside's height (up); tail:
 * lifted about its root, so it lies on the backpack behind him; seat: the height of his
 * underside, and how far ahead of his middle he's held */
const POSE = { hip: [0.195, 0.005], legs: 90, splay: 9, up: 0.022, root: [0.15, -0.13], tail: 31, seat: [0.1, 0] };

const [input, companionInput, output] = process.argv.slice(2);
if (!input || !companionInput || !output) throw new Error('usage: node scripts/robot-model.mjs <robot.glb> <companion.glb> <out.glb>');

function open(path) {
  const file = readFileSync(path);
  const jsonLength = file.readUInt32LE(12);
  const binStart = 28 + jsonLength;
  return {
    gltf: JSON.parse(file.subarray(20, 20 + jsonLength)),
    bin: file.subarray(binStart, binStart + file.readUInt32LE(20 + jsonLength)),
  };
}
const { gltf, bin } = open(input);

const nodeIndex = (name) => {
  const i = gltf.nodes.findIndex((n) => n.name === name);
  if (i < 0) throw new Error(`no node "${name}"`);
  return i;
};
const body = nodeIndex('Robot_With_Backpack');
const visor = nodeIndex('Visor');
for (const i of [body, visor]) {
  const { translation, rotation, scale, matrix } = gltf.nodes[i];
  if (translation || rotation || scale || matrix) throw new Error('expected untransformed nodes');
}
const primitive = gltf.meshes[gltf.nodes[body].mesh].primitives[0];

function read(accessor, from = { gltf, bin }) {
  const { gltf, bin } = from;
  const a = gltf.accessors[accessor];
  const view = gltf.bufferViews[a.bufferView];
  const Type = { 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[a.componentType];
  const n = a.count * { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type];
  if (view.byteStride && view.byteStride !== (n / a.count) * Type.BYTES_PER_ELEMENT) throw new Error('interleaved data');
  const at = bin.byteOffset + (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  return new Type(bin.buffer.slice(at, at + n * Type.BYTES_PER_ELEMENT));
}
const position = read(primitive.attributes.POSITION);
const index = read(primitive.indices);
const glass = read(gltf.meshes[gltf.nodes[visor].mesh].primitives[0].attributes.POSITION);

// The body's separate pieces: vertices at the same place count as one (UV seams split them)
const parent = Uint32Array.from({ length: position.length / 3 }, (_, i) => i);
const root = (i) => {
  while (parent[i] !== i) i = parent[i] = parent[parent[i]];
  return i;
};
const places = new Map();
for (let i = 0; i < parent.length; i++) {
  const key = [0, 1, 2].map((c) => Math.round(position[i * 3 + c] * 1e6)).join();
  if (places.has(key)) parent[i] = places.get(key);
  else places.set(key, i);
}
for (let t = 0; t < index.length; t += 3) {
  parent[root(index[t + 1])] = root(index[t]);
  parent[root(index[t + 2])] = root(index[t]);
}
const lowest = new Map();
for (const i of index) lowest.set(root(i), Math.min(lowest.get(root(i)) ?? Infinity, position[i * 3 + 1]));

const caps = [];
const rest = [];
for (let t = 0; t < index.length; t += 3) {
  (lowest.get(root(index[t])) > PIVOT[1] - 1e-4 ? caps : rest).push(index[t], index[t + 1], index[t + 2]);
}
const pieces = [...lowest.values()].filter((y) => y > PIVOT[1] - 1e-4).length;
if (pieces !== 2) throw new Error(`expected the head's two shells above the neck, found ${pieces} pieces`);

// Rebuild the binary: every view but the old triangle list, then the two new ones
const oldView = gltf.accessors[primitive.indices].bufferView;
if (gltf.accessors.some((a, i) => i !== primitive.indices && a.bufferView === oldView)) throw new Error('shared index view');
const chunks = [];
let size = 0;
const append = (bytes) => {
  const at = size;
  const padded = Buffer.alloc(Math.ceil(bytes.byteLength / 4) * 4);
  padded.set(bytes);
  chunks.push(padded);
  size += padded.length;
  return at;
};
const indexBytes = (list) => {
  const typed = new index.constructor(list);
  return new Uint8Array(typed.buffer);
};
gltf.bufferViews.forEach((view, i) => {
  const bytes = i === oldView ? indexBytes(rest) : bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
  view.byteOffset = append(bytes);
  view.byteLength = bytes.byteLength;
});
const range = (list) => list.reduce(([lo, hi], v) => [Math.min(lo, v), Math.max(hi, v)], [Infinity, -Infinity]);
const setIndices = (accessor, list) => {
  const [lo, hi] = range(list);
  Object.assign(accessor, { count: list.length, min: [lo], max: [hi] });
  return accessor;
};
setIndices(gltf.accessors[primitive.indices], rest).byteOffset = 0;
const bytes = indexBytes(caps);
gltf.bufferViews.push({ buffer: 0, byteOffset: append(bytes), byteLength: bytes.byteLength, target: 34963 });
gltf.accessors.push(
  setIndices({ bufferView: gltf.bufferViews.length - 1, componentType: gltf.accessors[primitive.indices].componentType, type: 'SCALAR' }, caps),
);

gltf.meshes.push({ name: 'HeadCaps', primitives: [{ ...primitive, indices: gltf.accessors.length - 1 }] });
const back = PIVOT.map((v) => -v);
gltf.nodes[visor].translation = back;
gltf.nodes.push({ name: 'HeadCaps', mesh: gltf.meshes.length - 1, translation: back });
gltf.nodes.push({ name: 'head', translation: PIVOT, children: [visor, gltf.nodes.length - 1] });
const scene = gltf.scenes[gltf.scene ?? 0];
scene.nodes = [...scene.nodes.filter((n) => n !== visor), gltf.nodes.length - 1];

// ── The companion
const mini = open(companionInput);
const RAD = Math.PI / 180;
/** The point he sits on, in his own metres */
const UNDER = [0, ...POSE.seat];

/** Sits him down: turns the vertices (and normals) of his legs and tail in place. The parts
 * are told apart by where the pieces of his UV layout are: no piece spans two parts */
function sit(P, N, I) {
  const group = Uint32Array.from({ length: P.length / 3 }, (_, i) => i);
  const top = (i) => {
    while (group[i] !== i) i = group[i] = group[group[i]];
    return i;
  };
  for (let t = 0; t < I.length; t += 3) {
    group[top(I[t + 1])] = top(I[t]);
    group[top(I[t + 2])] = top(I[t]);
  }
  const box = new Map();
  for (let i = 0; i < group.length; i++) {
    const b = box.get(top(i)) ?? { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] };
    for (let c = 0; c < 3; c++) {
      b.lo[c] = Math.min(b.lo[c], P[i * 3 + c]);
      b.hi[c] = Math.max(b.hi[c], P[i * 3 + c]);
    }
    box.set(top(i), b);
  }
  const partOf = ({ lo, hi }) => {
    const [near, far] = lo[0] > 0 ? [lo[0], hi[0]] : [-hi[0], -lo[0]];
    if (near > 0.05 && far < 0.21 && hi[1] < 0.262 && hi[2] > -0.12) return 'leg';
    if (Math.max(-lo[0], hi[0]) < 0.075 && hi[2] < -0.1 && hi[1] < 0.262 && lo[1] < 0.2) return 'tail';
    return 'body';
  };
  const turned = { leg: 0, tail: 0, body: 0 };
  const parts = [];
  /** turns the pair of coordinates (a, b) of vertex i, about a point */
  const turn = (i, a, b, degrees, [pa, pb]) => {
    const [cos, sin] = [Math.cos(degrees * RAD), Math.sin(degrees * RAD)];
    for (const [list, ca, cb] of [[P, pa, pb], [N, 0, 0]]) {
      const [u, v] = [list[i * 3 + a] - ca, list[i * 3 + b] - cb];
      list[i * 3 + a] = ca + u * cos - v * sin;
      list[i * 3 + b] = cb + u * sin + v * cos;
    }
  };
  for (let i = 0; i < group.length; i++) {
    const b = box.get(top(i));
    const part = partOf(b);
    turned[part]++;
    parts[i] = part;
    if (part === 'leg') {
      const side = Math.sign(b.lo[0]);
      turn(i, 1, 2, -POSE.legs, POSE.hip);
      turn(i, 2, 0, side * POSE.splay, [POSE.hip[1], side * 0.12]);
      P[i * 3 + 1] += POSE.up;
    } else if (part === 'tail') turn(i, 1, 2, POSE.tail, POSE.root);
  }
  const lowest = {};
  parts.forEach((part, i) => (lowest[part] = Math.min(lowest[part] ?? Infinity, P[i * 3 + 1])));
  console.log('his vertices:', turned, 'lowest:', lowest);
  if (Math.min(...Object.values(lowest)) < POSE.seat[0] - 0.012) throw new Error('a part of him is still standing, or in the backpack');
}

/** His visor, in his own metres: one pane of glass over the whole recess of his face, domed so
 * it catches the lights as the robot's does. Middle and half: the recess's; edge: how far
 * forward the glass starts, behind the face's rim (0.229); dome: how far it swells from
 * there, flat in the middle and rounding off towards its sides, where the lights catch; corner: its corners' radius; bevel: its edge's; floor: the recess's. UVs, as his
 * lens had them: (0.5, 0.5) in the middle, u to the right and v down, 0–1 over the square */
const GLASS = { middle: [0, 0.71315], half: [0.1278, 0.1293], edge: 0.224, dome: 0.04, corner: 0.012, bevel: 0.005, floor: 0.2145 };
function glassPane() {
  const { middle, half, edge, dome, corner, bevel, floor } = GLASS;
  // the outline: a square with round corners, evenly round it
  const outline = [];
  for (const [sx, sy, from] of [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]]) {
    const c = [sx * (half[0] - corner), sy * (half[1] - corner)];
    for (let i = 0; i <= 6; i++) {
      const a = (from + i * 15) * RAD;
      outline.push([c[0] + corner * Math.cos(a), c[1] + corner * Math.sin(a)]);
    }
    const [x, y] = outline.at(-1);
    const side = from % 180 === 0 ? [-2 * sx * (half[0] - corner), 0] : [0, -2 * sy * (half[1] - corner)];
    for (let i = 1; i < 16; i++) outline.push([x + (side[0] * i) / 16, y + (side[1] * i) / 16]);
  }
  const n = outline.length;
  const swell = (x, y) => edge - bevel + dome * (1 - Math.abs(x / half[0]) ** 2.7) * (1 - Math.abs(y / half[1]) ** 2.7);
  // rings from the middle out to the bevel, then round the bevel, then back to the floor
  const rings = [];
  const inner = 1 - bevel / half[0];
  for (let k = 0; k <= 28; k++) rings.push([(inner * k) / 28, bevel]);
  for (let k = 1; k <= 5; k++) rings.push([inner + (1 - inner) * Math.sin(k * 18 * RAD), bevel * Math.cos(k * 18 * RAD)]);
  const P = [], N = [], UV = [], I = [];
  const point = ([r, up], i) => {
    const [x, y] = outline[(i + n) % n].map((v) => v * r);
    return [x, y, swell(x, y) + up];
  };
  const minus = (a, b) => a.map((v, c) => v - b[c]);
  const add = ([x, y, z], normal) => {
    const l = Math.hypot(...normal);
    P.push(x + middle[0], y + middle[1], z);
    N.push(...normal.map((v) => v / l));
    UV.push(0.5 + x / half[0] / 2, 0.5 - y / half[1] / 2);
  };
  rings.forEach((ring, k) => {
    for (let i = 0; i < n; i++) {
      if (k === 0) { add(point(ring, i), [0, 0, 1]); continue; }
      const out = minus(point(rings[Math.min(k + 1, rings.length - 1)], i), point(rings[k - 1], i));
      const round = minus(point(ring, i + 1), point(ring, i - 1));
      add(point(ring, i), [0, 1, 2].map((c) => out[(c + 1) % 3] * round[(c + 2) % 3] - out[(c + 2) % 3] * round[(c + 1) % 3]));
    }
  });
  for (let i = 0; i < n; i++) {
    const [x, y] = outline[i];
    add([x, y, floor], [x / half[0], y / half[1], 0.01]);
  }
  for (let k = 0; k < rings.length; k++) {
    for (let i = 0; i < n; i++) {
      const [a, b, c, d] = [k * n + i, k * n + ((i + 1) % n), (k + 1) * n + i, (k + 1) * n + ((i + 1) % n)];
      if (k > 0) I.push(a, d, b);
      I.push(a, c, d);
    }
  }
  return { P: new Float32Array(P), N: new Float32Array(N), UV: new Float32Array(UV), I: new Uint16Array(I) };
}

const accessor = (typed, type, extra = {}) => {
  const target = type === 'SCALAR' ? 34963 : 34962;
  gltf.bufferViews.push({ buffer: 0, byteOffset: append(new Uint8Array(typed.buffer)), byteLength: typed.byteLength, target });
  const componentType = { Uint16Array: 5123, Uint32Array: 5125, Float32Array: 5126 }[typed.constructor.name];
  const count = typed.length / { SCALAR: 1, VEC2: 2, VEC3: 3 }[type];
  gltf.accessors.push({ bufferView: gltf.bufferViews.length - 1, componentType, count, type, ...extra });
  return gltf.accessors.length - 1;
};
const bounds = (p) => {
  const axis = [0, 1, 2].map((c) => range(p.filter((_, i) => i % 3 === c)));
  return { min: axis.map((a) => a[0]), max: axis.map((a) => a[1]) };
};
const seated = mini.gltf.nodes.some((n) => n.name === 'companion'); // the site's own model
const partOf = (name) => mini.gltf.meshes[mini.gltf.nodes.find((n) => n.name === name).mesh].primitives[0];
const mesh = partOf(seated ? 'CompanionBody' : 'Companion');
const material = {};
for (const [name, as] of [['Chassis_PBR', 'Chassis_PBR'], ['Visor_Runtime', 'Companion_Lens']]) {
  // his body keeps the robot's material name: the scenes give both the same finish. His visor
  // is the robot's own glass, under its own name so it isn't taken for the robot's visor
  const m = structuredClone(name === 'Visor_Runtime' ? gltf.materials.find((x) => x.name === name) : mini.gltf.materials[mesh.material]);
  m.name = as;
  for (const slot of ['baseColorTexture', 'metallicRoughnessTexture']) {
    const texture = m.pbrMetallicRoughness[slot];
    if (!texture) continue;
    const image = mini.gltf.images[mini.gltf.textures[texture.index].source];
    const view = mini.gltf.bufferViews[image.bufferView];
    const at = view.byteOffset ?? 0;
    const delivered = mini.bin.subarray(at, at + view.byteLength);
    const png = seated ? delivered : await sharp(delivered).resize(SEAT.texture).png({ compressionLevel: 9 }).toBuffer();
    gltf.bufferViews.push({ buffer: 0, byteOffset: append(png), byteLength: png.length });
    gltf.images.push({ name: image.name, mimeType: 'image/png', bufferView: gltf.bufferViews.length - 1 });
    gltf.textures.push({ source: gltf.images.length - 1 });
    texture.index = gltf.textures.length - 1;
  }
  material[name] = gltf.materials.push(m) - 1;
}
const arrays = (m) => [m.attributes.POSITION, m.attributes.NORMAL, m.attributes.TEXCOORD_0, m.indices].map((a) => read(a, mini));
const [P, N, UV, I] = arrays(mesh);
if (!seated) sit(P, N, I);
const parts = [
  { as: 'CompanionBody', name: 'Companion', P, N, UV, I },
  { as: 'CompanionLens', name: 'Visor', ...glassPane() },
];
const children = parts.map(({ as, name, P, N, UV, I }) => {
  gltf.meshes.push({
    name: as,
    primitives: [{
      attributes: { POSITION: accessor(P, 'VEC3', bounds(P)), NORMAL: accessor(N, 'VEC3'), TEXCOORD_0: accessor(UV, 'VEC2') },
      indices: accessor(I, 'SCALAR'),
      material: material[name === 'Visor' ? 'Visor_Runtime' : 'Chassis_PBR'],
    }],
  });
  gltf.nodes.push({ name: as, mesh: gltf.meshes.length - 1, translation: UNDER.map((v) => -v) });
  return gltf.nodes.length - 1;
});
const facing = 180 - SEAT.turn; // his own front is +z, as the robot's
gltf.nodes.push({
  name: 'companion',
  translation: SEAT.at,
  rotation: [0, Math.sin((facing * RAD) / 2), 0, Math.cos((facing * RAD) / 2)],
  scale: [SEAT.scale, SEAT.scale, SEAT.scale],
  children,
});
scene.nodes.push(gltf.nodes.length - 1);
gltf.buffers[0].byteLength = size;

// The robot's head turns about the vertical through PIVOT: the companion has to stay outside
const radius = (x, z) => Math.hypot(x - PIVOT[0], z - PIVOT[2]);
let reach = 0;
for (const i of caps) reach = Math.max(reach, radius(position[i * 3], position[i * 3 + 2]));
for (let i = 0; i < glass.length; i += 3) reach = Math.max(reach, radius(glass[i], glass[i + 2]));
let near = Infinity;
const [sin, cos] = [Math.sin(facing * RAD), Math.cos(facing * RAD)];
/** a point of his, in the robot's metres */
const placed = (P, i) => {
  const [x, y, z] = [0, 1, 2].map((c) => (P[i + c] - UNDER[c]) * SEAT.scale);
  return [SEAT.at[0] + x * cos + z * sin, SEAT.at[1] + y, SEAT.at[2] - x * sin + z * cos];
};
for (const { P } of parts) {
  for (let i = 0; i < P.length; i += 3) {
    const [x, y, z] = placed(P, i);
    if (y > PIVOT[1] - 0.03) near = Math.min(near, radius(x, z));
  }
}
console.log(`robot's head reaches ${(reach * 1000).toFixed(0)} mm, the companion starts at ${(near * 1000).toFixed(0)} mm`);
if (near < reach) throw new Error("the companion is in the way of the robot's head");

const json = Buffer.from(JSON.stringify(gltf));
const jsonChunk = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, ' ')]);
const header = Buffer.alloc(20);
header.write('glTF', 0);
header.writeUInt32LE(2, 4);
header.writeUInt32LE(28 + jsonChunk.length + size, 8);
header.writeUInt32LE(jsonChunk.length, 12);
header.write('JSON', 16);
const binHeader = Buffer.alloc(8);
binHeader.writeUInt32LE(size, 0);
binHeader.write('BIN\0', 4);
writeFileSync(output, Buffer.concat([header, jsonChunk, binHeader, ...chunks]));
console.log(`${output}: body ${rest.length / 3} triangles, head shells ${caps.length / 3}, ${((28 + jsonChunk.length + size) / 1e6).toFixed(2)} MB`);
