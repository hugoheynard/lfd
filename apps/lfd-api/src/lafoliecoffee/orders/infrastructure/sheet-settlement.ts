import type { OutsideSettlementView, SettlementRegime } from "@lfd/contracts";

import type { SheetSettlement } from "../../../production/channels/commerce/index.js";

/**
 * **Ce que la colonne Règlement du tableau des retraits dit au comptoir**,
 * composé ici parce que le commerce seul sait ce que ses régimes veulent
 * dire : le fournil recopie le libellé, il ne choisit rien. Aucun montant.
 *
 * Le régime décide d'abord — une commande offerte ou interne ne dit rien,
 * même notée à la caisse de la boutique — puis le règlement hors système
 * donne le nom de l'application et sa référence.
 *
 * `null` quand il n'y a rien à dire au comptoir : offerte, interne, total nul,
 * ou carte encore attendue (`due`, que le plan du fournil n'admet pas) — un
 * « Payé en ligne » sur une carte non encaissée serait faux.
 */
export function sheetSettlementOf(
  regime: SettlementRegime,
  outside: OutsideSettlementView | null,
): SheetSettlement | null {
  switch (regime) {
    case "shop_till":
      return { kind: "to_collect", label: "À régler" };
    case "shop_till_prepaid":
      return { kind: "prepaid", label: "Prépayé boutique" };
    case "third_party_app":
      return outside?.venue === "third_party_app" ? thirdPartySettlementOf(outside) : null;
    case "billed_outside":
      // Rien à encaisser, et rien n'est dit du paiement : comme une commande au
      // compte. Le genre est tenu par le CHECK `production_order_sheet_settlement_shape`.
      return { kind: "account", label: "Facturée hors de l'application" };
    case "paid":
      return { kind: "online", label: "Payé en ligne" };
    case "account":
      return { kind: "account", label: "Au compte" };
    case "due":
    case "free":
    case "offered":
    case "in_house":
      return null;
  }
}

/** « Prépayé Weezevent n° 8841 », ou la référence dite absente. */
function thirdPartySettlementOf(
  outside: Extract<OutsideSettlementView, { readonly venue: "third_party_app" }>,
): SheetSettlement {
  const reference = outside.orderReference?.trim() ?? "";
  return {
    kind: "prepaid",
    label:
      reference === ""
        ? `Prépayé ${outside.appName} — référence non notée`
        : `Prépayé ${outside.appName} n° ${reference}`,
  };
}
