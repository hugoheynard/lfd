import {
  CardInvoicingChangePendingError,
  CardInvoicingReasonRequiredError,
  CardInvoicingReasonTooLongError,
  ModeChangeBlocksCardInvoicingChangeError,
  NoScheduledCardInvoicingError,
} from "../errors/card-invoicing-errors.js";
import { cardGroupingAt, type PayerCardGroupingEntry } from "../services/card-grouping-timeline.js";
import { CARD_GROUPING_REASON_MAX, type CardGrouping } from "../value-objects/card-grouping.js";
import { cancellableOf, isQuietSince, pendingOf, type BillingGesture } from "./billing-gesture.js";
import type { NamedPayer } from "./payer-billing-mode-history.js";
import type {
  MeansGesture,
  PayerClosures,
  PendingModeChange,
} from "./payer-collection-means-history.js";

/**
 * Ce que l'appelant sait du payeur au moment du geste, lu sous le verrou du
 * payeur : `cardOrderAwaitingInvoice` — une commande carte de ce payeur, non
 * annulée, est encaissée sans facture 380 (§ 8.6 : elle retient l'immédiat) ;
 * `pendingMode` — le changement de MODE programmé, s'il y en a un.
 */
export interface PayerCardInvoicingStanding {
  readonly cardOrderAwaitingInvoice: boolean;
  readonly pendingMode: PendingModeChange | null;
}

/**
 * Ce qu'un geste a changé. `scheduled` : le payeur passe de `from` à `to` à
 * `effectiveAt` (`immediate` : dès le geste, daté de la dernière clôture
 * passée). `cancelled` : le passage à `from` est annulé, `to` reste.
 */
export interface PayerCardInvoicingChange {
  readonly kind: "scheduled" | "cancelled";
  readonly from: CardGrouping;
  readonly to: CardGrouping;
  readonly effectiveAt: Date;
  readonly immediate: boolean;
  /** Le motif du geste ; `null` pour une annulation. */
  readonly reason: string | null;
}

/** La forme persistée, et ce que ce chargement a créé ou annulé. */
export interface PayerCardInvoicingRecord {
  readonly legalEntityId: string;
  readonly payerCompanyId: string;
  readonly entries: readonly PayerCardGroupingEntry[];
  readonly freshIds: readonly string[];
  readonly cancelledIds: readonly string[];
}

/**
 * **L'historique de la facture des paiements par carte d'un payeur**
 * (`plan-facture-carte-regroupee.md`, § 3.1, § 3.2, § 8.6) — append-only, à
 * part du mode et du moyen : il ne crée aucune clôture, il LIT celles du mode
 * du payeur pour se dater.
 *
 * Prise d'effet : immédiate si aucune commande carte du payeur n'attend sa
 * facture et que rien n'est écrit depuis sa dernière clôture ; sinon sa
 * prochaine clôture. Ainsi aucune période n'a deux régimes. Un seul
 * changement à la fois, annulable avant sa prise d'effet ; un mode programmé
 * le retient, parce qu'il déplacerait la clôture visée.
 */
export class PayerCardInvoicingHistory {
  private readonly fresh = new Set<string>();
  private readonly cancelled = new Set<string>();

  private constructor(
    readonly legalEntityId: string,
    readonly payer: NamedPayer,
    private entries: readonly PayerCardGroupingEntry[],
  ) {}

  static reconstitute(
    legalEntityId: string,
    payer: NamedPayer,
    entries: readonly PayerCardGroupingEntry[],
  ): PayerCardInvoicingHistory {
    return new PayerCardInvoicingHistory(legalEntityId, payer, entries);
  }

  /**
   * Change le réglage. Le même réglage redemandé — déjà en vigueur, ou déjà
   * programmé — n'est pas un fait : `null`, rien ne s'écrit.
   *
   * @throws {CardInvoicingReasonRequiredError} motif vide.
   * @throws {CardInvoicingReasonTooLongError} motif trop long.
   * @throws {CardInvoicingChangePendingError} un autre réglage est programmé.
   * @throws {ModeChangeBlocksCardInvoicingChangeError} un changement de mode est programmé.
   */
  change(
    grouping: CardGrouping,
    gesture: MeansGesture,
    closures: PayerClosures,
    standing: PayerCardInvoicingStanding,
  ): PayerCardInvoicingChange | null {
    const reason = reasonOf(gesture.reason);
    const pending = pendingOf(this.entries, gesture.at);
    if (pending !== null) {
      if (pending.grouping === grouping) {
        return null;
      }
      throw new CardInvoicingChangePendingError(
        this.payer.name,
        pending.grouping,
        pending.effectiveFrom,
      );
    }
    const from = cardGroupingAt(this.entries, gesture.at).grouping;
    if (from === grouping) {
      return null;
    }
    if (standing.pendingMode !== null) {
      throw new ModeChangeBlocksCardInvoicingChangeError(
        this.payer.name,
        standing.pendingMode.mode,
        standing.pendingMode.effectiveFrom,
      );
    }
    const next = closures.closureAfter(gesture.at);
    const lastClosure = closures.previousClosureOf(next);
    const immediate = !standing.cardOrderAwaitingInvoice && isQuietSince(this.entries, lastClosure);
    const effectiveAt = immediate ? lastClosure : next;
    this.entries = [
      ...this.entries,
      {
        id: gesture.segmentId,
        effectiveFrom: effectiveAt,
        grouping,
        reason,
        createdAt: gesture.at,
        createdByStaffId: gesture.staffId,
        cancelledAt: null,
        cancelledByStaffId: null,
      },
    ];
    this.fresh.add(gesture.segmentId);
    return { kind: "scheduled", from, to: grouping, effectiveAt, immediate, reason };
  }

  /**
   * Annule le réglage programmé, avant sa prise d'effet.
   *
   * @throws {NoScheduledCardInvoicingError} rien n'est programmé après `at`.
   */
  cancelScheduled(gesture: Omit<BillingGesture, "segmentId">): PayerCardInvoicingChange {
    const scheduled = cancellableOf(this.entries, gesture.at);
    if (scheduled === null) {
      throw new NoScheduledCardInvoicingError(this.payer.name);
    }
    this.entries = this.entries.map((entry) =>
      entry.id === scheduled.id
        ? { ...entry, cancelledAt: gesture.at, cancelledByStaffId: gesture.staffId }
        : entry,
    );
    this.cancelled.add(scheduled.id);
    return {
      kind: "cancelled",
      from: scheduled.grouping,
      to: cardGroupingAt(this.entries, scheduled.effectiveFrom).grouping,
      effectiveAt: scheduled.effectiveFrom,
      immediate: false,
      reason: null,
    };
  }

  toPersistence(): PayerCardInvoicingRecord {
    return {
      legalEntityId: this.legalEntityId,
      payerCompanyId: this.payer.id,
      entries: this.entries,
      freshIds: [...this.fresh],
      cancelledIds: [...this.cancelled].filter((id) => !this.fresh.has(id)),
    };
  }
}

function reasonOf(raw: string): string {
  const reason = raw.trim();
  if (reason.length === 0) {
    throw new CardInvoicingReasonRequiredError();
  }
  if (reason.length > CARD_GROUPING_REASON_MAX) {
    throw new CardInvoicingReasonTooLongError(reason.length);
  }
  return reason;
}
