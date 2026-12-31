import type {
  AdminOrderEstimatePayload,
  BillingAddressPayload,
  FulfillmentMethod,
  FulfillmentWindow,
  OrderLineInput,
  OrderOffer,
  OrderOfferNature,
  StaffSettlement,
} from '@lfd/contracts';

import type { FulfillmentChoice } from './acheminement-commande/fulfillment-choice';
import type { DraftStore } from './draft.store';
import type { OrderEntryKind } from './immediate-pickup';
import type { OrderEntryBuyer } from './order-entry-customer';
import type { OrderEntryOrigin } from './order-entry-origin';

/** Ce que la colonne rend au moment de valider — les lignes viennent de la page. */
export interface OrderDraft {
  readonly buyerUserId: string;
  readonly fulfillmentMethod: FulfillmentMethod;
  readonly pickupAddressId: string | null;
  readonly deliveryAddress: BillingAddressPayload | null;
  /** L'entrée du carnet livrée, `null` pour une adresse dictée ou un retrait. */
  readonly deliveryAddressId: string | null;
  /** L'adresse dictée rejoint-elle le carnet du compte ? */
  readonly saveAddressToBook: boolean;
  /** Jour de retrait/livraison. Obligatoire : c'est la journée de production. */
  readonly requestedDeliveryDate: string;
  /** La tranche convenue — en retrait seul, et le panier ne part pas sans elle. */
  readonly requestedWindow: FulfillmentWindow | null;
  readonly note: string;
  readonly settlement: StaffSettlement;
  /**
   * Le motif d'une commande offerte, complet — `null` hors de `offered`, ou
   * tant que la nature ou le texte manquent (cf. {@link offerOf}).
   */
  readonly offer: OrderOffer | null;
  /** « Offrir la livraison » : le frais de la zone à 0 €. Jamais sur une commande déjà offerte. */
  readonly offerDelivery: boolean;
  /**
   * La nature de la saisie : « Retrait immédiat » (lot L6 — sur le stock,
   * `entryShortcut: "immediate_pickup"`, puis remise), « Commande sur stock »
   * (sur le stock, retirée plus tard à l'heure dite ou livrée aujourd'hui —
   * le mode est {@link fulfillmentMethod}), ou programmée.
   */
  readonly entry: OrderEntryKind;
}

/** Le choix par défaut de l'interlocuteur : celui retenu, sinon le détenteur, sinon le premier. */
export function buyerOf(chosen: string | null, members: readonly OrderEntryBuyer[]): string | null {
  // Un acheteur gardé par un brouillon mais qui n'est plus proposé (accès
  // retiré, invitation expirée) cède la place au défaut : le serveur le
  // refuserait.
  if (chosen !== null && members.some((member) => member.userId === chosen)) {
    return chosen;
  }
  return (members.find((member) => member.role === 'owner') ?? members[0])?.userId ?? null;
}

/** Ce que la saisie a décidé, hors articles — l'entrée de {@link composedDraftOf}. */
export interface DraftDecisions {
  readonly buyerUserId: string | null;
  readonly fulfillment: FulfillmentChoice | null;
  readonly requestedDate: string;
  readonly note: string;
  readonly settlement: StaffSettlement;
  readonly offerNature: OrderOfferNature | null;
  readonly offerNote: string;
  readonly offerNotifiesCustomer: boolean;
  /** Demandée par la saisie, et sous le droit d'offrir. */
  readonly offerDelivery: boolean;
  readonly entry: OrderEntryKind;
  readonly empty: boolean;
}

/** Ce qu'il faut savoir en plus du brouillon pour composer la commande. */
export interface EntryFacts {
  readonly buyers: readonly OrderEntryBuyer[];
  readonly entry: OrderEntryKind;
  readonly empty: boolean;
  /** Le droit d'offrir (`b2b_offer_order:write`) : sans lui, un brouillon repris n'offre rien. */
  readonly mayOffer: boolean;
}

/** Les décisions d'une saisie d'équipe, lues sur son brouillon. */
export function decisionsOf(draft: DraftStore, facts: EntryFacts): DraftDecisions {
  return {
    buyerUserId: buyerOf(draft.buyerUserId(), facts.buyers),
    fulfillment: draft.fulfillment(),
    requestedDate: draft.requestedDate(),
    note: draft.note(),
    settlement: draft.settlement(),
    offerNature: draft.offerNature(),
    offerNote: draft.offerNote(),
    offerNotifiesCustomer: draft.offerNotifiesCustomer(),
    offerDelivery: facts.mayOffer && draft.offerDelivery(),
    entry: facts.entry,
    empty: facts.empty,
  };
}

/** La livraison peut-elle s'offrir à part ? Livrée, et pas déjà offerte avec toute la commande. */
export function deliveryOfferable(method: FulfillmentMethod, settlement: StaffSettlement): boolean {
  return method === 'delivery' && settlement !== 'offered';
}

/**
 * **Le motif qui part avec une commande offerte** : seulement en `offered`, et
 * seulement complet — une nature et un texte non vide, rogné. Incomplet, il
 * n'est pas envoyé : l'estimation chiffre alors la valeur pleine, et la
 * passation reste retenue par le panier (`panierBlockersOf`).
 */
