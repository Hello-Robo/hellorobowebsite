/**
 * Sound design — after toyfight.co and pensatori-irrazionali.com: short, quiet UI sounds,
 * synthesized in the browser (Web Audio), so there are no audio files to load or license;
 * only the printer is a recording (public/sounds), loaded by the pages that have it.
 *
 * Every play varies (pitch / level / timing nudged at random):
 *  click    a tiny, quiet tick on press, matched to toyfight.co's button sound: a ~3.1 kHz
 *           blip gone in under 2 ms, with a faint ring for ~20 ms after it
 *  error    a low two-note "nope" when the contact form shows an error, or an NDA project is
 *           clicked (it can't open)
 *  success  a rising three-note robot chirp when the form is sent
 *  print    the contact printer feeding a receipt: a recording of paper rolling through,
 *           as long as the caller says, ending as the paper leaves the rollers (see paper)
 *
 * Browsers only let a page make sound after the visitor has clicked, tapped or pressed a key,
 * so everything is silent until then (on desktop the audio is set up at once, so it plays
 * from the first sound wherever the browser allows it, and after a click everywhere else). Off when the visitor has turned it off
 * (localStorage "sound" = "off"). Presses on buttons and links click on their own (below);
 * the form sounds are called by the contact block. Hovering makes no sound.
 */

type Name = 'click' | 'error' | 'success' | 'print';

const VOLUME = 0.32;

let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let noise: AudioBuffer | null = null;
const last: Partial<Record<Name, number>> = {};
/** least ms between two of the same sound */
const GAP: Record<Name, number> = { click: 40, error: 300, success: 600, print: 500 };

const off = () => {
  try {
    return localStorage.getItem('sound') === 'off';
  } catch {
    return false;
  }
};

/** sets up the audio graph */
function init() {
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  out = ctx.createGain();
  out.gain.value = VOLUME;
  // keep the tops soft
  const soft = ctx.createBiquadFilter();
  soft.type = 'lowpass';
  soft.frequency.value = 9000;
  out.connect(soft).connect(ctx.destination);
  noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.05), ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}

/** The recorded sounds, by name */
const RECORDED: Partial<Record<Name, string>> = { print: '/sounds/paper-feed.mp3' };
const recorded: Partial<Record<Name, { data: Promise<ArrayBuffer>; buffer?: Promise<AudioBuffer> }>> = {};

/** Starts loading a recorded sound, so it's there when it's wanted: called by the pages
 * that play it (the contact printer), not every page */
export function preload(name: Name) {
  const url = RECORDED[name];
  if (!url || recorded[name]) return;
  const data = fetch(url).then((res) => {
    if (!res.ok) throw new Error(`${res.status}`);
    return res.arrayBuffer();
  });
  data.catch(() => {});
  recorded[name] = { data };
  decoded(name);
}

/** A recorded sound, ready to play (decoded once there's audio) */
function decoded(name: Name) {
  const entry = recorded[name];
  if (!entry || !ctx) return null;
  const audio = ctx;
  entry.buffer ??= entry.data.then((data) => audio.decodeAudioData(data));
  entry.buffer.catch(() => {});
  return entry.buffer;
}

/** has the visitor clicked / tapped / pressed a key on this page yet */
const activated = () => navigator.userActivation?.hasBeenActive ?? !!ctx;

/** the audio starts on the visitor's first click / tap / key */
function unlock() {
  if (!ctx) {
    init();
    for (const name of Object.keys(recorded) as Name[]) decoded(name);
  }
  if (!ctx) return;
  if (ctx.state !== 'running') {
    ctx.resume().catch(() => {});
    // Safari only really starts the audio once something plays inside the click itself
    const s = ctx.createBufferSource();
    s.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
    s.connect(ctx.destination);
    s.start();
  }
}
// (iOS only counts the end of a tap, other browsers the start)
for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown']) addEventListener(type, unlock, { passive: true, capture: true });
// set up straight away; browsers that allow sound before a click (a site the visitor often
// plays sound on, or set to allow it) then play from the very first sound. Desktop only:
// on phones it waits for the first tap as before
if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
  try {
    init();
  } catch {
    ctx = null;
  }
}

