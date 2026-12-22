import {
  CollectionMeansAlreadyChosenError,
  CollectionMeansChangePendingError,
  FirstMeansNeedsAccountingError,
  CollectionMeansReasonRequiredError,
  CollectionMeansReasonTooLongError,
  CollectionMeansReturnPendingError,
  NoScheduledCollectionMeansError,
} from "../errors/collection-means-errors.js";
import { ModeChangeBlocksMeansChangeError } from "../errors/payer-change-pending-errors.js";
import {
  collectionMeansAt,
  latestMeansOf,
  type PayerMeansEntry,
} from "../services/collection-means-timeline.js";
import type { BillingMode } from "../value-objects/billing-mode.js";
import {
  DEFAULT_COLLECTION_MEANS,
  COLLECTION_MEANS_REASON_MAX,
  type CollectionMeans,
} from "../value-objects/collection-means.js";
import { cancellableOf, isQuietSince, pendingOf, type BillingGesture } from "./billing-gesture.js";
import type { NamedPayer } from "./payer-billing-mode-history.js";

/** Un organisme public règle par virement, jamais par prélèvement. */
const PUBLIC_PAYER_MEANS: CollectionMeans = "bank_transfer";

/**
 * Les clôtures du payeur, lues sur son MODE (C1) : le moyen ne crée aucune
 * clôture, il s'y range. `PayerTimeline` en est l'implémentation.
 */
export interface PayerClosures {
  closureAfter(instant: Date): Date;
  previousClosureOf(closesAt: Date): Date;
}

/**
 * Ce que l'appelant sait du payeur au moment du geste : `opening` — il n'a
 * jamais eu de commande au compte (la première condition de l'immédiat,
 * celle du mode) ; `returnPending` — un retour bancaire de ce payeur attend
 * sa décision (V10) ; `pendingMode` — le changement de MODE programmé et
 * pas encore en vigueur, s'il y en a un (K1).
 */
export interface PayerMeansStanding {
  readonly opening: boolean;
  readonly returnPending: boolean;
  readonly pendingMode: PendingModeChange | null;
}

/**
 * Ce qu'un PREMIER choix demande de plus : `mandated` — un mandat actif
 * prélève déjà ce payeur ; `byAccounting` — le geste vient de la comptabilité,
 * et non de celui qui accorde le paiement au compte.
 */
export interface FirstMeansStanding extends PayerMeansStanding {
  readonly mandated: boolean;
  readonly byAccounting: boolean;
}

/** Un changement de mode programmé : ce qu'un refus nomme. */
export interface PendingModeChange {
  readonly mode: BillingMode;
  readonly effectiveFrom: Date;
}

/** Un geste de changement : celui d'un historique, et son motif. */
export interface MeansGesture extends BillingGesture {
  readonly reason: string;
}

/**
 * Ce qu'un geste a changé. `scheduled` : le payeur passe de `from` à `to` à
 * `effectiveAt` (`immediate` : dès le geste, daté de la dernière clôture
 * passée). `cancelled` : le passage à `from` est annulé, `to` reste.
 */
export interface PayerMeansChange {
  readonly kind: "scheduled" | "cancelled";
  readonly from: CollectionMeans;
  readonly to: CollectionMeans;
  readonly effectiveAt: Date;
  readonly immediate: boolean;
  /** Le motif du geste ; `null` pour une annulation. */
  readonly reason: string | null;
}

/** La forme persistée, et ce que ce chargement a créé ou annulé. */
export interface PayerCollectionMeansRecord {
  readonly legalEntityId: string;
  readonly payerCompanyId: string;
  readonly entries: readonly PayerMeansEntry[];
  readonly freshIds: readonly string[];
  readonly cancelledIds: readonly string[];
}

/**
 * **L'historique du moyen d'encaissement d'un payeur** (plan
 * `le-paiement-par-virement.md`, V1, V2, V10, C1) — append-only,
 * à part de l'historique du mode : il ne crée aucune clôture et n'entre ni
 * dans `PayerTimeline` ni dans `InvoicingCalendar`. Il LIT les clôtures du
 * mode du payeur pour se dater.
 *
 * Prise d'effet : immédiate si le payeur n'a jamais commandé et que rien
 * n'est écrit depuis sa dernière clôture (la règle du mode, `isQuietSince`) ;
 * sinon sa prochaine clôture. Un seul changement à la fois ; annulation
 * avant la prise d'effet. Les mandats ne sont pas touchés (V11).
 *
 * **Un seul changement en attente par payeur, mode et moyen confondus**
 * (K1) : tant qu'un mode est programmé, le moyen ne change pas — sa limite
 * est une clôture de la suite ACTUELLE, que le mode programmé déplacerait.
 */
export class PayerCollectionMeansHistory {
  private readonly fresh = new Set<string>();
  private readonly cancelled = new Set<string>();

  private constructor(
    readonly legalEntityId: string,
    readonly payer: NamedPayer,
    private entries: readonly PayerMeansEntry[],
  ) {}

