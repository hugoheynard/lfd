/**
 * **Où le règlement se fait, quand ce n'est pas chez nous**
 * (`documentation/commandes/passation/commande-particulier-reglee-en-boutique.md`) :
 *
 * - `shop_till` — à la caisse de la boutique, au retrait ;
 * - `shop_till_prepaid` — à la caisse de la boutique, déjà fait ;
 * - `third_party_app` — par une application tierce, déjà fait.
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
export const SETTLEMENT_VENUES = ["shop_till", "shop_till_prepaid", "third_party_app"] as const;

export type SettlementVenue = (typeof SETTLEMENT_VENUES)[number];

/**
 * **Réglée hors de chez nous** — vrai pour tout lieu : rien n'est attendu chez
 * nous, la commande se retire, son annulation n'a rien à facturer chez nous,
 * elle se révise après l'arrêt, reste hors du CA web et de la fidélité, et
 * peut être déclarée « le client n'est pas venu ».
 */
export function isSettledOutsideUs(venue: SettlementVenue | null): venue is SettlementVenue {
  return venue !== null;
}

/**
 * **L'argent est à prendre au retrait** — la caisse de la boutique encaisse
 * le total au comptoir. Seul `shop_till` : les deux autres lieux sont déjà
 * réglés.
 */
export function collectsAtHandover(venue: SettlementVenue | null): venue is "shop_till" {
  switch (venue) {
    case "shop_till":
      return true;
    case "shop_till_prepaid":
    case "third_party_app":
    case null:
      return false;
  }
}

/**
 * **On écrit au client sur cette commande** (Hugo, 2026-12-18). Faux pour
 * `third_party_app` : l'application tierce tient la relation, et aucun e-mail
 * ne part — ni accusé, ni annulation, ni non-retrait, ni retard, ni
 * modification.
 */
export function customerMailsAllowed(venue: SettlementVenue | null): boolean {
  switch (venue) {
    case "third_party_app":
      return false;
    case "shop_till":
    case "shop_till_prepaid":
    case null:
      return true;
  }
}
