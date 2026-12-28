import { expect, it } from "vitest";
import { appAddress } from "./address";
import { qrCode } from "./qr";

const drawn = (text: string) => qrCode(text).map((row) => row.map((dark) => (dark ? "#" : ".")).join(""));

it("draws a code that an outside scanner read", () => {
  expect(drawn("https://example.com/t/1")).toEqual([
    "#######.###...#.#...#.#######",
    "#.....#.#.#####..#.##.#.....#",
    "#.###.#.##.#..#.#...#.#.###.#",
    "#.###.#.#.#.##....##..#.###.#",
    "#.###.#.#####.#.####..#.###.#",
    "#.....#...###..#..##..#.....#",
    "#######.#.#.#.#.#.#.#.#######",
    "........#.#...#....#.........",
    ".##.#.##...##.#....##.#.#####",
    ".##.##.####.#..#...##.##..#.#",
    "##.##.#......#.##..##..#.#.##",
    ".#...#...#...#...##.###.#..#.",
    "#..####.##....#.##.#..##.....",
    "....#..##.###.#.###.####...##",
    "...#.##....####.#.#...##..###",
    "##.#.#.#..#.#.#..####..#....#",
    "###.#.#.#..#.##.#.#...#..#..#",
    "....##..###...######.#.#..###",
    "#...###.###.#.###.#..#..#####",
    ".##.##.##..####.##.#..#..#..#",
    "#..##.###...#..###..#####..##",
    "........####.#.....##...#..##",
    "#######.#........#.##.#.#.###",
    "#.....#....#...##...#...#..##",
    "#.###.#.###.#.......######.#.",
    "#.###.#..##.####....##..#.#..",
    "#.###.#.##..###....#...###..#",
    "#.....#.##.##..#.#.#..##...#.",
    "#######..###.#..##.#....##.##",
  ]);
});

it("grows with the text, and says when it's too long", () => {
  expect(qrCode("a").length).toBe(21);
  // An app address with an ID.
  expect(qrCode(`https://example.com/p/${"0".repeat(36)}`).length).toBe(37);
  // The biggest size also draws its version.
  expect(qrCode("a".repeat(130)).length).toBe(53);
  expect(() => qrCode("a".repeat(131))).toThrow("too long");
});

it("only prints a safe web address", () => {
  expect(appAddress({ APP_ADDRESS: " https://example.com/some/page " })).toBe("https://example.com");
  expect(appAddress({ APP_ADDRESS: "http://example.com" })).toBeUndefined();
  expect(appAddress({ APP_ADDRESS: "example.com" })).toBeUndefined();
  expect(appAddress({})).toBeUndefined();
});