  static reconstitute(
    legalEntityId: string,
    payer: NamedPayer,
    entries: readonly PayerMeansEntry[],
  ): PayerCollectionMeansHistory {
    return new PayerCollectionMeansHistory(legalEntityId, payer, entries);
  }

  /**
   * Change le moyen du payeur. Le même moyen redemandé — déjà en vigueur, ou
   * déjà programmé — n'est pas un fait : `null`, rien ne s'écrit.
   *
   * @throws {CollectionMeansReasonRequiredError} motif vide.
   * @throws {CollectionMeansReasonTooLongError} motif trop long.
   * @throws {CollectionMeansChangePendingError} un autre moyen est programmé.
   * @throws {CollectionMeansReturnPendingError} un retour bancaire attend.
   * @throws {ModeChangeBlocksMeansChangeError} un changement de mode est programmé (K1).
   */
  change(
    means: CollectionMeans,
    gesture: MeansGesture,
    closures: PayerClosures,
    standing: PayerMeansStanding,
  ): PayerMeansChange | null {
    const reason = reasonOf(gesture.reason);
    const pending = pendingOf(this.entries, gesture.at);
    if (pending !== null) {
      if (pending.means === means) {
        return null;
      }
      throw new CollectionMeansChangePendingError(
        this.payer.name,
        pending.means,
        pending.effectiveFrom,
      );
    }
    const from = collectionMeansAt(this.entries, gesture.at).means;
    if (from === means) {
      return null;
    }
    if (standing.pendingMode !== null) {
      throw new ModeChangeBlocksMeansChangeError(
        this.payer.name,
        standing.pendingMode.mode,
        standing.pendingMode.effectiveFrom,
      );
    }
    if (standing.returnPending) {
      throw new CollectionMeansReturnPendingError(this.payer.name);
    }
    const next = closures.closureAfter(gesture.at);
    const lastClosure = closures.previousClosureOf(next);
    const immediate = standing.opening && isQuietSince(this.entries, lastClosure);
    const effectiveAt = immediate ? lastClosure : next;
    this.entries = [
      ...this.entries,
      {
        id: gesture.segmentId,
        effectiveFrom: effectiveAt,
        means,
        reason,
        createdAt: gesture.at,
        createdByStaffId: gesture.staffId,
        cancelledAt: null,
        cancelledByStaffId: null,
      },
    ];
    this.fresh.add(gesture.segmentId);
    return { kind: "scheduled", from, to: means, effectiveAt, immediate, reason };
  }

  /** Quelqu'un a-t-il choisi ? Un segment vivant, programmé compris, est un choix. */
  get chosen(): boolean {
    return latestMeansOf(this.entries) !== null;
  }

  /**
   * **Le premier choix du moyen** (`plan-paiement-au-compte-en-procedure.md`,
   * § 2), sans rien de présélectionné.
   *
   * - Confirmer le prélèvement s'écrit, daté de la dernière clôture passée : la
   *   période en cours se lisait déjà ainsi, aucune facture ni aucun lot ne
   *   change.
   * - Un payeur qui n'a jamais commandé au compte et que rien ne prélève choisit
   *   librement, et **corrige** son choix : le segment en place est annulé, le
   *   nouveau prend la même date.
   * - Sinon, un moyen autre que le prélèvement revient à la comptabilité. Son
   *   mode programmé ne la bloque pas : le moyen prend effet à la même clôture
   *   que lui, qui est une frontière des deux rythmes.
   *
   * @returns le changement, ou `null` si ce moyen était déjà choisi.
   * @throws {CollectionMeansAlreadyChosenError} un autre moyen est choisi, et des commandes l'ont suivi.
   * @throws {FirstMeansNeedsAccountingError} ce choix revient à la comptabilité.
   * @throws {CollectionMeansReturnPendingError} un retour bancaire attend.
   */
  chooseFirst(
    means: CollectionMeans,
    gesture: MeansGesture,
    closures: PayerClosures,
    standing: FirstMeansStanding,
  ): PayerMeansChange | null {
    const reason = reasonOf(gesture.reason);
    const chosen = latestMeansOf(this.entries);
    if (chosen === means) {
      return null;
    }
    const free = standing.opening && !standing.mandated;
    const next = closures.closureAfter(gesture.at);
    const lastClosure = closures.previousClosureOf(next);
    if (chosen !== null) {
      if (!free) {
        throw new CollectionMeansAlreadyChosenError(this.payer.name, chosen);
      }
      return this.replaceSince(lastClosure, means, { ...gesture, reason });
    }
    if (means === DEFAULT_COLLECTION_MEANS) {
      return this.replaceSince(lastClosure, means, { ...gesture, reason });
    }
    if (!free && !standing.byAccounting) {
      throw new FirstMeansNeedsAccountingError(this.payer.name, means);
    }
    if (standing.returnPending) {
      throw new CollectionMeansReturnPendingError(this.payer.name);
    }
    if (standing.opening) {
      return this.replaceSince(lastClosure, means, { ...gesture, reason });
    }
    const effectiveAt = standing.pendingMode?.effectiveFrom ?? next;
    this.append(means, effectiveAt, { ...gesture, reason });
    return {
      kind: "scheduled",
      from: DEFAULT_COLLECTION_MEANS,
      to: means,
      effectiveAt,
      immediate: false,
      reason,
    };
  }

