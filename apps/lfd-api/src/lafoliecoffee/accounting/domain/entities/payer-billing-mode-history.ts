import {
  NoScheduledPayerBillingModeError,
  PayerBillingModeAlreadyChosenError,
  PayerBillingModeChangePendingError,
} from "../errors/billing-mode-errors.js";
import { CardInvoicingChangeBlocksModeChangeError } from "../errors/card-invoicing-errors.js";
import { MeansChangeBlocksModeChangeError } from "../errors/payer-change-pending-errors.js";
import type { CardGrouping } from "../value-objects/card-grouping.js";
import { PayerTimeline, type ModeTimelines } from "../services/payer-timeline.js";
import { DEFAULT_BILLING_MODE, type BillingMode } from "../value-objects/billing-mode.js";
import type { CollectionMeans } from "../value-objects/collection-means.js";
import {
  cancellableOf,
  isQuietSince,
  pendingOf,
  type AppendOnlyStamp,
  type BillingGesture,
} from "./billing-gesture.js";

/** Un segment de mode d'un payeur, vivant ou annulé. */
export interface PayerModeEntry extends AppendOnlyStamp {
  readonly mode: BillingMode;
}

/**
 * Ce qu'un geste a changé. `scheduled` : le payeur passe de `from` à `to` à
 * `effectiveAt`. `cancelled` : le passage à `from` prévu à `effectiveAt` est
 * annulé, `to` reste en vigueur. `immediate` : le nouveau mode vaut dès le
 * geste, daté de la dernière clôture passée (`effectiveAt`).
 */
export interface PayerModeChange {
  readonly kind: "scheduled" | "cancelled";
  readonly from: BillingMode;
  readonly to: BillingMode;
  readonly effectiveAt: Date;
  readonly immediate: boolean;
}

/**
 * Ce que l'appelant sait du payeur au moment du geste : `opening` — il n'a
 * jamais eu de commande au compte, par aucun chemin de rattachement. C'est la
 * première condition de l'immédiat ; l'agrégat juge les deux autres.
 * `pendingMeans` — le changement de MOYEN programmé et pas encore en vigueur,
 * s'il y en a un (`le-paiement-par-virement.md`, K1). `pendingCardInvoicing`
 * — le changement de FACTURE CARTE programmé, s'il y en a un
 * (`plan-facture-carte-regroupee.md`, § 3.2).
 */
export interface PayerOpening {
  readonly opening: boolean;
  readonly pendingMeans: PendingMeansChange | null;
  readonly pendingCardInvoicing: PendingCardInvoicingChange | null;
}

/** Un changement de facture carte programmé : ce qu'un refus nomme. */
export interface PendingCardInvoicingChange {
  readonly grouping: CardGrouping;
  readonly effectiveFrom: Date;
}

/** Un changement de moyen programmé : ce qu'un refus nomme. */
export interface PendingMeansChange {
  readonly means: CollectionMeans;
  readonly effectiveFrom: Date;
}

/** La forme persistée, et ce que ce chargement a créé ou annulé. */
export interface PayerBillingModeRecord {
  readonly legalEntityId: string;
  readonly payerCompanyId: string;
  readonly entries: readonly PayerModeEntry[];
  readonly freshIds: readonly string[];
  readonly cancelledIds: readonly string[];
}

/** Le payeur, nommé pour les refus : la comptabilité le lit sans le code. */
export interface NamedPayer {
  readonly id: string;
  readonly name: string;
}

/**
 * **L'historique du mode d'un payeur** (plan `plan-rythme-de-facturation.md`,
 * §16.1 et §16.6) — append-only, la même règle que les dates d'un mode : un
 * seul changement à la fois, au temps ; annulation admise avant la prise
 * d'effet.
 *
 * La prise d'effet est la **prochaine clôture de sa timeline ACTUELLE**
 * (§16.6-3) : elle dépend des dates des modes, que l'appelant lui donne
 * (`ModeTimelines`) — l'agrégat ne lit pas la base.
 */
export class PayerBillingModeHistory {
  private readonly fresh = new Set<string>();
  private readonly cancelled = new Set<string>();

  private constructor(
    readonly legalEntityId: string,
    readonly payer: NamedPayer,
    private entries: readonly PayerModeEntry[],
  ) {}

  static reconstitute(
    legalEntityId: string,
    payer: NamedPayer,
    entries: readonly PayerModeEntry[],
  ): PayerBillingModeHistory {
    return new PayerBillingModeHistory(legalEntityId, payer, entries);
  }

  /** La suite des clôtures du payeur, lue sur les dates des modes. */
  timeline(modes: ModeTimelines): PayerTimeline {
    return PayerTimeline.of(
      this.living().map((entry) => ({
        effectiveFrom: entry.effectiveFrom,
        mode: entry.mode,
        writtenAt: entry.createdAt,
      })),
      modes,
    );
  }

