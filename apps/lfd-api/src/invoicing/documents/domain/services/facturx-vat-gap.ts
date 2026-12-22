import type { InvoiceHead } from "../../../invoice/domain/entities/invoice.types.js";

/** Un centime et demi : ce qu'un bon peut devoir à la TVA extraite de son TTC. */
const GAP_CENTS_PER_NOTE = 1.5;
/** Ce que chaque avoir partiel antérieur a pu laisser à celui-ci en arrondissant le sien. */
const GAP_CENTS_PER_PRIOR_CREDIT_NOTE = 1;

/**
 * **L'écart admis entre la TVA d'un taux et base × taux**, en centimes, borne
 * exclue ; `undefined` : aucun, la règle au demi-centime s'applique.
 *
 * Un particulier paie une étiquette TTC : la TVA de chaque bon s'extrait du TTC
 * au centime supérieur, et la facture reprend celle de la vente sans la
 * recalculer (`documentation/pricing/centime-et-tva/le-ttc-fait-foi.md`, § 4).
 * L'écart tient donc au nombre de bons remis. Il n'existe que pour un
 * particulier dont la pièce cite sa commande : une facture libre, ou celle
 * d'une société, calcule sa TVA sur la base.
 *
 * Un avoir partiel arrondit sa propre base ; celui qui solde prend le reste
 * exact, et avec lui les arrondis des précédents : la borne en compte un par
 * avoir antérieur. Le Schematron EN 16931 officiel tolère moins d'un euro
 * (BR-S-09, BR-CO-17, lu le 2026-12-22).
 *
 * @param priorCreditNotes les autres avoirs de la même facture, pour un avoir.
 */
export function admittedVatGapCents(
  piece: Pick<InvoiceHead, "buyerKind" | "orders">,
  priorCreditNotes = 0,
): number | undefined {
  if (piece.buyerKind !== "one_off_person" || piece.orders.length === 0) {
    return undefined;
  }
  const notes = piece.orders.reduce(
    (total, order) => total + Math.max(1, order.deliveryNoteNumbers?.length ?? 0),
    0,
  );
  return notes * GAP_CENTS_PER_NOTE + priorCreditNotes * GAP_CENTS_PER_PRIOR_CREDIT_NOTE;
}
