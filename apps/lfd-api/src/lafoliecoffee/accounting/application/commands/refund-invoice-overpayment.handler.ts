import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { InvoiceCardRetentions } from "../../../../invoicing/channels/readings/index.js";
import { CardRefunds, CardSettlementReader } from "../../../../payment/channels/requests/index.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { NOTHING_TO_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import {
  InvoiceNotSettledByCardError,
  NoInvoiceOverpaymentError,
} from "../../domain/errors/invoice-card-link-errors.js";
import { RefundInvoiceOverpaymentCommand } from "./refund-invoice-overpayment.command.js";

/** La raison du remboursement, telle que le carnet carte la garde : un code du sujet. */
export const INVOICE_OVERPAYMENT_REFUND_REASON = "invoice_overpayment";

/**
 * **« Rembourser le trop-perçu »** (plan `plan-facture-payee-par-lien.md`,
 * § 9.1 B3). Le trop-perçu est ce que le paiement peut encore rendre
 * (encaissé − remboursé − demandes en cours, lu au bloc carte) au-delà de ce
 * que la facture garde (son reste dû avant carte, lu au bloc de la facture) :
 * un remboursement déjà en vol n'est jamais redemandé.
 *
 * Une demande `amount`, nature `adjustment` — le montant dû a baissé (un avoir
 * posé entre l'ouverture de la page et l'encaissement) —, dans une
 * transaction ; l'exécuteur du bloc carte part après validation. Le bloc
 * carte reprend le verrou du sujet et refuse une demande au-delà du reste :
 * deux gestes simultanés ne rendent pas deux fois.
 */
@CommandHandler(RefundInvoiceOverpaymentCommand)
export class RefundInvoiceOverpaymentHandler implements ICommandHandler<
  RefundInvoiceOverpaymentCommand,
  void
> {
  constructor(
    private readonly retentions: InvoiceCardRetentions,
    private readonly money: CardSettlementReader,
    private readonly refunds: CardRefunds,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
  ) {}

  /**
   * @throws {InvoiceNotFoundError} aucune pièce sous cet identifiant.
   * @throws {InvoiceNotSettledByCardError} pas une facture réglée par son lien.
   * @throws {NoInvoiceOverpaymentError} rien au-delà de ce que la facture garde.
   */
  execute(command: RefundInvoiceOverpaymentCommand): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "accounting.refund-invoice-overpayment",
        subject: intentSubject(command.invoiceId),
      },
      NOTHING_TO_REPLAY,
      (seal) =>
        this.uow.run(async () => {
          await this.refund(command);
          await seal();
        }),
    );
  }

  private async refund(command: RefundInvoiceOverpaymentCommand): Promise<void> {
    const retention = await this.retentions.of(command.invoiceId);
    if (retention === null) {
      throw new InvoiceNotSettledByCardError(command.invoiceId);
    }
    const refundable = await this.money.remainderOf(retention.cardPaymentId);
    const overpaidCents = refundable - retention.keptCents;
    if (overpaidCents <= 0) {
      throw new NoInvoiceOverpaymentError(retention.number);
    }
    await this.refunds.requestAmount({
      paymentId: retention.cardPaymentId,
      amountCents: overpaidCents,
      nature: "adjustment",
      reason: INVOICE_OVERPAYMENT_REFUND_REASON,
      requestedBy: command.staffUserId,
    });
  }
}
