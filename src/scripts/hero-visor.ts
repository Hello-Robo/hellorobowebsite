import { CanvasTexture, Color, Mesh, MeshStandardMaterial, NoColorSpace, type Object3D } from 'three';
import { SPRITES } from './robot-sprites';

/** The micrographics in front of the CMS texts (robot-sprites.ts): a random one each time */
const TEXT_ICONS = ['arrows', 'barcode', 'hr'];

/** A random order that never runs dry, for n choices: round after round of all n, each round
 * shuffled anew, so every one comes up before any comes back, and never the same one twice
 * in a row from one round to the next. pick(i): the i-th (any whole number: the tape runs
 * both ways), the same however often it's asked. Only the rounds near the last one asked
 * for are kept */
function shuffled(n: number) {
  const rounds = new Map<number, number[]>();
  return (i: number) => {
    const r = Math.floor(i / n);
    let round = rounds.get(r);
    if (!round) {
      round = [...Array(n).keys()];
      for (let j = n - 1; j > 0; j--) {
        const k = Math.floor(Math.random() * (j + 1));
        [round[j], round[k]] = [round[k], round[j]];
      }
      const before = rounds.get(r - 1);
      const after = rounds.get(r + 1);
      if (n > 2 && before && round[0] === before[n - 1]) [round[0], round[1]] = [round[1], round[0]];
      if (n > 2 && after && round[n - 1] === after[0]) [round[n - 1], round[n - 2]] = [round[n - 2], round[n - 1]];
      rounds.set(r, round);
      rounds.delete(r - 4);
      rounds.delete(r + 4);
    }
    return round[i - r * n];
  };
}

/** The graphics that run between the CMS texts (Figma: Hello Robo Website 2026 → "strip"):
 * orange on black, exported at 1× into public/images/visor, with their sizes (px) so the
 * tape is laid out before they load, and their boost (see ledMask): line art is boosted so
 * its thin lines light; the pill, a solid shape, isn't, or its small arrow cut-outs fill in.
 * Scale: design units to one of their pixels, the same for all so they keep their sizes to
 * each other from Figma (0.495: the globe group, the tallest, ~51 LEDs high; the octagons
 * and ステレオ a little over a capital letter). Gap: dark design units either side. With no
 * CMS texts they run alone; with motion reduced, one of them, at random, stands still on the visor */
const ART = {
  files: [
    ['/images/visor/art-1.png', 407, 245, 2.6], // globe and bubbles
    ['/images/visor/art-2.png', 418, 92, 2.6], // octagons
    ['/images/visor/art-3.png', 208, 168, 1], // pill with arrows
    ['/images/visor/art-4.png', 132, 134, 2.6], // star
    ['/images/visor/art-5.png', 493, 95, 2.6], // warning, cloud, ステレオ
  ] as const,
  scale: 0.495,
  gap: 40,
};

/** A graphic as LEDs, one canvas pixel each (cols × rows): how much of each LED's cell the
 * orange covers, averaged over the cell, as an LED sign's artwork is made. Read as
 * orange-ness (red less blue): the exports are orange on black, and white where the black
 * shows through (the pill's arrows). Boost: line art's, so a line a third of a cell wide
 * still lights its LEDs. Red with the coverage as alpha, like the ticker's text */
function ledMask(img: HTMLImageElement, cols: number, rows: number, boost: number) {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const src = document.createElement('canvas');
  src.width = w;
  src.height = h;
  const read = src.getContext('2d', { willReadFrequently: true })!;
  read.drawImage(img, 0, 0);
  const px = read.getImageData(0, 0, w, h).data;
  const out = document.createElement('canvas');
  out.width = cols;
  out.height = rows;
  const write = out.getContext('2d')!;
  const cells = write.createImageData(cols, rows);
  for (let r = 0; r < rows; r++) {
    const y0 = Math.floor((r * h) / rows);
    const y1 = Math.max(y0 + 1, Math.floor(((r + 1) * h) / rows));
    for (let c = 0; c < cols; c++) {
      const x0 = Math.floor((c * w) / cols);
      const x1 = Math.max(x0 + 1, Math.floor(((c + 1) * w) / cols));
      let sum = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * w + x) * 4;
          sum += (Math.max(0, px[i] - px[i + 2]) * px[i + 3]) / 65025;
        }
      }
      const cover = sum / ((y1 - y0) * (x1 - x0));
      const i = (r * cols + c) * 4;
      cells.data[i] = 255;
      cells.data[i + 3] = Math.round(Math.min(1, cover * boost) * 255);
    }
  }
  write.putImageData(cells, 0, 0);
  return out;
}

