import type { BillableOneOffBuyer } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { BillableBuyerNotFoundError } from "../domain/errors/manual-invoice-issuance-errors.js";
import type { PricedManualBuyer } from "../domain/ports/billable-articles.js";
import { OneOffBuyersReader } from "../domain/ports/one-off-buyer.repository.js";

/** L'acheteur d'une demande d'articles : un client, ou un ponctuel. */
export type BillableBuyerRequest =
  { readonly kind: "company"; readonly companyId: string } | BillableOneOffBuyer;

/**
 * **À quel titre l'acheteur se tarife.** La sorte d'un ponctuel déjà saisi se
 * relit en base : c'est elle qui choisit entre le prix pro et le prix public.
 */
@Injectable()
export class BillableBuyers {
  constructor(private readonly buyers: OneOffBuyersReader) {}

  /** @throws {BillableBuyerNotFoundError} un ponctuel inconnu. */
  async resolve(request: BillableBuyerRequest): Promise<PricedManualBuyer> {
    if (request.kind !== "existing") {
      return request;
    }
    const [buyer] = await this.buyers.byIds([request.oneOffBuyerId]);
    if (buyer === undefined) {
      throw new BillableBuyerNotFoundError(request.oneOffBuyerId);
    }
    return { kind: buyer.kind };
  }
}
