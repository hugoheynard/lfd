import { z } from "zod";

import { cents, day, fact, named, payload, subjectLabel, type JournalFactFamily } from "./fact.js";

/**
 * **Les ventes aux particuliers** telles que la comptabilité les enregistre.
 * Le sujet est la COMMANDE, nommée par son numéro ; la date de départ porte
 * sur la société. 🔴 Aucun nom de client, aucun identifiant du prestataire.
 */
export const RETAIL_SALE_FACTS = {
  /** La vente est enregistrée ; `settledOn` : le jour du retrait ou de la livraison. */
  "order.retail_sale_recorded": fact(
    payload({ subjectLabel: subjectLabel(), ttcCents: cents(), settledOn: day() }),
  ),
  /** La même, enregistrée à la main pour une commande d'avant la date de départ. */
  "order.retail_sale_recorded_by_hand": fact(
    payload({ subjectLabel: subjectLabel(), ttcCents: cents(), settledOn: day() }),
  ),
  /** Un remboursement est retiré de la vente enregistrée. */
  "order.retail_sale_refunded": fact(
    payload({ subjectLabel: subjectLabel(), amountCents: cents() }),
  ),
  /** Ce remboursement a échoué ensuite : son montant revient à la vente. */
  "order.retail_sale_refund_cancelled": fact(
    payload({ subjectLabel: subjectLabel(), amountCents: cents() }),
  ),
  /** La vente, ou l'un de ses remboursements, n'a pas pu s'enregistrer ; `message` : le refus en clair. */
  "order.retail_sale_unrecorded": fact(
    payload({ subjectLabel: subjectLabel(), message: z.string().min(1) }),
  ),
  /** Une facture est établie à la demande du client ; son acheteur n'est pas nommé ici. */
  "order.retail_invoice_issued": fact(
    payload({ subjectLabel: subjectLabel(), invoice: named("invoice"), totalCents: cents() }),
  ),
  /** La date de départ est posée, changée, ou retirée (`null`) ; sujet : la société émettrice. */
  "legal_entity.retail_sales_start_set": fact(
    payload({ subjectLabel: subjectLabel(), startsOn: day().nullable() }),
  ),
} as const satisfies JournalFactFamily;
