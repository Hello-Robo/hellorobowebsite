import { CanvasTexture, Mesh, MeshStandardMaterial, SRGBColorSpace, type Object3D } from 'three';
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

/** The CRT glass over the visor's light: a fine honeycomb (the hexagonal shadow mask of the
 * site's CRT shader, CrtScreen's maskType 2) that darkens the graphics along thin cell walls.
 * It's fixed to the glass, so the ticker scrolls under it. Rows: hex rows over the glass's
 * height. Aspect: the glass's circumference over its height (0.633 / 0.061 in the model), so
 * the cells come out regular although the texture is 8:1. Wall: the wall's half-width
 * (cell = 1); depth: how much a wall darkens. Smaller than ~3 screen pixels a cell would
 * shimmer, so there the grid fades into its average */
const HEX = { rows: 46, aspect: 10.3, wall: 0.07, depth: 0.55 };
const HEX_GLSL = /* glsl */ `
uniform vec4 visorHex; // rows, aspect, wall, depth
float visorHexEdge(vec2 p) {
  const vec2 s = vec2(1.0, 1.7320508);
  vec4 c = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
  vec4 h = vec4(p - c.xy * s, p - (c.zw + 0.5) * s);
  vec2 q = abs(dot(h.xy, h.xy) < dot(h.zw, h.zw) ? h.xy : h.zw);
  return 0.5 - max(dot(q, s * 0.5), q.x); // 0 on a cell wall, 0.5 at its centre
}
float visorHexMask(vec2 uv) {
  vec2 p = uv * vec2(visorHex.y, 1.0) * visorHex.x;
  float fw = length(fwidth(p));
  float wall = 1.0 - smoothstep(visorHex.z, visorHex.z + fw, visorHexEdge(p));
  float inner = 1.0 - 2.0 * visorHex.z;
  float mean = 1.0 - visorHex.w * (1.0 - inner * inner);
  float mask = (1.0 - visorHex.w * wall) / mean; // the average brightness stays the same
  return mix(mask, 1.0, smoothstep(0.25, 0.45, fw));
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
  texture.colorSpace = SRGBColorSpace;
  visor.material.emissive.set(0xffffff);
  visor.material.emissiveMap = texture;
  visor.material.onBeforeCompile = (shader) => {
    shader.uniforms.visorHex = { value: [HEX.rows, HEX.aspect, HEX.wall, HEX.depth] };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${HEX_GLSL}`)
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance *= visorHexMask( vEmissiveMapUv );',
      );
  };
  visor.material.customProgramCacheKey = () => 'visor-hex';
  visor.material.needsUpdate = true;

  const strip = document.createElement('canvas');
  const ink = strip.getContext('2d')!;
  // The light's glow on the glass: a soft orange halo baked once per message (the strip's
  // shadow only) and laid under the sharp graphics. Blur: the halo's softness (canvas
  // shadowBlur); passes: shadows stacked for a denser core (the texture is decoded from
  // sRGB, so a faint halo all but disappears); alpha: its strength; pad: room above and
  // below the band for it
  const GLOW = { blur: 14, passes: 1, alpha: 0.9, pad: 24 };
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
    ink.fillStyle = '#ff6b03';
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
    halo.shadowColor = '#ff6b03';
    halo.shadowBlur = GLOW.blur;
    halo.shadowOffsetX = off;
    for (let pass = 0; pass < GLOW.passes; pass++) {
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
      ctx.drawImage(strip, -strip.width / 2, -strip.height / 2);
      ctx.restore();
      texture.needsUpdate = true;
      return;
    }
    let x = left + 24 - pixel;
    x -= Math.ceil(x / strip.width) * strip.width; // the first copy starts at or left of u 0
    for (; x < canvas.width; x += strip.width) {
      ctx.globalAlpha = GLOW.alpha;
      ctx.drawImage(glow, x, top - GLOW.pad);
      ctx.globalAlpha = 1;
      ctx.drawImage(strip, x, top);
    }
    ctx.fillStyle = back;
    ctx.fillRect(0, top - GLOW.pad, canvas.width, band + GLOW.pad * 2);
    texture.needsUpdate = true;
  };
}
