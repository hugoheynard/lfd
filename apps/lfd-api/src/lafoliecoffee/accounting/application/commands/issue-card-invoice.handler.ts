import { instantToLocal, type CardInvoiceRetryView } from "@lfd/contracts";
import { BusinessError, DomainError } from "../../../../platform/shared/errors/app-error.js";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { OrderToInvoiceNotFoundError } from "../../domain/errors/card-invoice-errors.js";
import { CardInvoiceOutcomes } from "../../domain/ports/card-invoice-outcomes.js";
import { CardInvoicingReader } from "../../domain/ports/card-invoicing.reader.js";
import { CreditorReader } from "../../domain/ports/creditor.reader.js";
import { InvoiceIssuersReader } from "../../domain/ports/invoice-issuers.reader.js";
import { OrderInvoicingLock } from "../../domain/ports/order-invoicing-lock.js";
import { StatementBuyerReader } from "../../domain/ports/statement-buyer.reader.js";
import {
  CARD_INVOICE_AWAITS_REFUND,
  CARD_INVOICE_AWAITS_SETTLEMENT,
  cardInvoiceGroupedMessage,
  cardInvoiceVerdict,
  reachesCardGrouping,
  type CardInvoiceVerdict,
} from "../../domain/services/card-invoicing.js";
import { prepareCardInvoice, type CardInvoicePreparation } from "../card-invoice-support.js";
import { OrderInvoiceRequests } from "../services/order-invoice-requests.js";
import { CardGroupingResolver } from "../services/card-grouping-resolver.js";
import { RefundReconciler } from "../services/refund-reconciler.js";
import { IssueCardInvoiceCommand } from "./issue-card-invoice.command.js";

/**
 * **La facture carte d'une commande** (plan
 * `facture-carte-et-remboursements.md`).
 *
 * Sous le verrou de la commande : lire (« déjà facturée ? »), juger
 * (`cardInvoiceVerdict`, avec la clôture que la facture regroupée attend —
 * `CardGroupingResolver`), préparer — tout refus se juge AVANT le numéro
 * (`prepareCardInvoice`) — puis émettre par `OrderInvoiceRequests`, ranger l'issue,
 * et rapprocher les remboursements déjà notés (un remboursement partiel
 * d'avant le retrait devient son avoir aussitôt, § 2).
 *
 * 🔴 **Rien ne boucle** (§ 2 bis-6) : une facture impossible est SIGNALÉE —
 * rangée dans `card_invoice_outcome`, au journal — et le handler rend sans
 * lever. L'abonné durable qui l'appelle termine donc ; « Réessayer » rejoue.
 * Ce qui lève encore est une panne (base, assemblage), que la boîte d'envoi
 * réessaie et montre.
 *
 * Date d'émission : le jour local du `Clock` (§ 2 bis-2) — un rejeu après
 * minuit ne heurte pas `last_issued_on`. Le jour du retrait est la date de
 * livraison (BT-72).
 */
@CommandHandler(IssueCardInvoiceCommand)
export class IssueCardInvoiceHandler implements ICommandHandler<
  IssueCardInvoiceCommand,
  CardInvoiceRetryView
