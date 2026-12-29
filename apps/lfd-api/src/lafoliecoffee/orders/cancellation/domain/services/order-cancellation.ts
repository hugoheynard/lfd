import type { OrderStatus, PaymentStatus } from "@lfd/contracts";

import type { RefundPosition } from "../../../domain/value-objects/refund-position.js";
import type { AccountEngagement } from "../../../domain/ports/account-order-engagement.js";
import type { CancellationSubject } from "../ports/cancellation-subject.reader.js";
import type { CancellationAllowance } from "./cancellation-allowance.js";
import {
  engagementBlockOf,
  engagementRefusalOf,
  type EngagementBlock,
} from "./order-cancellation-account.js";
import { PAID_JUST_NOW_REFUSAL, refundInFlightRefusalOf } from "./order-cancellation-refund.js";
import {
  remainderCancelledRefusalOf,
  remainderEngagedRefusalOf,
} from "./order-cancellation-voucher.js";
import { settlementRegimeOf, type OfferMark } from "../../../domain/services/settlement-regime.js";
import type { IntendedSettlement } from "../../../domain/value-objects/intended-settlement.js";
import type { SettlementVenue } from "../../../domain/value-objects/settlement-venue.js";

/**
 * **La règle de l'annulation staff** (doc
 * `documentation/commandes/annulation/annulation-par-le-staff.md`, C3.2, C3.3, C3.7) —
 * pure, sur le modèle de `packingBlocker` : pas d'horloge, pas de port.
 *
 * Elle sert deux fois, et c'est pour ça qu'elle est une fonction : le refus du
 * geste (sous verrou) et l'affichage du détail staff (sans verrou). Les deux
 * disent donc la même phrase.
 */

/** L'état d'une commande, réduit à ce dont la règle a besoin. */
export interface CancellationState {
  readonly status: OrderStatus;
  readonly paymentStatus: PaymentStatus;
  readonly totalCents: number;
  /** Où le règlement se fait hors de chez nous (`SettlementVenue`), ou `null`. */
  readonly settlementVenue: SettlementVenue | null;
  /** Le règlement voulu à la passation : une vente au compte à zéro est au compte. */
  readonly intendedSettlement: IntendedSettlement | null;
  /**
   * Offerte par l'équipe, ou commande interne d'un de nos restaurants : rien
   * n'est dû ni facturé (`la-commande-offerte.md`).
   */
  readonly offered: OfferMark;
  /** Le jour de service `AAAA-MM-JJ`, ou `null` (commande sans jour). */
  readonly serviceDay: string | null;
  /** Retrait ou livraison : une livraison inscrite ne se retire pas (plan A1, § 1). */
  readonly fulfillmentMethod: "pickup" | "delivery";
  /** L'instant d'une annulation STAFF ; `null` pour une annulation automatique. */
  readonly cancelledAt: Date | null;
  /**
   * Le jour où le fournil l'a inscrite, ou `null`. Inconnu avant la
   * transaction : le guichet du fournil le tranche sous verrou.
   */
  readonly inscribedDay: string | null;
  /**
   * Ce que la comptabilité a déjà fait d'une commande au compte (lot C5,
   * C5.5). `null` n'est admis que hors régime `account` : au compte, c'est
   * une incohérence, et la règle refuse (`engagement_unknown`), jamais
   * « annulable » (S6).
   */
  readonly engagement: AccountEngagement | null;
  /** Lot C4 : le reste à rendre et ce qui est en vol, lus à la position du bloc `card-payment` (P1.c). */
  readonly refunds: RefundPosition;
  /**
   * Plan A1 (lot A1.3) : le colisage a fermé le bac — lu par l'APERÇU, sans
   * verrou. `false` pour le geste : son guichet le tranche sous le verrou de
   * la feuille.
   */
  readonly packed: boolean;
}

/**
 * L'état que la règle lit, tiré d'une commande. `inscribedDay` vient du
 * fournil ; `null` quand on ne le lui a pas encore demandé (le geste le
 * tranche sous verrou, par son guichet).
 */
