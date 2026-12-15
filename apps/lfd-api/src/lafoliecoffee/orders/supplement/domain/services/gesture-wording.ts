import type { OrderLineGestureView } from "@lfd/contracts";

import { MINUS, unitPrice } from "../../../domain/services/order-sheet-pdf-format.js";

/**
 * **Les mots d'un geste commercial sur le papier du client** — pur, partagés
 * par le bon du complément `gesture`, la facture du mois et son Factur-X
 * (`documentation/comptabilite/facturation/plan-geste-commercial.md`, § 5).
 *
 * Le papier dit ce que le client a obtenu — offert, un pourcentage, un prix
 * consenti — et JAMAIS pourquoi : le motif (`reasonCode`) est un mot de
 * l'équipe, il ne s'imprime pas. Le signe moins est le trait d'union ASCII
 * (`MINUS`) : il traverse l'encodage des polices standard du PDF.
 */

/** Points de base dans 100 %. */
const BASIS_POINTS = 10_000;
const BASIS_POINTS_PER_PERCENT = 100;

/** « 50 % », « 12,5 % » : deux décimales au plus, zéros de queue retirés. */
function percentOf(basisPoints: number): string {
  const whole = Math.trunc(basisPoints / BASIS_POINTS_PER_PERCENT);
  const fraction = String(basisPoints % BASIS_POINTS_PER_PERCENT)
    .padStart(2, "0")
    .replace(/0+$/u, "");
  return `${String(whole)}${fraction === "" ? "" : `,${fraction}`} %`;
}

/**
 * Sous la ligne : « Geste commercial offert », « Geste commercial -50 % » ou
 * « Geste commercial, prix consenti 0,62 € HT ».
 */
export function gestureMention(gesture: OrderLineGestureView): string {
  if (gesture.mode === "offered") {
    return "Geste commercial offert";
  }
  const value = gesture.value ?? 0;
  return gesture.mode === "percent"
    ? `Geste commercial ${MINUS}${percentOf(value)}`
    : `Geste commercial, prix consenti ${unitPrice(value)} HT`;
}

/**
 * Une promotion d'une ligne à geste, avec SA part : « Printemps -12 % ». Le
 * taux se lit entre le prix d'avant la promotion et celui d'avant le geste —
 * jamais contre le net, qui porte aussi le geste.
 */
export function promotionBeforeGestureMention(
  labels: readonly string[],
  grossUnitPriceMillicents: number,
  chainUnitMillicents: number,
): string {
  const basisPoints =
    grossUnitPriceMillicents <= 0
      ? 0
      : Math.round(
          ((grossUnitPriceMillicents - chainUnitMillicents) * BASIS_POINTS) /
            grossUnitPriceMillicents,
        );
  return `${labels.join(", ")} ${MINUS}${percentOf(basisPoints)}`;
}

/** « Geste commercial sur ORD-48 » : ce que la facture dit sous les lignes du complément. */
export function gesturePhrase(originOrderNumber: string): string {
  return `Geste commercial sur ${originOrderNumber}`;
}
