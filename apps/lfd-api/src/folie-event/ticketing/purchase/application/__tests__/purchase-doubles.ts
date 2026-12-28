import {
  CardAccountsOfEntity,
  CardPayments,
  type AttachedCardPayment,
  type CardPaymentCancellation,
  type CardPaymentPreparation,
  type CardProviderSettlement,
  type PreparedCardPayment,
  type RetrievedCardPayment,
} from "../../../../../payment/channels/requests/index.js";
import type { CardSubject } from "../../../../../payment/channels/subjects/index.js";
import {
  StaffNotifier,
  type StaffNotice,
} from "../../../../../staff/notifications/domain/ports/staff-notifier.js";
import type { DurableFact } from "../../../../../platform/outbox/durable-event.js";
import { DurablePublisher } from "../../../../../platform/outbox/durable-publisher.js";
import { EventLocks, type LockedEvent } from "../../../../programme/channels/index.js";
import { BuyerInvoicing } from "../../../invoices/domain/ports/buyer-invoicing.js";
import type { PurchaseInvoiceBuyer } from "../../../invoices/domain/purchase-invoice-buyer.js";
import { PaidSeats } from "../../../seats/domain/ports/paid-seats.js";
import type { ReturnedLine, SeatClaim } from "../../../seats/domain/seat-claim.js";
import { PurchaseReader } from "../../domain/ports/purchase.reader.js";
import { PurchaseRepository } from "../../domain/ports/purchase.repository.js";
import { RefundsDueReader, type RefundDue } from "../../domain/ports/refunds-due.reader.js";
import {
  Purchase,
  type PurchaseSnapshot,
  type PurchaseTicketTally,
} from "../../domain/purchase.js";

/**
 * Les doubles de la commande, écrits à la main sur les ports. Ils partagent le
 * journal (`log`) de la scène : l'ordre des étapes est ce que les tests éprouvent.
 */

export const LOCKED_EVENT: LockedEvent = {
  legalEntityId: "arcs",
  number: "EV-2026-0042",
  cancelled: false,
  cardAccount: "lfc-stripe",
  buyerRefundHoursBefore: null,
  transferAllowed: true,
  transferInvitations: false,
  resale: { price: null, opens: "sold_out", closesMinutesBefore: 120, feeCents: 0 },
};

/** L'événement verrouillé en partage ; réglable par le test. */
export class Locks extends EventLocks {
  event: LockedEvent | null = LOCKED_EVENT;
  constructor(private readonly log: string[]) {
    super();
  }
  share(): Promise<LockedEvent | null> {
    this.log.push("événement verrouillé");
    return Promise.resolve(this.event);
  }
}

/** Les commandes en mémoire, comme en base : une par sélection. */
export class Purchases extends PurchaseRepository {
  readonly rows = new Map<string, PurchaseSnapshot>();
  constructor(private readonly log: string[]) {
    super();
  }
  add(purchase: Purchase): Promise<boolean> {
    const row = purchase.snapshot();
    const clash = [...this.rows.values()].some(
      ({ selectionId }) => selectionId === row.selectionId,
    );
    if (!clash) this.rows.set(row.id, row);
    this.log.push("commande née");
    return Promise.resolve(!clash);
  }
  loadForUpdate(purchaseId: string): Promise<Purchase | null> {
    this.log.push("commande verrouillée");
    const row = this.rows.get(purchaseId);
    return Promise.resolve(row === undefined ? null : Purchase.restore(row));
  }
  save(purchase: Purchase): Promise<void> {
    this.log.push("commande écrite");
    this.rows.set(purchase.id, purchase.snapshot());
    return Promise.resolve();
  }
}

export class PurchaseRows extends PurchaseReader {
  constructor(private readonly purchases: Purchases) {
    super();
  }
  byId(purchaseId: string): Promise<PurchaseSnapshot | null> {
    return Promise.resolve(this.purchases.rows.get(purchaseId) ?? null);
  }
  ofSelection(selectionId: string): Promise<PurchaseSnapshot | null> {
    const found = [...this.purchases.rows.values()].find((row) => row.selectionId === selectionId);
    return Promise.resolve(found ?? null);
  }
}

/** Les comptes prêts de chaque société, chez `payment` ; réglable par le test. */
export class ReadyAccounts extends CardAccountsOfEntity {
  ready: readonly string[] = ["lfc-stripe"];
  readonly asked: string[] = [];
  of(legalEntityId: string): Promise<readonly string[]> {
    this.asked.push(legalEntityId);
    return Promise.resolve(this.ready);
  }
}