/** The visor is an LED screen: small hexagonal LEDs behind the glass, in straight rows and
 * columns, as an LED sign's are (a honeycomb's staggered rows turn straight strokes into
 * zigzags and round the letters' corners off). Each LED is lit by how much of its cell the
 * graphics cover (the canvas is only their picture, never shown as is). Rows: LEDs over the
 * glass's height (~15 to a capital: the letters' curves read smooth rather than stepped, and
 * each LED is still big enough on screen, ~2.5 pixels, to show as a dot of its own). Aspect:
 * the glass's circumference over its height (0.633 / 0.061 in the model), so the cells come
 * out square although the texture is 8:1. Dot: the LED's half-width (0.5 = touching its
 * neighbours; 0.33 leaves dark gaps of about a third of a cell, a pixel or so on a large
 * retina screen, so every LED reads on its own) */
const LED = { rows: 108, aspect: 10.3, dot: 0.33 };
/** LEDs round the glass: a whole, even number, so the grid closes on itself at the back and
 * the far side (half way round) falls on a column's edge */
const COLUMNS = 2 * Math.round((LED.rows * LED.aspect) / 2);
/** Canvas pixels to an LED column (2: the canvas stays under 4096 wide, the most some
 * phones' GPUs take). The ticker steps one column at a time, as an LED sign does: each step
 * moves the picture by whole pixels, so every LED shows exactly what its neighbour showed and
 * the letters keep one shape all the way round */
const TEXELS = 2;
/** How the screen shines (HDR; the tone mapping rolls off the brightest LEDs). Led: a lit
 * LED. Glow: the soft light hugging the graphics; kept low, or it fills the letters' gaps
 * and runs their details together. Haze: the wide, faint light they spread through the
 * glass. Off: unlit LEDs, a faint glimmer that shows the grid on the dark glass */
const LIGHT = { led: 3.6, glow: 0.35, haze: 0.55, off: 0.072 };
const LED_COLOR = new Color(0xff6b03); // the site's orange (linear)
const LED_OFF = new Color(0x8a7a70).multiplyScalar(LIGHT.off);
const LED_GLSL = /* glsl */ `
uniform vec3 visorGrid; // columns, aspect, dot
uniform vec3 visorLight; // led, glow, haze
uniform vec3 visorColor, visorOff;
uniform float visorFlicker; // the whole screen's brightness
uniform vec3 visorGlitch; // a band of LED rows (from, to, in v) and its brightness
float visorHash(vec2 c) {
  return fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.5453);
}
// The canvas carries the graphics in red, their glow in green and their haze in blue
vec3 visorLeds(vec2 uv) {
  vec2 scale = vec2(visorGrid.x, visorGrid.x / visorGrid.y); // columns, rows
  vec2 p = uv * scale;
  vec2 centre = floor(p) + 0.5;
  vec2 q = abs(p - centre);
  // a hexagon, flat at the sides and pointed at the top and bottom: 0 at the LED's centre,
  // its half-width on its flat sides
  float d = max(q.x, 0.5 * q.x + 0.8660254 * q.y);
  float fw = length(fwidth(p)); // a screen pixel, in cells

  // What this LED shows: how much of its cell the graphics cover — its column's two canvas
  // pixels, read at the row's centre: the column's centre is the seam between them, so one
  // linear read averages both (level 0: a mipmap would mix in its neighbours'). Mostly on or
  // off, as an LED is
  float cover = textureLod(emissiveMap, centre / scale, 0.0).r;
  float lit = smoothstep(0.3, 0.6, cover);
  float r = visorGrid.z;
  // A one-pixel edge (fw is ~1.4 pixels across a diagonal): any softer and, this small, the
  // edges would run over the gaps and the LEDs into each other
  float edge = 0.35 * fw;
  float dotMask = 1.0 - smoothstep(r - edge, r + edge, d);
  float lens = 1.0 - 0.45 * (d / r) * (d / r); // brighter in the middle, like a domed LED
  // Under ~2 screen pixels a cell would shimmer: there the grid fades into its average
  // (fw is ~1.4 / the cell's size in pixels: from 2.2 pixels down to 1.6)
  float area = 3.4641016 * r * r; // the hexagon's share of its cell
  float far = smoothstep(0.64, 0.88, fw);
  float shape = mix(dotMask * lens, area * 0.775, far);
  float tone = 0.93 + 0.14 * visorHash(centre); // no two LEDs quite alike

  vec3 leds = visorColor * (lit * shape * tone * visorLight.x);
  // The glow and the haze are in the glass, even over the LEDs and the gaps: on the lenses
  // alone they'd half-light the unlit LEDs round the graphics and blur their edges. Dithered
  // by half a step: a wide, faint gradient in 8 bits would otherwise show bands
  vec2 halo = texture2D(emissiveMap, uv).gb + (visorHash(gl_FragCoord.xy) - 0.5) / 255.0;
  vec3 glow = visorColor * (max(halo.x, 0.0) * visorLight.y + max(halo.y, 0.0) * visorLight.z);
  // A glitching band cuts out whole rows of LEDs (the row of the LED's centre)
  float row = centre.y / scale.y;
  float power = visorFlicker * mix(1.0, visorGlitch.z, step(visorGlitch.x, row) * step(row, visorGlitch.y));
  vec3 off = visorOff * (mix(dotMask, area, far) * (1.0 - lit * min(power, 1.0)));
  return (leds + glow) * power + off;
}`;

