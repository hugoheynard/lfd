import { activationCarrierOf } from "../activation-carrier.projection.js";

const AT = "2026-03-01T10:00:00.000Z";
const CARRIER = { id: "cmp_principal", name: "PURPLE SKI" };

describe("activationCarrierOf", () => {
  it("nomme le principal d'une activation portée", () => {
    const payload = { subjectLabel: "Site", activatedAt: AT, mode: "carried", carriedBy: CARRIER };
    expect(activationCarrierOf("company.activated", payload)).toEqual(CARRIER);
  });

  it("ne nomme personne pour un clic manuel", () => {
    const payload = { subjectLabel: "Site", activatedAt: AT, mode: "manual" };
    expect(activationCarrierOf("company.activated", payload)).toBeUndefined();
  });

  it("lit un vieux fait sans `mode` comme un clic manuel", () => {
    expect(
      activationCarrierOf("company.activated", { subjectLabel: "Site", activatedAt: AT }),
    ).toBeUndefined();
  });

  it("rend `undefined` plutôt qu'une erreur sur une charge illisible", () => {
    expect(activationCarrierOf("company.activated", { mode: 42 })).toBeUndefined();
  });

  it("ignore tout autre type, même avec une charge qui y ressemble", () => {
    expect(
      activationCarrierOf("company.declared", { mode: "carried", carriedBy: CARRIER }),
    ).toBeUndefined();
  });
});
