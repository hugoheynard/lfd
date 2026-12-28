import { Injectable } from "@nestjs/common";

import {
  IssuanceReadiness,
  type IssuanceReadinessQuery,
} from "../../channels/readings/issuance-readiness.js";
import { partyRefusals } from "../domain/entities/invoice-parties.js";
import { InvoiceSellerSource } from "../domain/ports/invoice-seller-source.js";
import {
  settlementKindOf,
  type InvoiceRequestRefusal,
} from "../domain/services/invoice-request-refusals.js";

/** Les refus des parties, jugés sur le vendeur que l'émission composerait. */
@Injectable()
export class SellerIssuanceReadiness extends IssuanceReadiness {
  constructor(private readonly sellers: InvoiceSellerSource) {
    super();
  }

  async refusalsOf(query: IssuanceReadinessQuery): Promise<readonly InvoiceRequestRefusal[]> {
    const seller = await this.sellers.sellerOf(query.legalEntityId);
    return partyRefusals(
      seller?.facts ?? null,
      query.buyer,
      settlementKindOf(query.paymentMeans, query.nothingDue ?? false, query.prepaid ?? false),
      { requirement: query.commitmentRequirement, commitment: query.budgetCommitment },
      query.references,
      query.buyerKind,
    );
  }
}
