import { computed, type Signal } from '@angular/core';
import type {
  FolieShopKitOperation,
  FolieShopKitRecipeView,
  FolieShopStockWithBinsView,
} from '@lfd/backoffice-contracts';
import type { FoldSelectOption, FoldTableColumn } from 'fold-ng';

import { instantDayLabel } from '../../../data/day-label';
import type { BinChoice } from '../../data/stock-places';
import { type ComponentRow, componentRows, kitsInWarehouse, kitsPossible } from './kit-capacity';
import { componentsLabel, kitName, kitsLabel } from './kit-words';

/** Le plus de kits par geste (`KITS_MAX` du serveur, vérifié le 2026-12-16). */
export const KITS_MAX = 100_000;

export function isKitCount(value: number | null): value is number {
  return value !== null && Number.isInteger(value) && value >= 1 && value <= KITS_MAX;
}

/** Deux recettes d'un même kit se distinguent à leur contenu, et à la date d'archivage. */
export function recipeLabel(recipe: FolieShopKitRecipeView): string {
  const content = `${kitName(recipe)} (${recipe.kitSku}) — ${componentsLabel(recipe.components)}`;
  return recipe.archivedAt === null
    ? content
    : `${content}, archivée le ${instantDayLabel(recipe.archivedAt)}`;
}

const NAMING: readonly FoldTableColumn<ComponentRow>[] = [
  { key: 'sku', label: 'Référence', value: (row) => row.sku },
  { key: 'name', label: 'Article', value: (row) => row.name },
  { key: 'perKit', label: 'Par kit', numeric: true, value: (row) => row.perKit },
];

/** Ce que le tableau des composants montre, selon le geste. */
export const COMPONENT_COLUMNS: Readonly<
  Record<FolieShopKitOperation, readonly FoldTableColumn<ComponentRow>[]>
> = {
  assemble: [
    ...NAMING,
    { key: 'needed', label: 'Il en faut', numeric: true, value: (row) => row.needed },
    { key: 'free', label: 'Libres ici', numeric: true, value: (row) => row.free },
    { key: 'missing', label: 'Il en manque', numeric: true, value: (row) => row.missing },
  ],
  disassemble: [
    ...NAMING,
    { key: 'needed', label: 'Rentreront au stock', numeric: true, value: (row) => row.needed },
  ],
};

/** Ce que la page a choisi. */
export interface KitOrderChoice {
  readonly operation: Signal<FolieShopKitOperation>;
  readonly recipe: Signal<FolieShopKitRecipeView | null>;
  /** Les adresses en service de l'entrepôt choisi. */
  readonly bins: Signal<readonly BinChoice[]>;
  readonly binId: Signal<string | null>;
  readonly quantity: Signal<number | null>;
  readonly stock: Signal<readonly FolieShopStockWithBinsView[]>;
}

/**
 * **Ce que ce choix permet** (`plan-stock.md`, § 7.5) : combien de kits à
 * chaque adresse, et ce qui manque à celle qu'on a prise. Aucun appel.
 */
export class KitOrderPlan {
  private readonly possibleByBin = computed<ReadonlyMap<string, number>>(() => {
    const [recipe, stock] = [this.choice.recipe(), this.choice.stock()];
    return new Map(
      recipe === null
        ? []
        : this.choice
            .bins()
            .map(({ id }) => [id, kitsPossible(this.choice.operation(), recipe, stock, id)]),
    );
  });
  readonly bin = computed(
    () => this.choice.bins().find(({ id }) => id === this.choice.binId()) ?? null,
  );
  /** `null` : il manque la recette ou l'adresse pour le dire. */
  readonly possible = computed(() => {
    const bin = this.bin();
    return bin === null ? null : (this.possibleByBin().get(bin.id) ?? null);
  });
  /** L'adresse qui en permet le plus d'abord. */
  readonly binOptions = computed<readonly FoldSelectOption<string>[]>(() => {
    const possible = this.possibleByBin();
    const at = (id: string): number => possible.get(id) ?? 0;
    return [...this.choice.bins()]
      .sort((a, b) => at(b.id) - at(a.id))
      .map(({ id, code }) => ({ value: id, label: `${code} — ${kitsLabel(at(id))}` }));
  });
  readonly possibleLabel = computed(() => {
    const [possible, bin] = [this.possible(), this.bin()];
    if (possible === null || bin === null) {
      return null;
    }
    const gesture = this.choice.operation() === 'assemble' ? 'assembler' : 'désassembler';
    return possible === 0
      ? `On ne peut ${gesture} aucun kit en ${bin.code}.`
      : `On peut ${gesture} jusqu’à ${kitsLabel(possible)} en ${bin.code}.`;
  });
  /** Les pièces sont dans l'entrepôt, mais aucune adresse ne les réunit. */
  readonly scattered = computed(() => {
    const [recipe, possible] = [this.choice.recipe(), this.possibleByBin()];
    return (
      recipe !== null &&
      this.choice.operation() === 'assemble' &&
      possible.size > 0 &&
      [...possible.values()].every((kits) => kits === 0) &&
      kitsInWarehouse(recipe, this.choice.stock()) > 0
    );
  });
  readonly rows = computed<readonly ComponentRow[]>(() => {
    const [recipe, bin, quantity] = [this.choice.recipe(), this.bin(), this.choice.quantity()];
    return recipe === null || bin === null
      ? []
      : componentRows(recipe, this.choice.stock(), bin.id, isKitCount(quantity) ? quantity : 0);
  });

  constructor(private readonly choice: KitOrderChoice) {}
}
