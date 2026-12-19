import { CanvasTexture, Mesh, MeshStandardMaterial, SRGBColorSpace, type Object3D } from 'three';
import { SPRITES } from './robot-sprites';

interface Here {
  city?: string;
  temp?: number;
  unit?: string;
  weather?: string;
  wind?: number;
  windUnit?: string;
  humidity?: number;
}

function weatherIcon(weather = '') {
  if (/thunder/i.test(weather)) return 'bolt';
  if (/snow/i.test(weather)) return 'snow';
  if (/rain|drizzle|shower/i.test(weather)) return 'rain';
  if (/fog/i.test(weather)) return 'fog';
  if (/clear/i.test(weather)) return 'sun';
  return 'cloud';
}

function messages(here: Here, now: Date) {
  const hour = now.getHours();
  const time = now.toTimeString().slice(0, 5);
  const date = now.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const greeting = hour < 12 ? 'GOOD MORNING' : hour < 18 ? 'GOOD AFTERNOON' : 'GOOD EVENING';
  const parts = [['globe', here.city || greeting]];
  if (here.temp != null) parts.push([weatherIcon(here.weather), `${here.temp}°${here.unit} ${here.weather || ''}`.trim()]);
  parts.push(['target', time], ['checker', date]);
  if (here.wind != null) parts.push(['arrows', `WIND ${here.wind} ${here.windUnit}`]);
  if (here.humidity != null) parts.push(['dashes', `HUMIDITY ${here.humidity}%`]);
  parts.push(['hr', here.city ? greeting : 'HELLO ROBO'], ['dino', '']);
  return parts;
}

// Designer's 8:1 UV layout. The front of the glass is centred on (0.5, 0.5).
export function mountVisor(head: Object3D, still: boolean) {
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
  visor.material.needsUpdate = true;

  const strip = document.createElement('canvas');
  const ink = strip.getContext('2d')!;
  const font = 'bold 52px ui-monospace, Menlo, monospace';
  let here: Here = {};
  let minute = -1;
  let nextFetch = 0;
  let scroll = 0;
  let lastPixel = -1;

  function compose() {
    const now = new Date();
    const parts = messages(here, now);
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
    lastPixel = -1;
  }

  const left = 800;
  const width = 448;
  const fade = ctx.createLinearGradient(left, 0, left + width, 0);
  fade.addColorStop(0, 'black');
  fade.addColorStop(0.09, 'transparent');
  fade.addColorStop(0.91, 'transparent');
  fade.addColorStop(1, 'black');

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
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, 90, width, 76);
    ctx.clip();
    if (still) {
      const scale = Math.min(1, (width - 64) / strip.width);
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.scale(scale, scale);
      ctx.drawImage(strip, -strip.width / 2, -strip.height / 2);
      ctx.restore();
      texture.needsUpdate = true;
      return;
    }
    for (let x = left + 24 - pixel - strip.width; x < left + width; x += strip.width) {
      ctx.drawImage(strip, x, 90);
    }
    ctx.fillStyle = fade;
    ctx.fillRect(left, 90, width, 76);
    ctx.restore();
    texture.needsUpdate = true;
  };
}
