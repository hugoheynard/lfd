import { itemRef } from "../../../ledger/domain/stock-item-ref.js";
import {
  ComponentCannotBeKitError,
  InvalidKitContentError,
  KitAlreadyHasRecipeError,
  KitHoldsStockError,
  KitInsideKitError,
  UnknownKitSkuError,
} from "../errors/kit-errors.js";

/** `assembled` : le kit a un stock réel. `virtual` : son disponible se calcule. */
export const KIT_MODES = ["assembled", "virtual"] as const;
export type KitMode = (typeof KIT_MODES)[number];

export const KIT_RECIPE_STATUSES = ["active", "archived"] as const;
export type KitRecipeStatus = (typeof KIT_RECIPE_STATUSES)[number];

const COMPONENTS_MAX = 50;
const QUANTITY_MAX = 1_000;

/** Un composant, et combien il en faut pour UN kit. */
export interface KitComponent {
  readonly sku: string;
  readonly quantity: number;
}

export interface KitRecipeSnapshot {
  readonly id: string;
  readonly kitSku: string;
  readonly mode: KitMode;
  readonly status: KitRecipeStatus;
  readonly components: readonly KitComponent[];
  readonly declaredAt: Date;
  readonly archivedAt: Date | null;
}

/** Ce que la recette ne voit pas d'ici, lu par le geste sous son verrou. */
export interface KitStanding {
  /** Les SKU de la recette que le catalogue connaît. */
  readonly known: ReadonlySet<string>;
  readonly hasActiveRecipe: boolean;
  /** Les kits en service dont ce kit serait un composant. */
  readonly componentOf: readonly string[];
  /** Les composants demandés qui sont déjà des kits en service. */
  readonly kitsAmongComponents: readonly string[];
  /** Ce que l'article a au stock, déjà dit en mots : « 3 pièces à « Lyon » ». Lu pour un kit virtuel. */
  readonly holdings: readonly string[];
}

export interface KitRecipeDeclaration {
  readonly id: string;
  readonly kitSku: string;
  readonly mode: KitMode;
  readonly components: readonly KitComponent[];
  readonly standing: KitStanding;
  readonly at: Date;
}

/**
 * **La recette d'un kit** (`plan-stock.md`, § 7.5) : ce qu'un coffret contient,
 * et s'il se prépare à l'avance ou se monte à la vente.
 *
 * Son contenu ne change jamais, et ce n'est pas une règle vérifiée : aucune
 * méthode ne le touche, et la base refuse la réécriture. Une recette déjà
 * utilisée qui changerait ferait lire à un assemblage passé un contenu qui
 * n'était pas le sien ; un autre contenu est une autre recette, et l'ancienne
 * s'archive.
 */
export class KitRecipe {
  private constructor(private state: KitRecipeSnapshot) {}

  /**
   * @throws {InvalidItemRefError | InvalidKitContentError | UnknownKitSkuError}
   * @throws {KitAlreadyHasRecipeError | KitInsideKitError | ComponentCannotBeKitError}
   * @throws {KitHoldsStockError} un kit virtuel dont l'article a une vie au stock.
   */
  static declare(input: KitRecipeDeclaration): KitRecipe {
    const { standing, mode } = input;
    const { kitSku, components } = kitContent(input);
    const unknown = [kitSku, ...components.map(({ sku }) => sku)].filter(
      (sku) => !standing.known.has(sku),
    );
    if (unknown.length > 0) {
      throw new UnknownKitSkuError(unknown);
    }
    if (standing.hasActiveRecipe) {
      throw new KitAlreadyHasRecipeError(kitSku);
    }
    if (standing.kitsAmongComponents.length > 0) {
      throw new KitInsideKitError(kitSku, standing.kitsAmongComponents);
    }
    if (standing.componentOf.length > 0) {
      throw new ComponentCannotBeKitError(kitSku, standing.componentOf);
    }
    if (mode === "virtual" && standing.holdings.length > 0) {
      throw new KitHoldsStockError(kitSku, standing.holdings);
    }
    return new KitRecipe({
      ...{ id: input.id, kitSku, mode, components },
      ...{ status: "active", declaredAt: input.at, archivedAt: null },
    });
  }

  static rehydrate(snapshot: KitRecipeSnapshot): KitRecipe {
    return new KitRecipe(snapshot);
  }

  get id(): string {
    return this.state.id;
  }
  get kitSku(): string {
    return this.state.kitSku;
  }
  get mode(): KitMode {
    return this.state.mode;
  }
  get status(): KitRecipeStatus {
    return this.state.status;
  }
  get components(): readonly KitComponent[] {
    return this.state.components;
  }

  /** @returns `false` si elle l'est déjà. */
  archive(at: Date): boolean {
    if (this.state.status === "archived") {
      return false;
    }
    this.state = { ...this.state, status: "archived", archivedAt: at };
    return true;
  }

  toPersistence(): KitRecipeSnapshot {
    return this.state;
  }
}

/**
 * Le contenu d'une recette, normalisé : ce que le geste lit avant de savoir si
 * elle est permise.
 *
 * @throws {InvalidItemRefError | InvalidKitContentError}
 */
export function kitContent(input: {
  readonly kitSku: string;
  readonly components: readonly KitComponent[];
}): { readonly kitSku: string; readonly components: readonly KitComponent[] } {
  const kitSku = itemRef(input.kitSku.trim());
  if (input.components.length === 0 || input.components.length > COMPONENTS_MAX) {
    throw new InvalidKitContentError(
      kitSku,
      `un kit a de 1 à ${String(COMPONENTS_MAX)} composants.`,
    );
  }
  const seen = new Set<string>();
  const components = input.components.map(({ sku: given, quantity }) => {
    const sku = itemRef(given.trim());
    if (sku === kitSku) {
      throw new InvalidKitContentError(kitSku, "un kit ne se contient pas lui-même.");
    }
    if (seen.has(sku)) {
      throw new InvalidKitContentError(
        kitSku,
        `« ${sku} » y figure deux fois : réunissez ses pièces sur une ligne.`,
      );
    }
    seen.add(sku);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > QUANTITY_MAX) {
      throw new InvalidKitContentError(
        kitSku,
        `« ${sku} » y compte ${String(quantity)} pièces ; écrivez un nombre entier de 1 à ${String(QUANTITY_MAX)}.`,
      );
    }
    return { sku, quantity };
  });
  return { kitSku, components };
}
