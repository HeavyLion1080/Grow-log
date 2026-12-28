// Draws QR codes (T138), without a package. Plain functions: text in, dark and light squares out.
// Byte mode, error correction level Q, so a code still scans with a quarter of it dirty or scratched.
// Checked against an outside decoder; `qr.test.ts` holds known-good codes.

/** Per version (its size), from 1: error correction bytes per block, then [blocks, data bytes in each]. */
const BLOCKS: [number, ...[number, number][]][] = [
  [13, [1, 13]],
  [22, [1, 22]],
  [18, [2, 17]],
  [26, [2, 24]],
  [18, [2, 15], [2, 16]],
  [24, [4, 19]],
  [18, [2, 14], [4, 15]],
  [22, [4, 18], [2, 19]],
  [20, [4, 16], [4, 17]],
];
const ALIGNMENT = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46]];
const LEVEL_Q = 0b11;

const dataBytes = ([, ...groups]: (typeof BLOCKS)[number]) => groups.reduce((n, [count, size]) => n + count * size, 0);

// Multiplying in the field QR codes use, GF(256).
const EXP: number[] = [1];
for (let i = 1; i < 255; i++) EXP.push((EXP[i - 1] << 1) ^ (EXP[i - 1] > 127 ? 0x11d : 0));
const LOG = new Map(EXP.map((v, i) => [v, i]));
const times = (a: number, b: number) => (a === 0 || b === 0 ? 0 : EXP[(LOG.get(a)! + LOG.get(b)!) % 255]);

/** The Reed-Solomon bytes that let a scanner repair a block. */
function correction(data: number[], size: number): number[] {
  let generator = [1];
  for (let i = 0; i < size; i++) {
    const next = [...generator, 0];
    generator.forEach((g, j) => (next[j + 1] ^= times(g, EXP[i])));
    generator = next;
  }
  const rest = [...data, ...Array<number>(size).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const lead = rest[i];
    generator.forEach((g, j) => (rest[i + j] ^= times(g, lead)));
  }
  return rest.slice(data.length);
}

/** The text's bytes, split in blocks, with their correction, in the order they're drawn. */
function codewords(text: Uint8Array, version: number): number[] {
  const [size, ...groups] = BLOCKS[version - 1];
  const total = dataBytes(BLOCKS[version - 1]);
  let bits = "0100" + text.length.toString(2).padStart(8, "0") + [...text].map((b) => b.toString(2).padStart(8, "0")).join("");
  bits += "0".repeat(Math.min(4, total * 8 - bits.length));
  bits += "0".repeat((8 - (bits.length % 8)) % 8);
  const bytes = bits.match(/.{8}/g)!.map((b) => parseInt(b, 2));
  for (let i = 0; bytes.length < total; i++) bytes.push(i % 2 === 0 ? 0xec : 0x11);
  const blocks = groups.flatMap(([count, length]) => Array.from({ length: count }, () => bytes.splice(0, length)));
  const weave = (rows: number[][]) => Array.from({ length: Math.max(...rows.map((r) => r.length)) }, (_, i) => rows.flatMap((r) => (i < r.length ? [r[i]] : []))).flat();
  return [...weave(blocks), ...weave(blocks.map((b) => correction(b, size)))];
}

/** A value followed by its check bits (BCH), for the format and version. */
function withCheck(value: number, generator: number, checkBits: number): number {
  let rest = value << checkBits;
  for (let i = rest.toString(2).length; i > checkBits; i = rest.toString(2).length) rest ^= generator << (i - checkBits - 1);
  return (value << checkBits) | rest;
}

