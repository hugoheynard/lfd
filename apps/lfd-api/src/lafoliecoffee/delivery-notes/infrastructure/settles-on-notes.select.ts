import type { Prisma } from "../../../platform/database/client/client.js";

/**
 * **« Le solde suit les bons » — une seule définition** (`plan-pointage-avant-facture.md`,
 * § 34, B1) : une commande dont un envoi porte une décision de départ
 * incomplet, ou dont le livré a été corrigé après la remise, se solde et se
 * facture sur ses bons remis, pas sur ses totaux. Publiée par les bons de
 * livraison, lue par le dépôt du solde (`prisma-order-billing.repository.ts`)
 * et par la facture (`billable-invoice-order.mapper.ts`) : deux copies de la
 * règle donneraient une facture à cinq articles sous un total à trois.
 *
 * Une ligne de chaque suffit à le dire.
 */
export const SETTLES_ON_NOTES_SELECT = {
  shortfallDecisions: { select: { id: true }, take: 1 },
  deliveryNoteCorrections: { where: { replacedAt: null }, select: { id: true }, take: 1 },
} as const satisfies Prisma.OrderSelect;

/** Ce que la règle lit d'une ligne `orders` relue avec {@link SETTLES_ON_NOTES_SELECT}. */
export interface SettlesOnNotesRow {
  readonly shortfallDecisions: readonly { readonly id: string }[];
  readonly deliveryNoteCorrections: readonly { readonly id: string }[];
}

/** Vrai : la commande se solde et se facture sur la somme de ses bons remis. */
export function settlesOnNotesOf(row: SettlesOnNotesRow): boolean {
  return row.shortfallDecisions.length > 0 || row.deliveryNoteCorrections.length > 0;
}
