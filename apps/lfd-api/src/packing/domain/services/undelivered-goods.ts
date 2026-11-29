/**
 * **Ce que devient la marchandise d'une commande qui ne partira jamais**
 * (`le-pointage-et-les-rattrapages.md`, V1, décidé avec Hugo le 2026-11-29) :
 *
 * - `returned_to_stock` — son jour de service est aujourd'hui ou à venir : les
 *   pièces sont fraîches, elles reviennent au libre de la réserve, comme au
 *   retrait d'une feuille, et la boutique ou le stock du jour les reprennent
 *   par leurs gestes ;
 * - `set_aside` — son jour est passé : la réserve d'un jour passé ne sert
 *   plus, les pièces au bac passent au manquant, rien n'est rendu.
 *
 * La même règle pour les trois causes. Pure : `today` est le jour de Paris de
 * l'horloge du geste, lu par l'appelant sous son verrou — une proposition
 * faite la veille et validée le lendemain met la marchandise de côté.
 */
export type UndeliveredGoods = "returned_to_stock" | "set_aside";

/** `AAAA-MM-JJ` se compare en texte : l'ordre lexical est l'ordre des jours. */
export function undeliveredGoodsOf(serviceDay: string, today: string): UndeliveredGoods {
  return serviceDay >= today ? "returned_to_stock" : "set_aside";
}