export function cancellationStateOf(
  subject: CancellationSubject,
  inscribedDay: string | null,
  engagement: AccountEngagement | null,
  packed = false,
): CancellationState {
  return {
    status: subject.status,
    paymentStatus: subject.paymentStatus,
    totalCents: subject.totalCents,
    settlementVenue: subject.settlementVenue,
    intendedSettlement: subject.intendedSettlement,
    offered: subject.offered,
    serviceDay: subject.serviceDay,
    fulfillmentMethod: subject.fulfillmentMethod,
    cancelledAt: subject.cancelledAt,
    inscribedDay,
    engagement,
    refunds: subject.refunds,
    packed,
  };
}

/** Ce qui empêche l'annulation, dans l'ordre où la règle le cherche (C3.3). */
export type CancellationBlock =
  | { readonly kind: "already_cancelled"; readonly at: Date | null }
  | { readonly kind: "draft" }
  | { readonly kind: "ready" }
  | { readonly kind: "fulfilled" }
  /** Le client n'est pas venu : la commande est close, rien à annuler. */
  | { readonly kind: "no_show" }
  /** Plan E7 reliquat (L5a) : un envoi est retiré, un reste ne l'est pas. */
  | { readonly kind: "partially_handed_over" }
  /** L5a : seul un reste est retiré — lu sous verrou (`ShipmentHandoverReader`). */
  | { readonly kind: "remainder_handed_over" }
  /** Lot C5 : au compte, et déjà engagée en comptabilité (C5.6). */
  | EngagementBlock
  /** Lot C4 : un remboursement attend encore son issue chez Stripe (C4.4). */
  | { readonly kind: "refund_in_flight"; readonly amountCents: number }
  /**
   * Lot C4 : une carte attendue a abouti pendant le clic (`cancelIntent` →
   * `already_paid`). Lu par le geste, pas par {@link cancellationOf}.
   */
  | { readonly kind: "paid_just_now" }
  | { readonly kind: "inscribed"; readonly day: string | null }
  /** Plan A1, § 1 point 3 : livraison inscrite — on ne défait ni bac ni tournée. */
  | { readonly kind: "delivery_after_plan"; readonly day: string | null }
  /** Plan A1, § 1 point 4 : le colisage a fermé le bac — lu par son guichet, sous verrou. */
  | { readonly kind: "packed" }
  /** Plan A1, § 1 point 4 : un contenant porte un bac de livraison vivant. */
  | { readonly kind: "delivery_bin" }
  /** Plan A1, § 1 point 5 : l'écriture conditionnée n'a rien trouvé — tout est défait. */
  | { readonly kind: "state_changed" }
  /**
   * Lot C3b, cas 5 : le reste du bon a servi sur `order`, vivante ;
   * `otherCancellable` dit si celle-là s'annule — la phrase ne propose que le
   * possible. Lu par la restitution du bon, pas par {@link cancellationOf}.
   */
  | {
      readonly kind: "voucher_remainder_engaged";
      readonly remainderValueCents: number;
      readonly order: { readonly id: string; readonly number: string };
      readonly otherCancellable: boolean;
    }
  /** Lot C3b, cas 6 : le reste du bon a été annulé par l'équipe. */
  | { readonly kind: "voucher_remainder_cancelled"; readonly remainderValueCents: number };

/**
 * Les régimes annulables : total nul, carte non payée, au compte tant que la
 * comptabilité n'a rien engagé (lot C5), payée par carte, remboursement
 * compris, et prépayée à la caisse de la boutique (`shop_till_prepaid` : le
 * remboursement se fait à la caisse, sans montant ni geste chez nous). 🔴
 * Ce sont des VALEURS écrites dans le fait `order.cancelled` : irréversibles
 * dès la première annulation en production ; une valeur s'ajoute, elle ne se
 * renomme pas.
 */
export type CancellableRegime = "free" | "due" | "account" | "paid" | "shop_till_prepaid";

/**
 * Le régime sous lequel l'annulation se lit. Rien n'a été encaissé chez nous
 * pour une commande réglée hors système : à la caisse au retrait, par une
 * application tierce, ou facturée hors de l'application, elle s'annule comme un
 * total nul (`free`) — rien ne sera facturé ni prélevé, la comptabilité n'a
 * aucun engagement à fermer, et l'application tierce ou l'organisateur règle le
 * reste lui-même, sans e-mail de chez nous (`customerMailsAllowed`). Prépayée à la caisse, elle garde son régime : le
 * client a payé, et l'e-mail dit que le remboursement se fait à la caisse.
 */
