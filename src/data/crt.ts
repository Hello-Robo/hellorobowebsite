/**
 * The subtle CRT look (first tuned on the Team page's field): faint scanlines and shadow
 * mask, light flicker and static, a soft vignette and gentle colour fringing — so a light
 * picture doesn't look dirty. Used by the Team field and cards, the menu's pictures and the
 * Careers photo strip. Every device (phones start it as it shows).
 */
export const CRT_SUBTLE = {
  scanlines: 14,
  mask: 3,
  flicker: 12,
  noise: 4,
  vignette: 9,
  aberration: 3,
  rollSpeed: 0.35,
};

/**
 * The CRT over the dark, full-screen blocks (Figma 10100:11974): the Work wheel, on desktop
 * and on phones, and the Home Showcase. Only what differs from CrtScreen's defaults.
 */
export const CRT_SCREEN = { flicker: 22, noise: 8, rollSpeed: 0.35 };