/** Le prestataire, vu par le canal de `payment` : chaque appel s'inscrit au journal. */
export class Cards extends CardPayments {
  attachFails: Error | null = null;
  /** Le refus de `prepare` : aucune intention n'est créée. */
  prepareFails: Error | null = null;
  cancellation: CardPaymentCancellation = { kind: "cancelled" };
  settlement: CardProviderSettlement = "settled";
  readonly named: { readonly account: string; readonly legalEntityId: string }[] = [];
  private intents = 0;
  constructor(private readonly log: string[]) {
    super();
  }
  prepare(
    _type: string,
    amountCents: number,
    _tag: string,
    _label: unknown,
    named?: { readonly account: string; readonly legalEntityId: string },
  ): Promise<CardPaymentPreparation> {
    if (this.prepareFails !== null) {
      this.log.push("prepare refusé");
      return Promise.reject(this.prepareFails);
    }
    this.intents += 1;
    const providerRef = `pi_${String(this.intents)}`;
    this.log.push(`prepare ${providerRef}`);
    if (named !== undefined) this.named.push(named);
    return Promise.resolve({
      prepared: { account: named?.account ?? "lfc-stripe", providerRef, amountCents },
      collection: {
        kind: "embedded",
        provider: "stripe",
        publishableKey: "pk",
        token: providerRef,
      },
    });
  }
  attach(_subject: CardSubject, prepared: PreparedCardPayment): Promise<AttachedCardPayment> {
    this.log.push(`attach ${prepared.providerRef}`);
    if (this.attachFails !== null) return Promise.reject(this.attachFails);
    return Promise.resolve({
      paymentId: `pay_${prepared.providerRef}`,
      providerRef: prepared.providerRef,
    });
  }
  release(prepared: PreparedCardPayment): Promise<void> {
    this.log.push(`release ${prepared.providerRef}`);
    return Promise.resolve();
  }
  retrieve(paymentId: string): Promise<RetrievedCardPayment> {
    this.log.push(`retrieve ${paymentId}`);
    return Promise.resolve({
      paymentId,
      providerRef: paymentId,
      collection: { kind: "embedded", provider: "stripe", publishableKey: "pk", token: paymentId },
      state: "awaiting_payment",
    });
  }
  cancel(paymentId: string): Promise<CardPaymentCancellation> {
    this.log.push(`cancel ${paymentId}`);
    return Promise.resolve(this.cancellation);
  }
  settleFromProvider(paymentId: string): Promise<CardProviderSettlement> {
    this.log.push(`settleFromProvider ${paymentId}`);
    return Promise.resolve(this.settlement);
  }
  /** Folie Event n'adopte rien : toute commande naît avant son paiement. */
  adopt(): Promise<string> {
    this.log.push("adopt");
    return Promise.resolve("adopted");
  }
}

/** La jauge au paiement : `retake` réussit ou non selon le test. */
export class Paid extends PaidSeats {
  retakes = true;
  readonly sold: ReturnedLine[] = [];
  constructor(
    private readonly log: string[],
    private readonly gauge: { taken: number },
  ) {
    super();
  }
  recordSold(_wall: string, lines: readonly ReturnedLine[]): Promise<void> {
    this.log.push("rang monté");
    this.sold.push(...lines);
    return Promise.resolve();
  }
  retake(claims: readonly SeatClaim[]): Promise<boolean> {
    this.log.push("places reprises ?");
    if (!this.retakes) return Promise.resolve(false);
    this.gauge.taken += claims.reduce((sum, claim) => sum + claim.total, 0);
    return Promise.resolve(true);
  }
  takeBeyondCapacity(claims: readonly SeatClaim[]): Promise<void> {
    this.log.push("places reprises au-delà de la jauge");
    this.gauge.taken += claims.reduce((sum, claim) => sum + claim.total, 0);
    return Promise.resolve();
  }
}

export class Notifier extends StaffNotifier {
  readonly notices: StaffNotice[] = [];
  notify(notices: readonly StaffNotice[]): Promise<void> {
    this.notices.push(...notices);
    return Promise.resolve();
  }
}

export class Refunds extends RefundsDueReader {
  cancelled = 0;
  ofEvent(): Promise<readonly RefundDue[]> {
    return Promise.resolve([]);
  }
  ticketsOf(): Promise<PurchaseTicketTally> {
    return Promise.resolve({ cancelled: this.cancelled, valid: 0 });
  }
}

/** La boîte d'envoi : les faits durables, dans l'ordre. */
export class RecordingDurableFacts extends DurablePublisher {
  readonly facts: DurableFact[] = [];
  publish(fact: DurableFact): Promise<void> {
    this.facts.push(fact);
    return Promise.resolve();
  }
}

/** `invoicing` qui juge l'acheteur : rien à redire, sauf ce que la scène lui fait dire. */
export class JudgedBuyers extends BuyerInvoicing {
  refusals: readonly string[] = [];
  readonly judged: PurchaseInvoiceBuyer[] = [];
  refusalsOf(_legalEntityId: string, buyer: PurchaseInvoiceBuyer): Promise<readonly string[]> {
    this.judged.push(buyer);
    return Promise.resolve(this.refusals);
  }
}