export function offerOf(
  settlement: StaffSettlement,
  nature: OrderOfferNature | null,
  note: string,
  notifyCustomer = false,
): OrderOffer | null {
  const text = note.trim();
  if (settlement !== 'offered' || nature === null || text === '') {
    return null;
  }
  return { nature, note: text, notifyCustomer };
}

/**
 * **La saisie est-elle assez complète pour qu'une commande se compose ?**
 * (plan `commande-passee-par-l-equipe.md`, § 8) — au moins une ligne, un
 * interlocuteur, un acheminement résolu (point ou adresse, et la tranche du
 * retrait), un jour, un règlement. Le brouillon qu'on passerait, ou `null`.
 *
 * Une seule définition pour la validation et pour l'estimation : estimer une
 * saisie que la validation refuserait de partir, ou l'inverse, montrerait un
 * total qu'aucun clic ne produit.
 */
export function composedDraftOf(decisions: DraftDecisions): OrderDraft | null {
  const { buyerUserId, fulfillment } = decisions;
  if (
    decisions.empty ||
    buyerUserId === null ||
    decisions.requestedDate === '' ||
    fulfillment === null ||
    fulfillment.issue !== null
  ) {
    return null;
  }
  return {
    buyerUserId,
    fulfillmentMethod: fulfillment.method,
    pickupAddressId: fulfillment.pickupAddressId,
    deliveryAddress: fulfillment.deliveryAddress,
    deliveryAddressId: fulfillment.bookAddressId ?? null,
    saveAddressToBook: fulfillment.saveToBook,
    requestedDeliveryDate: decisions.requestedDate,
    requestedWindow: fulfillment.window,
    note: decisions.note,
    settlement: decisions.settlement,
    offer: offerOf(
      decisions.settlement,
      decisions.offerNature,
      decisions.offerNote,
      decisions.offerNotifiesCustomer,
    ),
    offerDelivery:
      decisions.offerDelivery && deliveryOfferable(fulfillment.method, decisions.settlement),
    entry: decisions.entry,
  };
}

/**
 * **Le corps de la passation — et de l'estimation**, une seule fabrique pour
 * les deux (lot P2) : une estimation d'un corps que la passation n'enverrait
 * pas annoncerait un prix qu'aucune commande ne porte.
 */
export function placePayloadOf(
  companyId: string,
  draft: OrderDraft,
  lines: readonly OrderLineInput[],
  origin: OrderEntryOrigin,
): AdminOrderEstimatePayload {
  return {
    companyId,
    buyerUserId: draft.buyerUserId,
    settlement: draft.settlement,
    // Le motif d'une commande offerte, quand il est complet : l'estimation le
    // lit pour rendre un total nul, la passation l'exige avec `offered`.
    ...(draft.offer === null ? {} : { offer: draft.offer }),
    fulfillmentMethod: draft.fulfillmentMethod,
    deliveryAddress: draft.deliveryAddress,
    pickupAddressId: draft.pickupAddressId,
    // L'adresse du carnet, quand elle en vient : c'est elle qui porte les
    // consignes et le mode (créneau ou échéance) que le serveur applique. Une
    // adresse dictée n'en a aucune, et le réglage général s'applique.
    deliveryAddressId: draft.deliveryAddressId,
    requestedDeliveryDate: draft.requestedDeliveryDate,
    // 🔴 **La clé est OMISE quand aucune tranche n'est convenue**, jamais
    // mise à `null` : le serveur lit l'absence comme « prends le défaut »
    // (celui du carnet, en livraison) et un `null` explicite comme « le
    // client n'en veut aucune ». Un `null` posé par commodité effacerait
    // donc la fenêtre qu'un compte a déclarée sur son adresse. Même parti
    // que le panier du client, et pour la même raison.
    ...(draft.requestedWindow === null ? {} : { requestedWindow: draft.requestedWindow }),
    note: draft.note,
    lines: [...lines],
    ...supplyOf(draft.entry),
    ...(draft.offerDelivery ? { offerDelivery: true as const } : {}),
    // E4 (Hugo, 2026-11-03) : au comptoir, pas de lien de règlement — le
    // serveur le refuse sur ce signal, l'écran ne le propose pas.
    ...(origin === 'counter' ? { entryOrigin: 'counter' as const } : {}),
  };
}

/**
 * D'où vient la marchandise, selon la nature de la saisie : le « Retrait
 * immédiat » (lot L6) prend la vitrine et se trace ; la « Commande sur stock »
 * prend la vitrine sans raccourci, en retrait comme en livraison — le mode
 * part dans `fulfillmentMethod`, et l'origine `commercial`, que le serveur
 * pose, suffit à la compter ; une commande programmée ne dit rien.
 */
function supplyOf(entry: OrderEntryKind): {
  readonly supply?: 'shelf';
  readonly entryShortcut?: 'immediate_pickup';
} {
  switch (entry) {
    case 'immediate':
      return { supply: 'shelf', entryShortcut: 'immediate_pickup' };
    case 'shelf':
      return { supply: 'shelf' };
    case 'scheduled':
      return {};
  }
}
