import type { StockLocation } from "../../../location/domain/entities/stock-location.js";
import {
  ArchivedKitRecipeError,
  InvalidKitQuantityError,
  KitAssemblyPlaceError,
  VirtualKitNotAssembledError,
} from "../errors/kit-order-errors.js";
import type { KitComponent, KitRecipe } from "./kit-recipe.js";

export const KIT_OPERATIONS = ["assemble", "disassemble"] as const;
export type KitOperation = (typeof KIT_OPERATIONS)[number];

/** Avec mille pièces d'un composant par kit, au plus, l'entier d'une colonne suffit toujours. */
const KITS_MAX = 100_000;

export interface KitOrderSnapshot {
  readonly id: string;
  readonly reference: string;
  readonly operation: KitOperation;
  readonly recipeId: string;
  readonly kitSku: string;
  /** Combien de kits. */
  readonly quantity: number;
  readonly locationId: string;
  readonly binId: string;
  readonly binCode: string;
  /** Les pièces de chaque composant, pour tous les kits. */
  readonly lines: readonly KitComponent[];
  readonly performedBy: string;
  readonly performedAt: Date;
}

export interface KitOrderInput {
  readonly id: string;
  readonly reference: string;
  readonly recipe: KitRecipe;
  readonly location: StockLocation;
  readonly binId: string;
  readonly quantity: number;
  readonly by: string;
  readonly at: Date;
}

/**
 * **Un assemblage, ou son inverse** (`plan-stock.md`, § 7.5) : des composants
 * d'une adresse d'un entrepôt deviennent des kits à cette même adresse. Écrit
 * une fois : une erreur se corrige par le geste inverse.
 */
export class KitOrder {
  private constructor(private readonly state: KitOrderSnapshot) {}

  /** @throws {ArchivedKitRecipeError} et les refus communs. */
  static assemble(input: KitOrderInput): KitOrder {
    if (input.recipe.status !== "active") {
      throw new ArchivedKitRecipeError(input.recipe.kitSku);
    }
    return KitOrder.write("assemble", input);
  }

  /** Une recette archivée défait encore les kits qu'elle a faits : sans elle, ils n'auraient plus de sortie. */
  static disassemble(input: KitOrderInput): KitOrder {
    return KitOrder.write("disassemble", input);
  }

  /**
   * @throws {VirtualKitNotAssembledError | KitAssemblyPlaceError | InvalidKitQuantityError}
   * @throws {StockLocationNotActiveError | StockBinNotFoundError}
   */
  private static write(operation: KitOperation, input: KitOrderInput): KitOrder {
    const { recipe, location, binId, quantity } = input;
    if (recipe.mode === "virtual") {
      throw new VirtualKitNotAssembledError(recipe.kitSku);
    }
    if (location.kind !== "warehouse") {
      throw new KitAssemblyPlaceError(location.name);
    }
    location.assertHolds(binId, null);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > KITS_MAX) {
      throw new InvalidKitQuantityError(recipe.kitSku, quantity, KITS_MAX);
    }
    return new KitOrder({
      ...{ id: input.id, reference: input.reference, operation, quantity, binId },
      ...{ recipeId: recipe.id, kitSku: recipe.kitSku, locationId: location.id },
      binCode: location.bins.find((bin) => bin.id === binId)?.code ?? binId,
      lines: recipe.components.map((one) => ({ sku: one.sku, quantity: one.quantity * quantity })),
      ...{ performedBy: input.by, performedAt: input.at },
    });
  }

  get id(): string {
    return this.state.id;
  }
  get reference(): string {
    return this.state.reference;
  }
  get operation(): KitOperation {
    return this.state.operation;
  }
  get kitSku(): string {
    return this.state.kitSku;
  }
  get quantity(): number {
    return this.state.quantity;
  }
  get lines(): readonly KitComponent[] {
    return this.state.lines;
  }

  /** Ce qui sort : les composants à l'assemblage, les kits au désassemblage. */
  get leaving(): readonly KitComponent[] {
    return this.operation === "assemble" ? this.lines : [this.kits];
  }

  /** Ce qui entre : l'autre côté. */
  get entering(): readonly KitComponent[] {
    return this.operation === "assemble" ? [this.kits] : this.lines;
  }

  toPersistence(): KitOrderSnapshot {
    return this.state;
  }

  private get kits(): KitComponent {
    return { sku: this.kitSku, quantity: this.quantity };
  }
}
