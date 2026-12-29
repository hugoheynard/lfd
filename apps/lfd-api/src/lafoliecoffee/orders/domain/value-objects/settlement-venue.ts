/**
 * **Où le règlement se fait, quand ce n'est pas chez nous**
 * (`documentation/commandes/passation/commande-particulier-reglee-en-boutique.md`) :
 *
 * - `shop_till` — à la caisse de la boutique, au retrait ;
 * - `shop_till_prepaid` — à la caisse de la boutique, déjà fait ;
 * - `third_party_app` — par une application tierce, déjà fait ;
 * - `billed_outside` — la commande d'un événement que son organisateur facture
 *   avec son propre outil : « Facturée hors de l'application ». Ce lieu ne dit
 *   RIEN du paiement, ni fait, ni attendu.
 *
 * Ce n'est pas un état du paiement : notre système ne sait JAMAIS qu'une
 * telle commande est payée (`documentation/comptabilite/caisse/pas-de-logiciel-de-caisse.md`).
 * Son `paymentStatus` reste `not_required`, et le lieu dit où l'argent est
 * pris. Figé à la passation : la base refuse sa modification
 * (`orders_settlement_venue_frozen`) et tient sa forme (`orders_shop_till_shape`,
 * `orders_third_party_shape`).
 *
 * On ne compare pas un lieu à une valeur : on lui pose l'une des questions
 * nommées ci-dessous, pour qu'un lieu de plus ne se range pas en silence du
 * mauvais côté.
 */
export const SETTLEMENT_VENUES = [
  "shop_till",
  "shop_till_prepaid",
  "third_party_app",
  "billed_outside",
] as const;

export type SettlementVenue = (typeof SETTLEMENT_VENUES)[number];

/**
 * **Réglée hors de chez nous** — vrai pour tout lieu : rien n'est attendu chez
 * nous, son annulation n'a rien à facturer chez nous, elle se révise après
 * l'arrêt, et reste hors du CA web et de la fidélité.
 */
export function isSettledOutsideUs(venue: SettlementVenue | null): venue is SettlementVenue {
  return venue !== null;
}

/**
 * **L'argent est à prendre au retrait** — la caisse de la boutique encaisse
 * le total au comptoir. Seul `shop_till` : ailleurs, le comptoir et le
 * livreur n'ont rien à encaisser.
 */
export function collectsAtHandover(venue: SettlementVenue | null): venue is "shop_till" {
  switch (venue) {
    case "shop_till":
      return true;
    case "shop_till_prepaid":
    case "third_party_app":
    case "billed_outside":
    case null:
      return false;
  }
}

/**
 * **« Le client n'est pas venu » peut se déclarer.** Faux pour `billed_outside` :
 * une commande d'événement non remise s'annule, seul geste qui permet à
 * l'événement de la repasser. Faux aussi pour une commande réglée chez nous,
 * qui a son propre sort (annulation, remboursement).
 */
export function allowsNoShow(venue: SettlementVenue | null): boolean {
  switch (venue) {
    case "shop_till":
    case "shop_till_prepaid":
    case "third_party_app":
      return true;
    case "billed_outside":
    case null:
      return false;
  }
}

/**
 * **Le client modifie sa commande en ligne.** Faux pour `billed_outside` : la
 * commande a été convenue avec l'organisateur de l'événement, qui la facture ;
 * elle se change avec lui.
 */
export function customerRevisesOnline(venue: SettlementVenue | null): boolean {
  switch (venue) {
    case "billed_outside":
      return false;
    case "shop_till":
    case "shop_till_prepaid":
    case "third_party_app":
    case null:
      return true;
  }
}

/**
 * **On écrit au client sur cette commande** (Hugo, 2026-12-18). Faux pour
 * `third_party_app` et `billed_outside` : l'application tierce, ou
 * l'organisateur de l'événement, tient la relation. Aucun e-mail ne part — ni
 * accusé, ni annulation, ni non-retrait, ni retard, ni modification.
 */
export function customerMailsAllowed(venue: SettlementVenue | null): boolean {
  switch (venue) {
    case "third_party_app":
    case "billed_outside":
      return false;
    case "shop_till":
    case "shop_till_prepaid":
    case null:
      return true;
  }
}
