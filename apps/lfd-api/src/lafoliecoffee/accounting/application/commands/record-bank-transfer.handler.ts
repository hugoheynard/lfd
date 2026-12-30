import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import {
  InvoiceSettlementRefusedError,
  InvoiceSettlements,
} from "../../../../invoicing/channels/requests/index.js";
import { BankTransfers } from "../../../../payment/channels/requests/index.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import type { IntentRecord } from "../../../../platform/intent/gesture-intent.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import {
  type IntentCodec,
  OncePerIntent,
  readIntentString,
} from "../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../platform/time/clock.js";
import type { StaffStamp } from "../../domain/entities/collection-batch.js";
import type { InvoiceCollection } from "../../domain/entities/invoice-collection.js";
import type { OrderCollection } from "../../domain/entities/order-collection.js";
import { ReceivedBankTransfer } from "../../domain/entities/received-bank-transfer.js";
import {
  BankTransferOrderOutOfScopeError,
  InvoiceAlreadySettledByTransferError,
} from "../../domain/errors/bank-transfer-errors.js";
import { BankTransferReceivedEvent } from "../../domain/events/bank-transfer.events.js";
import { PrintableIdentity } from "../../../../legal-entities/channels/readings/printable-identity.js";
import { InvoiceCollectionRepository } from "../../domain/ports/invoice-collection.repository.js";
import { OrderCollectionRepository } from "../../domain/ports/order-collection.repository.js";
import { OrderInvoicingLock } from "../../domain/ports/order-invoicing-lock.js";
import { TransferInvoicesReader } from "../../domain/ports/transfer-invoices.reader.js";
import { parisDayOf } from "../../domain/services/collection-test-file.js";
import { transferToRecord } from "../bank-transfer-recording.js";
import { identityOrFail } from "../legal-entity-support.js";
import { RecordBankTransferCommand } from "./record-bank-transfer.command.js";

/** Le nom stable du geste, pour la clé d'intention. */
export const RECORD_BANK_TRANSFER_GESTURE = "accounting.record-bank-transfer";

/** Le résultat gardé : l'identifiant du virement saisi. */
export const TRANSFER_ID_REPLAY: IntentCodec<string> = {
  write: (transferId): IntentRecord => ({ transferId }),
  read: (record, gesture) => readIntentString(record, "transferId", gesture),
};

/**
 * **« Virement reçu »** (V7). L'agrégat `ReceivedBankTransfer` juge la saisie
 * (montant = reste dû des factures, factures au virement, non réglées, d'un
 * seul payeur) ; chaque bon de ces factures passe `settled_by_transfer` par
 * `OrderCollection` — jamais une écriture nue sur la facture, sans quoi un
 * retour au prélèvement prélèverait des bons encore `due`.
 *
 * Une transaction : les bons verrouillés dans l'ordre de leurs identifiants
 * (le verrou de la facturation, que le lot et l'annulation prennent aussi),
 * puis les factures libres au prélèvement,
 * puis la lecture des factures, le virement, les bons, le fait, le sceau.
 *
 * ## Deux côtés, un identifiant
 *
 * Le virement et ses parts vivent dans le bloc `payment` (`BankTransfers`) ;
 * la facturation en garde la trace sur ses bons (`bank_transfer_id`). Aucune
 * clé étrangère ne les lie : l'identifiant est tiré UNE fois ici, et le même
 * part des deux côtés, dans la même transaction — le bloc d'abord, les bons
 * ensuite. Le bloc rejuge la répartition (défense en profondeur) ; la
 * facturation a jugé avant lui, avec les mots de ses factures.
 *
 * Le bloc `invoicing` range enfin le règlement de chaque facture
 * (`InvoiceSettlements.recordTransfer`), dans la même transaction : c'est lui
 * qui répond ensuite à « réglée par virement ? ».
 *
 * ## Une fois par intention
 *
 * Sujet : l'entité. Un second envoi de même clé rend le virement d'origine
 * sans rien réécrire. Avec une autre clé, les factures sont déjà réglées : refus
 * qui nomme la première.
 *
 * @throws {LegalEntityNotFoundError} entité inconnue.
 * @throws les refus de `ReceivedBankTransfer.record` et de `OrderCollection.settleByTransfer`.
 * @throws {InvoiceAlreadySettledByTransferError} le registre du bloc porte déjà un règlement.
 * @throws {BankTransferOrderOutOfScopeError} un bon hors de l'assiette d'encaissement.
 */
@CommandHandler(RecordBankTransferCommand)
export class RecordBankTransferHandler implements ICommandHandler<
  RecordBankTransferCommand,
  string
