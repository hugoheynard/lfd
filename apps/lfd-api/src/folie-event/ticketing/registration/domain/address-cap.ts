import type { AdmittedLine } from "./sale-opening.js";

/**
 * **Le plafond par adresse est-il dépassé ?** (`plan-e2.md`, § 3 question 5,
 * § 5.2) — par tarif, ce que l'adresse tient déjà à cette
 * séance (billets valides ou entrés, places gardées), toutes inscriptions comprises, plus ceux qu'elle demande, ne
 * dépassent pas le « maximum par commande » du tarif.
 *
 * Jugé EN DERNIER, après « fermé » et « complet » : dépassé, la demande rend
 * 202 comme une autre, sans rien prendre ; un refus nommé dirait à n'importe
 * qui qu'une adresse est déjà inscrite.
 *
 * @param held par tarif, les billets valides ou entrés et les places gardées de l'adresse à cette séance.
 */
export function exceedsAddressCap(
  lines: readonly AdmittedLine[],
  held: ReadonlyMap<string, number>,
): boolean {
  return lines.some(
    ({ ticketTypeId, count, maxPerOrder }) => (held.get(ticketTypeId) ?? 0) + count > maxPerOrder,
  );
}
