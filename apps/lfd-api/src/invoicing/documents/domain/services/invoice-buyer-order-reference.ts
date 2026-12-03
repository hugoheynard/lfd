import type {
  InvoiceOrderReference,
  InvoiceHead,
} from "../../../invoice/domain/entities/invoice.types.js";

/**
 * **BT-13, la référence de commande de l'acheteur** — la seule case
 * structurée « commande » du Factur-X, que le logiciel du client lit tout
 * seul (`reference-de-commande-du-client.md`, § 6, tranchée par
 * Hugo le 2026-12-01). Dans cet ordre :
 *
 * 1. le numéro d'engagement d'un organisme public, s'il y en a un : la
 *    facture est découpée par engagement, et Chorus Pro le lit là ;
 * 2. sinon la référence de commande donnée par le client, quand TOUS les bons
 *    de la pièce portent la même — une facture carte n'a qu'un bon, une
 *    facture du mois peut en avoir plusieurs ;
 * 3. sinon rien : les références restent dans la note des commandes et sur
 *    la page de correspondance des bons.
 *
 * La référence du client est lue sur les bons, jamais rangée dans
 * `budgetCommitment` : le dépôt Chorus ne lit que l'engagement.
 */
export function buyerOrderReferenceOf(
  state: Pick<InvoiceHead, "budgetCommitment" | "orders">,
): string | null {
  const commitment = state.budgetCommitment?.number ?? "";
  if (commitment !== "") {
    return commitment;
  }
  return sharedExternalOrderNumberOf(state.orders);
}

/**
 * La référence du client que portent tous les bons, `null` dès qu'un bon n'en
 * a pas ou en a une autre — et pour une pièce sans bon (un avoir global).
 */
export function sharedExternalOrderNumberOf(
  orders: readonly InvoiceOrderReference[],
): string | null {
  const [first, ...others] = orders;
  const shared = first?.externalOrderNumber;
  if (shared === undefined) {
    return null;
  }
  return others.every((order) => order.externalOrderNumber === shared) ? shared : null;
}