> {
  constructor(
    private readonly entities: PrintableIdentity,
    private readonly invoices: TransferInvoicesReader,
    private readonly transfers: BankTransfers,
    private readonly settlements: InvoiceSettlements,
    private readonly orders: OrderCollectionRepository,
    private readonly manualInvoices: InvoiceCollectionRepository,
    private readonly rows: OrderInvoicingLock,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: RecordBankTransferCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: RECORD_BANK_TRANSFER_GESTURE,
        subject: intentSubject(command.legalEntityId, command.entry),
      },
      TRANSFER_ID_REPLAY,
      (seal) => this.record(command, seal),
    );
  }

  private async record(
    command: RecordBankTransferCommand,
    seal: (transferId: string) => Promise<void>,
  ): Promise<string> {
    const entity = await identityOrFail(this.entities, command.legalEntityId);
    const at = this.clock.now();
    const stamp: StaffStamp = { at, staffId: command.staffUserId };
    const transferId = this.ids.next();
    return this.uow.run(async () => {
      await this.lockOrdersOf(command.entry.invoiceIds);
      // Verrouillées AVANT de relire les factures : un lot qui en prendrait une
      // au même instant est vu, et le virement refusé.
      const awaiting = await this.manualInvoices.lockAll(command.entry.invoiceIds);
      const transfer = ReceivedBankTransfer.record(
        command.entry,
        await this.invoices.ofIds(command.entry.invoiceIds),
        {
          transferId,
          legalEntityId: entity.id,
          staffId: command.staffUserId,
          at,
          today: parisDayOf(at),
        },
      );
      const settled = await this.settleOrders(transfer, stamp);
      await this.transfers.record(transferToRecord(transfer));
      await this.orders.saveAll(settled);
      await this.settleManualInvoices(awaiting, transfer, stamp);
      await this.recordSettlements(transfer);
      await this.events.publishTraced(
        new BankTransferReceivedEvent(transfer, { id: entity.id, name: entity.name }),
      );
      await seal(transfer.id);
      return transfer.id;
    });
  }

  /**
   * Les factures libres suivies au prélèvement sortent du prochain lot : sans
   * bon, rien d'autre ne les en retirerait, et elles seraient encaissées deux
   * fois.
   */
  private async settleManualInvoices(
    awaiting: readonly InvoiceCollection[],
    transfer: ReceivedBankTransfer,
    stamp: StaffStamp,
  ): Promise<void> {
    for (const invoice of awaiting) {
      invoice.settleByTransfer(transfer.id, stamp);
    }
    await this.manualInvoices.saveAll(awaiting);
  }

  /** Le règlement rangé au bloc ; son refus dit, avec nos mots, la facture déjà réglée. */
  private async recordSettlements(transfer: ReceivedBankTransfer): Promise<void> {
    try {
      await this.settlements.recordTransfer({
        invoiceIds: transfer.toState().invoices.map((invoice) => invoice.invoiceId),
        bankTransferRef: transfer.id,
      });
    } catch (error) {
      if (error instanceof InvoiceSettlementRefusedError) {
        throw new InvoiceAlreadySettledByTransferError(error.invoiceNumber);
      }
      throw error;
    }
  }

  /** Les bons des factures citées, verrouillés dans un ordre stable. */
  private async lockOrdersOf(invoiceIds: readonly string[]): Promise<void> {
    const invoices = await this.invoices.ofIds(invoiceIds);
    const orderIds = [...new Set(invoices.flatMap((invoice) => invoice.orderIds))].sort();
    for (const orderId of orderIds) {
      await this.rows.lock(orderId);
    }
  }

  /**
   * Chaque bon de chaque facture, réglé par le virement — refus de l'agrégat
   * s'il est engagé. Les bons `nothing_due` sont sautés.
   */
  private async settleOrders(
    transfer: ReceivedBankTransfer,
    stamp: StaffStamp,
  ): Promise<readonly OrderCollection[]> {
    const settled: OrderCollection[] = [];
    for (const invoice of transfer.toState().invoices) {
      for (const orderId of invoice.orderIds) {
        const collection = await this.orders.load(orderId);
        if (collection === null) {
          throw new BankTransferOrderOutOfScopeError(invoice.number, orderId);
        }
        // Un bon qui n'a rien à régler ne se règle pas : le virement paie les
        // autres bons de sa facture (une facture mixte 50 € + 0 €).
        if (collection.stateName === "nothing_due") {
          continue;
        }
        collection.settleByTransfer(transfer.id, stamp);
        settled.push(collection);
      }
    }
    return settled;
  }
}