  /**
   * Change le mode du payeur. **Immédiat** (`le-mode-de-facturation-d-un-client.md`,
   * § 2.2) quand il n'a jamais commandé
   * (`opening`), qu'aucun segment vivant ne commence à la dernière clôture
   * passée C0 ou après, et qu'aucun segment vivant n'a été écrit depuis C0 : le
   * segment est daté de C0, une vraie clôture de sa suite, et écrit
   * maintenant. Sinon **programmé** à sa prochaine clôture.
   *
   * Un payeur sans segment vivant n'a pas encore choisi : son premier geste
   * écrit un segment même s'il redemande le mensuel (§ 2.3).
   *
   * @returns ce qui a changé, ou `null` : c'est déjà le mode qu'il a choisi.
   * @throws {PayerBillingModeChangePendingError} un changement n'a pas encore pris effet.
   * @throws {MeansChangeBlocksModeChangeError} un changement de moyen est programmé (K1) :
   *         le mode déplacerait la clôture où il tombe.
   * @throws {CardInvoicingChangeBlocksModeChangeError} un changement de facture carte est
   *         programmé, pour la même raison.
   */
  change(
    mode: BillingMode,
    gesture: BillingGesture,
    modes: ModeTimelines,
    payer: PayerOpening,
  ): PayerModeChange | null {
    const pending = pendingOf(this.entries, gesture.at);
    if (pending !== null) {
      throw new PayerBillingModeChangePendingError(
        this.payer.name,
        pending.mode,
        pending.effectiveFrom,
      );
    }
    const timeline = this.timeline(modes);
    const next = timeline.closureAfter(gesture.at);
    const lastClosure = timeline.previousClosureOf(next);
    const immediate = payer.opening && isQuietSince(this.entries, lastClosure);
    const effectiveAt = immediate ? lastClosure : next;
    const from = timeline.modeAt(immediate ? gesture.at : effectiveAt).mode;
    if (mode === from && this.living().length > 0) {
      return null;
    }
    if (payer.pendingMeans !== null) {
      throw new MeansChangeBlocksModeChangeError(
        this.payer.name,
        payer.pendingMeans.means,
        payer.pendingMeans.effectiveFrom,
      );
    }
    if (payer.pendingCardInvoicing !== null) {
      throw new CardInvoicingChangeBlocksModeChangeError(
        this.payer.name,
        payer.pendingCardInvoicing.grouping,
        payer.pendingCardInvoicing.effectiveFrom,
      );
    }
    this.entries = [
      ...this.entries,
      {
        id: gesture.segmentId,
        effectiveFrom: effectiveAt,
        mode,
        createdAt: gesture.at,
        createdByStaffId: gesture.staffId,
        cancelledAt: null,
        cancelledByStaffId: null,
      },
    ];
    this.fresh.add(gesture.segmentId);
    return { kind: "scheduled", from, to: mode, effectiveAt, immediate };
  }

  /**
   * Le **premier choix** du mode (décidé par Hugo le 2026-11-12) : permis
   * tant que le payeur n'a aucun segment vivant chez l'entité, puis la même
   * règle que {@link change}. Le même mode redemandé après un premier choix
   * — un double clic, un rejeu — n'est pas un fait et ne refuse rien.
   *
   * @returns ce qui a changé, ou `null` : ce premier choix est déjà posé.
   * @throws {PayerBillingModeAlreadyChosenError} un autre mode est déjà choisi.
   */
  chooseFirst(
    mode: BillingMode,
    gesture: BillingGesture,
    modes: ModeTimelines,
    payer: PayerOpening,
  ): PayerModeChange | null {
    const chosen = this.lastWritten();
    if (chosen === undefined) {
      return this.change(mode, gesture, modes, payer);
    }
    if (chosen.mode === mode) {
      return null;
    }
    throw new PayerBillingModeAlreadyChosenError(this.payer.name, chosen.mode);
  }

  private lastWritten(): PayerModeEntry | undefined {
    return [...this.living()].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()).at(-1);
  }

  private living(): readonly PayerModeEntry[] {
    return this.entries.filter((entry) => entry.cancelledAt === null);
  }

  /**
   * Annule le mode programmé, avant sa prise d'effet.
   *
   * @throws {NoScheduledPayerBillingModeError} rien n'est programmé après `at`.
   */
  cancelScheduled(gesture: Omit<BillingGesture, "segmentId">): PayerModeChange {
    const scheduled = cancellableOf(this.entries, gesture.at);
    if (scheduled === null) {
      throw new NoScheduledPayerBillingModeError(this.payer.name);
    }
    this.entries = this.entries.map((entry) =>
      entry.id === scheduled.id
        ? { ...entry, cancelledAt: gesture.at, cancelledByStaffId: gesture.staffId }
        : entry,
    );
    this.cancelled.add(scheduled.id);
    const remaining = this.entries
      .filter(
        (entry) => entry.cancelledAt === null && entry.effectiveFrom <= scheduled.effectiveFrom,
      )
      .sort((a, b) => a.effectiveFrom.getTime() - b.effectiveFrom.getTime());
    return {
      kind: "cancelled",
      from: scheduled.mode,
      to: remaining.at(-1)?.mode ?? DEFAULT_BILLING_MODE,
      effectiveAt: scheduled.effectiveFrom,
      immediate: false,
    };
  }

  toPersistence(): PayerBillingModeRecord {
    return {
      legalEntityId: this.legalEntityId,
      payerCompanyId: this.payer.id,
      entries: this.entries,
      freshIds: [...this.fresh],
      cancelledIds: [...this.cancelled].filter((id) => !this.fresh.has(id)),
    };
  }
}