/** one tone: `f0` falling / rising to `f1`, `dur` s, decaying from `vol` */
function tone(at: number, f0: number, f1: number, dur: number, vol: number, wave: OscillatorType = 'square') {
  if (!ctx || !out) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = wave;
  o.frequency.setValueAtTime(f0, at);
  o.frequency.exponentialRampToValueAtTime(f1, at + dur);
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(vol, at + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(out);
  o.start(at);
  o.stop(at + dur + 0.02);
}

/** The click: a ~1.5 ms sine blip at `freq` (down 37 dB by then), a faint ring of the same
 * pitch for ~20 ms after it, a glint an octave and a half up and a breath of noise */
function tick(at: number, freq: number, vol: number) {
  if (!ctx || !out || !noise) return;
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(vol, at + 0.0003);
  g.gain.exponentialRampToValueAtTime(vol * 0.014, at + 0.0016);
  g.gain.exponentialRampToValueAtTime(vol * 0.0035, at + 0.016);
  g.gain.exponentialRampToValueAtTime(vol * 0.0003, at + 0.024);
  o.connect(g).connect(out);
  o.start(at);
  o.stop(at + 0.03);
  // a glint up top (~10 kHz), gone within a millisecond
  const hi = ctx.createOscillator();
  hi.type = 'sine';
  hi.frequency.value = freq * 3.2;
  const hg = ctx.createGain();
  hg.gain.setValueAtTime(0, at);
  hg.gain.linearRampToValueAtTime(vol * 0.12, at + 0.0002);
  hg.gain.exponentialRampToValueAtTime(vol * 0.002, at + 0.0012);
  hi.connect(hg).connect(out);
  hi.start(at);
  hi.stop(at + 0.004);
  const s = ctx.createBufferSource();
  s.buffer = noise;
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = freq * 1.1;
  band.Q.value = 6;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(vol * 0.2, at);
  ng.gain.exponentialRampToValueAtTime(vol * 0.006, at + 0.0015);
  ng.gain.exponentialRampToValueAtTime(0.00001, at + 0.02);
  s.connect(band).connect(ng).connect(out);
  s.start(at);
  s.stop(at + 0.025);
}

/** `seconds`: how long it lasts (the print sound) */
export function sfx(name: Name, seconds = 6) {
  if (!ctx || off()) return;
  // the browser can suspend audio after the tab was in the background: wake it and play
  // as soon as it's back (allowed: the visitor has already clicked on this page)
  if (ctx.state === 'suspended') {
    // (before the first click this would only be refused, and warned about, every time)
    if (!activated()) return;
    ctx.resume().then(() => ctx?.state === 'running' && sfx(name, seconds), () => {});
    return;
  }
  if (ctx.state !== 'running') return;
  const now = performance.now();
  if (now - (last[name] ?? -1e9) < GAP[name]) return;
  last[name] = now;
  const t = ctx.currentTime + 0.005;
  // every play a little different: pitch, level and timing nudged at random — so a run of
  // clicks never sounds like the same sample over and over
  const p = vary(0.08); // pitch
  const v = vary(0.2); // level
  const d = vary(0.15); // timing
  switch (name) {
    case 'click':
      // matched to toyfight.co's button sound: the same tick every time, only a hair of
      // pitch / level drift
      tick(t, 3150 * vary(0.02), 0.125 * vary(0.08));
      break;
    // the form sounds stay recognisable: one shape, only nudged
    case 'error':
      tone(t, 190 * p, 175 * p, 0.075 * d, 0.3 * v);
      tone(t + 0.11 * d, 150 * p, 135 * p, 0.13 * d, 0.3 * v);
      break;
    case 'print':
      paper(t, seconds, v);
      break;
    case 'success': {
      const q = vary(0.04);
      tone(t, 660 * q, 680 * q, 0.07, 0.16 * v, 'triangle');
      tone(t + 0.08, 990 * q, 1010 * q, 0.07, 0.16 * v, 'triangle');
      tone(t + 0.16, 1320 * q, 1360 * q, 0.22, 0.18 * v, 'triangle');
      break;
    }
  }
}

/** The paper-feed recording (public/sounds/paper-feed.mp3, ~9 s of paper rolling through),
 * in seconds: where the rolling starts; where its ending is taken from, and the click of the
 * paper leaving the rollers in it; the crossfade between the two. Level: as recorded */
const PAPER = { start: 0.18, ending: 8.9, out: 9.2, fade: 0.1, level: 1 };

/** The printer feeding a receipt for `dur` s from `at`: the recording from its start for as
 * long as the paper runs, crossfaded into its own ending so the paper leaves the rollers
 * just as the receipt stops. Played as soon as it's loaded (shortened if it's late); not at
 * all if it can't load */
function paper(at: number, dur: number, vol: number) {
  const buffer = decoded('print');
  if (!buffer) return;
  buffer.then(
    (recording) => {
      if (!ctx) return;
      const audio = ctx;
      const stop = at + dur; // the receipt stops
      const start = Math.max(at, audio.currentTime + 0.005);
      if (start >= stop) return;
      const level = PAPER.level * vol;
      const join = stop - (PAPER.out - PAPER.ending); // the ending comes in here
      // an equal-power crossfade (a quarter sine out, one in): paper is noise, and a straight
      // one would dip in the middle
      const curve = (fadeIn: boolean) =>
        Float32Array.from({ length: 32 }, (_, i) => level * Math.sin(((fadeIn ? i : 31 - i) / 31) * (Math.PI / 2)));
      const play = (offset: number, from: number, fade: 'in' | 'out' | null) => {
        const source = audio.createBufferSource();
        source.buffer = recording;
        const gain = audio.createGain();
        gain.gain.value = fade === 'in' ? 0 : level;
        if (fade) gain.gain.setValueCurveAtTime(curve(fade === 'in'), join, PAPER.fade);
        source.connect(gain).connect(audio.destination); // the full sound: not through the soft top
        source.start(from, offset);
        if (fade === 'out') source.stop(join + PAPER.fade + 0.01);
      };
      // the rolling, from its start, out under the ending
      if (start < join) play(PAPER.start + (start - at), start, 'out');
      // the ending (from part way in, if it's that late)
      play(PAPER.ending + Math.max(0, start - join), Math.max(start, join), start < join ? 'in' : null);
    },
    () => {},
  );
}

/** 1 ± up to `amount`, at random */
const vary = (amount: number) => 1 + (Math.random() * 2 - 1) * amount;

// a click on every press of a button or link (the contact block's cards and steps included)
addEventListener(
  'click',
  (e) => {
    if ((e.target as Element).closest?.('a[href], button, [role="button"], .contact__card')) sfx('click');
  },
  { capture: true },
);