> {
  constructor(
    private readonly lock: OrderInvoicingLock,
    private readonly reader: CardInvoicingReader,
    private readonly creditors: CreditorReader,
    private readonly issuers: InvoiceIssuersReader,
    private readonly buyers: StatementBuyerReader,
    private readonly requests: OrderInvoiceRequests,
    private readonly outcomes: CardInvoiceOutcomes,
    private readonly reconciler: RefundReconciler,
    private readonly grouping: CardGroupingResolver,
    private readonly journal: Journal,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: IssueCardInvoiceCommand): Promise<CardInvoiceRetryView> {
    return this.uow.run(async () => {
      await this.lock.lock(command.orderId);
      const candidate = await this.reader.candidate(command.orderId);
      if (candidate === null) {
        throw new OrderToInvoiceNotFoundError(command.orderId);
      }
      const awaitedClosure = reachesCardGrouping(candidate)
        ? await this.grouping.awaitedClosureOf(candidate)
        : null;
      const verdict = cardInvoiceVerdict(candidate, awaitedClosure);
      if (verdict === "grouped" && awaitedClosure !== null) {
        // Elle partira dans la facture de sa période : rien à émettre, rien à
        // signaler (`plan-facture-carte-regroupee.md`, § 3.3).
        const closureDay = instantToLocal(awaitedClosure).day;
        return { outcome: verdict, number: null, message: cardInvoiceGroupedMessage(closureDay) };
      }
      if (verdict !== "issuable") {
        if (verdict === "already_invoiced") {
          // Le rattrapage d'un rapprochement interrompu ne coûte rien.
          await this.reconciler.reconcile(command.orderId);
        }
        // `blocked` (plan M2, §6.1) et `awaiting_settlement` (plan E9, F) ne
        // sont pas rangés : le remboursement réglé, ou le solde posé, réveille
        // la facture — rien n'est à corriger dans une fiche.
        return { outcome: verdict, number: null, message: waitingMessageOf(verdict) };
      }
      const readers = {
        creditors: this.creditors,
        issuers: this.issuers,
        buyers: this.buyers,
        readiness: this.requests,
      };
      const prepared = await prepareCardInvoice(
        readers,
        candidate,
        this.ids.next(),
        this.clock.now(),
      );
      return prepared.kind === "blocked" ? this.signal(prepared) : this.issue(prepared);
    });
  }

  private async issue(
    prepared: Extract<CardInvoicePreparation, { kind: "ready" }>,
  ): Promise<CardInvoiceRetryView> {
    const refused = await this.refusalOf(prepared);
    if (refused !== null) {
      return this.signal(refused);
    }
    // Une facture carte est déjà réglée : aucune ligne d'encaissement.
    const invoice = await this.requests.invoice(prepared.request, "none");
    await this.outcomes.recordIssued(prepared.key, invoice.id);
    await this.reconciler.reconcile(prepared.key.orderId);
    return { outcome: "issued", number: invoice.number, message: null };
  }

  /**
   * La demande jugée à blanc, avant tout numéro : un refus se range au lieu
   * de se lever, et la transaction du reçu reste valide.
   */
  private async refusalOf(
    prepared: Extract<CardInvoicePreparation, { kind: "ready" }>,
  ): Promise<Extract<CardInvoicePreparation, { kind: "blocked" }> | null> {
    try {
      await this.requests.check(prepared.request.invoice);
      return null;
    } catch (error: unknown) {
      if (error instanceof DomainError || error instanceof BusinessError) {
        return { kind: "blocked", key: prepared.key, message: error.message };
      }
      throw error;
    }
  }

  /** Rangée et journalisée — jamais levée ; le même refus rejoué ne se redit pas. */
  private async signal(
    prepared: Extract<CardInvoicePreparation, { kind: "blocked" }>,
  ): Promise<CardInvoiceRetryView> {
    const changed = await this.outcomes.recordBlocked(prepared.key, prepared.message);
    if (!changed) {
      return { outcome: "blocked", number: null, message: prepared.message };
    }
    await this.journal.append({
      type: "order.card_invoice_blocked",
      subjectType: "order",
      subjectId: prepared.key.orderId,
      payload: { subjectLabel: prepared.key.orderNumber, message: prepared.message },
    });
    return { outcome: "blocked", number: null, message: prepared.message };
  }
}

/** La phrase d'une facture qui attend un réveil ; `null` pour les autres verdicts. */
function waitingMessageOf(verdict: CardInvoiceVerdict): string | null {
  if (verdict === "blocked") {
    return CARD_INVOICE_AWAITS_REFUND;
  }
  return verdict === "awaiting_settlement" ? CARD_INVOICE_AWAITS_SETTLEMENT : null;
}
