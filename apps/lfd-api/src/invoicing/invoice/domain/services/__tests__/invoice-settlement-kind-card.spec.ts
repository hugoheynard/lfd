import { BUYER } from "../../entities/__tests__/invoice-fixtures.js";
import { publicPayerMeansRefusals, settlementKindOf } from "../invoice-request-refusals.js";

/**
 * Le code 48 ne dit pas à lui seul « déjà payée » : c'est le déjà-payé
 * (BT-113) qui fait une facture carte acquittée. Une carte encore à payer se
 * lit comme un prélèvement pour le filet du payeur public, qui la refuse.
 */
const CARD = { code: "48" } as const;
const PUBLIC_BUYER = { name: "École du Mont-Blanc", legalForm: "public_establishment" };

describe("settlementKindOf — la carte se juge sur le déjà-payé", () => {
  it("48 avec un déjà-payé : acquittée (`card`)", () => {
    expect(settlementKindOf(CARD, false, true)).toBe("card");
  });

  it("48 sans déjà-payé : à payer, rangée avec le prélèvement (`other`)", () => {
    expect(settlementKindOf(CARD, false, false)).toBe("other");
  });

  it("rien à payer l'emporte sur le moyen, carte comprise", () => {
    expect(settlementKindOf(CARD, true, false)).toBe("nothing_due");
  });

  it("le virement reste le virement, avec ou sans déjà-payé", () => {
    expect(settlementKindOf({ code: "58" }, false, false)).toBe("transfer");
  });

  it("le filet du payeur public laisse passer la carte acquittée", () => {
    expect(publicPayerMeansRefusals(PUBLIC_BUYER, settlementKindOf(CARD, false, true))).toEqual([]);
  });

  it("le filet du payeur public refuse une carte à payer", () => {
    expect(publicPayerMeansRefusals(PUBLIC_BUYER, settlementKindOf(CARD, false, false))).toEqual([
      { code: "public_payer_not_on_transfer", buyerName: PUBLIC_BUYER.name },
    ]);
  });

  it("le filet ne regarde pas un acheteur privé", () => {
    expect(publicPayerMeansRefusals(BUYER, settlementKindOf(CARD, false, false))).toEqual([]);
  });
});
