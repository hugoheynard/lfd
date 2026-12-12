import type { OneOffBuyerState } from "../../../manual-invoicing/domain/entities/one-off-buyer.js";
import { OneOffBuyersReader } from "../../../manual-invoicing/domain/ports/one-off-buyer.repository.js";

/** Les acheteurs ponctuels donnés par le test ; un absent n'est pas rendu, comme l'adaptateur. */
export class FixedOneOffBuyers extends OneOffBuyersReader {
  constructor(private readonly buyers: readonly OneOffBuyerState[] = []) {
    super();
  }

  byIds(ids: readonly string[]): Promise<readonly OneOffBuyerState[]> {
    return Promise.resolve(this.buyers.filter((buyer) => ids.includes(buyer.id)));
  }
}

/** Un particulier saisi pour une facture libre, avec ou sans adresse. */
export function oneOffPerson(id: string, email: string | null): OneOffBuyerState {
  return {
    id,
    kind: "person",
    name: "Camille Durand",
    legalForm: null,
    siren: null,
    vatNumber: null,
    addressLines: ["3 rue des Lilas", "73000 Chambéry"],
    countryCode: "FR",
    email,
    legalEntityId: "le_1",
    ledgerChoice: "common",
    createdAt: new Date(0),
    createdByStaffId: "staff_1",
  };
}
