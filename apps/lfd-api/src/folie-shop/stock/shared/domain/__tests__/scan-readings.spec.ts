import { namedList } from "../named-list.js";
import { distinctReadings } from "../scan-readings.js";

describe("distinctReadings", () => {
  it("garde la première lecture d'un identifiant, et retire les blancs du code", () => {
    expect(
      distinctReadings([
        { scanId: "a", code: " X " },
        { scanId: "a", code: "Y" },
        { scanId: "b", code: "X" },
      ]),
    ).toEqual([
      { scanId: "a", code: "X" },
      { scanId: "b", code: "X" },
    ]);
  });
});

describe("namedList", () => {
  it("nomme les cinq premiers et compte le reste", () => {
    expect(namedList(["a"])).toBe("« a »");
    expect(namedList(["a", "b", "c", "d", "e", "f", "g"])).toBe(
      "« a », « b », « c », « d », « e » et 2 de plus",
    );
  });
});
