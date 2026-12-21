import { CanvasTexture, Color, Mesh, MeshStandardMaterial, NoColorSpace, type Object3D } from 'three';
import { SPRITES } from './robot-sprites';

interface Here {
  city?: string;
  temp?: number;
  unit?: string;
  weather?: string;
}

function weatherIcon(weather = '') {
  if (/thunder/i.test(weather)) return 'bolt';
  if (/snow/i.test(weather)) return 'snow';
  if (/rain|drizzle|shower/i.test(weather)) return 'rain';
  if (/fog/i.test(weather)) return 'fog';
  if (/clear/i.test(weather)) return 'sun';
  return 'cloud';
}

/** The sprite in front of each CMS text, by its place (1–3) */
const TEXT_ICONS = ['arrows', 'barcode', 'hr'];

/** The ticker: each CMS text (Home page → Hero (3D) → Visor: text 1–3), then the live info
 * after it — the visitor's city (a greeting until it's known), their weather and the time.
 * No texts: the live info alone */
function messages(here: Here, now: Date, texts: string[]) {
  const hour = now.getHours();
  const time = now.toTimeString().slice(0, 5);
  const greeting = hour < 12 ? 'GOOD MORNING' : hour < 18 ? 'GOOD AFTERNOON' : 'GOOD EVENING';
  const live = [['globe', here.city || greeting]];
  if (here.temp != null) live.push([weatherIcon(here.weather), `${here.temp}°${here.unit} ${here.weather || ''}`.trim()]);
  live.push(['target', time]);
  if (!texts.length) return live;
  return texts.flatMap((text, i) => [[TEXT_ICONS[i % TEXT_ICONS.length], text], ...live]);
}

/** The visor is an LED screen: a honeycomb of small hexagonal LEDs behind the glass, each
 * one lit by the graphics under its centre (the canvas is only their picture, never shown
 * as is). Rows: the grid's unit over the glass's height (hex rows sit 0.866 of it apart:
 * ~72 LED rows, ~10 to a capital). Aspect: the glass's circumference over its height (0.633
 * / 0.061 in the model), so the cells come out regular although the texture is 8:1. Dot: the
 * LED's size (0.5 = touching its neighbours; 0.33 leaves a dark gap of a third of a cell,
 * ~2 screen pixels on a large retina screen, so every LED reads on its own). Lod: the
 * texture level an LED reads; a cell spans ~3–4 texels, so 1.5 averages the graphics over it
 * and the LEDs switch as the ticker runs under them */
const LED = { rows: 62, aspect: 10.3, dot: 0.33, lod: 1.5 };
/** How the screen shines (HDR; the tone mapping rolls off the brightest LEDs). Led: a lit
 * LED. Glow: the soft light hugging the graphics, on the LEDs' lenses. Haze: the wide, faint
 * light they spread through the glass. Off: unlit LEDs, a faint glimmer that shows the grid
 * on the dark glass */
