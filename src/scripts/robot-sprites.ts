/** a sprite from a test per dot, w × h */
const grid = (w: number, h: number, on: (x: number, y: number) => boolean) =>
  Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => (on(x, y) ? '#' : '.')).join(''));

/** Mini graphics, at most LED.rows tall (# = lit). Most are the site's own micrographics
 * redrawn for 11 dots: the philosophy badge's arrows, the wireframe globe, the striped "HR"
 * of the Human Robot Department stamp, 人, the barcode, the crosshair, the checkerboard, the
 * kettlebell, the dashes and the contact page's dino; plus weather icons */
export const SPRITES: Record<string, string[]> = {
  arrows: [0, 1, 2, 3, 2, 1, 0].map((n) => { const r = '#'.repeat(n + 1).padEnd(4, '.'); const l = [...r].reverse().join(''); return `${r}.${r}...${l}.${l}`; }),
  globe: grid(11, 11, (x, y) => {
    const dx = x - 5, dy = y - 5, d = Math.hypot(dx, dy);
    if (Math.abs(d - 5) < 0.55) return true;
    if (d >= 5) return false;
    const m = Math.round(Math.sqrt(Math.max(0, 25 - dy * dy)) * 0.55);
    return dx === 0 || dy === 0 || Math.abs(dx) === m || (Math.abs(dy) === 3 && d < 4.6);
  }),
  hr: ['##...##.######.', '...............', '##...##.##...##', '...............', '#######.######.', '...............', '##...##.##..##.', '...............', '##...##.##...##'],
  human: ['....#......', '....#......', '....#......', '....#......', '....##.....', '...#..#....', '...#..#....', '..#....#...', '..#.....#..', '.#.......#.', '#.........#'],
  barcode: (() => {
    const bars = '211213112123111221'.split('').map(Number);
    let row = '';
    bars.forEach((w, i) => (row += (i % 2 ? '.' : '#').repeat(w)));
    return Array.from({ length: 11 }, () => row);
  })(),
  target: grid(11, 11, (x, y) => {
    const dx = x - 5, dy = y - 5, d = Math.hypot(dx, dy);
    return Math.abs(d - 3.6) < 0.5 || d < 0.5 || ((dx === 0 || dy === 0) && d > 1.5);
  }),
  checker: grid(9, 9, (x, y) => (Math.floor(x / 3) + Math.floor(y / 3)) % 2 === 0),
  kettlebell: ['..#####..', '.#.....#.', '.#.....#.', '..#####..', '.#######.', '#########', '#########', '#########', '.#######.', '..#####..'],
  dashes: ['#####..#####..#####', '#####..#####..#####'],
  dino: ['....######.', '....#.####.', '....######.', '....###....', '#..#####...', '#.######...', '########...', '.######....', '..#####....', '...#..#....', '...##.##...'],
  sun: ['.....#.....', '.#...#...#.', '..#.....#..', '....###....', '...#####...', '##.#####.##', '...#####...', '....###....', '..#.....#..', '.#...#...#.', '.....#.....'],
  cloud: ['....####.....', '...######....', '..########...', '.###########.', '#############', '#############', '.###########.'],
  rain: ['....####.....', '..########...', '#############', '.###########.', '.............', '.#..#..#..#..', '#..#..#..#...', '.............', '..#..#..#..#.', '.#..#..#..#..'],
  snow: ['....#....', '.#..#..#.', '..#.#.#..', '...###...', '#########', '...###...', '..#.#.#..', '.#..#..#.', '....#....'],
  fog: ['###########', '...........', '.##########', '...........', '#########..', '...........', '..#########'],
  bolt: ['...###', '..###.', '..##..', '.###..', '.#####', '....##', '...##.', '..##..', '..#...', '.#....', '#.....'],
};
