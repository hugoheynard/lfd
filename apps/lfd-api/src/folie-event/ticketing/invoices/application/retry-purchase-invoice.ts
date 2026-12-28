import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { PurchaseReader } from "../../purchase/domain/ports/purchase.reader.js";
import { TeamPurchaseNotFoundError } from "../../purchase/domain/purchase-errors.js";
import { GuestDesk } from "../../shared/application/guest-desk.js";
import {
  PurchaseInvoiceStillRefusedError,
  PurchaseNotInvoicedError,
} from "../domain/invoice-errors.js";
import { InvoiceRendering } from "./invoice-rendering.js";
import { PurchaseInvoicing } from "./purchase-invoicing.js";

export class RetryPurchaseInvoiceCommand {
  constructor(
    readonly purchaseId: string,
    readonly staffUserId: string,
  ) {}
}

/**
 * **Reprendre la facture d'une commande** (`plan-e5.md`, § 7 et § 12.5),
 * sous `folie_event_programme` : la fiche de la société corrigée, l'équipe
 * redemande la facture que l'abonné s'était vu refuser. Une facture déjà
 * émise ne se refait pas ; encore refusée, le refus dit ce qui manque.
 *
 * Le mur est relu avant le verrou : une commande d'une société que la
 * personne ne gère pas répond comme une commande inconnue.
 *
 * @sans-journal La trace est la pièce elle-même : `invoicing` journalise son
 * émission (`invoice.issued`), et la commande sort de « Factures à reprendre ».
 */
@CommandHandler(RetryPurchaseInvoiceCommand)
export class RetryPurchaseInvoiceHandler implements ICommandHandler<
  RetryPurchaseInvoiceCommand,
  void
> {
  constructor(
    private readonly desk: GuestDesk,
    private readonly reader: PurchaseReader,
    private readonly invoicing: PurchaseInvoicing,
    private readonly rendering: InvoiceRendering,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws {TeamPurchaseNotFoundError} la commande n'existe pas, ou est hors du mur.
   * @throws {PurchaseNotInvoicedError} la commande n'a pas de facture à émettre.
   * @throws {PurchaseInvoiceStillRefusedError} la facture est encore refusée.
   */
  async execute({ purchaseId, staffUserId }: RetryPurchaseInvoiceCommand): Promise<void> {
    const scope = await this.desk.scopeOf(staffUserId);
    const seen = await this.reader.byId(purchaseId);
    if (seen === null || !scope.legalEntityIds.includes(seen.legalEntityId)) {
      throw new TeamPurchaseNotFoundError();
    }
    const at = this.clock.now();
    const outcome = await this.unitOfWork.run(async () => {
      const result = await this.invoicing.invoice(purchaseId, at);
      if (result.kind === "not_invoiced") {
        throw new PurchaseNotInvoicedError();
      }
      if (result.kind === "issued") {
        this.rendering.afterCommitOf(result.invoiceId);
      }
      return result;
    });
    // Après la transaction : levé dedans, il déferait l'essai et ses raisons, qui
    // sont ce que « Factures à reprendre » montre.
    if (outcome.kind === "refused") {
      throw new PurchaseInvoiceStillRefusedError(outcome.reasons);
    }
  }
}