const LIGHT = { led: 3.2, glow: 0.6, haze: 0.75, off: 0.045 };
const LED_COLOR = new Color(0xff6b03); // the site's orange (linear)
const LED_OFF = new Color(0x8a7a70).multiplyScalar(LIGHT.off);
const LED_GLSL = /* glsl */ `
uniform vec4 visorGrid; // rows, aspect, dot, lod
uniform vec3 visorLight; // led, glow, haze
uniform vec3 visorColor, visorOff;
uniform float visorFlicker; // the whole screen's brightness
uniform vec3 visorGlitch; // a band of LED rows (from, to, in v) and its brightness
float visorHash(vec2 c) {
  return fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.5453);
}
// The canvas carries the graphics in red, their glow in green and their haze in blue
vec3 visorLeds(vec2 uv) {
  const vec2 s = vec2(1.0, 1.7320508);
  vec2 scale = vec2(visorGrid.y, 1.0) * visorGrid.x;
  vec2 p = uv * scale;
  vec4 c = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
  vec4 h = vec4(p - c.xy * s, p - (c.zw + 0.5) * s);
  bool first = dot(h.xy, h.xy) < dot(h.zw, h.zw);
  vec2 centre = first ? c.xy * s : (c.zw + 0.5) * s;
  vec2 q = abs(first ? h.xy : h.zw);
  float d = max(dot(q, s * 0.5), q.x); // 0 at the LED's centre, 0.5 on its cell's wall
  float fw = length(fwidth(p)); // a screen pixel, in cells

  // What this LED shows: the graphics averaged over its cell (an explicit level: the
  // centre is the same all over the cell, so the derivatives would pick the wrong one)
  // Mostly on or off, as an LED is: only the LEDs right on a letter's edge sit in between
  float lit = smoothstep(0.25, 0.6, textureLod(emissiveMap, centre / scale, visorGrid.w).r);
  float r = visorGrid.z;
  // A one-pixel edge (fw is ~1.4 pixels across a diagonal): any softer and, this small, the
  // edges would run over the gaps and the LEDs into each other
  float edge = 0.35 * fw;
  float dotMask = 1.0 - smoothstep(r - edge, r + edge, d);
  float lens = 1.0 - 0.45 * (d / r) * (d / r); // brighter in the middle, like a domed LED
  // Under ~3 screen pixels a cell would shimmer: there the grid fades into its average
  float area = (r / 0.5) * (r / 0.5);
  float far = smoothstep(0.35, 0.6, fw);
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
// on (0.5, 0.5); u 0 / 1 is the back of the head.
export function mountVisor(head: Object3D, still: boolean, visorTexts: string[] = []) {
  const texts = visorTexts.map((t) => t?.trim()).filter(Boolean);
  const visor = head.getObjectByName('Visor');
  if (!(visor instanceof Mesh) || !(visor.material instanceof MeshStandardMaterial) ||
      visor.material.name !== 'Visor_Runtime') return;

  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const texture = new CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = NoColorSpace; // data, not colour: coverage, glow and haze
  visor.material.emissive.set(0xffffff);
  visor.material.emissiveMap = texture;
  const uniforms = {
    visorGrid: { value: [LED.rows, LED.aspect, LED.dot, LED.lod] },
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

  const strip = document.createElement('canvas');
  const ink = strip.getContext('2d')!;
  // The light in the glass, baked once per message from the strip's shadow alone: a soft
  // glow close round the graphics (green) and a wide haze that spreads over most of the
  // glass (blue). Blurs: their softness (canvas shadowBlur); alpha: their strength; pad: room
  // above and below the band for the haze (the glass is 256 high, the band 76 at 90)
  const GLOW = { glow: 10, haze: 60, alpha: 1, pad: 88 };
  const glow = document.createElement('canvas');
  const halo = glow.getContext('2d')!;
  const font = 'bold 52px ui-monospace, Menlo, monospace';
  let here: Here = {};
  let minute = -1;
  let nextFetch = 0;
  let scroll = 0;
  let lastPixel = -1;

  function compose() {
    const now = new Date();
    const parts = messages(here, now, texts);
    if (still) {
      const place = here.city || now.toTimeString().slice(0, 5);
      const temp = here.temp == null ? '' : ` ${here.temp}°${here.unit}`;
      parts.splice(0, parts.length, [here.temp == null ? 'globe' : weatherIcon(here.weather), place + temp]);
    }
    ink.font = font;
    const items = parts.map(([icon, label]) => {
      const rows = SPRITES[icon];
      const text = label.toUpperCase();
      const width = rows[0].length * 4 + 20 + Math.ceil(ink.measureText(text).width) + 30;
      return { rows, text, width };
    });
    strip.width = items.reduce((sum, item) => sum + item.width, 0);
    strip.height = 76;
    ink.font = font;
    ink.fillStyle = '#ff0000'; // coverage: the shader colours it
    let x = 0;
    for (const { rows, text, width } of items) {
      rows.forEach((row, y) => {
        for (let i = 0; i < row.length; i++) {
          if (row[i] === '#') ink.fillRect(x + i * 4, 38 - rows.length * 2 + y * 4, 4, 4);
        }
      });
      ink.fillText(text, x + rows[0].length * 4 + 20, 57);
      x += width;
    }
    // Only the shadow lands on the glow canvas: the strip itself is drawn far off to the
    // left. Moving, the tape repeats, so the neighbouring copies' halos wrap in at the ends
    glow.width = strip.width;
    glow.height = strip.height + GLOW.pad * 2;
    const off = glow.width * 4;
    halo.shadowOffsetX = off;
    halo.globalCompositeOperation = 'lighter'; // each into its own channel
    for (const [color, blur] of [['#00ff00', GLOW.glow], ['#0000ff', GLOW.haze]] as const) {
      halo.shadowColor = color;
      halo.shadowBlur = blur;
      for (const k of still ? [0] : [-1, 0, 1]) halo.drawImage(strip, k * strip.width - off, GLOW.pad);
    }
    lastPixel = -1;
  }

  // The front of the glass (still: one line, centred there). Moving, the ticker runs all the
  // way round the head, starting just left of the front; the tape's two ends meet at the
  // back (u 0 / 1), out of view, under a short fade
  const left = 800;
  const width = 448;
  const top = 90;
  const band = 76;
  const seam = 96 / canvas.width;
  const back = ctx.createLinearGradient(0, 0, canvas.width, 0);
  back.addColorStop(0, 'black');
  back.addColorStop(seam, 'transparent');
  back.addColorStop(1 - seam, 'transparent');
  back.addColorStop(1, 'black');

  return (dt: number) => {
    uniforms.visorFlicker.value = flicker(dt);
    const now = Date.now();
    if (now >= nextFetch) {
      nextFetch = now + 10 * 60_000;
      fetch('/api/here', { signal: AbortSignal.timeout(6000) })
        .then(r => r.ok ? r.json() : null)
        .then(data => {
          if (!data) return;
          if (data.city !== here.city) scroll = 0;
          here = data;
          minute = -1;
        })
        .catch(() => {}); // The visitor's clock and date work offline.
    }
    if (minute !== Math.floor(now / 60_000)) {
      minute = Math.floor(now / 60_000);
      compose();
    }
    if (!still) scroll = (scroll + dt * 78) % strip.width;
    const pixel = Math.floor(scroll);
    if (pixel === lastPixel) return;
    lastPixel = pixel;
    ctx.fillStyle = 'black';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (still) {
      const scale = Math.min(1, (width - 64) / strip.width);
      ctx.save();
      ctx.beginPath();
      ctx.rect(left, top - GLOW.pad, width, band + GLOW.pad * 2);
      ctx.clip();
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.scale(scale, scale);
      ctx.globalAlpha = GLOW.alpha;
      ctx.drawImage(glow, -strip.width / 2, -strip.height / 2 - GLOW.pad);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'lighter'; // the graphics onto the glow and haze, not over them
      ctx.drawImage(strip, -strip.width / 2, -strip.height / 2);
      ctx.restore();
      texture.needsUpdate = true;
      return;
    }
    let first = left + 24 - pixel;
    first -= Math.ceil(first / strip.width) * strip.width; // the first copy starts at or left of u 0
    ctx.globalAlpha = GLOW.alpha;
    for (let x = first; x < canvas.width; x += strip.width) ctx.drawImage(glow, x, top - GLOW.pad);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'lighter'; // the graphics onto the glow and haze, not over them
    for (let x = first; x < canvas.width; x += strip.width) ctx.drawImage(strip, x, top);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = back;
    ctx.fillRect(0, top - GLOW.pad, canvas.width, band + GLOW.pad * 2);
    texture.needsUpdate = true;
  };
}
