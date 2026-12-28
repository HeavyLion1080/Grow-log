import { describe, expect, it } from "vitest";
import { amountText, readRecipe } from "./recipes";

const read = (rows: [string, string, string][], name = "Bloom") =>
  readRecipe(name, { products: rows.map((r) => r[0]), amounts: rows.map((r) => r[1]), units: rows.map((r) => r[2]) });

describe("readRecipe", () => {
  it("keeps the products in order and skips empty rows", () => {
    expect(read([["Core", "3.2", "g"], ["", "", "g"], [" Cleanse ", "0,5", "ml"]], " Bloom ")).toEqual({
      name: "Bloom",
      products: [
        { product: "Core", perGallon: 3.2, unit: "g" },
        { product: "Cleanse", perGallon: 0.5, unit: "ml" },
      ],
    });
  });
  it.each<[string, [string, string, string][], string]>([
    ["", [["Core", "3", "g"]], "Recipe name is required."],
    ["Bloom", [["", "", "g"]], "Add at least one product."],
    ["Bloom", [["Core", "3", "g"], ["", "2", "g"]], "Product 2 needs a name."],
    ["Bloom", [["Core", "", "g"]], "Type how much Core goes in a gallon."],
    ["Bloom", [["Core", "0", "g"]], "Core must be from 0.01 to 1000."],
    ["Bloom", [["Core", "3", "tsp"]], "Pick g or ml for Core."],
    ["Bloom", Array.from({ length: 21 }, () => ["Core", "3", "g"]), "A recipe can have up to 20 products."],
  ])("refuses %j %j", (name, rows, error) => {
    expect(read(rows, name)).toEqual({ error });
  });
});

it("says how much to mix", () => {
  const core = { product: "Core", perGallon: 3.2, unit: "g" as const };
  expect([amountText(core, 50), amountText(core, 0.1), amountText({ ...core, perGallon: 40 }, 50)]).toEqual(["160 g", "0.32 g", "2,000 g"]);
});
