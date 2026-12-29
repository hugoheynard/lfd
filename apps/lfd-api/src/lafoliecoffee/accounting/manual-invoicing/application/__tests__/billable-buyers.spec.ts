import type { OneOffBuyerState } from "../../domain/entities/one-off-buyer.js";
import { BillableBuyerNotFoundError } from "../../domain/errors/manual-invoice-issuance-errors.js";
import { OneOffBuyersReader } from "../../domain/ports/one-off-buyer.repository.js";
import { BillableBuyers } from "../billable-buyers.js";

const PERSON: OneOffBuyerState = {
  id: "ponctuel-1",
  kind: "person",
  name: "Camille Martin",
  legalForm: null,
  siren: null,
  vatNumber: null,
  addressLines: ["1 rue du Four", "75006 Paris"],
  countryCode: "FR",
  email: null,
  legalEntityId: "entite-1",
  ledgerChoice: "common",
  orderId: null,
  createdAt: new Date(0),
  createdByStaffId: "staff-1",
};

class KnownBuyers extends OneOffBuyersReader {
  byIds(ids: readonly string[]): Promise<readonly OneOffBuyerState[]> {
    return Promise.resolve([PERSON].filter(({ id }) => ids.includes(id)));
  }
}

describe("l'acheteur d'une demande de prix", () => {
  const buyers = new BillableBuyers(new KnownBuyers());

  it("relit la sorte d'un ponctuel déjà saisi", async () => {
    await expect(
      buyers.resolve({ kind: "existing", oneOffBuyerId: "ponctuel-1" }),
    ).resolves.toEqual({ kind: "person" });
  });

  it("refuse un ponctuel inconnu", async () => {
    await expect(
      buyers.resolve({ kind: "existing", oneOffBuyerId: "inconnu" }),
    ).rejects.toBeInstanceOf(BillableBuyerNotFoundError);
  });

  it("laisse passer un client et un ponctuel à saisir", async () => {
    await expect(buyers.resolve({ kind: "company", companyId: "c1" })).resolves.toEqual({
      kind: "company",
      companyId: "c1",
    });
    await expect(buyers.resolve({ kind: "business" })).resolves.toEqual({ kind: "business" });
  });
});