function cancellableRegimeOf(state: CancellationState): CancellableRegime {
  const regime = settlementRegimeOf(
    state.paymentStatus,
    state.totalCents,
    state.settlementVenue,
    state.offered,
    state.intendedSettlement,
  );
  switch (regime) {
    case "shop_till":
    case "third_party_app":
    case "billed_outside":
    case "offered":
    case "in_house":
      return "free";
    case "free":
    case "due":
    case "account":
    case "paid":
    case "shop_till_prepaid":
      return regime;
  }
}

/** La décision : annulable sous tel régime, ou bloquée, et pourquoi. */
export type CancellationDecision =
  | { readonly cancellable: true; readonly regime: CancellableRegime }
  | { readonly cancellable: false; readonly block: CancellationBlock };

/**
 * Annulable, et sous quel régime — ou ce qui l'empêche.
 *
 * Ordre du plan (C3.3, C5.2, C4.2) : statut annulé, statuts sans retour,
 * remboursement en vol d'une payée, engagement comptable d'une commande au
 * compte (facturée, engagée, rejetée avant), inscrite. Une payée s'annule
 * depuis le lot C4 : la branche qui la refusait est INVERSÉE (C4.11 bis). `confirmed` et `in_production` se lisent comme « inscrite » : le
 * seul chemin qui écrit `confirmed` est l'absorption par le plan du soir
 * (`absorbIntoPlan`, vérifié le 2026-10-12), et rien n'écrit `in_production`.
 */
export function cancellationOf(
  state: CancellationState,
  allowance: CancellationAllowance,
): CancellationDecision {
  const byStatus = statusBlock(state, allowance);
  if (byStatus !== null) {
    return { cancellable: false, block: byStatus };
  }
  const regime = cancellableRegimeOf(state);
  if (regime === "paid" && state.refunds.inFlightCents > 0) {
    return {
      cancellable: false,
      block: { kind: "refund_in_flight", amountCents: state.refunds.inFlightCents },
    };
  }
  if (regime === "account") {
    const engaged = engagementBlockOf(state.engagement);
    if (engaged !== null) {
      return { cancellable: false, block: engaged };
    }
  }
  if (state.inscribedDay !== null || state.status !== "placed") {
    const day = state.inscribedDay ?? state.serviceDay;
    const inscribed = inscribedBlockUnder(allowance, state, day);
    if (inscribed !== null) {
      return { cancellable: false, block: inscribed };
    }
  }
  return { cancellable: true, regime };
}

/**
 * Le refus « inscrite », selon l'autorisation (plan A1, § 1) : sous
 * `before_inscription`, la règle d'avant ; sous `before_packing`, une commande
 * de retrait inscrite s'annule — le colisage dira, sous son verrou, si son bac
 * est fermé (`packed`) ou porte un bac de livraison (`delivery_bin`) ; l'aperçu
 * le sait déjà quand il a lu `packed` (lot A1.3) — et une livraison inscrite
 * reste refusée. Sous `observed`, rien : ce sont les guichets des ateliers,
 * sous leurs verrous, qui disent s'ils lâchent la commande.
 */
function inscribedBlockUnder(
  allowance: CancellationAllowance,
  state: CancellationState,
  day: string | null,
): CancellationBlock | null {
  switch (allowance.allowance) {
    case "before_inscription":
      return { kind: "inscribed", day };
    case "before_packing":
      if (state.fulfillmentMethod === "delivery") {
        return { kind: "delivery_after_plan", day };
      }
      // Lot A1.3 : l'aperçu sait déjà que le bac est fermé.
      return state.packed ? { kind: "packed" } : null;
    case "observed":
      return null;
  }
}

/** Ce qui empêche d'annuler — ou `null` si rien. Cf. {@link cancellationOf}. */
export function cancellationBlocker(
  state: CancellationState,
  allowance: CancellationAllowance,
): CancellationBlock | null {
  const decision = cancellationOf(state, allowance);
  return decision.cancellable ? null : decision.block;
}