  /** `means` vaut dès `since` ; tout segment vivant qui y commence ou la suit est annulé. */
  private replaceSince(
    since: Date,
    means: CollectionMeans,
    gesture: MeansGesture,
  ): PayerMeansChange {
    const from = collectionMeansAt(this.entries, gesture.at).means;
    this.entries = this.entries.map((entry) => {
      if (entry.cancelledAt !== null || entry.effectiveFrom < since) {
        return entry;
      }
      this.cancelled.add(entry.id);
      return { ...entry, cancelledAt: gesture.at, cancelledByStaffId: gesture.staffId };
    });
    this.append(means, since, gesture);
    return {
      kind: "scheduled",
      from,
      to: means,
      effectiveAt: since,
      immediate: true,
      reason: gesture.reason,
    };
  }

  private append(means: CollectionMeans, effectiveFrom: Date, gesture: MeansGesture): void {
    this.entries = [
      ...this.entries,
      {
        id: gesture.segmentId,
        effectiveFrom,
        means,
        reason: gesture.reason,
        createdAt: gesture.at,
        createdByStaffId: gesture.staffId,
        cancelledAt: null,
        cancelledByStaffId: null,
      },
    ];
    this.fresh.add(gesture.segmentId);
  }

  /**
   * **Ouvre un organisme public au virement**, à son activation : le
   * virement vaut dès la dernière clôture passée, et tout segment vivant qui
   * commence à elle ou après (un prélèvement programmé, ou posé pendant
   * l'attente) est annulé. Ce n'est pas un changement du staff : ni la règle
   * de l'immédiat, ni « un seul changement à la fois », ni le retour bancaire
   * ne s'y appliquent — un compte qui n'était pas actif n'a encore été
   * facturé ni prélevé sur aucune période à protéger.
   *
   * @returns le changement, ou `null` si le virement valait déjà et que rien
   * n'était programmé.
   */
  openAsPublicPayer(gesture: MeansGesture, closures: PayerClosures): PayerMeansChange | null {
    const reason = reasonOf(gesture.reason);
    const lastClosure = closures.previousClosureOf(closures.closureAfter(gesture.at));
    const from = collectionMeansAt(this.entries, gesture.at).means;
    const superseded = this.entries.filter(
      (entry) => entry.cancelledAt === null && entry.effectiveFrom >= lastClosure,
    );
    if (from === PUBLIC_PAYER_MEANS && superseded.length === 0) {
      return null;
    }
    this.entries = this.entries.map((entry) =>
      superseded.includes(entry)
        ? { ...entry, cancelledAt: gesture.at, cancelledByStaffId: gesture.staffId }
        : entry,
    );
    superseded.forEach((entry) => this.cancelled.add(entry.id));
    this.entries = [
      ...this.entries,
      {
        id: gesture.segmentId,
        effectiveFrom: lastClosure,
        means: PUBLIC_PAYER_MEANS,
        reason,
        createdAt: gesture.at,
        createdByStaffId: gesture.staffId,
        cancelledAt: null,
        cancelledByStaffId: null,
      },
    ];
    this.fresh.add(gesture.segmentId);
    return {
      kind: "scheduled",
      from,
      to: PUBLIC_PAYER_MEANS,
      effectiveAt: lastClosure,
      immediate: true,
      reason,
    };
  }

  /**
   * Annule le moyen programmé, avant sa prise d'effet.
   *
   * @throws {NoScheduledCollectionMeansError} rien n'est programmé après `at`.
   */
  cancelScheduled(gesture: Omit<BillingGesture, "segmentId">): PayerMeansChange {
    const scheduled = cancellableOf(this.entries, gesture.at);
    if (scheduled === null) {
      throw new NoScheduledCollectionMeansError(this.payer.name);
    }
    this.entries = this.entries.map((entry) =>
      entry.id === scheduled.id
        ? { ...entry, cancelledAt: gesture.at, cancelledByStaffId: gesture.staffId }
        : entry,
    );
    this.cancelled.add(scheduled.id);
    return {
      kind: "cancelled",
      from: scheduled.means,
      to: collectionMeansAt(this.entries, scheduled.effectiveFrom).means,
      effectiveAt: scheduled.effectiveFrom,
      immediate: false,
      reason: null,
    };
  }

  toPersistence(): PayerCollectionMeansRecord {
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
    throw new CollectionMeansReasonRequiredError();
  }
  if (reason.length > COLLECTION_MEANS_REASON_MAX) {
    throw new CollectionMeansReasonTooLongError(reason.length);
  }
  return reason;
}
