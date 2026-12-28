import { BillingDetails, InvalidBillingDetailsError } from "../billing-details.js";
import { ANA_ADDRESS } from "./billing-fixtures.js";

describe("BillingDetails — l'adresse de facturation (plan-e5 § 12.5)", () => {
  it("un particulier : ses lignes, le pays en dernier, et rien d'une société", () => {
    const details = BillingDetails.of({ ...ANA_ADDRESS, line2: "  Bât. B ", countryCode: " fr " });

    expect(details.isCompany).toBe(false);
    expect(details.addressLines).toEqual([
      "3 rue des Arcs",
      "Bât. B",
      "73700 Bourg-Saint-Maurice",
      "FR",
    ]);
    expect(details.state).toMatchObject({ companyName: null, siren: null, vatNumber: null });
  });

  it("une société : sa raison sociale et son SIREN, espaces retirés, TVA en majuscules", () => {
    const details = BillingDetails.of({
      ...ANA_ADDRESS,
      companyName: "Les Chalets SAS",
      siren: "552 100 554",
      vatNumber: "fr 40303265045",
    });

    expect(details.isCompany).toBe(true);
    expect(details.state).toMatchObject({ siren: "552100554", vatNumber: "FR40303265045" });
  });

  it.each([
    ["une adresse vide", { line1: "  " }],
    ["un pays en toutes lettres", { countryCode: "France" }],
    ["un SIREN sans raison sociale", { siren: "552100554" }],
    ["une société sans SIREN", { companyName: "Les Chalets SAS" }],
    ["un SIREN de huit chiffres", { companyName: "Les Chalets SAS", siren: "55210055" }],
    [
      "un numéro de TVA sans pays",
      { companyName: "Les Chalets SAS", siren: "552100554", vatNumber: "40303265045" },
    ],
  ])("refuse %s, en le nommant", (_case, change) => {
    expect(() => BillingDetails.of({ ...ANA_ADDRESS, ...change })).toThrow(
      InvalidBillingDetailsError,
    );
  });
});
