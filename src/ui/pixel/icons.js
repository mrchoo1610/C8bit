// Tiny pixel icons for the HUD (rows of '#'/'.'). drawIcon fills each ink pixel with one colour.
export const ICONS = Object.freeze({
  heart: ['.##.##.', '#######', '#######', '#######', '.#####.', '..###..', '...#...'],
  bullet: ['.#.', '###', '###', '###', '###', '###', '###'],
  flash: ['.###.', '.###.', '#####', '#####', '#####', '#####', '.###.'],
  frag: ['..##.', '.#.#.', '#####', '#####', '#####', '#####', '.###.'], // grenade with a pin ring
  follow: ['#..#..', '##.##.', '###.##', '##.##.', '#..#..'], // double chevron >>
  hold: ['#####', '#...#', '#...#', '#...#', '#####'], // stop square
  cross: ['#...#', '.#.#.', '..#..', '.#.#.', '#...#'],
  // P13c: touch buttons, menu marker, results
  play: ['#...', '##..', '###.', '####', '###.', '##..', '#...'], // selection marker
  reload: ['..###.#', '.#...##', '#....#.', '#......', '#.....#', '.#...#.', '..###..'], // clockwise circular arrow, head top-right
  door: ['.#####.', '.#...#.', '.#...#.', '.#..##.', '.#...#.', '.#...#.', '#######'],
  swap: ['.....#.', '#######', '.....#.', '.......', '.#.....', '#######', '.#.....'], // two opposing arrows
  team: ['.##.##.', '.##.##.', '.......', '###.###', '###.###', '###.###', '###.###'], // two operators
  pause: ['##.##', '##.##', '##.##', '##.##', '##.##', '##.##', '##.##'],
  star: ['...#...', '..###..', '#######', '.#####.', '..###..', '.##.##.', '.#...#.'],
});

export const iconSize = (name) => ({ w: ICONS[name][0].length, h: ICONS[name].length });

export function drawIcon(g, name, x, y, color) {
  g.fillStyle = color;
  ICONS[name].forEach((row, j) => {
    for (let i = 0; i < row.length; i++) if (row[i] === '#') g.fillRect(x + i, y + j, 1, 1);
  });
}
