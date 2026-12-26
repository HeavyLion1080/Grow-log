import { describe, expect, test } from "vitest";
import { startingPopStrain, withoutPop } from "./pop-start";

describe("opening Pop seeds from a link (T180)", () => {
  const strains = [{ id: "a" }, { id: "b" }];

  test("starts with the linked strain only if it's listed", () => {
    expect(startingPopStrain(strains, "b")).toBe("b");
    expect(startingPopStrain(strains, "gone")).toBeUndefined();
    expect(startingPopStrain(strains, undefined)).toBeUndefined();
    expect(startingPopStrain(strains, "")).toBeUndefined();
  });

  test("takes pop off the link and keeps the rest", () => {
    expect(withoutPop("?pop=a")).toBe("");
    expect(withoutPop("?pop=a&search=gelato")).toBe("?search=gelato");
    expect(withoutPop("?stage=Veg")).toBe("?stage=Veg");
  });
});
