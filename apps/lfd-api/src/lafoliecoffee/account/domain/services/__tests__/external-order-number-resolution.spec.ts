import { effectiveExternalOrderNumber } from "../external-order-number-resolution.js";

describe("effectiveExternalOrderNumber — la valeur propre, sinon l'héritage, sinon non", () => {
  it("un principal ou une société seule : sa valeur propre, non sans réglage", () => {
    expect(effectiveExternalOrderNumber(true, null)).toBe(true);
    expect(effectiveExternalOrderNumber(false, null)).toBe(false);
    expect(effectiveExternalOrderNumber(null, null)).toBe(false);
  });

  it("un site sans dérogation suit « concerne aussi ses sites » de son principal", () => {
    expect(effectiveExternalOrderNumber(null, true)).toBe(true);
    expect(effectiveExternalOrderNumber(null, false)).toBe(false);
  });

  it("la dérogation d'un site l'emporte sur l'héritage, dans les deux sens", () => {
    expect(effectiveExternalOrderNumber(false, true)).toBe(false);
    expect(effectiveExternalOrderNumber(true, false)).toBe(true);
  });
});
