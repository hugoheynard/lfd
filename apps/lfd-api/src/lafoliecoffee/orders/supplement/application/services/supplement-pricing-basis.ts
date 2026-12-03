import {
  tierQuantitiesOf,
  type SupplementRequestLine,
} from "../../domain/services/supplement-basis.js";
import type { JudgedOrigin } from "./delivered-supplement-judge.js";

/**
 * **Ce sur quoi le prix d'un complément a été chiffré**, relu sous le verrou :
 * l'instant de la passation, le payeur et la journée, le palier de chaque
 * article, les remises de l'origine. S'il a bougé entre le chiffrage et le
 * verrou (un bon corrigé, un autre complément écrit entre-temps), le panier
 * chiffré ne vaut plus : refus.
 * Lu par le complément et par le remplacement.
 */
export function basisOf(judged: JudgedOrigin, lines: readonly SupplementRequestLine[]): string {
  const { record, origin } = judged;
  return JSON.stringify({
    placedAt: record.placedAt.toISOString(),
    payer: origin.billedCompanyId,
    day: origin.requestedDeliveryDate.toISOString(),
    tiers: [...tierQuantitiesOf(judged.delivered, lines)],
    discounts: record.discounts,
  });
}