// Exhaustif, sans `default` : son `default: return null` rendait annulable
// toute valeur neuve, en silence (plan E7 reliquat, annexe F).
function statusBlock(
  state: CancellationState,
  allowance: CancellationAllowance,
): CancellationBlock | null {
  switch (state.status) {
    case "placed":
    case "confirmed":
    case "in_production":
      return null;
    case "cancelled":
      return { kind: "already_cancelled", at: state.cancelledAt };
    case "draft":
      return { kind: "draft" };
    case "ready":
      return readyBlockUnder(allowance);
    case "partially_handed_over":
      return { kind: "partially_handed_over" };
    case "fulfilled":
      return { kind: "fulfilled" };
    case "no_show":
      return { kind: "no_show" };
  }
}

/** « Prête » ne s'annule plus — sauf constatée : une commande prête qui ne partira jamais. */
function readyBlockUnder(allowance: CancellationAllowance): CancellationBlock | null {
  switch (allowance.allowance) {
    case "before_inscription":
    case "before_packing":
      return { kind: "ready" };
    case "observed":
      return null;
  }
}

const SHORT_DAY = new Intl.DateTimeFormat("fr-FR", {
  day: "2-digit",
  month: "2-digit",
  timeZone: "Europe/Paris",
});
const SHORT_TIME = new Intl.DateTimeFormat("fr-FR", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Paris",
});

/** `AAAA-MM-JJ` → `JJ/MM`, sans fuseau : un jour de service n'en a pas. */
function serviceDayShort(day: string): string {
  const [, month = "", dayOfMonth = ""] = day.split("-");
  return `${dayOfMonth}/${month}`;
}

/**
 * **La phrase du refus**, lue par du personnel sans le code sous les yeux :
 * elle nomme le cas et le geste de sortie (C3.7).
 */
export function cancellationRefusalOf(block: CancellationBlock): string {
  switch (block.kind) {
    case "already_cancelled":
      return block.at === null
        ? "Cette commande est déjà annulée."
        : `Cette commande est déjà annulée (le ${SHORT_DAY.format(block.at)} à ${SHORT_TIME.format(block.at)}).`;
    case "draft":
      return "Cette commande est un brouillon : elle n'est pas passée, il n'y a rien à annuler.";
    case "ready":
      return "Cette commande est déjà prête : elle ne s'annule plus.";
    case "fulfilled":
      return "Cette commande est déjà retirée : elle ne s'annule plus.";
    case "no_show":
      return "Le client n'est pas venu retirer cette commande, et elle a été déclarée non retirée : elle est close, elle ne s'annule plus.";
    case "partially_handed_over":
      return "Une partie de cette commande est déjà retirée : elle ne s'annule plus. Voyez avec la Supervision pour le reste.";
    case "remainder_handed_over":
      return "Le reste de cette commande est déjà retiré : elle ne s'annule plus.";
    case "invoiced":
    case "collecting":
    case "collected":
    case "written_off":
    case "returned_before":
    case "settled_otherwise":
    case "engagement_unknown":
      return engagementRefusalOf(block);
    case "refund_in_flight":
      return refundInFlightRefusalOf(block.amountCents);
    case "paid_just_now":
      return PAID_JUST_NOW_REFUSAL;
    case "voucher_remainder_engaged":
      return remainderEngagedRefusalOf(
        block.remainderValueCents,
        block.order.number,
        block.otherCancellable,
      );
    case "voucher_remainder_cancelled":
      return remainderCancelledRefusalOf(block.remainderValueCents);
    case "inscribed":
      return block.day === null
        ? "Cette commande n'est plus annulable, elle a été inscrite au plan de production."
        : `Cette commande n'est plus annulable, elle a été inscrite au plan de production pour le ${serviceDayShort(block.day)}.`;
    case "delivery_after_plan":
      return "Cette commande est en livraison et le plan de production est arrêté : elle ne s'annule plus, on ne défait ni bac ni tournée. Voyez avec la livraison.";
    case "packed":
      return "Le colisage a déjà fermé le bac de cette commande : elle est prête et ne s'annule plus. Voyez avec le colisage.";
    case "delivery_bin":
      return "Un bac de livraison porte déjà cette commande au colisage : on ne défait pas un bac. Voyez avec le colisage et la livraison.";
    case "state_changed":
      return "L'état de cette commande a changé pendant l'annulation : rien n'a été annulé. Rechargez la commande, puis recommencez si elle est encore annulable.";
  }
}
