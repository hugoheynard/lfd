import type { OrderStatus, SettlementRegime, ShortfallRemainder } from "@lfd/contracts";

import { NoShortfallToDecideError } from "../errors/order-shortfall-errors.js";
import {
  NothingDepartsError,
  ShortfallAlreadyDecidedError,
} from "../errors/shortfall-decision-errors.js";
import {
  decidabilityError,
  decidabilityRefusalOf,
  departingOf,
  shipmentLabelOf,
} from "../services/shortfall-decidability.js";
import type { MissingOption, OrderShortfall } from "./order-shortfall.js";

/** Ce qui part, par article : la quantité au bac au signal décidé. */
export interface DepartingQuantity {
  readonly sku: string;
  readonly quantity: number;
  /**
   * Les pièces offertes par une offre cadeau, comprises dans `quantity`, d'un article
   * que la commande porte payé ET offert. Absent : les payées sont servies d'abord.
   */
  readonly offered?: number;
  /**
   * Les options des pièces qui ne partent PAS, dites par le coliseur : le bon
   * les retire, le reliquat les reprend. Absent : la règle d'office (« sans »
   * d'abord).
   */
  readonly missingOptions?: readonly MissingOption[];
}

/** Un terme d'argent de la commande, et si la règle qui l'a produit est figée. */
export interface FrozenTerm {
  readonly amountCents: number;
  readonly hasAdjustment: boolean;
}

/** Ce que la décision lit de la commande et de l'envoi signalé, sous le verrou de la commande. */
export interface ShortfallDecisionSubject {
  readonly orderId: string;
  readonly reference: string;
  /** Le rang de l'envoi dont on décide (plan E7 reliquat, lot LB). */
  readonly rank: number;
  /** Le statut de la COMMANDE — celui de l'envoi de rang 1. */
  readonly status: OrderStatus;
  readonly settlementRegime: SettlementRegime;
  /**
   * Un projet de hausse par carte est vivant (`awaiting_payment`, `ready`,
   * `stalled`) — relu sous le verrou de la commande pour la décision, sans
   * verrou pour l'aperçu du comptoir.
   */
  readonly increasePending: boolean;
  readonly voucherDiscountCents: number;
  /** La remise, les frais de livraison et la surtaxe. */
  readonly frozenTerms: readonly FrozenTerm[];
  /** Une décision existe déjà en base pour CET envoi. */
  readonly decided: boolean;
}

/** L'état tel que l'adaptateur l'écrit. */
export interface ShortfallDecisionSnapshot {
  readonly id: string;
  readonly orderId: string;
  readonly rank: number;
  readonly reference: string;
  readonly decidedAt: Date;
  readonly decidedBy: string;
  readonly remainder: ShortfallRemainder;
  readonly departing: readonly DepartingQuantity[];
  readonly signalReportedAt: Date;
}

/** Qui décide, quand, et du reste. */
export interface ShortfallDecisionAct {
  readonly id: string;
  readonly decidedAt: Date;
  readonly decidedBy: string;
  readonly remainder: ShortfallRemainder;
}

/**
 * **La décision du départ incomplet** (lot E6b,
 * plan E6 (`documentation/commandes/bon-de-livraison.md`) § 12.2 et § 13) :
 * une par ENVOI `(commande, rang)` depuis le plan E7 reliquat (lot LB,
 * choix 15), définitive (Q-I4). Ce qui part est EXACTEMENT ce que le
 * colisage a figé au signal en vigueur — jamais une saisie : la fiche le
 * revérifie sous son verrou (`ShortfallDesk.authorize`).
 *
 * Elle porte l'invariant de ce qui peut partir incomplet : une commande encore
 * à coliser (confirmée), une commande au compte, sans bon de fidélité, dont chaque montant garde la
 * règle qui l'a produit — sans quoi le bon de livraison partiel ne saurait
 * pas recomposer ses montants (`composePartial`) —, et dont au moins une pièce
 * est au bac.
 *
 * Le reste est `abandoned` seulement : « à relivrer » arrive avec E7.
 */
export class ShortfallDecision {
  private constructor(private readonly state: ShortfallDecisionSnapshot) {}

  /**
   * @throws {ShortfallAlreadyDecidedError} @throws {NoShortfallToDecideError}
   * @throws {ShortfallOrderNotConfirmedError}
   * @throws {CardOrderUnpaidShortfallError} @throws {CardIncreasePendingShortfallError}
   * @throws {VoucherOrderShortfallError} @throws {OrderTooOldForShortfallError}
   * @throws {NothingDepartsError}
   */
  static decide(
    subject: ShortfallDecisionSubject,
    shortfall: OrderShortfall,
    act: ShortfallDecisionAct,
  ): ShortfallDecision {
    const shipment = shipmentLabelOf(subject);
    if (subject.decided || shortfall.decided) {
      throw new ShortfallAlreadyDecidedError(shipment);
    }
    // Le signal d'abord : sans lui, le reste n'a pas de sens.
    const pending = shortfall.pending;
    if (pending === null) {
      throw new NoShortfallToDecideError(shipment);
    }
    ShortfallDecision.assertDecidable(subject);
    const departing = departingOf(pending.lines);
    if (departing === null) {
      throw new NothingDepartsError(shipment);
    }
    shortfall.decide(act.decidedAt);
    return new ShortfallDecision({
      ...act,
      orderId: subject.orderId,
      rank: subject.rank,
      reference: subject.reference,
      departing,
      signalReportedAt: pending.reportedAt,
    });
  }

  /**
   * **Les refus qui ne dépendent pas du bac**, jugés avant de le lire (plan
   * `documentation/commandes/reliquat/reliquat.md`, §2.2.1 et
   * §2.2.2 — Hugo, 2026-11-03) : le comptoir pose le signal lui-même, et ne
   * doit rien écrire — ni fiche, ni signal — pour une commande dont le
   * départ ne se décidera pas. `decide` les rejuge : ce sont les mêmes.
   *
   * @throws {ShortfallAlreadyDecidedError} @throws {ShortfallOrderNotConfirmedError}
   * @throws {CardOrderUnpaidShortfallError}
   * @throws {CardIncreasePendingShortfallError}
   * @throws {VoucherOrderShortfallError} @throws {OrderTooOldForShortfallError}
   */
  static assertDecidable(subject: ShortfallDecisionSubject): void {
    const refusal = decidabilityRefusalOf(subject);
    if (refusal !== null) {
      throw decidabilityError(refusal, subject);
    }
  }

  get departing(): readonly DepartingQuantity[] {
    return this.state.departing;
  }

  toSnapshot(): ShortfallDecisionSnapshot {
    return this.state;
  }
}
