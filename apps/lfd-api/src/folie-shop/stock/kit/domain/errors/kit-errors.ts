import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";
import { namedList } from "../../../shared/domain/named-list.js";

/**
 * Les refus des kits (`documentation/folie-shop/plan-stock.md`, § 7.5). Chaque
 * message nomme le cas et le geste de sortie.
 */

export class KitRecipeNotFoundError extends ResourceNotFoundError {
  constructor(id: string) {
    super("folie_shop.stock.kit_recipe_not_found", `La recette de kit « ${id} » n'existe pas.`);
  }
}

export class InvalidKitContentError extends DomainError {
  constructor(kit: string, why: string) {
    super("folie_shop.stock.kit_content_invalid", `La recette de « ${kit} » est refusée : ${why}`);
  }
}

export class UnknownKitSkuError extends DomainError {
  constructor(skus: readonly string[]) {
    super(
      "folie_shop.stock.kit_sku_unknown",
      `Le catalogue ne connaît pas ${namedList(skus)} : vérifiez le SKU sur la fiche du produit.`,
    );
  }
}

export class KitAlreadyHasRecipeError extends BusinessError {
  constructor(kit: string) {
    super(
      "folie_shop.stock.kit_recipe_active",
      `« ${kit} » a déjà une recette en service, et une recette ne change pas : archivez-la, puis déclarez la nouvelle.`,
    );
  }
}

/** Un composant est lui-même un kit. */
export class KitInsideKitError extends BusinessError {
  constructor(kit: string, kits: readonly string[]) {
    super(
      "folie_shop.stock.kit_inside_kit",
      `« ${kit} » contiendrait un autre kit (${namedList(kits)}) : un kit ne contient que des articles simples. Mettez à la place les composants de ce kit.`,
    );
  }
}

/** L'autre sens : l'article demandé comme kit est déjà le composant d'un kit. */
export class ComponentCannotBeKitError extends BusinessError {
  constructor(sku: string, kits: readonly string[]) {
    super(
      "folie_shop.stock.kit_component_as_kit",
      `« ${sku} » est un composant de ${namedList(kits)} : il ne peut pas devenir un kit. Archivez d'abord ces recettes.`,
    );
  }
}

/** Un article qui a une vie au stock ne devient pas virtuel. */
export class KitHoldsStockError extends BusinessError {
  constructor(kit: string, reasons: readonly string[]) {
    super(
      "folie_shop.stock.kit_holds_stock",
      `« ${kit} » ne peut pas devenir un kit virtuel, qui n'a pas de stock à lui : ${reasons.join(" ; ")}. Réglez cela d'abord, ou choisissez la façon « assemblé ».`,
    );
  }
}

/** Ce qu'on voulait faire d'un kit virtuel, comme l'équipe le dit. */
export type StockedGesture =
  "counted" | "moved" | "ordered" | "preordered" | "received" | "replenished";

const REFUSED_GESTURES: Readonly<Record<StockedGesture, string>> = {
  counted: "ne se compte pas : comptez ses composants",
  moved: "n'entre, ne sort et ne se transfère pas : choisissez ses composants",
  ordered: "ne se commande pas à un fournisseur : commandez ses composants",
  preordered: "ne s'ouvre pas en précommande : ouvrez-la sur un article simple ou un kit assemblé",
  received: "ne se reçoit pas : comptez ses composants à la place",
  replenished: "n'a pas de seuil de réassort : posez-le sur ses composants",
};

/** Un kit virtuel n'a ni pièce ni valeur : aucun geste sur des pièces ne le vise. */
export class VirtualKitNotStockedError extends BusinessError {
  constructor(kits: readonly string[], gesture: StockedGesture) {
    super(
      "folie_shop.stock.virtual_kit_not_stocked",
      `${namedList(kits)} : un kit virtuel n'a pas de stock à lui. Il ${REFUSED_GESTURES[gesture]}.`,
    );
  }
}

/** Un composant manque : aucune pièce du kit n'est réservée. */
export class VirtualKitUnavailableError extends BusinessError {
  constructor(kit: string, component: string, location: string, available: number) {
    super(
      "folie_shop.stock.kit_unavailable",
      `Le kit « ${kit} » n'est plus disponible en quantité suffisante à « ${location} » : il manque « ${component} », et il n'en reste que ${String(available)}. Réduisez la quantité, ou servez-vous ailleurs.`,
    );
  }
}
