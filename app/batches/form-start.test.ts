import { describe, expect, test } from "vitest";
import { startingCut, startingPopStrain, withoutParam } from "./form-start";

describe("opening Pop seeds from a link (T180)", () => {
  const strains = [{ id: "a" }, { id: "b" }];

  test("starts with the linked strain only if it's listed", () => {
    expect(startingPopStrain(strains, "b")).toBe("b");
    expect(startingPopStrain(strains, "gone")).toBeUndefined();
    expect(startingPopStrain(strains, undefined)).toBeUndefined();
    expect(startingPopStrain(strains, "")).toBeUndefined();
  });

  test("takes pop off the link and keeps the rest", () => {
    expect(withoutParam("?pop=a", "pop")).toBe("");
    expect(withoutParam("?pop=a&search=gelato", "pop")).toBe("?search=gelato");
    expect(withoutParam("?stage=Veg", "pop")).toBe("?stage=Veg");
  });
});

describe("opening Add batch from a link (T215)", () => {
  const strains = [
    { id: "a", phenos: [{ id: "a1" }] },
    { id: "b", phenos: [{ id: "b1" }, { id: "b2" }] },
  ];

  test("starts with the linked pheno and its strain only if it's listed", () => {
    expect(startingCut(strains, "b2")).toEqual({ strainId: "b", phenoId: "b2" });
    expect(startingCut(strains, "gone")).toBeUndefined();
    expect(startingCut(strains, "")).toBeUndefined();
    expect(startingCut(strains, undefined)).toBeUndefined();
  });

  test("takes only cut off the link", () => {
    expect(withoutParam("?cut=b2&pop=a", "cut")).toBe("?pop=a");
  });
});