const MASKS: ((r: number, c: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

/** How hard a code is to scan: long runs, blocks, false corners, too dark or light. Lower is better. */
function penalty(grid: boolean[][]): number {
  const size = grid.length;
  const lines = [...grid, ...grid.map((_, c) => grid.map((row) => row[c]))].map((l) => l.map(Number).join(""));
  let sum = 0;
  for (const line of lines) {
    for (const run of line.match(/0{5,}|1{5,}/g) ?? []) sum += run.length - 2;
    sum += 40 * [...line.matchAll(/(?=00001011101|10111010000)/g)].length;
  }
  for (let r = 1; r < size; r++) {
    for (let c = 1; c < size; c++) {
      if (grid[r][c] === grid[r - 1][c] && grid[r][c] === grid[r][c - 1] && grid[r][c] === grid[r - 1][c - 1]) sum += 3;
    }
  }
  const dark = grid.flat().filter(Boolean).length / size ** 2;
  return sum + 10 * Math.floor(Math.abs(dark * 100 - 50) / 5);
}

/** The code's squares by row, true is dark. It needs an empty edge of 4 squares around it. */
export function qrCode(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text);
  // 4 bits for the mode and 8 for the length come first.
  const version = BLOCKS.findIndex((b) => dataBytes(b) >= bytes.length + 2) + 1;
  if (version === 0) throw new Error("That's too long for a QR code.");
  const size = version * 4 + 17;
  const grid: (boolean | undefined)[][] = Array.from({ length: size }, () => Array(size).fill(undefined));

  const square = (row: number, col: number, reach: number, isDark: (away: number) => boolean) => {
    for (let r = -reach; r <= reach; r++) {
      for (let c = -reach; c <= reach; c++) {
        if (grid[row + r] && col + c >= 0 && col + c < size) grid[row + r][col + c] = isDark(Math.max(Math.abs(r), Math.abs(c)));
      }
    }
  };
  for (const [r, c] of [[3, 3], [3, size - 4], [size - 4, 3]]) square(r, c, 4, (away) => away !== 2 && away !== 4);
  const spots = ALIGNMENT[version - 1];
  const last = spots.at(-1);
  for (const r of spots) {
    for (const c of spots) {
      if (!(r === 6 && c === 6) && !(r === 6 && c === last) && !(r === last && c === 6)) square(r, c, 2, (away) => away !== 1);
    }
  }
  for (let i = 8; i < size - 8; i++) grid[6][i] = grid[i][6] = i % 2 === 0;

  const drawFormat = (mask: number) => {
    const format = withCheck((LEVEL_Q << 3) | mask, 0b10100110111, 10) ^ 0b101010000010010;
    for (let i = 0; i < 15; i++) {
      const isDark = ((format >> i) & 1) === 1;
      grid[i < 6 ? i : i < 8 ? i + 1 : size - 15 + i][8] = isDark;
      grid[8][i < 8 ? size - 1 - i : i === 8 ? 7 : 14 - i] = isDark;
    }
    grid[size - 8][8] = true;
  };
  drawFormat(0);
  if (version >= 7) {
    const info = withCheck(version, 0b1111100100101, 12);
    for (let i = 0; i < 18; i++) {
      const [a, b] = [Math.floor(i / 3), size - 11 + (i % 3)];
      grid[a][b] = grid[b][a] = ((info >> i) & 1) === 1;
    }
  }

  // The data goes up and down in columns of two, from the bottom right, around what's drawn already.
  const bits = codewords(bytes, version).flatMap((b) => Array.from({ length: 8 }, (_, i) => ((b >> (7 - i)) & 1) === 1));
  const free: [number, number][] = [];
  for (let right = size - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right = 5;
    for (let i = 0; i < size; i++) {
      const r = up ? size - 1 - i : i;
      for (const c of [right, right - 1]) if (grid[r][c] === undefined) free.push([r, c]);
    }
  }
  const drawn = MASKS.map((isFlipped, mask) => {
    drawFormat(mask);
    free.forEach(([r, c], i) => (grid[r][c] = (bits[i] ?? false) !== isFlipped(r, c)));
    return grid.map((row) => row.map((v) => v === true));
  });
  return drawn.reduce((best, next) => (penalty(next) < penalty(best) ? next : best));
}