// Designer's 8:1 UV layout: u runs once round the glass (by arc length), its front centred
// on (0.5, 0.5); u 0 / 1 is the back of the head. Face: the u that faces the camera — 0.5,
// the front (the hero); 0, the back (the contact and Robo Radio robots, seen from behind).
// Returns the frame update, with setTexts to change the texts while it runs
export function mountVisor(head: Object3D, still: boolean, visorTexts: string[] = [], face = 0.5) {
  const clean = (list: string[]) => list.map((t) => t?.trim()).filter(Boolean);
  let texts = clean(visorTexts);
  const visor = head.getObjectByName('Visor');
  if (!(visor instanceof Mesh) || !(visor.material instanceof MeshStandardMaterial) ||
      visor.material.name !== 'Visor_Runtime') return;

  // TEXELS pixels to each LED column round the glass, 8:1 like its UVs. Everything on it is
  // laid out in design units (2048 × 256) and drawn at scale S
  const canvas = document.createElement('canvas');
  canvas.width = COLUMNS * TEXELS;
  canvas.height = Math.round(canvas.width / 8);
  const S = canvas.width / 2048;
  const ctx = canvas.getContext('2d')!;
  const texture = new CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = NoColorSpace; // data, not colour: coverage, glow and haze
  visor.material.emissive.set(0xffffff);
  visor.material.emissiveMap = texture;
  const uniforms = {
    visorGrid: { value: [COLUMNS, LED.aspect, LED.dot] },
    visorLight: { value: [LIGHT.led, LIGHT.glow, LIGHT.haze] },
    visorColor: { value: LED_COLOR },
    visorOff: { value: LED_OFF },
    visorFlicker: { value: 1 },
    visorGlitch: { value: [0, 0, 1] },
  };
  visor.material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <emissivemap_pars_fragment>', `#include <emissivemap_pars_fragment>\n${LED_GLSL}`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= visorLeds( vEmissiveMapUv );');
  };
  visor.material.customProgramCacheKey = () => 'visor-leds';
  visor.material.needsUpdate = true;

  // The screen's flicker. All the time, a very faint one, as an LED panel's driver gives: a
  // wobble of a percent or so and a little jitter. And every few seconds (every: the wait,
  // in s) it stutters like a panel with a loose connection: a few quick drops (drops), each
  // to a dim level (dim) for a few frames (off, s) with the screen back on between them (on,
  // s); some of the time (band: the odds) a band of LED rows cuts out instead of the whole
  // screen. None when motion is reduced
  const FLICKER = {
    wobble: 0.012,
    jitter: 0.012,
    every: [4, 12],
    drops: [2, 5],
    dim: [0.08, 0.45],
    off: [0.025, 0.07],
    on: [0.03, 0.11],
    band: 0.35,
  };
  // The ticker's band on the glass in v (top 90, 76 high, of 256), for the cut-out rows
  const ROWS = { from: 0.33, to: 0.67, height: [0.05, 0.14] };
  const between = ([a, b]: number[]) => a + Math.random() * (b - a);
  type Drop = { until: number; level: number; band: number[] | null };
  let clock = 0;
  let stutterAt = between([2, 6]);
  let drops: Drop[] = [];
  function stutter(t: number) {
    const out: Drop[] = [];
    let band: number[] | null = null;
    if (Math.random() < FLICKER.band) {
      const height = between(ROWS.height);
      const from = between([ROWS.from, ROWS.to - height]);
      band = [from, from + height];
    }
    for (let i = Math.round(between(FLICKER.drops)); i > 0; i--) {
      t += between(FLICKER.off);
      out.push({ until: t, level: between(FLICKER.dim), band });
      t += between(FLICKER.on);
      out.push({ until: t, level: 1, band: null });
    }
    return out;
  }
  const glitch = uniforms.visorGlitch.value;
  function flicker(dt: number) {
    if (still) return 1;
    clock += dt;
    const wobble = Math.sin(clock * 9.1) * 0.5 + Math.sin(clock * 23.7 + 1.3) * 0.3 + Math.sin(clock * 3.3) * 0.2;
    let f = 1 - FLICKER.wobble * (1 + wobble) - FLICKER.jitter * Math.random();
    if (clock > stutterAt) {
      drops = stutter(clock);
      stutterAt = clock + between(FLICKER.every);
    }
    while (drops.length && clock > drops[0].until) drops.shift();
    const drop = drops[0];
    if (drop?.band) {
      glitch[0] = drop.band[0];
      glitch[1] = drop.band[1];
      glitch[2] = drop.level;
    } else {
      glitch[2] = 1;
      if (drop) f *= drop.level;
    }
    return f;
  }

  // The side of the glass that faces the camera (face, in u; still: a graphic, there).
  // Moving, the ticker runs all the way round the head, starting just left of it; it comes
  // round from and goes off into the far side (the seam), out of view, under a short fade
  const width = Math.round(448 * S);
  const left = face * canvas.width - width / 2;
  const top = Math.round(90 * S);
  const band = Math.round(76 * S);
  const seamX = ((face + 0.5) % 1) * canvas.width; // on a column's edge: the columns are even
  const seam = Math.round(96 * S);
  // The ticker's speed, in LED columns a second: 38, as fast round the head as 30 of the
  // earlier, larger LEDs; the steps are small enough now to read as a glide
  const SPEED = 38;
  const fade = ctx.createLinearGradient(seamX - seam, 0, seamX + seam, 0);
  fade.addColorStop(0, 'transparent');
  fade.addColorStop(0.5, 'black');
  fade.addColorStop(1, 'transparent');

  // The light in the glass, baked once per piece of the tape from its graphics' shadow alone:
  // a soft glow close round them (green) and a wide haze that spreads over most of the glass
  // (blue). Blurs: their softness (canvas shadowBlur); alpha: their strength; pad: room all
  // round for the haze (in design units: the glass is 256 high, the band 76 at 90)
  const GLOW = { glow: 10, haze: 60, alpha: 1, pad: 88 };
  const pad = Math.round(GLOW.pad * S);
  function haloOf(image: HTMLCanvasElement) {
    const glow = document.createElement('canvas');
    glow.width = image.width + pad * 2;
    glow.height = image.height + pad * 2;
    const halo = glow.getContext('2d')!;
    // Only the shadow lands: the image itself is drawn far off to the left
    const off = glow.width * 4;
    halo.shadowOffsetX = off;
    halo.globalCompositeOperation = 'lighter'; // each into its own channel
    for (const [color, blur] of [['#00ff00', GLOW.glow], ['#0000ff', GLOW.haze]] as const) {
      halo.shadowColor = color;
      halo.shadowBlur = blur * S; // in canvas pixels: the shadow takes no transform
      halo.drawImage(image, pad - off, pad);
    }
    return glow;
  }

  // The site's Alliance No.2, in Medium: the Regular's strokes are too thin to light a full
  // LED. Loaded under a name of its own, so it can't stand in for weight 500 anywhere else on
  // the site; until it's in (or if it fails) the ticker runs in the fallbacks, then redraws
  const font = '52px "Alliance No.2 Visor", "Alliance No.2", "Helvetica Neue", Arial, sans-serif';
  let stale = true; // the text pieces need laying out (again)
  let scroll = 0; // canvas pixels the tape has run since its start
  let lastPixel = -1;
  new FontFace('Alliance No.2 Visor', 'url(/fonts/AllianceNo2-Medium.woff2)')
    .load()
    .then((face) => {
      document.fonts.add(face);
      stale = true; // lay the texts out again, in it
    })
    .catch(() => {});

  // The tape is a run of pieces, each drawn at x (its left end, in canvas pixels) and a whole
  // number of LED columns wide, so every piece falls on the grid the same way
  type Piece = { width: number; glow: (x: number) => void; ink: (x: number) => void };

  /** A piece of the ticker's band (76 design units high, at 90 on the glass): `width` design
   * units wide, drawn by draw in design units, in red (coverage: the shader colours it) */
  function bandPiece(width: number, draw: (ink: CanvasRenderingContext2D) => void): Piece {
    const strip = document.createElement('canvas');
    strip.width = Math.ceil((width * S) / TEXELS) * TEXELS;
    strip.height = Math.round(76 * S);
    const ink = strip.getContext('2d')!;
    ink.setTransform(S, 0, 0, S, 0, 0);
    ink.fillStyle = '#ff0000';
    draw(ink);
    const halo = haloOf(strip);
    return {
      width: strip.width,
      glow: (x: number) => ctx.drawImage(halo, x - pad, top - pad),
      ink: (x: number) => ctx.drawImage(strip, x, top),
    };
  }
  /** A micrographic in front of a CMS text: dots 4 design units square, then a gap of 20 */
  function markPiece(name: string) {
    const rows = SPRITES[name];
    return bandPiece(rows[0].length * 4 + 20, (ink) =>
      rows.forEach((row, y) => {
        for (let i = 0; i < row.length; i++) {
          if (row[i] === '#') ink.fillRect(i * 4, 38 - rows.length * 2 + y * 4, 4, 4);
        }
      }),
    );
  }
  const measure = document.createElement('canvas').getContext('2d')!;
  /** A CMS text, as written (it keeps its case), then a gap of 30 */
  function textPiece(text: string) {
    measure.font = font;
    return bandPiece(Math.ceil(measure.measureText(text).width) + 30, (ink) => {
      ink.font = font;
      ink.fillText(text, 0, 57);
    });
  }
  const marks = TEXT_ICONS.map(markPiece);

  // The graphics between the CMS texts, a piece each: lit LED by LED (ledMask), centred on
  // the ticker's middle, a gap of dark columns either side. Loaded once; until they're in
  // (or if one fails) its gap stays dark, the same width
  const rowPx = canvas.height / LED.rows; // the LED rows' pitch on the canvas
  const gap = Math.round((ART.gap * S) / TEXELS) * TEXELS;
  const arts: Piece[] = ART.files.map(([src, w, h, boost]) => {
    const cols = Math.max(1, Math.round((w * ART.scale * S) / TEXELS));
    const rows = Math.max(1, Math.round((h * ART.scale * LED.rows) / 256));
    const y = (LED.rows / 2 - Math.floor(rows / 2)) * rowPx; // on a row's edge
    let mask: HTMLCanvasElement | null = null;
    let halo: HTMLCanvasElement | null = null;
    const img = new Image();
    img.src = src;
    img
      .decode()
      .then(() => {
        mask = ledMask(img, cols, rows, boost);
        const big = document.createElement('canvas'); // its LEDs at the canvas's size, for the glow
        big.width = cols * TEXELS;
        big.height = Math.ceil(rows * rowPx);
        const b = big.getContext('2d')!;
        b.imageSmoothingEnabled = false;
        b.drawImage(mask, 0, 0, big.width, rows * rowPx);
        halo = haloOf(big);
        lastPixel = -1; // draw it in
      })
      .catch(() => {});
    return {
      width: cols * TEXELS + gap * 2,
      glow: (x: number) => {
        if (halo) ctx.drawImage(halo, x + gap - pad, y - pad);
      },
      ink: (x: number) => {
        if (!mask) return;
        // one canvas pixel to an LED, stretched to its cell: crisp, so each LED reads its own
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(mask, x + gap, y, cols * TEXELS, rows * rowPx);
        ctx.imageSmoothingEnabled = true;
      },
    };
  });

  let pieces: Piece[] = []; // a piece per CMS text
  function compose() {
    pieces = texts.map(textPiece);
    stale = false;
    lastPixel = -1;
  }

  const mod = (a: number, n: number) => ((a % n) + n) % n;
  // The micrographics' order, random (shuffled); a new one each time the tape starts over.
  // Still: one graphic, at random
  let pickArt = shuffled(arts.length);
  let pickMark = shuffled(marks.length);
  const stillArt = arts[Math.floor(Math.random() * arts.length)];
  /** The tape's s-th piece (0 at its start; it runs on both ways). The CMS texts (Home page →
   * Hero (3D) → Visor: text 1–3) in their order, each after a micrographic and followed by
   * one of the five graphics, both in a random order. No texts: the graphics alone */
  function pieceAt(s: number): Piece {
    if (!pieces.length) return arts[pickArt(s)];
    const k = Math.floor(s / 3);
    const m = s - k * 3;
    return m === 0 ? marks[pickMark(k)] : m === 1 ? pieces[mod(k, pieces.length)] : arts[pickArt(k)];
  }
  // The piece at the seam (its index) and where it starts on the tape (canvas pixels from
  // the tape's start): the tape is drawn from there round to the seam again
  let first = 0;
  let firstAt = 0;
  const restart = () => {
    scroll = 0;
    first = 0;
    firstAt = 0;
    pickArt = shuffled(arts.length);
    pickMark = shuffled(marks.length);
    lastPixel = -1;
  };

  const update = (dt: number) => {
    uniforms.visorFlicker.value = flicker(dt);
    if (stale) compose();
    if (!still) scroll += dt * SPEED * TEXELS;
    const pixel = Math.floor(scroll / TEXELS) * TEXELS; // whole columns
    if (pixel === lastPixel) return;
    lastPixel = pixel;
    ctx.fillStyle = 'black';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = 'lighter'; // the graphics onto the glow and haze, adding up
    if (still) {
      // one graphic, centred on the side that faces the camera; twice, a canvas width
      // apart: facing u 0, it straddles the canvas's two ends
      const art = stillArt;
      for (const shift of [0, canvas.width]) {
        const x = Math.round((left + shift + width / 2 - art.width / 2) / TEXELS) * TEXELS;
        ctx.globalAlpha = GLOW.alpha;
        art.glow(x);
        ctx.globalAlpha = 1;
        art.ink(x);
      }
      ctx.globalCompositeOperation = 'source-over';
      texture.needsUpdate = true;
      return;
    }
    // The tape's start on the canvas: on a column's edge, so its columns land on the LEDs'
    const start = Math.round((left + 24 * S) / TEXELS) * TEXELS - pixel;
    while (start + firstAt > seamX) firstAt -= pieceAt(--first).width;
    while (start + firstAt + pieceAt(first).width <= seamX) firstAt += pieceAt(first++).width;
    // All the glow first, then the graphics onto it, both adding up: neighbouring pieces'
    // halos overlap. From the seam round to the seam: the part left of the seam on the canvas
    // wraps in from its right end (u 1 → 0), so the tape runs on unbroken across u 0 / 1
    for (const layer of ['glow', 'ink'] as const) {
      ctx.globalAlpha = layer === 'glow' ? GLOW.alpha : 1;
      for (const [from, to, shift] of [[seamX, canvas.width, 0], [0, seamX, -canvas.width]]) {
        if (to <= from) continue;
        ctx.save();
        ctx.beginPath();
        ctx.rect(from, 0, to - from, canvas.height);
        ctx.clip();
        let s = first;
        let x = start + firstAt + shift;
        while (x - pad < to) {
          const piece = pieceAt(s++);
          if (x + piece.width + pad > from) piece[layer](x);
          x += piece.width;
        }
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = fade;
    for (const shift of [0, canvas.width]) {
      ctx.save();
      ctx.translate(shift, 0); // at u 0 the fade spans the canvas's two ends
      ctx.fillRect(seamX - seam, top - pad, seam * 2, band + pad * 2);
      ctx.restore();
    }
    texture.needsUpdate = true;
  };
  return Object.assign(update, {
    /** new texts: the tape is set again and starts from its beginning */
    setTexts(next: string[]) {
      texts = clean(next);
      restart();
      stale = true;
    },
  });
}
