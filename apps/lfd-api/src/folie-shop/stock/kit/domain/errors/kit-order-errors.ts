import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";

/** Les refus d'un assemblage (`documentation/folie-shop/plan-stock.md`, § 7.5). */

export class KitOrderNotFoundError extends ResourceNotFoundError {
  constructor(id: string) {
    super("folie_shop.stock.kit_order_not_found", `L'assemblage « ${id} » n'existe pas.`);
  }
}

export class InvalidKitQuantityError extends DomainError {
  constructor(kit: string, quantity: number, max: number) {
    super(
      "folie_shop.stock.kit_quantity_invalid",
      `${String(quantity)} n'est pas un nombre de kits pour « ${kit} » : écrivez un nombre entier de 1 à ${String(max)}.`,
    );
  }
}

export class KitAssemblyPlaceError extends BusinessError {
  constructor(location: string) {
    super(
      "folie_shop.stock.kit_assembly_place",
      `Un kit s'assemble et se désassemble dans un entrepôt, et « ${location} » n'en est pas un : choisissez l'adresse d'un entrepôt.`,
    );
  }
}

export class VirtualKitNotAssembledError extends BusinessError {
  constructor(kit: string) {
    super(
      "folie_shop.stock.virtual_kit_not_assembled",
      `« ${kit} » est un kit virtuel : il se monte à la vente, il ne s'assemble pas à l'avance. Pour en préparer, archivez sa recette et déclarez-en une « assemblé ».`,
    );
  }
}

export class ArchivedKitRecipeError extends BusinessError {
  constructor(kit: string) {
    super(
      "folie_shop.stock.kit_recipe_archived",
      `Cette recette de « ${kit} » est archivée : elle ne sert plus à assembler, seulement à désassembler les kits déjà faits. Choisissez la recette en service.`,
    );
  }
}
