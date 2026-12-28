import { Injectable } from "@nestjs/common";

import { BANK_CARD } from "../../../../invoicing/channels/body/index.js";
import { IssuanceReadiness } from "../../../../invoicing/channels/readings/issuance-readiness.js";
import { isSellerRefusal } from "../../../../invoicing/channels/requests/index.js";
import { BusinessError } from "../../../../platform/shared/errors/app-error.js";
import { BuyerInvoicing } from "../domain/ports/buyer-invoicing.js";
import { phraseOfInvoiceRefusal } from "../domain/invoice-refusal-phrases.js";
import type { PurchaseInvoiceBuyer } from "../domain/purchase-invoice-buyer.js";

/**
 * Le jugement des parties par `invoicing` (`IssuanceReadiness`), réduit à
 * l'acheteur, selon sa sorte — un particulier sans SIREN ni TVA. Le vendeur
 * se juge à la publication ; une fiche qui se dégrade ensuite n'arrête pas la
 * vente, la facture refusée entre dans « Factures à reprendre ». Payée par
 * carte : ni prélèvement, ni engagement de payeur public.
 */
@Injectable()
export class ReadinessBuyerInvoicing extends BuyerInvoicing {
  constructor(private readonly readiness: IssuanceReadiness) {
    super();
  }

  async refusalsOf(legalEntityId: string, buyer: PurchaseInvoiceBuyer): Promise<readonly string[]> {
    try {
      const refusals = await this.readiness.refusalsOf({
        legalEntityId,
        buyer: buyer.buyer,
        buyerKind: buyer.kind,
        paymentMeans: { code: BANK_CARD },
        commitmentRequirement: null,
        budgetCommitment: null,
        references: [],
      });
      return refusals.filter((refusal) => !isSellerRefusal(refusal)).map(phraseOfInvoiceRefusal);
    } catch (error: unknown) {
      // La composition du vendeur refuse sans code (le compte créancier) : une
      // affaire de la société, jugée à la publication, pas de l'acheteur.
      if (error instanceof BusinessError) {
        return [];
      }
      throw error;
    }
  }
}
