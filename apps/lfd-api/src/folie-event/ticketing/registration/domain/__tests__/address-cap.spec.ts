import { exceedsAddressCap } from "../address-cap.js";

const line = (ticketTypeId: string, count: number, maxPerOrder = 4) => ({
  ticketTypeId,
  quota: null,
  count,
  maxPerOrder,
});

describe("exceedsAddressCap — le maximum par adresse et par séance (§ 5.2)", () => {
  it("une adresse sans billet peut prendre le maximum", () => {
    expect(exceedsAddressCap([line("t1", 4)], new Map())).toBe(false);
  });

  it("cumule les inscriptions : ce qu'elle tient compte", () => {
    const held = new Map([["t1", 3]]);
    expect(exceedsAddressCap([line("t1", 1)], held)).toBe(false);
    expect(exceedsAddressCap([line("t1", 2)], held)).toBe(true);
  });

  it("juge chaque tarif à son propre maximum", () => {
    const held = new Map([["t1", 4]]);
    expect(exceedsAddressCap([line("t2", 2, 2)], held)).toBe(false);
    expect(exceedsAddressCap([line("t2", 1, 2), line("t1", 1)], held)).toBe(true);
  });
});
